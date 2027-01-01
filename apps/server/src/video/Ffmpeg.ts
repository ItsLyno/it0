import { VideoError, type VideoProbe } from "@t3tools/contracts/video";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import * as ProcessRunner from "../processRunner.ts";
import { bundledVideoTool } from "./runtimeDirectory.ts";

const TARGET_LUFS = -14;
const MAX_GAIN_DB = 24;
const IMAGE_CODECS = new Set(["png", "mjpeg", "webp", "gif", "bmp", "tiff"]);
const QUIET = ["-hide_banner", "-nostdin", "-y"];

export const flags = (line: string) => line.split(" ");

export const MAC_DECODER = flags("-hwaccel videotoolbox");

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

export class Ffmpeg extends Context.Service<
  Ffmpeg,
  {
    readonly run: (args: ReadonlyArray<string>) => Effect.Effect<string, VideoError>;
    readonly probe: (file: string) => Effect.Effect<VideoProbe, VideoError>;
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
  const executables = {
    ffmpeg: (yield* bundledVideoTool("ffmpeg")) ?? "ffmpeg",
    ffprobe: (yield* bundledVideoTool("ffprobe")) ?? "ffprobe",
  };

  const spawn = Effect.fn("Ffmpeg.spawn")(function* (
    command: "ffmpeg" | "ffprobe",
    args: ReadonlyArray<string>,
  ) {
    const result = yield* runner
      .run({
        command: executables[command],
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

  const normalizeLoudness: Ffmpeg["Service"]["normalizeLoudness"] = Effect.fn(
    "Ffmpeg.normalizeLoudness",
  )(function* ({ source, target, filters, outputArgs }) {
    const measureChain = [...filters, "ebur128=framelog=quiet"].join(",");
    const report = yield* run(["-i", source, "-vn", "-af", measureChain, "-f", "null", "-"]);
    const integrated = parseIntegratedLoudness(report);
    const normalize =
      integrated !== undefined && Number.isFinite(integrated) && integrated > -70
        ? [
            `volume=${Math.max(-MAX_GAIN_DB, Math.min(MAX_GAIN_DB, TARGET_LUFS - integrated)).toFixed(2)}dB`,
            "alimiter=limit=-1.5dB:attack=5:release=50:level=disabled",
          ]
        : [];
    const chain = [...filters, ...normalize, "aresample=48000"].join(",");
    yield* run(["-i", source, "-af", chain, ...outputArgs, target]);
  });

  return Ffmpeg.of({ run, probe, normalizeLoudness });
});

export const layer = Layer.effect(Ffmpeg, make);

export function parseIntegratedLoudness(report: string): number | undefined {
  const match = /Integrated loudness:\s+I:\s*(-?[\d.]+)\s*LUFS/u.exec(report);
  if (!match?.[1]) return undefined;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : undefined;
}

function frameRate(ratio: string | undefined): number {
  const [frames = 0, seconds = 1] = (ratio ?? "").split("/").map(Number);
  const rate = frames / seconds;
  return Number.isFinite(rate) ? Math.round(rate * 1_000) / 1_000 : 0;
}
