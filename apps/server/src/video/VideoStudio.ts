// oxlint-disable-next-line effecttsgo/node-builtin-import -- FileSystem.copyFile does not expose COPYFILE_FICLONE_FORCE.
import * as NodeFS from "node:fs";
// oxlint-disable-next-line effecttsgo/node-builtin-import -- FileSystem.copyFile does not expose COPYFILE_FICLONE_FORCE.
import * as NodeFSP from "node:fs/promises";
import {
  CompositionTimeline,
  type SoundEffect,
  StyleCoords,
  VIDEO_FPS,
  VIDEO_MEDIA_FOLDERS,
  VideoError,
  VideoMark,
  type VideoStage,
  type VideoStory,
  VideoTimelineSpec,
  VideoVersionMeta,
  type VideoExport,
  type VideoMediaFile,
  type VideoMediaFolder,
  type VideoProject,
  type VideoVersion,
} from "@t3tools/contracts/video";
import { checkDesign, compileLook } from "@t3tools/video-runtime/loader";
import { sfxFileName } from "@t3tools/video-runtime/media";
import { bundledVideoDirectory } from "./runtimeDirectory.ts";
import * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as FiberMap from "effect/FiberMap";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import type * as PlatformError from "effect/PlatformError";
import * as PubSub from "effect/PubSub";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";

import * as PersonCutout from "./PersonCutout.ts";
import { hookLine, storyIssues } from "./story.ts";
import { compileTimeline, outputWordAt, type Shot } from "./timeline.ts";
import { unusedFile } from "./unusedFile.ts";
import * as VideoMedia from "./VideoMedia.ts";
import * as VideoRenderer from "./VideoRenderer.ts";
import * as VideoStyles from "./VideoStyles.ts";

const PROGRESS_STEP = 0.02;
const FRAME_MAX_SIDE = 960;
const QC_MAX_FRAMES = 24;
const QC_STEP_SETTLED_MS = 600;
const CUTOUT_ANSWER_WITHIN = "45 seconds";
const SAVED_VERSION = /[\\/]versions[\\/]v\d+$/u;
const IGNORED = {
  ".studio": "cache/\nframes/\ntrash/\n",
  media: "*\n!.gitignore\n",
  exports: "*\n!.gitignore\n",
};

const jsonFile = <S extends Schema.ConstraintCodec<unknown, unknown>>(schema: S) => {
  const file = Schema.fromJsonString(schema);
  return { decode: Schema.decodeUnknownEffect(file), encode: Schema.encodeEffect(file) };
};
const metaFile = jsonFile(VideoVersionMeta);
const specFile = jsonFile(VideoTimelineSpec);
const timelineFile = jsonFile(CompositionTimeline);
const marksFile = jsonFile(Schema.Array(VideoMark));
const markFile = jsonFile(VideoMark);

/** One video of a project: the thread that makes it, in the folder that holds the footage. */
export type VideoPlace = { readonly root: string; readonly videoId: string };

export type VideoVersionDraft = {
  /** Default: the stage of the base version; a first version is a rough cut. */
  readonly stage?: VideoStage | undefined;
  readonly story?: VideoStory | undefined;
  readonly spec?: VideoTimelineSpec | undefined;
  readonly look?: string | undefined;
  readonly design?: string | undefined;
  readonly style?: string | undefined;
  readonly baseVersion?: number | undefined;
  readonly styleCoords?: StyleCoords | undefined;
  readonly markIds?: ReadonlyArray<string> | undefined;
  readonly runId?: string | undefined;
  readonly summary: string;
};

export type CheckedDraft = {
  readonly timeline: CompositionTimeline;
  readonly shots: ReadonlyArray<Shot>;
  readonly warnings: ReadonlyArray<string>;
};

export type StoredVersion = VideoVersion & {
  readonly sources: ReadonlyMap<string, VideoMedia.IngestedMedia>;
};

export class VideoStudio extends Context.Service<
  VideoStudio,
  {
    readonly project: (place: VideoPlace) => Effect.Effect<VideoProject, VideoError>;
    readonly subscribe: (place: VideoPlace) => Stream.Stream<VideoProject, VideoError>;
    /** Creates the media folders; existing ones stay as they are. */
    readonly ensureLayout: (root: string) => Effect.Effect<void, VideoError>;
    /** Tells subscribers that footage arrived. */
    readonly mediaAdded: (root: string) => Effect.Effect<void>;
    /** Puts a clip or sound attached in the chat with the footage; other files are left out. */
    readonly adopt: (
      root: string,
      attachment: { readonly file: string; readonly name: string; readonly mimeType: string },
    ) => Effect.Effect<void, VideoError>;
    readonly importLocal: (input: {
      readonly root: string;
      readonly folder: VideoMediaFolder;
      readonly name: string;
      readonly sizeBytes: number;
      readonly sourcePath: string;
    }) => Effect.Effect<Option.Option<string>, VideoError>;
    readonly moveMedia: (
      root: string,
      mediaKey: string,
      folder: VideoMediaFolder | null,
      name?: string,
    ) => Effect.Effect<void, VideoError>;
    /** Keeps preparing the file when the caller stops waiting. */
    readonly ingest: (
      root: string,
      mediaKey: string,
    ) => Effect.Effect<VideoMedia.IngestedMedia, VideoError>;
    readonly media: (
      root: string,
      mediaKey: string,
    ) => Effect.Effect<VideoMedia.IngestedMedia, VideoError>;
    readonly extractFrames: (
      root: string,
      mediaKey: string,
      timesMs: ReadonlyArray<number>,
    ) => Effect.Effect<ReadonlyArray<string>, VideoError>;
    readonly readVersion: (
      place: VideoPlace,
      version: number,
    ) => Effect.Effect<StoredVersion, VideoError>;
    /** Compiles a draft against its base version without saving it. */
    readonly checkVersion: (
      place: VideoPlace,
      draft: VideoVersionDraft,
    ) => Effect.Effect<CheckedDraft, VideoError>;
    readonly writeVersion: (
      place: VideoPlace,
      draft: VideoVersionDraft,
    ) => Effect.Effect<CheckedDraft & { readonly meta: VideoVersionMeta }, VideoError>;
    readonly people: (
      root: string,
      version: Pick<StoredVersion, "timeline" | "sources">,
    ) => Effect.Effect<PersonCutout.PeopleClips, VideoError>;
    readonly renderQc: (
      place: VideoPlace,
      version: number,
    ) => Effect.Effect<ReadonlyArray<string>, VideoError>;
    /** Stores the mark with a picture of its frame and the word spoken there. */
    readonly addMark: (
      place: VideoPlace,
      mark: VideoMark,
    ) => Effect.Effect<{ readonly mark: VideoMark; readonly snapshot: string }, VideoError>;
    /** Starts the export, or joins the one already running. Returns the file's path in the project. */
    readonly exportVersion: (
      place: VideoPlace,
      version: number,
      title: string,
    ) => Effect.Effect<string, VideoError>;
    readonly cancelExport: (place: VideoPlace, version: number) => Effect.Effect<void>;
    readonly guide: Effect.Effect<string, VideoError>;
    readonly sfxFile: (sound: SoundEffect) => Effect.Effect<string, VideoError>;
  }
