import {
  VIDEO_FPS,
  VideoError,
  type CompositionTimeline,
  type VideoMark,
} from "@t3tools/contracts/video";
import * as HostProcess from "@t3tools/shared/HostProcess";
import {
  cutawayClipKey,
  personClipKey,
  segmentClipKey,
  sfxClipKey,
  sfxFileName,
  type MediaFile,
} from "@t3tools/video-runtime/media";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";

import * as ProcessRunner from "../processRunner.ts";
import * as ServerConfig from "../config.ts";
import * as Ffmpeg from "./Ffmpeg.ts";
import type { PeopleClips } from "./PersonCutout.ts";
import { bundledVideoDirectory, bundledVideoTool, runtimeDirectory } from "./runtimeDirectory.ts";
import * as VideoMedia from "./VideoMedia.ts";

type LocalMedia = Record<string, Omit<MediaFile, "url"> & { readonly path: string }>;

export type RenderedVersion = {
  readonly timeline: CompositionTimeline;
  readonly look: string;
  readonly design: string;
  readonly media: ReadonlyMap<string, VideoMedia.IngestedMedia>;
  readonly people: PeopleClips;
};

export type StillRequest = {
  readonly timeMs: number;
  readonly target: string;
  readonly mark?: VideoMark;
};

const SidecarEvent = Schema.fromJsonString(
  Schema.Union([
    Schema.Struct({ progress: Schema.Number }),
    Schema.Struct({ error: Schema.String }),
    Schema.Struct({ done: Schema.Literal(true) }),
  ]),
);
const encodeJob = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));
const decodeEvent = Schema.decodeUnknownOption(SidecarEvent);

export class VideoRenderer extends Context.Service<
  VideoRenderer,
  {
    /** The runtime package's folder, with its preview page and render site built. */
    readonly runtime: Effect.Effect<string, VideoError>;
    readonly renderStills: (
      version: RenderedVersion,
      stills: ReadonlyArray<StillRequest>,
    ) => Effect.Effect<void, VideoError>;
    readonly renderVideo: (
      version: RenderedVersion,
      target: string,
      onProgress: (progress: number) => void,
    ) => Effect.Effect<void, VideoError>;
    /** Draws the style in a folder on the demo clip, into the same folder. */
    readonly drawStyle: (
      folder: string,
      what: "frames" | "clip",
    ) => Effect.Effect<void, VideoError>;
  }
>()("t3/video/VideoRenderer") {}

