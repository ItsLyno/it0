import { VideoError, type VideoPause, type VideoProbe } from "@t3tools/contracts/video";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import * as ProcessRunner from "../processRunner.ts";
import { PAUSE_MIN_MS } from "./timeline.ts";

const LOUDNESS_TARGET = "I=-14:TP=-1.5:LRA=11";
const SILENCE_LEVEL = "-35dB";
const IMAGE_CODECS = new Set(["png", "mjpeg", "webp", "gif", "bmp", "tiff"]);
const QUIET = ["-hide_banner", "-nostdin", "-y"];

export const flags = (line: string) => line.split(" ");

const ProbeOutput = Schema.fromJsonString(
  Schema.Struct({
    streams: Schema.Array(
      Schema.Struct({
        codec_type: Schema.optional(Schema.String),
        codec_name: Schema.optional(Schema.String),
        width: Schema.optional(Schema.Number),
        height: Schema.optional(Schema.Number),
        avg_frame_rate: Schema.optional(Schema.String),
        disposition: Schema.optional(
          Schema.Struct({ attached_pic: Schema.optional(Schema.Number) }),
        ),
        side_data_list: Schema.optional(
          Schema.Array(Schema.Struct({ rotation: Schema.optional(Schema.Number) })),
        ),
      }),
    ),
    format: Schema.Struct({ duration: Schema.optional(Schema.String) }),
  }),
);
const decodeProbe = Schema.decodeUnknownEffect(ProbeOutput);

const Loudness = Schema.fromJsonString(
  Schema.Struct({
    input_i: Schema.NumberFromString,
    input_tp: Schema.NumberFromString,
    input_lra: Schema.NumberFromString,
    input_thresh: Schema.NumberFromString,
    target_offset: Schema.NumberFromString,
  }),
);
const decodeLoudness = Schema.decodeUnknownEffect(Loudness);

export class Ffmpeg extends Context.Service<
  Ffmpeg,
  {
    readonly run: (args: ReadonlyArray<string>) => Effect.Effect<string, VideoError>;
    readonly probe: (file: string) => Effect.Effect<VideoProbe, VideoError>;
    readonly pauses: (file: string) => Effect.Effect<ReadonlyArray<VideoPause>, VideoError>;
    /** Brings the first audio stream to -14 LUFS after `filters`; other streams are copied. */
    readonly normalizeLoudness: (input: {
      readonly source: string;
      readonly target: string;
      readonly filters: ReadonlyArray<string>;
      readonly outputArgs: ReadonlyArray<string>;
    }) => Effect.Effect<void, VideoError>;
  }
>()("t3/video/Ffmpeg") {}