>()("t3/video/VideoStudio") {}

export type LocalMediaPlacement = "clone" | "hardlink" | "symlink";

export const placeLocalMedia = <E1, E2, E3>(strategies: {
  readonly clone: () => Effect.Effect<void, E1>;
  readonly hardlink: () => Effect.Effect<void, E2>;
  readonly symlink: () => Effect.Effect<void, E3>;
}): Effect.Effect<LocalMediaPlacement, E3> =>
  strategies.clone().pipe(
    Effect.as("clone" as const),
    Effect.catch(() => strategies.hardlink().pipe(Effect.as("hardlink" as const))),
    Effect.catch(() => strategies.symlink().pipe(Effect.as("symlink" as const))),
  );

const cloneFile = (source: string, target: string) =>
  Effect.tryPromise({
    try: () => NodeFSP.copyFile(source, target, NodeFS.constants.COPYFILE_FICLONE_FORCE),
    catch: (cause) =>
      new VideoError({
        code: "failed",
        message: "The media file could not be cloned.",
        cause,
      }),
  });

const joinOrStart = <A, E, R>(
  running: FiberMap.FiberMap<string, A, E>,
  key: string,
  work: Effect.Effect<A, E, R>,
) =>
  FiberMap.get(running, key).pipe(
    Effect.flatMap((found) =>
      Option.isSome(found) ? Effect.succeed(found.value) : FiberMap.run(running, key, work),
    ),
  );

