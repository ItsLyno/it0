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
import * as HostProcess from "@t3tools/shared/HostProcess";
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
import {
  SPEECH_AUDIO_VERSION,
  analyzeSpeechAudio,
  computeEnergyEnvelope,
  readWavEnergyEnvelope,
  refineWordsToAudio,
} from "./speechAudio.ts";
import * as VideoTranscriber from "./VideoTranscriber.ts";

export const MEDIA_EXTENSION =
  /\.(?:mp4|mov|m4v|mkv|webm|avi|mp3|wav|m4a|aac|flac|ogg|png|jpe?g|webp)$/iu;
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
const CLIP_FADE_SECONDS = 0.015;
const AUDIO_MASTER_FILE = "audio-master.m4a";
const LEGACY_AUDIO_MASTER_FILE = "audio-master.wav";
const CACHE_HASH_DIR = /^[0-9a-f]{64}$/u;
const ENVELOPE_SAMPLE_RATE = 16_000;
const SOFTWARE_PREVIEW = {
  decoder: [],
  encoder: Ffmpeg.flags("-c:v libx264 -preset veryfast -crf 28"),
};
const MAC_PREVIEW = {
  decoder: Ffmpeg.MAC_DECODER,
  encoder: Ffmpeg.flags("-c:v h264_videotoolbox -q:v 45"),
};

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
  readonly isPrepared: boolean;
  readonly missingSource: string | null;
};

const needsTranscript = ({ mediaKey, probe, transcript }: IngestedMedia) =>
  (transcript === null || transcript.refinedVersion !== SPEECH_AUDIO_VERSION) &&
  probe.hasAudio &&
  SPEECH_FOLDERS.has(mediaKey.split("/")[1] ?? "");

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
      readonly soundMs?: number;
      readonly fadeIn?: boolean;
      readonly fadeOut?: boolean;
      readonly target: string;
    }) => Effect.Effect<void, VideoError>;
    readonly moveIndex: (
      root: string,
      fromKey: string,
      toKey: string,
    ) => Effect.Effect<void, VideoError>;
    readonly pruneCache: (root: string) => Effect.Effect<void, VideoError>;
  }
>()("t3/video/VideoMedia") {}

