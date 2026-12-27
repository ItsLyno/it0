import {
  VIDEO_HEIGHT,
  VIDEO_MEDIA_FOLDERS,
  VIDEO_WIDTH,
  VideoError,
  VideoFilmstrip,
  VideoProbe,
  VideoTranscript,
  type VideoMediaFile,
} from "@t3tools/contracts/video";
// oxlint-disable-next-line effecttsgo/node-builtin-import -- Effect has no incremental digest.
import * as NodeCrypto from "node:crypto";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";

import * as Ffmpeg from "./Ffmpeg.ts";
import * as VideoTranscriber from "./VideoTranscriber.ts";

const MEDIA_EXTENSION = /\.(?:mp4|mov|m4v|mkv|webm|avi|mp3|wav|m4a|aac|flac|ogg|png|jpe?g|webp)$/iu;
const SPEECH_FOLDERS = new Set(["main", "copy-this"]);
const VOICE_CHAIN = [
  "highpass=f=80",
  "afftdn=nr=10",
  "acompressor=threshold=-20dB:ratio=3:attack=10:release=200",
];
const FILMSTRIP_COLUMNS = 20;
const FILMSTRIP_MAX_FRAMES = 300;
const FILMSTRIP_MIN_INTERVAL_MS = 500;
const FILMSTRIP_TILE = { width: 90, height: 160 };
const CLIP_FADE_SECONDS = 0.02;

const Manifest = Schema.Struct({ probe: VideoProbe, filmstrip: Schema.NullOr(VideoFilmstrip) });
const ManifestFile = Schema.fromJsonString(Manifest);
const TranscriptFile = Schema.fromJsonString(VideoTranscript);
const HashIndex = Schema.Record(
  Schema.String,
  Schema.Struct({ size: Schema.String, modified: Schema.Number, sha: Schema.String }),
);
const HashIndexFile = Schema.fromJsonString(HashIndex);

const encodeManifest = Schema.encodeEffect(ManifestFile);
const encodeTranscript = Schema.encodeEffect(TranscriptFile);
const encodeHashIndex = Schema.encodeEffect(HashIndexFile);

export type IngestedMedia = typeof Manifest.Type & {
  readonly mediaKey: string;
  readonly file: string;
  /** The file clients play: a 720p copy with the cleaned sound, or the image itself. */
  readonly previewFile: string;
  readonly filmstripFile: string;
  readonly audioFile: string;
  readonly transcript: VideoTranscript | null;
};

export type ListedMedia = Omit<VideoMediaFile, "status" | "problem"> & {
  /** Nothing is left to do for it, the transcript included. */
  readonly isPrepared: boolean;
};

const needsTranscript = ({ mediaKey, probe, transcript }: IngestedMedia) =>
  transcript === null && probe.hasAudio && SPEECH_FOLDERS.has(mediaKey.split("/")[1] ?? "");

const failed = (message: string) => (cause: unknown) =>
  new VideoError({ code: "failed", message, cause });

export class VideoMedia extends Context.Service<
  VideoMedia,
  {
    readonly list: (root: string) => Effect.Effect<ReadonlyArray<ListedMedia>, VideoError>;
    readonly find: (
      root: string,
      mediaKey: string,
    ) => Effect.Effect<Option.Option<IngestedMedia>, VideoError>;
    /** Repeating it for an unchanged file only reads the cache. */
    readonly ingest: (
      root: string,
      mediaKey: string,
      /** Runs once the file can be shown, before its speech is transcribed. */
      onPicture?: Effect.Effect<void>,
    ) => Effect.Effect<IngestedMedia, VideoError>;
    readonly extractFrame: (input: {
      readonly media: Pick<IngestedMedia, "file" | "probe">;
      readonly atMs: number;
      readonly target: string;
      readonly maxSide?: number;
    }) => Effect.Effect<void, VideoError>;
    readonly cutClip: (input: {
      readonly media: IngestedMedia;
      readonly startMs: number;
      readonly durationMs: number;
      readonly maxZoom: number;
      readonly sound: boolean;
      readonly target: string;
    }) => Effect.Effect<void, VideoError>;
  }