const make = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const digest = yield* Digest.Digest;
  const videoMedia = yield* VideoMedia.VideoMedia;
  const renderer = yield* VideoRenderer.VideoRenderer;
  const personCutout = yield* PersonCutout.PersonCutout;
  const videoStyles = yield* VideoStyles.VideoStyles;
  const oneWrite = yield* Semaphore.make(1);
  const changes = yield* PubSub.unbounded<string>();
  const ingests = yield* FiberMap.make<string, VideoMedia.IngestedMedia, VideoError>();
  const cutting = yield* FiberMap.make<string, PersonCutout.PersonClip, VideoError>();
  const exporting = yield* FiberMap.make<string, string, VideoError>();
  const exportStates = new Map<string, VideoExport>();
  const ingestProblems = new Map<string, { readonly sizeBytes: number; readonly text: string }>();

  const provideFiles = <A, E>(
    effect: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path>,
  ): Effect.Effect<A, E> =>
    effect.pipe(
      Effect.provideService(FileSystem.FileSystem, fileSystem),
      Effect.provideService(Path.Path, path),
    );
  const changed = (root: string) => PubSub.publish(changes, root).pipe(Effect.asVoid);
  const studio = (root: string, ...parts: ReadonlyArray<string>) =>
    path.join(root, ".studio", ...parts);
  const videosDirectory = (root: string) => studio(root, "videos");
  const videoDirectory = ({ root, videoId }: VideoPlace, ...parts: ReadonlyArray<string>) =>
    path.join(videosDirectory(root), videoId.replaceAll(/[^\w-]/gu, "-"), ...parts);
  const versionDirectory = (place: VideoPlace, version: number) =>
    videoDirectory(place, "versions", `v${version}`);
  const exportRecord = (place: VideoPlace, version: number) =>
    path.join(versionDirectory(place, version), "export.txt");
  const jobKey = (root: string, name: string) => `${root}\n${name}`;
  const exportKey = (place: VideoPlace, version: number) =>
    jobKey(versionDirectory(place, version), "export");
  const exists = (file: string) => fileSystem.exists(file).pipe(Effect.orElseSucceed(() => false));

  const ensureLayout: VideoStudio["Service"]["ensureLayout"] = Effect.fn(
    "VideoStudio.ensureLayout",
  )(
    function* (root: string) {
      yield* Effect.forEach(VIDEO_MEDIA_FOLDERS, (folder) =>
        fileSystem.makeDirectory(path.join(root, "media", folder), { recursive: true }),
      );
      yield* Effect.forEach(Object.entries(IGNORED), ([folder, rules]) =>
        Effect.gen(function* () {
          const file = path.join(root, folder, ".gitignore");
          yield* fileSystem.makeDirectory(path.dirname(file), { recursive: true });
          if (!(yield* exists(file))) yield* fileSystem.writeFileString(file, rules);
        }),
      );
    },
    Effect.catchTags({ PlatformError: unwritable }),
  );

  const versionNumbers = Effect.fnUntraced(function* (place: VideoPlace) {
    const names = yield* fileSystem
      .readDirectory(videoDirectory(place, "versions"))
      .pipe(Effect.orElseSucceed(() => []));
    return names
      .flatMap((name) => {
        const number = /^v([1-9]\d*)$/u.exec(name)?.[1];
        return number === undefined ? [] : [Number(number)];
      })
      .toSorted((a, b) => a - b);
  });

  const readStored = <A>(
    file: string,
    decode: (text: string) => Effect.Effect<A, Schema.SchemaError>,
  ) =>
    fileSystem.readFileString(file).pipe(
      Effect.flatMap(decode),
      Effect.mapError(
        (cause) =>
          new VideoError({
            code: "failed",
            message: `${path.basename(file)} of this version is missing or damaged.`,
            cause,
          }),
      ),
    );

  const readMeta = (place: VideoPlace, version: number) =>
    readStored(path.join(versionDirectory(place, version), "meta.json"), metaFile.decode);
  const readMetas = Effect.fnUntraced(function* (place: VideoPlace) {
    const numbers = yield* versionNumbers(place);
    return yield* Effect.forEach(numbers, (version) => readMeta(place, version));
  });
  const readSpec = (place: VideoPlace, version: number) =>
    readStored(path.join(versionDirectory(place, version), "spec.json"), specFile.decode);
  const readCode = (root: string, sha: string) =>
    readStored(studio(root, "code", `${sha}.tsx`), Effect.succeed);

  const exportedFile = (place: VideoPlace, version: number) =>
    fileSystem.readFileString(exportRecord(place, version)).pipe(
      Effect.option,
      Effect.flatMap((file) =>
        Option.isSome(file) && file.value !== ""
          ? exists(path.join(place.root, file.value)).pipe(
              Effect.map((isThere) => (isThere ? file.value : undefined)),
            )
          : Effect.undefined,
      ),
    );

  const exportsOf = Effect.fnUntraced(function* (
    place: VideoPlace,
    versions: ReadonlyArray<number>,
  ) {
    const states = yield* Effect.forEach(versions, (version) => {
      const state = exportStates.get(exportKey(place, version));
      if (state) return Effect.succeed([state]);
      return exportedFile(place, version).pipe(
        Effect.map((file) =>
          file === undefined ? [] : [{ version, status: "done" as const, path: file }],
        ),
      );
    });
    return states.flat();
  });

  const startIngest = (root: string, mediaKey: string, sizeBytes: number) =>
    joinOrStart(
      ingests,
      jobKey(root, mediaKey),
      ensureLayout(root).pipe(
        Effect.andThen(videoMedia.ingest(root, mediaKey, changed(root))),
        Effect.onExit((exit) => {
          if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause)) {
            ingestProblems.set(jobKey(root, mediaKey), {
              sizeBytes,
              text: failureMessage(exit.cause, "The file could not be prepared."),
            });
          }
          return changed(root);
        }),
      ),
    );

  const preparedMedia = Effect.fnUntraced(function* (root: string) {
    const listed = yield* videoMedia.list(root);
    return yield* Effect.forEach(
      listed,
      Effect.fnUntraced(function* ({ isPrepared, missingSource, ...file }) {
        if (missingSource !== null) {
          return {
            ...file,
            status: "failed",
            problem: `Original file is missing: ${missingSource}`,
          } satisfies VideoMediaFile;
        }
        if (isPrepared) return { ...file, status: "ready", problem: null } satisfies VideoMediaFile;
        const problem = ingestProblems.get(jobKey(root, file.mediaKey));
        if (problem?.sizeBytes === file.sizeBytes) {
          return { ...file, status: "failed", problem: problem.text } satisfies VideoMediaFile;
        }
        yield* startIngest(root, file.mediaKey, file.sizeBytes);
        return { ...file, status: "preparing", problem: null } satisfies VideoMediaFile;
      }),
    );
  });

  const project: VideoStudio["Service"]["project"] = Effect.fn("VideoStudio.project")(
    function* (place) {
      const numbers = yield* versionNumbers(place);
      const [versions, media, exports] = yield* Effect.all([
        Effect.forEach(numbers, (version) => readMeta(place, version)),
        preparedMedia(place.root),
        exportsOf(place, numbers),
      ]);
      return { versions, media, exports };
    },
  );

  const watchMedia = (root: string) =>
    fileSystem.watch(path.join(root, "media"), { recursive: true }).pipe(
      Stream.debounce("500 millis"),
      Stream.map(() => root),
      Stream.catch(() => Stream.empty),
    );

  /** Versions can be saved past this server, so the folder decides what is shown. */
  const watchVersions = (root: string) =>
    fileSystem
      .watch(studio(root), {
        recursive: true,
        onReady: () => PubSub.publishUnsafe(changes, root),
      })
      .pipe(
        Stream.filter(({ path: changedPath }) => SAVED_VERSION.test(changedPath)),
        Stream.debounce("200 millis"),
        Stream.map(() => root),
        Stream.catch(() => Stream.empty),
      );

  const updatesOf = (root: string) =>
    PubSub.subscribe(changes).pipe(
      Effect.map((subscription) =>
        Stream.fromSubscription(subscription).pipe(
          Stream.filter((changedRoot) => changedRoot === root),
        ),
      ),
    );

  const onceMade = (root: string, folder: string, watch: typeof watchMedia) =>
    updatesOf(root).pipe(
      Effect.map((layoutUpdates) =>
        Stream.concat(Stream.succeed(root), layoutUpdates).pipe(
          Stream.filterEffect(() => exists(path.join(root, folder))),
          Stream.take(1),
          Stream.flatMap(() => watch(root)),
        ),
      ),
    );

  const subscribe: VideoStudio["Service"]["subscribe"] = (place) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const { root } = place;
        const updates = yield* updatesOf(root);
        const folderChanges = Stream.merge(
          yield* onceMade(root, "media", watchMedia),
          yield* onceMade(root, ".studio", watchVersions),
        );
        return Stream.concat(
          Stream.fromEffect(project(place)),
          Stream.merge(updates, folderChanges).pipe(Stream.mapEffect(() => project(place))),
        );
      }),
    );

  const adopt: VideoStudio["Service"]["adopt"] = Effect.fn("VideoStudio.adopt")(
    function* (root, { file, name, mimeType }) {
      const folder = footageFolder(mimeType);
      if (folder === null) return;
      yield* ensureLayout(root);
      const directory = path.join(root, "media", folder);
      const wanted = path.join(directory, path.basename(name));
      const { size } = yield* fileSystem.stat(file);
      const existing = yield* fileSystem.stat(wanted).pipe(Effect.option);
      if (Option.exists(existing, (info) => info.size === size)) return;
      const target = yield* unusedFile(directory, path.basename(name)).pipe(provideFiles);
      yield* cloneFile(file, target).pipe(
        Effect.catch(() => fileSystem.link(file, target)),
        Effect.catchTags({ PlatformError: () => fileSystem.copyFile(file, target) }),
      );
      yield* changed(root);
    },
    Effect.catchTags({ PlatformError: unwritable }),
  );

  const importLocal: VideoStudio["Service"]["importLocal"] = Effect.fn("VideoStudio.importLocal")(
    function* ({ root, folder, name, sizeBytes, sourcePath }) {
      if (!path.isAbsolute(sourcePath) || !VideoMedia.MEDIA_EXTENSION.test(sourcePath)) {
        return Option.none<string>();
      }
      const sourceInfo = yield* fileSystem.stat(sourcePath).pipe(Effect.option);
      if (
        Option.isNone(sourceInfo) ||
        sourceInfo.value.type !== "File" ||
        Number(sourceInfo.value.size) !== sizeBytes
      ) {
        return Option.none<string>();
      }
      yield* ensureLayout(root);
      const directory = path.join(root, "media", folder);
      const sourceReal = yield* fileSystem
        .realPath(sourcePath)
        .pipe(Effect.orElseSucceed(() => path.resolve(sourcePath)));
      const dirReal = yield* fileSystem
        .realPath(directory)
        .pipe(Effect.orElseSucceed(() => path.resolve(directory)));
      if (path.dirname(sourceReal) === dirReal) {
        yield* changed(root);
        return Option.some(path.basename(sourceReal));
      }
      const target = yield* unusedFile(directory, path.basename(name)).pipe(provideFiles);
      const placed = yield* placeLocalMedia({
        clone: () => cloneFile(sourceReal, target),
        hardlink: () => fileSystem.link(sourceReal, target),
        symlink: () => fileSystem.symlink(sourceReal, target),
      }).pipe(Effect.option);
      if (Option.isNone(placed)) return Option.none<string>();
      yield* changed(root);
      return Option.some(path.basename(target));
    },
    Effect.catchTags({ PlatformError: unwritable }),
    oneWrite.withPermits(1),
  );

  const mediaKeys = ({ segments, cutaways = [], music }: VideoTimelineSpec) =>
    [...segments, ...cutaways, ...(music ? [music] : [])].map(({ mediaKey }) => mediaKey);

  const usedMedia = Effect.fnUntraced(function* (root: string) {
    const directories = yield* fileSystem
      .readDirectory(videosDirectory(root))
      .pipe(Effect.orElseSucceed(() => []));
    const used = yield* Effect.forEach(
      directories,
      Effect.fnUntraced(function* (videoId) {
        const place = { root, videoId };
        const specs = yield* Effect.forEach(yield* versionNumbers(place), (version) =>
          readSpec(place, version),
        );
        return specs.flatMap(mediaKeys);
      }),
    );
    return new Set(used.flat());
  });

  const moveMedia: VideoStudio["Service"]["moveMedia"] = Effect.fn("VideoStudio.moveMedia")(
    function* (root, mediaKey, folder, nextName) {
      const currentName = path.basename(mediaKey);
      const currentFolder = mediaKey.split("/")[1];
      const currentExt = path.extname(currentName);
      const trimmedNext = nextName?.trim();
      const targetName =
        trimmedNext === undefined
          ? currentName
          : path.extname(trimmedNext) === "" && currentExt !== ""
            ? `${trimmedNext}${currentExt}`
            : trimmedNext;
      if (folder === currentFolder && targetName === currentName) return;
      if ((yield* usedMedia(root)).has(mediaKey)) {
        return yield* invalid(`A saved version uses ${currentName}, so it stays where it is.`);
      }
      const directory = folder === null ? studio(root, "trash") : path.join(root, "media", folder);
      yield* ensureLayout(root);
      yield* FiberMap.remove(ingests, jobKey(root, mediaKey));
      const sourceFile = path.join(root, mediaKey);
      if (folder === null) {
        const linkTarget = yield* fileSystem.readLink(sourceFile).pipe(Effect.option);
        if (Option.isSome(linkTarget)) {
          yield* fileSystem.remove(sourceFile, { force: true });
        } else {
          yield* fileSystem.makeDirectory(directory, { recursive: true });
          const destination = yield* unusedFile(directory, targetName).pipe(provideFiles);
          yield* fileSystem.rename(sourceFile, destination);
        }
        yield* videoMedia.pruneCache(root);
        yield* changed(root);
        return;
      }
      yield* fileSystem.makeDirectory(directory, { recursive: true });
      const sameFolderCaseRename =
        folder === currentFolder && targetName.toLowerCase() === currentName.toLowerCase();
      const destination = sameFolderCaseRename
        ? path.join(directory, targetName)
        : yield* unusedFile(directory, targetName).pipe(provideFiles);
      yield* fileSystem.rename(sourceFile, destination);
      yield* videoMedia.moveIndex(root, mediaKey, `media/${folder}/${path.basename(destination)}`);
      yield* changed(root);
    },
    Effect.catchTags({ PlatformError: unwritable }),
    oneWrite.withPermits(1),
  );

  const ingest: VideoStudio["Service"]["ingest"] = Effect.fn("VideoStudio.ingest")(
    function* (root, mediaKey) {
      ingestProblems.delete(jobKey(root, mediaKey));
      const fullPath = path.join(root, mediaKey);
      const info = yield* fileSystem.stat(fullPath).pipe(
        Effect.catchTags({
          PlatformError: (cause) =>
            fileSystem.readLink(fullPath).pipe(
              Effect.option,
              Effect.flatMap((linkTarget) =>
                Effect.fail(
                  new VideoError({
                    code: "not_found",
                    message: Option.isSome(linkTarget)
                      ? `Original file is missing: ${linkTarget.value}`
                      : `${mediaKey} does not exist.`,
                    cause,
                  }),
                ),
              ),
            ),
        }),
      );
      const fiber = yield* startIngest(root, mediaKey, Number(info.size));
      return yield* Fiber.join(fiber);
    },
  );

  const media: VideoStudio["Service"]["media"] = Effect.fn("VideoStudio.media")(
    function* (root, mediaKey) {
      const found = yield* videoMedia.find(root, mediaKey);
      if (Option.isSome(found)) return found.value;
      return yield* new VideoError({
        code: "not_found",
        message: `${mediaKey} is not ingested; call video_ingest first.`,
      });
    },
  );

  const extractFrames: VideoStudio["Service"]["extractFrames"] = Effect.fn(
    "VideoStudio.extractFrames",
  )(
    function* (root, mediaKey, timesMs) {
      const source = yield* media(root, mediaKey);
      const name = mediaKey.replaceAll(/[^\p{L}\p{N}]+/gu, "-");
      yield* fileSystem.makeDirectory(studio(root, "frames"), { recursive: true });
      return yield* Effect.forEach(
        timesMs,
        (atMs) => {
          const target = studio(root, "frames", `${name}-${atMs}.jpg`);
          return videoMedia
            .extractFrame({ media: source, atMs, target, maxSide: FRAME_MAX_SIDE })
            .pipe(Effect.as(target));
        },
        { concurrency: 4 },
      );
    },
    Effect.catchTags({ PlatformError: unwritable }),
  );

  const sourcesOf = Effect.fnUntraced(function* (root: string, spec: VideoTimelineSpec) {
    const keys = new Set(mediaKeys(spec));
    const found = yield* Effect.forEach(keys, (key) => videoMedia.find(root, key));
    return new Map(
      found.flatMap((entry) =>
        Option.isSome(entry) ? [[entry.value.mediaKey, entry.value] as const] : [],
      ),
    );
  });

  const readVersion: VideoStudio["Service"]["readVersion"] = Effect.fn("VideoStudio.readVersion")(
    function* (place, version) {
      const directory = versionDirectory(place, version);
      if (!(yield* exists(directory))) {
        return yield* new VideoError({
          code: "not_found",
          message: `There is no version v${version}.`,
        });
      }
      const meta = yield* readMeta(place, version);
      const [spec, timeline, marks, look, design] = yield* Effect.all([
        readSpec(place, version),
        readStored(path.join(directory, "timeline.json"), timelineFile.decode),
        readStored(path.join(directory, "marks.json"), marksFile.decode),
        readCode(place.root, meta.lookSha),
        readCode(place.root, meta.designSha),
      ]);
      const sources = yield* sourcesOf(place.root, spec);
      return { meta, spec, timeline, marks, look, design, sources };
    },
  );

  const runtimeSource = Effect.fnUntraced(function* (...parts: ReadonlyArray<string>) {
    const file = path.join(yield* renderer.runtime, ...parts);
    return yield* fileSystem.readFileString(file).pipe(
      Effect.mapError(
        (cause) =>
          new VideoError({
            code: "failed",
            message: `The video runtime has no ${parts.at(-1)}.`,
            cause,
          }),
      ),
    );
  });

  const compileDraft = Effect.fn("VideoStudio.compileDraft")(function* (
    place: VideoPlace,
    draft: VideoVersionDraft,
  ) {
    const metas = yield* readMetas(place);
    const sameRunFinal = findSameRunFinal(metas, draft.runId);
    const requestedBase = draft.baseVersion;
    const parentVersion =
      requestedBase !== undefined
        ? metas.some((meta) => meta.version === requestedBase)
          ? requestedBase
          : (sameRunFinal?.version ?? requestedBase)
        : (metas.at(-1)?.version ?? null);
    const base = parentVersion === null ? undefined : yield* readVersion(place, parentVersion);
    const stage = draft.stage ?? base?.meta.stage ?? "rough";
    if (stage === "final" && !base) {
      return yield* invalid("Start with a rough cut; the final is built on one.");
    }
    if (stage === "rough" && (draft.look ?? draft.design ?? draft.style) !== undefined) {
      return yield* invalid("A rough cut keeps the plain look; restyle it in the final.");
    }
    const spec = draft.spec ?? base?.spec;
    if (!spec) return yield* invalid("The first version needs a timeline.");
    const chosen = draft.style === undefined ? undefined : yield* videoStyles.read(draft.style);
    const look =
      draft.look ?? chosen?.look ?? base?.look ?? (yield* runtimeSource("looks", "default.tsx"));
    const design =
      draft.design ??
      chosen?.design ??
      base?.design ??
      (yield* runtimeSource("designs", "bold_creator.tsx"));
    const checkedDesign = checkDesign(design);
    if (!checkedDesign.ok) return yield* invalid(`design: ${checkedDesign.error}`);
    const compiledLook = compileLook(look);
    if (!compiledLook.ok) return yield* invalid(`look: ${compiledLook.error}`);
    const styleCoords =
      draft.styleCoords ??
      (chosen && chosen.id !== base?.meta.style ? chosen.styleCoords : undefined) ??
      base?.meta.styleCoords ??
      null;
    const style = draft.style ?? base?.meta.style ?? null;
    const compiled = compileTimeline(spec, yield* sourcesOf(place.root, spec), {
      style,
      pace: styleCoords?.pace,
    });
    if (!compiled.ok) return yield* invalid(`timeline:\n${compiled.issues.join("\n")}`);
    const { timeline, shots, warnings } = compiled;
    const told = draft.story ?? base?.meta.story ?? null;
    if (stage === "rough" && !told) return yield* invalid("A rough cut needs its story.");
    const broken = told ? storyIssues(stage, { spec, shots }) : [];
    if (broken.length > 0) return yield* invalid(`story:\n${broken.join("\n")}`);
    const story = told && { ...told, hookLine: hookLine(shots) };
    return {
      parentVersion,
      stage,
      story,
      spec,
      look,
      design,
      styleCoords,
      style,
      timeline,
      shots,
      warnings,
    };
  });

  const checkVersion: VideoStudio["Service"]["checkVersion"] = (place, draft) =>
    compileDraft(place, draft).pipe(
      Effect.map(({ timeline, shots, warnings }) => ({ timeline, shots, warnings })),
    );

  const people: VideoStudio["Service"]["people"] = Effect.fn("VideoStudio.people")(function* (
    root,
    { timeline, sources },
  ) {
    const clips = yield* Effect.forEach(
      PersonCutout.cutoutRanges(timeline),
      Effect.fnUntraced(function* (range) {
        const source = sources.get(range.mediaKey);
        if (!source) return [];
        const key = jobKey(root, `${range.mediaKey}\n${range.startMs}-${range.endMs}`);
        const fiber = yield* joinOrStart(cutting, key, personCutout.cut(source, range));
        const clip = yield* Fiber.join(fiber);
        return range.segmentIds.map((id) => [id, clip] as const);
      }),
      { concurrency: "unbounded" },
    );
    return new Map(clips.flat());
  });

  const storeCode = Effect.fnUntraced(function* (root: string, source: string) {
    const sha = yield* digest.digestHex(Digest.sha256, new TextEncoder().encode(source));
    yield* fileSystem.makeDirectory(studio(root, "code"), { recursive: true });
    yield* fileSystem.writeFileString(studio(root, "code", `${sha}.tsx`), source);
    return sha;
  });

  const readMark = (place: VideoPlace, id: string) =>
    readStored(videoDirectory(place, "marks", `${path.basename(id)}.json`), markFile.decode);

  const writeVersion: VideoStudio["Service"]["writeVersion"] = Effect.fn(
    "VideoStudio.writeVersion",
  )(
    function* (place, draft) {
      const { root } = place;
      const { spec, look, design, timeline, shots, warnings, ...kept } = yield* compileDraft(
        place,
        draft,
      );
      const marks = yield* Effect.forEach(draft.markIds ?? [], (id) => readMark(place, id));
      const cutOut = yield* people(root, { timeline, sources: yield* sourcesOf(root, spec) }).pipe(
        Effect.timeoutOption(CUTOUT_ANSWER_WITHIN),
      );
      if (Option.isNone(cutOut)) {
        return yield* invalid(
          "Nothing is saved yet: the people are still being cut out of the footage. Send the same version again; it continues where it was.",
        );
      }
      yield* ensureLayout(root);
      const metas = yield* readMetas(place);
      const prunedRoughs =
        kept.stage === "final"
          ? metas.filter((meta) => meta.stage === "rough").map((meta) => meta.version)
          : [];
      const prunedSet = new Set(prunedRoughs);
      const surviving = metas.filter((meta) => !prunedSet.has(meta.version));
      const replaceTarget =
        kept.stage === "final" ? findSameRunFinal(surviving, draft.runId) : undefined;
      const targetVersion = replaceTarget?.version ?? (surviving.at(-1)?.version ?? 0) + 1;
      const existingTarget =
        replaceTarget === undefined ? undefined : yield* readVersion(place, replaceTarget.version);
      const resolvedMarks =
        existingTarget === undefined ? marks : mergeMarks(existingTarget.marks, marks);
      const resolvedParent =
        replaceTarget !== undefined
          ? replaceTarget.parentVersion
          : kept.parentVersion !== null && prunedSet.has(kept.parentVersion)
            ? null
            : kept.parentVersion;
      const meta: VideoVersionMeta = {
        version: targetVersion,
        parentVersion: resolvedParent,
        stage: kept.stage,
        story: kept.story,
        lookSha: yield* storeCode(root, look),
        designSha: yield* storeCode(root, design),
        styleCoords: kept.styleCoords,
        style: kept.style,
        runId: draft.runId ?? null,
        createdAt: DateTime.formatIso(yield* DateTime.now),
        summary: draft.summary,
      };
      const versionsDir = videoDirectory(place, "versions");
      yield* fileSystem.makeDirectory(versionsDir, { recursive: true });
      const partial = yield* fileSystem.makeTempDirectory({
        directory: versionsDir,
        prefix: "part-",
      });
      const files = {
        "meta.json": yield* metaFile.encode(meta).pipe(Effect.orDie),
        "spec.json": yield* specFile.encode(spec).pipe(Effect.orDie),
        "timeline.json": yield* timelineFile.encode(timeline).pipe(Effect.orDie),
        "marks.json": yield* marksFile.encode(resolvedMarks).pipe(Effect.orDie),
      };
      const toRemove = [
        ...new Set([
          ...prunedRoughs,
          ...(replaceTarget === undefined ? [] : [replaceTarget.version]),
        ]),
      ];
      yield* Effect.forEach(toRemove, (oldVersion) =>
        cancelExport(place, oldVersion).pipe(
          Effect.andThen(Effect.sync(() => exportStates.delete(exportKey(place, oldVersion)))),
        ),
      );
      const backupRoot =
        toRemove.length === 0
          ? undefined
          : yield* fileSystem.makeTempDirectory({
              directory: versionsDir,
              prefix: "old-",
            });
      const backups: Array<{ readonly from: string; readonly backup: string }> = [];
      yield* Effect.forEach(Object.entries(files), ([name, text]) =>
        fileSystem.writeFileString(path.join(partial, name), text),
      ).pipe(
        Effect.andThen(
          Effect.forEach(toRemove, (oldVersion) =>
            Effect.gen(function* () {
              if (backupRoot === undefined) return;
              const from = versionDirectory(place, oldVersion);
              if (!(yield* exists(from))) return;
              const backup = path.join(backupRoot, `v${oldVersion}`);
              yield* fileSystem.rename(from, backup);
              backups.push({ from, backup });
            }),
          ),
        ),
        Effect.andThen(fileSystem.rename(partial, versionDirectory(place, meta.version))),
        Effect.onError(() =>
          Effect.gen(function* () {
            yield* fileSystem.remove(partial, { recursive: true, force: true }).pipe(Effect.ignore);
            for (const { from, backup } of backups.toReversed()) {
              yield* fileSystem.rename(backup, from).pipe(Effect.ignore);
            }
            if (backupRoot !== undefined) {
              yield* fileSystem
                .remove(backupRoot, { recursive: true, force: true })
                .pipe(Effect.ignore);
            }
          }),
        ),
      );
      if (backupRoot !== undefined) {
        yield* fileSystem.remove(backupRoot, { recursive: true, force: true }).pipe(Effect.ignore);
      }
      yield* changed(root);
      return { meta, timeline, shots, warnings };
    },
    Effect.catchTags({ PlatformError: unwritable }),
    oneWrite.withPermits(1),
  );

  const rendered = (root: string, stored: StoredVersion) =>
    people(root, stored).pipe(
      Effect.map((cutOut): VideoRenderer.RenderedVersion => ({
        timeline: stored.timeline,
        look: stored.look,
        design: stored.design,
        media: stored.sources,
        people: cutOut,
      })),
    );

  const renderQc: VideoStudio["Service"]["renderQc"] = Effect.fn("VideoStudio.renderQc")(
    function* (place, version) {
      const stored = yield* readVersion(place, version);
      const directory = path.join(versionDirectory(place, version), "qc");
      yield* fileSystem.makeDirectory(directory, { recursive: true });
      const stills = qcTimes(stored.timeline).map((timeMs) => ({
        timeMs,
        target: path.join(directory, `${timeMs}ms.png`),
      }));
      yield* renderer.renderStills(yield* rendered(place.root, stored), stills);
      return stills.map(({ target }) => target);
    },
    Effect.catchTags({ PlatformError: unwritable }),
  );

  const addMark: VideoStudio["Service"]["addMark"] = Effect.fn("VideoStudio.addMark")(
    function* (place, input) {
      const stored = yield* readVersion(place, input.version);
      const mark = { ...input, spokenWord: outputWordAt(stored.timeline.words, input.timeMs) };
      yield* fileSystem.makeDirectory(videoDirectory(place, "marks"), { recursive: true });
      const snapshot = videoDirectory(place, "marks", `${mark.id}.png`);
      yield* fileSystem.writeFileString(
        videoDirectory(place, "marks", `${mark.id}.json`),
        yield* markFile.encode(mark).pipe(Effect.orDie),
      );
      yield* renderer.renderStills(yield* rendered(place.root, stored), [
        { timeMs: mark.timeMs, target: snapshot, mark },
      ]);
      return { mark, snapshot };
    },
    Effect.catchTags({ PlatformError: unwritable }),
  );

  const exportTarget = Effect.fnUntraced(function* (
    place: VideoPlace,
    version: number,
    title: string,
  ) {
    const existing = yield* exportedFile(place, version);
    if (existing !== undefined) return existing;
    const name = `${fileTitle(title)} v${version}.mp4`;
    const target = yield* unusedFile(path.join(place.root, "exports"), name).pipe(provideFiles);
    return path.join("exports", path.basename(target));
  });

  const exportVersion: VideoStudio["Service"]["exportVersion"] = Effect.fn(
    "VideoStudio.exportVersion",
  )(function* (place, version, title) {
    const key = exportKey(place, version);
    const report = (state: VideoExport | undefined) => {
      if (state) exportStates.set(key, state);
      else exportStates.delete(key);
      PubSub.publishUnsafe(changes, place.root);
    };
    const stored = yield* readVersion(place, version);
    const work = Effect.gen(function* () {
      report({ version, status: "running", progress: 0 });
      yield* ensureLayout(place.root);
      const file = yield* exportTarget(place, version, title);
      let shown = 0;
      yield* renderer.renderVideo(
        yield* rendered(place.root, stored),
        path.join(place.root, file),
        (progress) => {
          if (progress - shown < PROGRESS_STEP) return;
          shown = progress;
          report({ version, status: "running", progress });
        },
      );
      yield* fileSystem.writeFileString(exportRecord(place, version), file);
      return file;
    }).pipe(
      Effect.catchTags({ PlatformError: unwritable }),
      Effect.onExit((exit) =>
        Effect.sync(() =>
          report(
            Exit.isSuccess(exit) || Cause.hasInterruptsOnly(exit.cause)
              ? undefined
              : {
                  version,
                  status: "failed",
                  reason: failureMessage(exit.cause, "The export stopped unexpectedly."),
                },
          ),
        ),
      ),
    );
    const fiber = yield* joinOrStart(exporting, key, work);
    return yield* Fiber.join(fiber);
  });

  const cancelExport: VideoStudio["Service"]["cancelExport"] = (place, version) =>
    FiberMap.remove(exporting, exportKey(place, version));

  const guide = Effect.all([
    Effect.flatMap(bundledVideoDirectory, (bundled) =>
      runtimeSource(...(bundled ? [] : ["..", ".."]), "skills", "video-editor", "SKILL.md"),
    ),
    runtimeSource("src", "kit", "REFERENCE.md"),
    runtimeSource("src", "kit", "DESIGN_REFERENCE.md"),
  ]).pipe(
    Effect.map((parts) => parts.join("\n\n---\n\n")),
    Effect.withSpan("VideoStudio.guide"),
  );

  const sfxFile: VideoStudio["Service"]["sfxFile"] = (sound) =>
    Effect.map(renderer.runtime, (directory) => path.join(directory, "sfx", sfxFileName(sound)));

  return VideoStudio.of({
    project,
    subscribe,
    ensureLayout,
    mediaAdded: changed,
    adopt,
    importLocal,
    moveMedia,
    ingest,
    media,
    extractFrames,
    readVersion,
    checkVersion,
    writeVersion,
    people,
    renderQc,
    addMark,
    exportVersion,
    cancelExport,
    guide,
    sfxFile,
  });
});