const make = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const ffmpeg = yield* Ffmpeg.Ffmpeg;
  const transcriber = yield* VideoTranscriber.VideoTranscriber;
  const isMac = (yield* HostProcess.Platform) === "darwin";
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

  const resolveAudioFile = Effect.fnUntraced(function* (directory: string) {
    const primary = path.join(directory, AUDIO_MASTER_FILE);
    if (yield* fileSystem.exists(primary).pipe(Effect.orElseSucceed(() => false))) return primary;
    const legacy = path.join(directory, LEGACY_AUDIO_MASTER_FILE);
    if (yield* fileSystem.exists(legacy).pipe(Effect.orElseSucceed(() => false))) return legacy;
    return primary;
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
      audioFile: yield* resolveAudioFile(directory),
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

  const scanMediaEntries = Effect.fnUntraced(function* (root: string) {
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
    return folders.flat().toSorted((a, b) => a.mediaKey.localeCompare(b.mediaKey));
  });

  const list: VideoMedia["Service"]["list"] = Effect.fn("VideoMedia.list")(function* (root) {
    const entries = yield* scanMediaEntries(root);
    const items = yield* Effect.forEach(
      entries,
      Effect.fnUntraced(function* ({ folder, mediaKey }) {
        const fullPath = path.join(root, mediaKey);
        const linkTarget = yield* fileSystem.readLink(fullPath).pipe(Effect.option);
        const current = yield* stamp(root, mediaKey).pipe(Effect.option);
        if (Option.isNone(current)) {
          if (Option.isNone(linkTarget)) return Option.none<ListedMedia>();
          return Option.some<ListedMedia>({
            mediaKey,
            folder,
            sizeBytes: 0,
            isPrepared: false,
            probe: null,
            linked: true,
            missingSource: linkTarget.value,
          });
        }
        const known = yield* find(root, mediaKey);
        return Option.some<ListedMedia>({
          mediaKey,
          folder,
          sizeBytes: Number(current.value.size),
          isPrepared: Option.exists(known, (media) => !needsTranscript(media)),
          probe: Option.match(known, { onNone: () => null, onSome: ({ probe }) => probe }),
          ...(Option.isSome(linkTarget) ? { linked: true } : {}),
          missingSource: null,
        });
      }),
    );
    return items.flatMap((entry) => (Option.isSome(entry) ? [entry.value] : []));
  });

  const digest = Effect.fn("VideoMedia.digest")(function* (file: string) {
    const hash = NodeCrypto.createHash("sha256");
    yield* fileSystem
      .stream(file, { chunkSize: 1_048_576 })
      .pipe(Stream.runForEach((chunk) => Effect.sync(() => void hash.update(chunk))));
    return hash.digest("hex");
  });

  const stageArtifact = Effect.fnUntraced(function* <E>(
    target: string,
    build: (partial: string) => Effect.Effect<void, E>,
  ) {
    if (yield* fileSystem.exists(target).pipe(Effect.orElseSucceed(() => false))) return;
    const { dir, name, ext } = path.parse(target);
    const partial = path.join(dir, `${name}.part${ext}`);
    yield* build(partial).pipe(
      Effect.andThen(fileSystem.rename(partial, target)),
      Effect.ensuring(fileSystem.remove(partial, { force: true }).pipe(Effect.ignore)),
    );
  });

  const buildCache = Effect.fn("VideoMedia.buildCache")(function* (
    root: string,
    mediaKey: string,
    directory: string,
  ) {
    yield* fileSystem.makeDirectory(directory, { recursive: true });
    const source = path.join(root, mediaKey);
    const probe = yield* ffmpeg.probe(source);
    const audioFile = yield* resolveAudioFile(directory);
    if (probe.hasAudio) {
      yield* stageArtifact(audioFile, (partial) =>
        ffmpeg.normalizeLoudness({
          source,
          target: partial,
          filters: VOICE_CHAIN,
          outputArgs: Ffmpeg.flags("-vn -ar 48000 -c:a aac -b:a 192k -movflags +faststart"),
        }),
      );
    }
    let filmstrip: VideoFilmstrip | null = null;
    if (probe.kind === "video") {
      const proxy = path.join(directory, "proxy-720p.mp4");
      const encodePreview = (
        { decoder, encoder }: typeof SOFTWARE_PREVIEW | typeof MAC_PREVIEW,
        partial: string,
      ) =>
        ffmpeg
          .run([
            ...decoder,
            "-i",
            source,
            ...(probe.hasAudio ? ["-i", audioFile, "-map", "0:v:0", "-map", "1:a:0"] : ["-an"]),
            ...Ffmpeg.flags(
              "-vf fps=30,scale='if(gt(iw,ih),-2,min(720,iw))':'if(gt(iw,ih),min(720,ih),-2)'",
            ),
            ...encoder,
            ...Ffmpeg.flags("-g 15 -pix_fmt yuv420p -c:a aac -b:a 128k -movflags +faststart"),
            partial,
          ])
          .pipe(Effect.asVoid);
      yield* stageArtifact(proxy, (partial) => {
        const inSoftware = encodePreview(SOFTWARE_PREVIEW, partial);
        return isMac
          ? encodePreview(MAC_PREVIEW, partial).pipe(Effect.catch(() => inSoftware))
          : inSoftware;
      });
      filmstrip = filmstripLayout(probe.durationMs);
      const strip = filmstrip;
      yield* stageArtifact(path.join(directory, "filmstrip.jpg"), (partial) =>
        ffmpeg
          .run([
            "-skip_frame",
            "nokey",
            "-i",
            proxy,
            ...Ffmpeg.flags("-an -frames:v 1 -q:v 4"),
            "-vf",
            [
              `fps=1000/${strip.intervalMs}`,
              "crop='min(iw,ih*9/16)':'min(ih,iw*16/9)'",
              `scale=${FILMSTRIP_TILE.width}:${FILMSTRIP_TILE.height}`,
              `tile=${strip.columns}x${strip.rows}`,
            ].join(","),
            partial,
          ])
          .pipe(Effect.asVoid),
      );
    }
    const manifest = yield* encodeManifest({ probe, filmstrip }).pipe(Effect.orDie);
    yield* stageArtifact(path.join(directory, "probe.json"), (partial) =>
      fileSystem.writeFileString(partial, manifest),
    );
  });

  const saveTranscript = Effect.fnUntraced(function* (
    directory: string,
    transcript: VideoTranscript,
  ) {
    const target = path.join(directory, "transcript.json");
    const partial = `${target}.part`;
    yield* fileSystem.writeFileString(
      partial,
      yield* encodeTranscript(transcript).pipe(Effect.orDie),
    );
    yield* fileSystem.rename(partial, target);
  });

  const readAudioEnergyEnvelope = Effect.fnUntraced(
    function* (audioFile: string) {
      const hasAudioFile = yield* fileSystem
        .exists(audioFile)
        .pipe(Effect.orElseSucceed(() => false));
      if (!hasAudioFile) return null;
      if (audioFile.endsWith(".wav")) {
        return readWavEnergyEnvelope(yield* fileSystem.readFile(audioFile));
      }
      const tempDir = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-video-envelope-" });
      const pcmFile = path.join(tempDir, "audio.f32");
      yield* ffmpeg.run([
        "-i",
        audioFile,
        ...Ffmpeg.flags("-vn -ac 1 -ar"),
        String(ENVELOPE_SAMPLE_RATE),
        ...Ffmpeg.flags("-f f32le"),
        pcmFile,
      ]);
      const pcmBytes = yield* fileSystem.readFile(pcmFile);
      if (pcmBytes.byteLength < 4) return null;
      const aligned = new Uint8Array(pcmBytes).buffer;
      return computeEnergyEnvelope(
        new Float32Array(aligned, 0, Math.floor(pcmBytes.byteLength / 4)),
        ENVELOPE_SAMPLE_RATE,
      );
    },
    Effect.scoped,
    Effect.orElseSucceed(() => null),
  );

  const ensureTranscript = Effect.fn("VideoMedia.ensureTranscript")(function* (
    media: IngestedMedia,
    directory: string,
  ) {
    if (!needsTranscript(media)) return media;
    if (media.transcript !== null) {
      const envelope = yield* readAudioEnergyEnvelope(media.audioFile);
      const transcript: VideoTranscript =
        envelope === null
          ? { ...media.transcript, refined: true, refinedVersion: SPEECH_AUDIO_VERSION }
          : (() => {
              const analysis = analyzeSpeechAudio(envelope);
              return {
                language: media.transcript.language,
                words: refineWordsToAudio(media.transcript.words, analysis, envelope),
                pauses: [...analysis.pauses],
                refined: true,
                refinedVersion: SPEECH_AUDIO_VERSION,
              };
            })();
      yield* saveTranscript(directory, transcript);
      return { ...media, transcript };
    }
    const transcript = yield* transcriber.transcribe({
      file: media.audioFile,
      durationMs: media.probe.durationMs,
    });
    yield* saveTranscript(directory, transcript);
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
        yield* buildCache(root, mediaKey, directory);
      }
      if (Option.isNone(known)) {
        yield* writeIndex(root, {
          ...index,
          [mediaKey]: { ...current, sha },
        });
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
    soundMs = durationMs,
    fadeIn = true,
    fadeOut = true,
    target,
  }) {
    const { width, height, hasAudio } = media.probe;
    const cover = Math.max(VIDEO_WIDTH / width, VIDEO_HEIGHT / height) * Math.max(1, maxZoom);
    const clipWidth = Math.ceil((width * Math.min(1, cover)) / 2) * 2;
    const withSound = sound && hasAudio;
    const range = ["-ss", seconds(startMs), "-t", seconds(durationMs + 100)];
    const fadeOutStart = Math.max(0, soundMs / 1_000 - CLIP_FADE_SECONDS);
    const audioFades = [
      ...(fadeIn ? [`afade=t=in:d=${CLIP_FADE_SECONDS}:curve=hsin`] : []),
      ...(fadeOut
        ? [`afade=t=out:st=${fadeOutStart.toFixed(3)}:d=${CLIP_FADE_SECONDS}:curve=hsin`]
        : []),
    ];
    yield* ffmpeg.run([
      ...(isMac ? Ffmpeg.MAC_DECODER : []),
      ...range,
      "-i",
      media.file,
      ...(withSound
        ? [
            ...range,
            "-i",
            media.audioFile,
            ...Ffmpeg.flags("-map 0:v:0 -map 1:a:0"),
            ...(audioFades.length > 0 ? ["-af", audioFades.join(",")] : []),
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

  const writeIndex = Effect.fnUntraced(function* (root: string, entries: typeof HashIndex.Type) {
    yield* fileSystem.makeDirectory(cacheRoot(root), { recursive: true });
    const target = indexFile(root);
    const partial = `${target}.part`;
    yield* fileSystem.writeFileString(partial, yield* encodeHashIndex(entries).pipe(Effect.orDie));
    yield* fileSystem.rename(partial, target);
  });

  const moveIndex: VideoMedia["Service"]["moveIndex"] = Effect.fn("VideoMedia.moveIndex")(
    function* (root, fromKey, toKey) {
      if (fromKey === toKey) return;
      const index = yield* readIndex(root);
      const entry = index[fromKey];
      if (!entry) return;
      const { [fromKey]: _, ...rest } = index;
      const current = yield* stamp(root, toKey).pipe(Effect.option);
      const nextEntry = Option.isSome(current) ? { ...current.value, sha: entry.sha } : entry;
      yield* writeIndex(root, { ...rest, [toKey]: nextEntry });
    },
    Effect.catchTags({
      PlatformError: (cause) =>
        Effect.fail(failed("The project folder could not be read or written.")(cause)),
    }),
    oneAtATime.withPermits(1),
  );

  const pruneCache: VideoMedia["Service"]["pruneCache"] = Effect.fn("VideoMedia.pruneCache")(
    function* (root) {
      const entries = yield* scanMediaEntries(root);
      const activeKeys = new Set(entries.map(({ mediaKey }) => mediaKey));
      const index = yield* readIndex(root);
      const keptIndex: Record<string, (typeof HashIndex.Type)[string]> = {};
      const activeShas = new Set<string>();
      let indexChanged = false;
      for (const [key, value] of Object.entries(index)) {
        if (activeKeys.has(key)) {
          keptIndex[key] = value;
          activeShas.add(value.sha);
        } else {
          indexChanged = true;
        }
      }
      if (indexChanged) {
        yield* writeIndex(root, keptIndex);
      }
      const cacheDir = cacheRoot(root);
      const names = yield* fileSystem.readDirectory(cacheDir).pipe(Effect.orElseSucceed(() => []));
      yield* Effect.forEach(
        names.filter((name) => CACHE_HASH_DIR.test(name) && !activeShas.has(name)),
        (sha) => fileSystem.remove(path.join(cacheDir, sha), { recursive: true, force: true }),
        { discard: true },
      );
    },
    Effect.catchTags({
      PlatformError: (cause) =>
        Effect.fail(failed("The project folder could not be read or written.")(cause)),
    }),
    oneAtATime.withPermits(1),
  );

  return VideoMedia.of({ list, find, ingest, extractFrame, cutClip, moveIndex, pruneCache });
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
