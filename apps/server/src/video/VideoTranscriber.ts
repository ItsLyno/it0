import {
  VideoError,
  type VideoPause,
  type VideoTranscript,
  type VideoWord,
} from "@t3tools/contracts/video";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";

import { getSpeechModel } from "../speech/model.ts";
import { loadNativeWordTranscriber } from "../speech/native.ts";
import * as SpeechModelStore from "../speech/SpeechModelStore.ts";
import * as Ffmpeg from "./Ffmpeg.ts";
import {
  SPEECH_AUDIO_VERSION,
  analyzeSpeechAudio,
  computeEnergyEnvelope,
  refineWordsToAudio,
} from "./speechAudio.ts";

const WORD_TIMING_MODEL_ID = "handy-computer/parakeet-tdt-0.6b-v3-gguf";
const SAMPLES_PER_MS = 16;
const MAX_CHUNK_MS = 60_000;

const failed = (message: string) => (cause: unknown) =>
  new VideoError({ code: "failed", message, cause });

export class VideoTranscriber extends Context.Service<
  VideoTranscriber,
  {
    readonly transcribe: (input: {
      readonly file: string;
      readonly durationMs: number;
    }) => Effect.Effect<VideoTranscript, VideoError>;
  }
>()("t3/video/VideoTranscriber") {}

const make = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const ffmpeg = yield* Ffmpeg.Ffmpeg;
  const models = yield* SpeechModelStore.SpeechModelStore;

  const loadModel = Effect.gen(function* () {
    const definition = getSpeechModel(WORD_TIMING_MODEL_ID);
    if (!definition) {
      return yield* new VideoError({
        code: "failed",
        message: "The word timing speech model is missing from the catalog.",
      });
    }
    const file = yield* models
      .download(definition)
      .pipe(Effect.mapError(failed("Could not download the local speech model (740 MB).")));
    return yield* Effect.acquireRelease(
      Effect.tryPromise({
        try: (signal) => loadNativeWordTranscriber(file, signal),
        catch: failed("The local speech model did not start."),
      }),
      (model) => Effect.promise(() => model.dispose()),
    );
  });

  const transcribe: VideoTranscriber["Service"]["transcribe"] = Effect.fn(
    "VideoTranscriber.transcribe",
  )(
    function* ({ file, durationMs }) {
      const directory = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-video-speech-" });
      const pcmFile = path.join(directory, "speech.f32");
      yield* ffmpeg.run([
        "-i",
        file,
        ...Ffmpeg.flags("-vn -ac 1 -ar"),
        `${SAMPLES_PER_MS * 1_000}`,
        ...Ffmpeg.flags("-f f32le"),
        pcmFile,
      ]);
      const bytes = yield* fileSystem.readFile(pcmFile);
      const pcm = new Float32Array(new Uint8Array(bytes).buffer);
      const envelope = computeEnergyEnvelope(pcm, SAMPLES_PER_MS * 1_000);
      const analysis = analyzeSpeechAudio(envelope);
      const model = yield* loadModel;
      const words = yield* Effect.forEach(speechChunks(durationMs, analysis.pauses), (chunk) =>
        Effect.tryPromise({
          try: () =>
            model.transcribeWords(
              pcm.slice(chunk.startMs * SAMPLES_PER_MS, chunk.endMs * SAMPLES_PER_MS),
            ),
          catch: failed("The speech could not be transcribed."),
        }).pipe(Effect.map((heard) => heard.map((word) => shift(word, chunk.startMs)))),
      );
      return {
        language: null,
        words: refineWordsToAudio(words.flat(), analysis, envelope),
        pauses: [...analysis.pauses],
        refined: true,
        refinedVersion: SPEECH_AUDIO_VERSION,
      };
    },
    Effect.scoped,
    Effect.catchTags({
      PlatformError: (cause) => Effect.fail(failed("The sound could not be read.")(cause)),
    }),
  );

  return VideoTranscriber.of({ transcribe });
});

export const layer = Layer.effect(VideoTranscriber, make);

export function speechChunks(
  durationMs: number,
  pauses: ReadonlyArray<VideoPause>,
): Array<VideoPause> {
  const chunks: Array<VideoPause> = [];
  let startMs = 0;
  while (durationMs - startMs > MAX_CHUNK_MS) {
    const limit = startMs + MAX_CHUNK_MS;
    const cuts = pauses
      .map((pause) => Math.round((pause.startMs + pause.endMs) / 2))
      .filter((cut) => cut > startMs && cut <= limit);
    const endMs = cuts.at(-1) ?? limit;
    chunks.push({ startMs, endMs });
    startMs = endMs;
  }
  chunks.push({ startMs, endMs: durationMs });
  return chunks;
}

const shift = (word: VideoWord, byMs: number): VideoWord => ({
  text: word.text,
  startMs: word.startMs + byMs,
  endMs: word.endMs + byMs,
});