export const layer = Layer.effect(VideoStudio, make);

const footageFolder = (mimeType: string): VideoMediaFolder | null => {
  if (mimeType.startsWith("video/")) return "main";
  return mimeType.startsWith("audio/") ? "extras" : null;
};

const findSameRunFinal = (
  metas: ReadonlyArray<VideoVersionMeta>,
  runId: string | undefined,
): VideoVersionMeta | undefined =>
  runId === undefined
    ? undefined
    : metas.findLast((meta) => meta.stage === "final" && meta.runId === runId);

const mergeMarks = (
  existing: ReadonlyArray<VideoMark>,
  incoming: ReadonlyArray<VideoMark>,
): ReadonlyArray<VideoMark> => {
  if (incoming.length === 0) return existing;
  const byId = new Map(existing.map((entry) => [entry.id, entry] as const));
  for (const entry of incoming) byId.set(entry.id, entry);
  return [...byId.values()];
};

export function qcTimes({
  durationMs,
  slots,
  cutaways,
  words = [],
}: Pick<CompositionTimeline, "durationMs" | "slots" | "cutaways"> &
  Partial<Pick<CompositionTimeline, "words">>): ReadonlyArray<number> {
  const shown = [...slots, ...cutaways].map(({ startMs, endMs }) => (startMs + endMs) / 2);
  const steps = slots.flatMap(({ content, endMs }) => {
    const changes =
      content.kind === "scene" ? content.steps : content.kind === "points" ? content.items : [];
    return changes.map(({ startMs }, index) =>
      Math.min(
        startMs + QC_STEP_SETTLED_MS,
        (changes[index + 1]?.startMs ?? endMs) - 1_000 / VIDEO_FPS,
      ),
    );
  });
  const anchors = new Set([0, Math.round(durationMs * 0.5), Math.round(durationMs * 0.95)]);
  const captions = words.filter(({ startMs, endMs }) => {
    const at = (startMs + endMs) / 2;
    return !slots.some((slot) => slot.startMs <= at && at < slot.endMs);
  });
  for (const word of [captions[0], captions.at(-1)]) {
    if (word) anchors.add(Math.round((word.startMs + word.endMs) / 2));
  }
  const overlays = [...new Set([...shown, ...steps].map(Math.round))]
    .filter((time) => !anchors.has(time))
    .toSorted((a, b) => a - b);
  const room = QC_MAX_FRAMES - anchors.size;
  const samples =
    overlays.length <= room
      ? overlays
      : Array.from(
          { length: room },
          (_, index) => overlays[Math.round((index * (overlays.length - 1)) / (room - 1))]!,
        );
  return [...anchors, ...samples].toSorted((a, b) => a - b);
}

const fileTitle = (title: string) =>
  title
    .replaceAll(/[\p{Cc}<>:"/\\|?*]/gu, "")
    .replaceAll(/\s+/gu, " ")
    .replace(/^[.\s]+/u, "")
    .slice(0, 80)
    .trim() || "Video";

const invalid = (message: string) => new VideoError({ code: "invalid", message });

function unwritable(cause: PlatformError.PlatformError) {
  return Effect.fail(
    new VideoError({
      code: "failed",
      message: "The project folder could not be read or written.",
      cause,
    }),
  );
}

function failureMessage(cause: Cause.Cause<VideoError>, fallback: string): string {
  return Option.match(Cause.findErrorOption(cause), {
    onNone: () => fallback,
    onSome: (error) => error.message,
  });
}