const make = Effect.gen(function* () {
  const runner = yield* ProcessRunner.ProcessRunner;

  const spawn = Effect.fn("Ffmpeg.spawn")(function* (
    command: "ffmpeg" | "ffprobe",
    args: ReadonlyArray<string>,
  ) {
    const result = yield* runner
      .run({
        command,
        args,
        timeout: "2 hours",
        outputMode: "truncate",
        maxOutputBytes: 32_000_000,
      })
      .pipe(
        Effect.mapError((cause) =>
          cause._tag === "ProcessSpawnError"
            ? new VideoError({
                code: "tool_missing",
                message: `${command} is not installed on this environment. Install FFmpeg and try again.`,
                cause,
              })
            : new VideoError({ code: "failed", message: `${command} did not finish.`, cause }),
        ),
      );
    if (result.code !== 0) {
      return yield* new VideoError({
        code: "failed",
        message: `${command} could not process the file.`,
        cause: result.stderr.slice(-2_000),
      });
    }
    return result;
  });

  const run: Ffmpeg["Service"]["run"] = (args) =>
    spawn("ffmpeg", [...QUIET, ...args]).pipe(Effect.map((result) => result.stderr));

  const probe: Ffmpeg["Service"]["probe"] = Effect.fn("Ffmpeg.probe")(function* (file) {
    const { stdout } = yield* spawn("ffprobe", [
      ...flags("-v error -of json -show_format -show_streams"),
      file,
    ]);
    const { streams, format } = yield* decodeProbe(stdout).pipe(
      Effect.mapError(
        (cause) =>
          new VideoError({ code: "failed", message: "ffprobe gave an unreadable answer.", cause }),
      ),
    );
    const picture = streams.find(
      (stream) => stream.codec_type === "video" && stream.disposition?.attached_pic !== 1,
    );
    const hasAudio = streams.some((stream) => stream.codec_type === "audio");
    if (!picture && !hasAudio) {
      return yield* new VideoError({
        code: "invalid",
        message: "The file has neither picture nor sound.",
      });
    }
    const rotated = picture?.side_data_list?.some(({ rotation = 0 }) => Math.abs(rotation) === 90);
    const { width = 0, height = 0 } = picture ?? {};
    const isImage =
      picture !== undefined && IMAGE_CODECS.has(picture.codec_name ?? "") && !hasAudio;
    return {
      kind: !picture ? "audio" : isImage ? "image" : "video",
      width: rotated ? height : width,
      height: rotated ? width : height,
      fps: isImage ? 0 : frameRate(picture?.avg_frame_rate),
      durationMs: isImage ? 0 : Math.floor(Number(format.duration ?? 0) * 1_000),
      hasAudio,
    };
  });

  const pauses: Ffmpeg["Service"]["pauses"] = Effect.fn("Ffmpeg.pauses")(function* (file) {
    const report = yield* run([
      "-i",
      file,
      "-vn",
      "-af",
      `silencedetect=n=${SILENCE_LEVEL}:d=${PAUSE_MIN_MS / 1_000}`,
      ...flags("-f null -"),
    ]);
    return parsePauses(report);
  });

  const normalizeLoudness: Ffmpeg["Service"]["normalizeLoudness"] = Effect.fn(
    "Ffmpeg.normalizeLoudness",
  )(function* ({ source, target, filters, outputArgs }) {
    const measureChain = [...filters, `loudnorm=${LOUDNESS_TARGET}:print_format=json`].join(",");
    const report = yield* run(["-i", source, "-vn", "-af", measureChain, "-f", "null", "-"]);
    const measured = yield* decodeLoudness(
      report.slice(report.lastIndexOf("{"), report.lastIndexOf("}") + 1),
    ).pipe(Effect.option);
    const normalize = Option.match(
      Option.filter(measured, ({ input_i }) => Number.isFinite(input_i) && input_i > -70),
      {
        onNone: () => [],
        onSome: (loudness) => [
          [
            `loudnorm=${LOUDNESS_TARGET}:linear=true`,
            `measured_I=${loudness.input_i}`,
            `measured_TP=${loudness.input_tp}`,
            `measured_LRA=${loudness.input_lra}`,
            `measured_thresh=${loudness.input_thresh}`,
            `offset=${loudness.target_offset}`,
          ].join(":"),
        ],
      },
    );
    const chain = [...filters, ...normalize, "aresample=48000"].join(",");
    yield* run(["-i", source, "-af", chain, ...outputArgs, target]);
  });

  return Ffmpeg.of({ run, probe, pauses, normalizeLoudness });
});

export const layer = Layer.effect(Ffmpeg, make);

export function parsePauses(report: string): Array<VideoPause> {
  const found: Array<VideoPause> = [];
  let startMs: number | undefined;
  for (const [, edge, seconds] of report.matchAll(/silence_(start|end): (-?[\d.]+)/g)) {
    const atMs = Math.max(0, Math.round(Number(seconds) * 1_000));
    if (edge === "start") startMs = atMs;
    else if (startMs !== undefined) {
      found.push({ startMs, endMs: atMs });
      startMs = undefined;
    }
  }
  return found;
}

function frameRate(ratio: string | undefined): number {
  const [frames = 0, seconds = 1] = (ratio ?? "").split("/").map(Number);
  const rate = frames / seconds;
  return Number.isFinite(rate) ? Math.round(rate * 1_000) / 1_000 : 0;
}
