import { CommandId, MessageId, ThreadId, type ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import {
  VideoError,
  type VideoLearnStyleInput,
  type VideoLearnStyleSource,
  type VideoStyleLearningJob,
} from "@t3tools/contracts/video";
import { randomUuidV4 } from "@t3tools/provider-core/server/randomUuid";
import { replaceHiddenModel } from "@t3tools/shared/listedModels";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import { resolveNewThreadModelSelection } from "@t3tools/shared/usageLimits";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as PubSub from "effect/PubSub";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";

import * as ThreadLaunch from "../orchestration-v2/ThreadLaunchService.ts";
import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as VideoStyles from "./VideoStyles.ts";

const WAIT_SLICE = Duration.minutes(10);

export type VideoStyleSnapshot = {
  readonly styles: ReadonlyArray<VideoStyles.ListedStyle>;
  readonly learning: ReadonlyArray<VideoStyleLearningJob>;
};

export class VideoStyleLearner extends Context.Service<
  VideoStyleLearner,
  {
    readonly list: Effect.Effect<VideoStyleSnapshot, VideoError>;
    readonly subscribe: Stream.Stream<VideoStyleSnapshot, VideoError>;
    readonly learn: (
      input: VideoLearnStyleInput,
    ) => Effect.Effect<VideoStyleLearningJob, VideoError>;
    readonly dismiss: (id: string) => Effect.Effect<void>;
  }
>()("t3/video/VideoStyleLearner") {}

function labelForSource(source: VideoLearnStyleSource): string {
  if ("fileName" in source) return source.fileName;
  try {
    const parsed = new URL(source.url);
    const host = parsed.hostname.replace(/^www\./iu, "");
    const tail = parsed.pathname.replace(/\/+$/u, "");
    return tail.length > 1 ? `${host}${tail}`.slice(0, 60) : host || source.url.slice(0, 60);
  } catch {
    return source.url.slice(0, 60);
  }
}

function learnPromptForSource(source: VideoLearnStyleSource): string {
  const reference = "url" in source ? source.url : `media/copy-this/${source.fileName}`;
  return `Learn the style of this video and save it to my styles: ${reference}\nStart with video_guide, "Learn a style". Take layout, type, colour, materials and motion; leave its people, logos and words.`;
}

const make = Effect.gen(function* () {
  const videoStyles = yield* VideoStyles.VideoStyles;
  const launches = yield* ThreadLaunch.ThreadLaunchService;
  const threads = yield* ThreadManagement.ThreadManagementService;
  const projects = yield* ProjectService.ProjectService;
  const providers = yield* ProviderRegistry.ProviderRegistry;
  const settings = yield* ServerSettings.ServerSettingsService;
  const scope = yield* Effect.scope;

  const jobsRef = yield* Ref.make<ReadonlyArray<VideoStyleLearningJob>>([]);
  const jobUpdates = yield* PubSub.unbounded<void>();
  const notifyJobs = PubSub.publish(jobUpdates, undefined).pipe(Effect.asVoid);

  const updateJob = (
    id: string,
    fn: (job: VideoStyleLearningJob) => VideoStyleLearningJob | null,
  ) =>
    Ref.update(jobsRef, (jobs) =>
      jobs.flatMap((job) => {
        if (job.id !== id) return [job];
        const next = fn(job);
        return next === null ? [] : [next];
      }),
    ).pipe(Effect.andThen(notifyJobs));

  const snapshot: VideoStyleLearner["Service"]["list"] = Effect.all({
    styles: videoStyles.list,
    learning: Ref.get(jobsRef),
  });

  const subscribe: VideoStyleLearner["Service"]["subscribe"] = Stream.concat(
    Stream.fromEffect(snapshot),
    Stream.merge(videoStyles.changes, Stream.fromPubSub(jobUpdates)).pipe(
      Stream.mapEffect(() => snapshot),
    ),
  );

  const resolveProjectAndModel = Effect.fn("VideoStyleLearner.resolveProjectAndModel")(function* (
    input: VideoLearnStyleInput,
  ) {
    const shell =
      input.threadId === undefined
        ? null
        : yield* threads.getThreadShell(input.threadId).pipe(Effect.orElseSucceed(() => null));

    let projectId: ProjectId | undefined = shell?.projectId ?? input.projectId;
    if (projectId === undefined && input.cwd !== undefined) {
      const byRoot = yield* projects
        .getByWorkspaceRoot(input.cwd)
        .pipe(Effect.orElseSucceed(Option.none));
      projectId = Option.getOrUndefined(Option.map(byRoot, (project) => project.id));
    }
    if (projectId === undefined) {
      const shells = yield* projects.listShells().pipe(Effect.orElseSucceed(() => []));
      projectId = shells[0]?.id;
    }
    if (projectId === undefined) {
      return yield* new VideoError({
        code: "invalid",
        message: "Open a project first to learn a style.",
      });
    }

    let modelSelection: ModelSelection | undefined = shell?.modelSelection ?? undefined;
    if (modelSelection === undefined) {
      const project = yield* projects.getById(projectId).pipe(Effect.orElseSucceed(Option.none));
      const serverSettings = yield* settings.getSettings.pipe(Effect.orDie);
      const defaults = resolveProjectSettings(
        serverSettings,
        projectId,
        Option.getOrUndefined(project),
      ).settings;
      const models = {
        settings: defaults,
        providers: yield* providers.getProviders,
      };
      const now = DateTime.toEpochMillis(yield* DateTime.now);
      modelSelection =
        resolveNewThreadModelSelection({
          defaultSelection: replaceHiddenModel(models, projectId, defaults.defaultModelSelection),
          fallbackSelection: replaceHiddenModel(models, projectId, defaults.fallbackModelSelection),
          ...models,
          projectId,
          now,
        }).selection ?? undefined;
    }
    if (modelSelection === undefined) {
      return yield* new VideoError({
        code: "no_default_model",
        message: "Choose a default model in settings first.",
      });
    }

    const worktreePath = shell?.worktreePath ?? null;
    return { projectId, modelSelection, worktreePath };
  });

  const learn: VideoStyleLearner["Service"]["learn"] = Effect.fn("VideoStyleLearner.learn")(
    function* (input) {
      const { projectId, modelSelection, worktreePath } = yield* resolveProjectAndModel(input);
      const id = yield* randomUuidV4;
      const label = labelForSource(input.source);
      const startedAt = DateTime.formatIso(yield* DateTime.now);
      const job: VideoStyleLearningJob = {
        id,
        label,
        startedAt,
        status: "learning",
        error: null,
      };
      yield* Ref.update(jobsRef, (jobs) => [job, ...jobs]);
      yield* notifyJobs;

      const messageId = MessageId.make(`video-style-learn-msg:${id}`);
      const launched = yield* launches
        .launch({
          commandId: CommandId.make(`video-learn-style:${id}`),
          threadId: ThreadId.make(`video-style-learn:${id}`),
          projectId,
          title: `Learn style: ${label}`,
          titleRenamed: true,
          modelSelection,
          runtimeMode: "full-access",
          interactionMode: "default",
          workspaceStrategy:
            worktreePath !== null ? { type: "existing_worktree", worktreePath } : { type: "root" },
          initialMessage: {
            messageId,
            text: learnPromptForSource(input.source),
            attachments: [],
          },
          createdBy: "system",
          creationSource: "server",
          backgroundTask: true,
        })
        .pipe(
          Effect.tapError((cause) =>
            updateJob(id, (current) => ({
              ...current,
              status: "failed",
              error: cause instanceof Error ? cause.message : String(cause),
            })),
          ),
          Effect.mapError(
            (cause) =>
              new VideoError({
                code: "failed",
                message: cause instanceof Error ? cause.message : "Could not start learning style.",
                cause,
              }),
          ),
        );

      const run = launched.projection.runs.find(
        (candidate) => candidate.userMessageId === messageId,
      );
      if (run === undefined) {
        yield* updateJob(id, () => null);
        return yield* new VideoError({
          code: "failed",
          message: "Could not start learning style.",
        });
      }

      const waitForCompletion = Effect.gen(function* () {
        while (true) {
          const waited = yield* threads.waitForThread({
            projectId,
            threadId: launched.threadId,
            runId: run.id,
            timeoutMs: Duration.toMillis(WAIT_SLICE),
          });
          if (waited.timedOut) continue;
          const settledRun = waited.run;
          if (settledRun === null || settledRun.status === "completed") {
            yield* updateJob(id, () => null);
            return;
          }
          const errorRecords = yield* threads
            .getThreadRecords(launched.threadId, ["turnItems"], {
              turnItemRunId: settledRun.id,
              turnItemTypes: ["error"],
            })
            .pipe(Effect.orElseSucceed(() => null));
          const errorMessage = errorRecords?.turnItems.findLast((item) => item.type === "error")
            ?.failure.message;
          const failure =
            errorMessage ??
            (settledRun.status === "cancelled"
              ? "Style learning was cancelled."
              : "Could not learn the style.");
          yield* updateJob(id, (current) => ({
            ...current,
            status: "failed",
            error: failure,
          }));
          return;
        }
      }).pipe(
        Effect.catch((cause) =>
          updateJob(id, (current) => ({
            ...current,
            status: "failed",
            error: cause instanceof Error ? cause.message : "Could not learn the style.",
          })),
        ),
        Effect.asVoid,
      );

      yield* waitForCompletion.pipe(Effect.forkIn(scope));
      return job;
    },
  );

  const dismiss: VideoStyleLearner["Service"]["dismiss"] = Effect.fn("VideoStyleLearner.dismiss")(
    function* (id) {
      yield* updateJob(id, () => null);
    },
  );

  return VideoStyleLearner.of({
    list: snapshot,
    subscribe,
    learn,
    dismiss,
  });
});

export const layer = Layer.effect(VideoStyleLearner, make);
