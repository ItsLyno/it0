import {
  CompositionTimeline,
  StyleCoords,
  VIDEO_MEDIA_FOLDERS,
  VideoError,
  VideoMark,
  VideoTimelineSpec,
  VideoVersionMeta,
  type VideoExport,
  type VideoProject,
  type VideoVersion,
} from "@t3tools/contracts/video";
import { checkDesign, compileLook } from "@t3tools/video-runtime/loader";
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

import { compileTimeline, outputWordAt } from "./timeline.ts";
import * as VideoMedia from "./VideoMedia.ts";
import * as VideoRenderer from "./VideoRenderer.ts";

export const VIDEO_DESIGNS = ["bold_creator", "editorial", "minimal_tech"] as const;
export type VideoDesignPreset = (typeof VIDEO_DESIGNS)[number];

const PROGRESS_STEP = 0.02;
const FRAME_MAX_SIDE = 960;
const IGNORED = {
  ".studio": "cache/\nframes/\n",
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

export type VideoVersionDraft = {
  readonly spec?: VideoTimelineSpec | undefined;
  readonly look?: string | undefined;
  readonly design?: string | undefined;
  readonly designPreset?: VideoDesignPreset | undefined;
  readonly baseVersion?: number | undefined;
  readonly styleCoords?: StyleCoords | undefined;
  readonly markIds?: ReadonlyArray<string> | undefined;
  readonly summary: string;
};

export type StoredVersion = VideoVersion & {
  readonly sources: ReadonlyMap<string, VideoMedia.IngestedMedia>;
};

export class VideoStudio extends Context.Service<
  VideoStudio,
  {
    readonly isVideoProject: (root: string) => Effect.Effect<boolean>;
    readonly project: (root: string) => Effect.Effect<VideoProject, VideoError>;
    readonly subscribe: (root: string) => Stream.Stream<VideoProject, VideoError>;
    /** Creates the media folders; an existing project is left as it is. */
    readonly setup: (root: string) => Effect.Effect<void, VideoError>;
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
      root: string,
      version: number,
    ) => Effect.Effect<StoredVersion, VideoError>;
    /** Compiles a draft against its base version without saving it. */
    readonly checkVersion: (
      root: string,
      draft: VideoVersionDraft,
    ) => Effect.Effect<CompositionTimeline, VideoError>;
    /** Saves the draft as the next version; existing versions never change. */
    readonly writeVersion: (
      root: string,
      draft: VideoVersionDraft,
    ) => Effect.Effect<
      { readonly meta: VideoVersionMeta; readonly timeline: CompositionTimeline },
      VideoError
    >;
    readonly renderQc: (
      root: string,
      version: number,
    ) => Effect.Effect<ReadonlyArray<string>, VideoError>;
    /** Stores the mark with a picture of its frame and the word spoken there. */
    readonly addMark: (
      root: string,
      mark: VideoMark,
    ) => Effect.Effect<{ readonly mark: VideoMark; readonly snapshot: string }, VideoError>;
    /** Starts the export, or joins the one already running for this version. */
    readonly exportVersion: (root: string, version: number) => Effect.Effect<string, VideoError>;
    readonly cancelExport: (root: string, version: number) => Effect.Effect<void>;
    readonly guide: Effect.Effect<string, VideoError>;
  }
>()("t3/video/VideoStudio") {}