const make = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const runner = yield* ProcessRunner.ProcessRunner;
  const node = yield* HostProcess.ExecutablePath;
  const ffmpeg = yield* Ffmpeg.Ffmpeg;
  const videoMedia = yield* VideoMedia.VideoMedia;
  const oneBuild = yield* Semaphore.make(1);
  const oneRender = yield* Semaphore.make(1);
  const directory = yield* runtimeDirectory;
  const bundled = yield* bundledVideoDirectory;
  const ffmpegPath = yield* bundledVideoTool("ffmpeg");
  const { stateDir } = yield* ServerConfig.ServerConfig;

  const runScript = Effect.fn("VideoRenderer.runScript")(function* (
    script: string,
    args: ReadonlyArray<string>,
    onProgress?: (progress: number) => void,
  ) {
    let failure: string | undefined;
    let pending = "";
    const decoder = new TextDecoder();
    const result = yield* runner
      .run({
        command: node,
        args: [script, ...args],
        env: {
          ELECTRON_RUN_AS_NODE: "1",
          T3CODE_DESKTOP_VIDEO_RUNTIME: bundled,
          T3CODE_VIDEO_FFMPEG: ffmpegPath,
          T3CODE_VIDEO_ENGINE_CACHE: bundled ? path.join(stateDir, "video-engine") : undefined,
        },
        timeout: "2 hours",
        outputMode: "truncate",
        onStdoutChunk: (chunk) => {
          const lines = (pending + decoder.decode(chunk, { stream: true })).split("\n");
          pending = lines.pop() ?? "";
          for (const line of lines) {
            const event = decodeEvent(line);
            if (event._tag === "None") continue;
            if ("progress" in event.value) onProgress?.(event.value.progress);
            if ("error" in event.value) failure = event.value.error;
          }
        },
      })
      .pipe(
        Effect.mapError(
          (cause) =>
            new VideoError({ code: "failed", message: "The video renderer did not run.", cause }),
        ),
      );
    if (result.code !== 0) {
      return yield* new VideoError({
        code: "failed",
        message: `The render failed: ${failure ?? "the renderer stopped."}`,
        cause: result.stderr.slice(-4_000),
      });
    }
  });

  const runtime = Effect.gen(function* () {
    if (directory === undefined) {
      return yield* new VideoError({
        code: "tool_missing",
        message: "Video rendering needs an it0base source checkout; this build has no renderer.",
      });
    }
    if (!bundled) {
      yield* oneBuild.withPermits(1)(runScript(path.join(directory, "scripts", "build.mjs"), []));
    }
    return directory;
  }).pipe(Effect.withSpan("VideoRenderer.runtime"));

  const withJob = Effect.fn("VideoRenderer.withJob")(
    function* (
      prepare: (directory: string) => Effect.Effect<Record<string, unknown>, VideoError>,
      onProgress?: (progress: number) => void,
    ) {
      const runtimeDirectory = yield* runtime;
      const directory = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-video-render-" });
      const job = yield* prepare(directory);
      const jobFile = path.join(directory, "job.json");
      const encoded = yield* encodeJob(job).pipe(Effect.orDie);
      yield* fileSystem.writeFileString(jobFile, encoded);
      yield* runScript(
        path.join(bundled ?? runtimeDirectory, "scripts", "render.mjs"),
        [jobFile],
        onProgress,
      );
    },
    Effect.scoped,
    Effect.catchTags({
      PlatformError: (cause) =>
        Effect.fail(
          new VideoError({
            code: "failed",
            message: "The render files could not be written.",
            cause,
          }),
        ),
    }),
  );

  const stillMedia = Effect.fn("VideoRenderer.stillMedia")(function* (
    version: RenderedVersion,
    timeMs: number,
    directory: string,
    prefix: string,
  ) {
    const media: LocalMedia = {};
    const shown = [
      ...version.timeline.segments.map((segment) => ({
        key: segmentClipKey(segment),
        mediaKey: segment.mediaKey,
        startMs: segment.atMs,
        endMs: segment.atMs + segment.sourceEndMs - segment.sourceStartMs,
        sourceStartMs: segment.sourceStartMs,
      })),
      ...version.timeline.cutaways.map((cutaway) => ({
        key: cutawayClipKey(cutaway),
        mediaKey: cutaway.mediaKey,
        startMs: cutaway.startMs,
        endMs: cutaway.endMs,
        sourceStartMs: cutaway.sourceStartMs,
      })),
    ].filter((item) => timeMs >= item.startMs - 34 && timeMs < item.endMs + 34);
    for (const [index, item] of shown.entries()) {
      const source = version.media.get(item.mediaKey);
      if (!source) continue;
      const file = path.join(directory, `${prefix}-${index}.jpg`);
      const insideMs = Math.min(Math.max(0, timeMs - item.startMs), item.endMs - item.startMs);
      yield* videoMedia.extractFrame({
        media: source,
        atMs: item.sourceStartMs + insideMs,
        target: file,
      });
      media[item.key] = { path: file, kind: "image" };
    }
    for (const segment of version.timeline.segments) {
      const person = version.people.get(segment.id);
      const lengthMs = segment.sourceEndMs - segment.sourceStartMs;
      const insideMs = timeMs - segment.atMs;
      if (!person || insideMs < -34 || insideMs >= lengthMs + 34) continue;
      const file = path.join(directory, `${prefix}-${segment.id}.png`);
      const atMs =
        segment.sourceStartMs + Math.min(Math.max(0, insideMs), lengthMs) - person.startsAtMs;
      yield* ffmpeg.run([
        "-ss",
        (atMs / 1_000).toFixed(3),
        "-c:v",
        "libvpx-vp9",
        "-i",
        person.path,
        "-frames:v",
        "1",
        file,
      ]);
      media[personClipKey(segment)] = { path: file, kind: "image" };
    }
    return media;
  });

  const renderStills: VideoRenderer["Service"]["renderStills"] = Effect.fn(
    "VideoRenderer.renderStills",
  )(function* (version, stills) {
    yield* withJob((directory) =>
      Effect.forEach(
        stills,
        (still, index) =>
          stillMedia(version, still.timeMs, directory, `still-${index}`).pipe(
            Effect.map((media) => ({
              frame: Math.round((still.timeMs * VIDEO_FPS) / 1_000),
              out: still.target,
              media,
              ...(still.mark ? { mark: still.mark } : {}),
            })),
          ),
        { concurrency: 4 },
      ).pipe(
        Effect.map((prepared) => ({
          source: version.look,
          design: version.design,
          timeline: version.timeline,
          stills: prepared,
        })),
      ),
    );
  });

  const clipMedia = Effect.fn("VideoRenderer.clipMedia")(function* (
    version: RenderedVersion,
    directory: string,
  ) {
    const { segments, cutaways } = version.timeline;
    const toFrame = (ms: number) => Math.round((ms * VIDEO_FPS) / 1_000);
    const clips = [
      ...segments.map((segment, index) => {
        const previous = segments[index - 1];
        const next = segments[index + 1];
        const fromFrame = toFrame(segment.atMs);
        const endFrame = Math.max(
          fromFrame + 1,
          toFrame(segment.atMs + segment.sourceEndMs - segment.sourceStartMs),
        );
        const durationMs = Math.round(((endFrame - fromFrame) * 1_000) / VIDEO_FPS);
        const fadeIn = !(
          previous !== undefined &&
          previous.mediaKey === segment.mediaKey &&
          previous.sourceEndMs === segment.sourceStartMs
        );
        const fadeOut = !(
          next !== undefined &&
          next.mediaKey === segment.mediaKey &&
          segment.sourceEndMs === next.sourceStartMs
        );
        return {
          key: segmentClipKey(segment),
          mediaKey: segment.mediaKey,
          startMs: segment.sourceStartMs,
          durationMs,
          zoom: segment.zoom,
          sound: true,
          soundMs:
            (segment.soundEndMs ?? segment.sourceStartMs + durationMs) - segment.sourceStartMs,
          fadeIn,
          fadeOut,
        };
      }),
      ...cutaways.map((cutaway) => ({
        key: cutawayClipKey(cutaway),
        mediaKey: cutaway.mediaKey,
        startMs: cutaway.sourceStartMs,
        durationMs: cutaway.endMs - cutaway.startMs,
        zoom: cutaway.zoom,
        sound: false,
        soundMs: 0,
        fadeIn: false,
        fadeOut: false,
      })),
    ];
    const prepared = yield* Effect.forEach(
      clips,
      Effect.fnUntraced(function* (clip, index) {
        const source = version.media.get(clip.mediaKey);
        if (!source) {
          return yield* new VideoError({
            code: "not_found",
            message: `${clip.mediaKey} is not ingested.`,
          });
        }
        if (source.probe.kind === "image") {
          return [clip.key, { path: source.file, kind: "image" as const }] as const;
        }
        const target = path.join(directory, `clip-${index}.mp4`);
        yield* videoMedia.cutClip({
          media: source,
          startMs: clip.startMs,
          durationMs: clip.durationMs,
          maxZoom: Math.max(clip.zoom.fromPermille, clip.zoom.toPermille) / 1_000,
          sound: clip.sound,
          soundMs: clip.soundMs,
          fadeIn: clip.fadeIn,
          fadeOut: clip.fadeOut,
          target,
        });
        return [
          clip.key,
          { path: target, kind: "video" as const, startsAtMs: clip.startMs },
        ] as const;
      }),
      { concurrency: 2 },
    );
    const people = segments.flatMap((segment) => {
      const person = version.people.get(segment.id);
      return person
        ? [[personClipKey(segment), { ...person, kind: "video" as const }] as const]
        : [];
    });
    const files: LocalMedia = Object.fromEntries([...prepared, ...people]);
    const music = version.timeline.music;
    if (music) {
      const source = version.media.get(music.mediaKey);
      if (!source)
        return yield* new VideoError({
          code: "not_found",
          message: `${music.mediaKey} is not ingested.`,
        });
      files[music.mediaKey] = { path: source.previewFile, kind: "audio" };
    }
    const sfxSounds = [...new Set(version.timeline.sfx?.map((cue) => cue.sound) ?? [])];
    if (sfxSounds.length > 0) {
      const runtimeDir = yield* runtime;
      for (const sound of sfxSounds) {
        files[sfxClipKey(sound)] = {
          path: path.join(runtimeDir, "sfx", sfxFileName(sound)),
          kind: "audio",
        };
      }
    }
    return files;
  });

  const renderVideo: VideoRenderer["Service"]["renderVideo"] = Effect.fn(
    "VideoRenderer.renderVideo",
  )(
    function* (version, target, onProgress) {
      const rendered = `${target}.render.mp4`;
      const mastered = `${target}.part.mp4`;
      yield* withJob(
        (directory) =>
          clipMedia(version, directory).pipe(
            Effect.map((media) => ({
              source: version.look,
              design: version.design,
              timeline: version.timeline,
              media,
              out: rendered,
            })),
          ),
        onProgress,
      ).pipe(
        Effect.andThen(
          ffmpeg.normalizeLoudness({
            source: rendered,
            target: mastered,
            filters: [],
            outputArgs: [...Ffmpeg.flags("-c:v copy -c:a aac -b:a 192k -movflags +faststart")],
          }),
        ),
        Effect.andThen(fileSystem.rename(mastered, target)),
        Effect.ensuring(
          Effect.forEach([rendered, mastered], (file) =>
            fileSystem.remove(file, { force: true }).pipe(Effect.ignore),
          ),
        ),
      );
    },
    Effect.catchTags({
      PlatformError: (cause) =>
        Effect.fail(
          new VideoError({ code: "failed", message: "The export could not be saved.", cause }),
        ),
    }),
    oneRender.withPermits(1),
  );

  const drawStyle: VideoRenderer["Service"]["drawStyle"] = Effect.fn("VideoRenderer.drawStyle")(
    function* (folder, what) {
      const directory = yield* runtime;
      yield* runScript(path.join(bundled ?? directory, "scripts", "styles.mjs"), [what, folder]);
    },
  );

  return VideoRenderer.of({ runtime, renderStills, renderVideo, drawStyle });
});

export const layer = Layer.effect(VideoRenderer, make);