>()("t3/video/VideoMedia") {}

const make = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const ffmpeg = yield* Ffmpeg.Ffmpeg;
  const transcriber = yield* VideoTranscriber.VideoTranscriber;
  const oneAtATime = yield* Semaphore.make(1);

  const cacheRoot = (root: string) => path.join(root, ".studio", "cache");
  const indexFile = (root: string) => path.join(cacheRoot(root), "index.json");

  const readJson = <S extends Schema.ConstraintDecoder<unknown>>(file: string, schema: S) =>
    fileSystem
      .readFileString(file)
      .pipe(Effect.flatMap(Schema.decodeUnknownEffect(schema)), Effect.option);
  const readIndex = (root: string) =>
    readJson(indexFile(root), HashIndexFile).pipe(
      Effect.map(Option.getOrElse((): typeof HashIndex.Type => ({}))),
    );

  const stamp = Effect.fnUntraced(function* (root: string, mediaKey: string) {
    const info = yield* fileSystem
      .stat(path.join(root, mediaKey))
      .pipe(
        Effect.mapError(
          (cause) =>
            new VideoError({ code: "not_found", message: `${mediaKey} does not exist.`, cause }),
        ),
      );
    return {
      size: String(info.size),
      modified: Option.match(info.mtime, { onNone: () => 0, onSome: (time) => time.getTime() }),
    };
  });

  const load = Effect.fnUntraced(function* (root: string, mediaKey: string, sha: string) {
    const directory = path.join(cacheRoot(root), sha);
    const manifest = yield* readJson(path.join(directory, "probe.json"), ManifestFile);
    if (Option.isNone(manifest)) return Option.none<IngestedMedia>();
    const transcript = yield* readJson(path.join(directory, "transcript.json"), TranscriptFile);
    const file = path.join(root, mediaKey);
    return Option.some<IngestedMedia>({
      ...manifest.value,
      mediaKey,
      file,
      previewFile:
        manifest.value.probe.kind === "video" ? path.join(directory, "proxy-720p.mp4") : file,
      filmstripFile: path.join(directory, "filmstrip.jpg"),
      audioFile: path.join(directory, "audio-master.wav"),
      transcript: Option.getOrNull(transcript),
    });
  });

  const find: VideoMedia["Service"]["find"] = Effect.fn("VideoMedia.find")(
    function* (root, mediaKey) {
      const known = (yield* readIndex(root))[mediaKey];
      if (!known) return Option.none();
      const current = yield* stamp(root, mediaKey).pipe(Effect.option);
      const unchanged = Option.exists(
        current,
        ({ size, modified }) => size === known.size && modified === known.modified,
      );
      return unchanged ? yield* load(root, mediaKey, known.sha) : Option.none();
    },
  );

  const list: VideoMedia["Service"]["list"] = Effect.fn("VideoMedia.list")(function* (root) {
    const folders = yield* Effect.forEach(VIDEO_MEDIA_FOLDERS, (folder) =>
      fileSystem.readDirectory(path.join(root, "media", folder), { recursive: true }).pipe(
        Effect.orElseSucceed(() => []),
        Effect.map((names) =>
          names
            .filter((name) => MEDIA_EXTENSION.test(name) && !/(?:^|[\\/])\./u.test(name))
            .map((name) => ({ folder, mediaKey: `media/${folder}/${name.replaceAll("\\", "/")}` })),
        ),
      ),
    );
    return yield* Effect.forEach(
      folders.flat().toSorted((a, b) => a.mediaKey.localeCompare(b.mediaKey)),
      Effect.fnUntraced(function* ({ folder, mediaKey }) {
        const { size } = yield* stamp(root, mediaKey);
        const known = yield* find(root, mediaKey);
        return {
          mediaKey,
          folder,
          sizeBytes: Number(size),
          isPrepared: Option.exists(known, (media) => !needsTranscript(media)),
          probe: Option.match(known, { onNone: () => null, onSome: ({ probe }) => probe }),
        };
      }),
    );
  });

  const digest = Effect.fn("VideoMedia.digest")(function* (file: string) {
    const hash = NodeCrypto.createHash("sha256");
    yield* fileSystem
      .stream(file, { chunkSize: 1_048_576 })
      .pipe(Stream.runForEach((chunk) => Effect.sync(() => void hash.update(chunk))));
    return hash.digest("hex");
  });

  const buildCache = Effect.fn("VideoMedia.buildCache")(function* (
    root: string,
    mediaKey: string,
    directory: string,
  ) {
    const source = path.join(root, mediaKey);
    const probe = yield* ffmpeg.probe(source);
    const audioFile = path.join(directory, "audio-master.wav");
    if (probe.hasAudio) {
      yield* ffmpeg.normalizeLoudness({
        source,
        target: audioFile,
        filters: VOICE_CHAIN,
        outputArgs: ["-vn", "-ar", "48000", "-c:a", "pcm_s16le"],
      });
    }
    let filmstrip: VideoFilmstrip | null = null;
    if (probe.kind === "video") {
      const proxy = path.join(directory, "proxy-720p.mp4");
      yield* ffmpeg.run([
        "-i",
        source,
        ...(probe.hasAudio ? ["-i", audioFile, "-map", "0:v:0", "-map", "1:a:0"] : ["-an"]),
        ...Ffmpeg.flags(
          "-vf scale='if(gt(iw,ih),-2,min(720,iw))':'if(gt(iw,ih),min(720,ih),-2)',fps=30",
        ),
        ...Ffmpeg.flags("-c:v libx264 -preset veryfast -crf 23 -g 15"),
        ...Ffmpeg.flags("-pix_fmt yuv420p -c:a aac -b:a 160k -movflags +faststart"),
        proxy,
      ]);
      filmstrip = filmstripLayout(probe.durationMs);
      yield* ffmpeg.run([
        "-i",
        proxy,
        ...Ffmpeg.flags("-an -frames:v 1 -q:v 4"),
        "-vf",
        [
          `fps=1000/${filmstrip.intervalMs}`,
          "crop='min(iw,ih*9/16)':'min(ih,iw*16/9)'",
          `scale=${FILMSTRIP_TILE.width}:${FILMSTRIP_TILE.height}`,
          `tile=${filmstrip.columns}x${filmstrip.rows}`,
        ].join(","),
        path.join(directory, "filmstrip.jpg"),
      ]);
    }
    yield* fileSystem.writeFileString(
      path.join(directory, "probe.json"),
      yield* encodeManifest({ probe, filmstrip }).pipe(Effect.orDie),
    );
  });

  const ensureTranscript = Effect.fn("VideoMedia.ensureTranscript")(function* (
    media: IngestedMedia,
    directory: string,
  ) {
    if (!needsTranscript(media)) return media;
    const pauses = yield* ffmpeg.pauses(media.audioFile);
    const transcript = yield* transcriber.transcribe({
      file: media.file,
      durationMs: media.probe.durationMs,
      pauses,
    });
    const target = path.join(directory, "transcript.json");
    const partial = `${target}.part`;
    yield* fileSystem.writeFileString(
      partial,
      yield* encodeTranscript(transcript).pipe(Effect.orDie),
    );
    yield* fileSystem.rename(partial, target);
    return { ...media, transcript };
  });

  const ingest: VideoMedia["Service"]["ingest"] = Effect.fn("VideoMedia.ingest")(
    function* (root, mediaKey, onPicture = Effect.void) {
      const current = yield* stamp(root, mediaKey);
      const known = yield* find(root, mediaKey);
      const index = yield* readIndex(root);
      const sha = Option.isSome(known)
        ? (index[mediaKey]?.sha ?? "")
        : yield* digest(path.join(root, mediaKey));
      const directory = path.join(cacheRoot(root), sha);
      const cached = Option.isSome(known) ? known : yield* load(root, mediaKey, sha);
      if (Option.isNone(cached)) {
        yield* fileSystem.makeDirectory(cacheRoot(root), { recursive: true });
        const partial = yield* fileSystem.makeTempDirectory({
          directory: cacheRoot(root),
          prefix: "part-",
        });
        yield* buildCache(root, mediaKey, partial).pipe(
          Effect.andThen(fileSystem.remove(directory, { recursive: true, force: true })),
          Effect.andThen(fileSystem.rename(partial, directory)),
          Effect.ensuring(
            fileSystem.remove(partial, { recursive: true, force: true }).pipe(Effect.ignore),
          ),
        );
      }
      if (Option.isNone(known)) {
        yield* fileSystem.writeFileString(
          indexFile(root),
          yield* encodeHashIndex({
            ...index,
            [mediaKey]: { ...current, sha },
          }).pipe(Effect.orDie),
        );
      }
      const media = Option.isSome(cached) ? cached : yield* load(root, mediaKey, sha);
      if (Option.isNone(media)) {
        return yield* new VideoError({
          code: "failed",
          message: `${mediaKey} could not be prepared.`,
        });
      }
      yield* onPicture;
      return yield* ensureTranscript(media.value, directory);
    },
    Effect.catchTags({
      PlatformError: (cause) =>
        Effect.fail(failed("The project folder could not be read or written.")(cause)),
    }),
    oneAtATime.withPermits(1),
  );

  const extractFrame: VideoMedia["Service"]["extractFrame"] = Effect.fn("VideoMedia.extractFrame")(
    function* ({ media, atMs, target, maxSide }) {
      const isImage = media.probe.kind === "image";
      const lastFrameMs = Math.max(0, media.probe.durationMs - 1_000 / (media.probe.fps || 30));
      const seek = isImage ? [] : ["-ss", seconds(Math.min(atMs, lastFrameMs))];
      const shrink =
        maxSide === undefined
          ? []
          : [
              "-vf",
              `scale='if(gt(iw,ih),min(${maxSide},iw),-2)':'if(gt(iw,ih),-2,min(${maxSide},ih))'`,
            ];
      yield* ffmpeg.run([...seek, "-i", media.file, "-frames:v", "1", ...shrink, target]);
    },
  );

  const cutClip: VideoMedia["Service"]["cutClip"] = Effect.fn("VideoMedia.cutClip")(function* ({
    media,
    startMs,
    durationMs,
    maxZoom,
    sound,
    target,
  }) {
    const { width, height, hasAudio } = media.probe;
    const cover = Math.max(VIDEO_WIDTH / width, VIDEO_HEIGHT / height) * Math.max(1, maxZoom);
    const clipWidth = Math.ceil((width * Math.min(1, cover)) / 2) * 2;
    const withSound = sound && hasAudio;
    const range = ["-ss", seconds(startMs), "-t", seconds(durationMs + 100)];
    const fadeOut = Math.max(0, durationMs / 1_000 - CLIP_FADE_SECONDS);
    yield* ffmpeg.run([
      ...range,
      "-i",
      media.file,
      ...(withSound
        ? [
            ...range,
            "-i",
            media.audioFile,
            ...Ffmpeg.flags("-map 0:v:0 -map 1:a:0"),
            "-af",
            `afade=t=in:d=${CLIP_FADE_SECONDS},afade=t=out:st=${fadeOut}:d=${CLIP_FADE_SECONDS}`,
            ...Ffmpeg.flags("-c:a aac -b:a 256k"),
          ]
        : ["-an"]),
      "-vf",
      `scale=${clipWidth}:-2,fps=30`,
      ...Ffmpeg.flags("-c:v libx264 -preset veryfast"),
      ...Ffmpeg.flags("-crf 16 -g 30 -pix_fmt yuv420p -movflags +faststart"),
      target,
    ]);
  });

  return VideoMedia.of({ list, find, ingest, extractFrame, cutClip });
});

export const layer = Layer.effect(VideoMedia, make);

const seconds = (ms: number) => (ms / 1_000).toFixed(3);

function filmstripLayout(durationMs: number): VideoFilmstrip {
  const intervalMs = Math.max(
    FILMSTRIP_MIN_INTERVAL_MS,
    Math.ceil(durationMs / FILMSTRIP_MAX_FRAMES),
  );
  const frames = Math.max(1, Math.floor(durationMs / intervalMs));
  return {
    intervalMs,
    frames,
    columns: FILMSTRIP_COLUMNS,
    rows: Math.ceil((frames + 1) / FILMSTRIP_COLUMNS),
  };
}