const make = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const digest = yield* Digest.Digest;
  const videoMedia = yield* VideoMedia.VideoMedia;
  const renderer = yield* VideoRenderer.VideoRenderer;
  const oneWrite = yield* Semaphore.make(1);
  const changes = yield* PubSub.unbounded<string>();
  const ingests = yield* FiberMap.make<string, VideoMedia.IngestedMedia, VideoError>();
  const exporting = yield* FiberMap.make<string, string, VideoError>();
  const exportStates = new Map<string, VideoExport>();

  const changed = (root: string) => PubSub.publish(changes, root).pipe(Effect.asVoid);
  const studio = (root: string, ...parts: ReadonlyArray<string>) =>
    path.join(root, ".studio", ...parts);
  const versionDirectory = (root: string, version: number) =>
    studio(root, "versions", `v${version}`);
  const exportFile = (root: string, version: number) =>
    path.join(root, "exports", `v${version}.mp4`);
  const jobKey = (root: string, name: string | number) => `${root}\n${name}`;
  const exists = (file: string) => fileSystem.exists(file).pipe(Effect.orElseSucceed(() => false));

  const isVideoProject: VideoStudio["Service"]["isVideoProject"] = (root) =>
    Effect.zipWith(
      exists(path.join(root, "media", "main")),
      exists(studio(root, "versions")),
      (hasMedia, hasVersions) => hasMedia || hasVersions,
    );

  const ensureLayout = Effect.fn("VideoStudio.ensureLayout")(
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

  const setup: VideoStudio["Service"]["setup"] = (root) =>
    ensureLayout(root).pipe(Effect.andThen(changed(root)));

  const versionNumbers = Effect.fnUntraced(function* (root: string) {
    const names = yield* fileSystem
      .readDirectory(studio(root, "versions"))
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

  const readMeta = (root: string, version: number) =>
    readStored(path.join(versionDirectory(root, version), "meta.json"), metaFile.decode);
  const readCode = (root: string, sha: string) =>
    readStored(studio(root, "code", `${sha}.tsx`), Effect.succeed);

  const exportsOf = Effect.fnUntraced(function* (root: string, versions: ReadonlyArray<number>) {
    const states = yield* Effect.forEach(versions, (version) => {
      const state = exportStates.get(jobKey(root, version));
      if (state) return Effect.succeed([state]);
      const file = exportFile(root, version);
      return exists(file).pipe(
        Effect.map((done) => (done ? [{ version, status: "done" as const, path: file }] : [])),
      );
    });
    return states.flat();
  });

  const project: VideoStudio["Service"]["project"] = Effect.fn("VideoStudio.project")(
    function* (root) {
      const numbers = yield* versionNumbers(root);
      const [enabled, versions, media, exports] = yield* Effect.all([
        isVideoProject(root),
        Effect.forEach(numbers, (version) => readMeta(root, version)),
        videoMedia.list(root),
        exportsOf(root, numbers),
      ]);
      return { isVideoProject: enabled, versions, media, exports };
    },
  );

  const mediaChanges = (root: string) =>
    fileSystem.watch(path.join(root, "media"), { recursive: true }).pipe(
      Stream.debounce("500 millis"),
      Stream.map(() => root),
      Stream.catch(() => Stream.empty),
    );

  const subscribe: VideoStudio["Service"]["subscribe"] = (root) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const subscription = yield* PubSub.subscribe(changes);
        const updates = Stream.fromSubscription(subscription).pipe(
          Stream.filter((changedRoot) => changedRoot === root),
        );
        return Stream.concat(
          Stream.fromEffect(project(root)),
          Stream.merge(updates, mediaChanges(root)).pipe(Stream.mapEffect(() => project(root))),
        );
      }),
    );

  const ingest: VideoStudio["Service"]["ingest"] = Effect.fn("VideoStudio.ingest")(
    function* (root, mediaKey) {
      const fiber = yield* FiberMap.run(
        ingests,
        jobKey(root, mediaKey),
        ensureLayout(root).pipe(
          Effect.andThen(videoMedia.ingest(root, mediaKey)),
          Effect.tap(() => changed(root)),
        ),
        { onlyIfMissing: true },
      );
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
    const keys = new Set(
      [...spec.segments, ...(spec.cutaways ?? [])].map(({ mediaKey }) => mediaKey),
    );
    const found = yield* Effect.forEach(keys, (key) => videoMedia.find(root, key));
    return new Map(
      found.flatMap((entry) =>
        Option.isSome(entry) ? [[entry.value.mediaKey, entry.value] as const] : [],
      ),
    );
  });

  const readVersion: VideoStudio["Service"]["readVersion"] = Effect.fn("VideoStudio.readVersion")(
    function* (root, version) {
      const directory = versionDirectory(root, version);
      if (!(yield* exists(directory))) {
        return yield* new VideoError({
          code: "not_found",
          message: `There is no version v${version}.`,
        });
      }
      const meta = yield* readMeta(root, version);
      const [spec, timeline, marks, look, design] = yield* Effect.all([
        readStored(path.join(directory, "spec.json"), specFile.decode),
        readStored(path.join(directory, "timeline.json"), timelineFile.decode),
        readStored(path.join(directory, "marks.json"), marksFile.decode),
        readCode(root, meta.lookSha),
        readCode(root, meta.designSha),
      ]);
      const sources = yield* sourcesOf(root, spec);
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
    root: string,
    draft: VideoVersionDraft,
  ) {
    const parentVersion = draft.baseVersion ?? (yield* versionNumbers(root)).at(-1) ?? null;
    const base = parentVersion === null ? undefined : yield* readVersion(root, parentVersion);
    const spec = draft.spec ?? base?.spec;
    if (!spec) return yield* invalid("The first version needs a timeline.");
    const look = draft.look ?? base?.look ?? (yield* runtimeSource("looks", "default.tsx"));
    const design =
      draft.design ??
      (draft.designPreset === undefined ? base?.design : undefined) ??
      (yield* runtimeSource("designs", `${draft.designPreset ?? "bold_creator"}.tsx`));
    const checkedDesign = checkDesign(design);
    if (!checkedDesign.ok) return yield* invalid(`design: ${checkedDesign.error}`);
    const compiledLook = compileLook(look);
    if (!compiledLook.ok) return yield* invalid(`look: ${compiledLook.error}`);
    const compiled = compileTimeline(spec, yield* sourcesOf(root, spec));
    if (!compiled.ok) return yield* invalid(`timeline:\n${compiled.issues.join("\n")}`);
    const styleCoords = draft.styleCoords ?? base?.meta.styleCoords ?? null;
    return { parentVersion, spec, look, design, styleCoords, timeline: compiled.timeline };
  });

  const checkVersion: VideoStudio["Service"]["checkVersion"] = (root, draft) =>
    compileDraft(root, draft).pipe(Effect.map(({ timeline }) => timeline));

  const storeCode = Effect.fnUntraced(function* (root: string, source: string) {
    const sha = yield* digest.digestHex(Digest.sha256, new TextEncoder().encode(source));
    yield* fileSystem.makeDirectory(studio(root, "code"), { recursive: true });
    yield* fileSystem.writeFileString(studio(root, "code", `${sha}.tsx`), source);
    return sha;
  });

  const readMark = (root: string, id: string) =>
    readStored(studio(root, "marks", `${path.basename(id)}.json`), markFile.decode);

  const writeVersion: VideoStudio["Service"]["writeVersion"] = Effect.fn(
    "VideoStudio.writeVersion",
  )(
    function* (root, draft) {
      const { parentVersion, spec, look, design, styleCoords, timeline } = yield* compileDraft(
        root,
        draft,
      );
      const marks = yield* Effect.forEach(draft.markIds ?? [], (id) => readMark(root, id));
      yield* ensureLayout(root);
      const meta: VideoVersionMeta = {
        version: ((yield* versionNumbers(root)).at(-1) ?? 0) + 1,
        parentVersion,
        lookSha: yield* storeCode(root, look),
        designSha: yield* storeCode(root, design),
        styleCoords,
        createdAt: DateTime.formatIso(yield* DateTime.now),
        summary: draft.summary,
      };
      yield* fileSystem.makeDirectory(studio(root, "versions"), { recursive: true });
      const partial = yield* fileSystem.makeTempDirectory({
        directory: studio(root, "versions"),
        prefix: "part-",
      });
      const files = {
        "meta.json": yield* metaFile.encode(meta).pipe(Effect.orDie),
        "spec.json": yield* specFile.encode(spec).pipe(Effect.orDie),
        "timeline.json": yield* timelineFile.encode(timeline).pipe(Effect.orDie),
        "marks.json": yield* marksFile.encode(marks).pipe(Effect.orDie),
      };
      yield* Effect.forEach(Object.entries(files), ([name, text]) =>
        fileSystem.writeFileString(path.join(partial, name), text),
      ).pipe(
        Effect.andThen(fileSystem.rename(partial, versionDirectory(root, meta.version))),
        Effect.onError(() =>
          fileSystem.remove(partial, { recursive: true, force: true }).pipe(Effect.ignore),
        ),
      );
      yield* changed(root);
      return { meta, timeline };
    },
    Effect.catchTags({ PlatformError: unwritable }),
    oneWrite.withPermits(1),
  );

  const rendered = ({ sources, ...version }: StoredVersion): VideoRenderer.RenderedVersion => ({
    ...version,
    media: sources,
  });

  const renderQc: VideoStudio["Service"]["renderQc"] = Effect.fn("VideoStudio.renderQc")(
    function* (root, version) {
      const stored = yield* readVersion(root, version);
      const { durationMs } = stored.timeline;
      const times = [500, 3_000, durationMs * 0.5, durationMs * 0.95]
        .map((timeMs) => Math.round(Math.min(timeMs, durationMs * 0.95)))
        .toSorted((a, b) => a - b);
      const directory = path.join(versionDirectory(root, version), "qc");
      yield* fileSystem.makeDirectory(directory, { recursive: true });
      const stills = [...new Set(times)].map((timeMs) => ({
        timeMs,
        target: path.join(directory, `${timeMs}ms.png`),
      }));
      yield* renderer.renderStills(rendered(stored), stills);
      return stills.map(({ target }) => target);
    },
    Effect.catchTags({ PlatformError: unwritable }),
  );

  const addMark: VideoStudio["Service"]["addMark"] = Effect.fn("VideoStudio.addMark")(
    function* (root, input) {
      const stored = yield* readVersion(root, input.version);
      const mark = { ...input, spokenWord: outputWordAt(stored.timeline.words, input.timeMs) };
      yield* fileSystem.makeDirectory(studio(root, "marks"), { recursive: true });
      const snapshot = studio(root, "marks", `${mark.id}.png`);
      yield* fileSystem.writeFileString(
        studio(root, "marks", `${mark.id}.json`),
        yield* markFile.encode(mark).pipe(Effect.orDie),
      );
      yield* renderer.renderStills(rendered(stored), [
        { timeMs: mark.timeMs, target: snapshot, mark },
      ]);
      return { mark, snapshot };
    },
    Effect.catchTags({ PlatformError: unwritable }),
  );

  const exportVersion: VideoStudio["Service"]["exportVersion"] = Effect.fn(
    "VideoStudio.exportVersion",
  )(function* (root, version) {
    const key = jobKey(root, version);
    const file = exportFile(root, version);
    const report = (state: VideoExport | undefined) => {
      if (state) exportStates.set(key, state);
      else exportStates.delete(key);
      PubSub.publishUnsafe(changes, root);
    };
    const stored = yield* readVersion(root, version);
    const work = Effect.gen(function* () {
      report({ version, status: "running", progress: 0 });
      yield* ensureLayout(root);
      let shown = 0;
      yield* renderer.renderVideo(rendered(stored), file, (progress) => {
        if (progress - shown < PROGRESS_STEP) return;
        shown = progress;
        report({ version, status: "running", progress });
      });
      return file;
    }).pipe(
      Effect.onExit((exit) =>
        Effect.sync(() =>
          report(
            Exit.isSuccess(exit) || Cause.hasInterruptsOnly(exit.cause)
              ? undefined
              : { version, status: "failed", reason: failureMessage(exit.cause) },
          ),
        ),
      ),
    );
    const fiber = yield* FiberMap.run(exporting, key, work, { onlyIfMissing: true });
    return yield* Fiber.join(fiber);
  });

  const cancelExport: VideoStudio["Service"]["cancelExport"] = (root, version) =>
    FiberMap.remove(exporting, jobKey(root, version));

  const guide = Effect.all([
    runtimeSource("..", "..", "skills", "video-editor", "SKILL.md"),
    runtimeSource("src", "kit", "REFERENCE.md"),
    runtimeSource("src", "kit", "DESIGN_REFERENCE.md"),
  ]).pipe(
    Effect.map((parts) => parts.join("\n\n---\n\n")),
    Effect.withSpan("VideoStudio.guide"),
  );

  return VideoStudio.of({
    isVideoProject,
    project,
    subscribe,
    setup,
    ingest,
    media,
    extractFrames,
    readVersion,
    checkVersion,
    writeVersion,
    renderQc,
    addMark,
    exportVersion,
    cancelExport,
    guide,
  });
});

export const layer = Layer.effect(VideoStudio, make);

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

function failureMessage(cause: Cause.Cause<VideoError>): string {
  return Option.match(Cause.findErrorOption(cause), {
    onNone: () => "The export stopped unexpectedly.",
    onSome: (error) => error.message,
  });
}
