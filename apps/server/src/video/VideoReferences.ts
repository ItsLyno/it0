import { VideoError, type VideoFormat } from "@t3tools/contracts/video";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { resolveCommandPath } from "@t3tools/shared/shell";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FiberMap from "effect/FiberMap";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";

import * as ProcessRunner from "../processRunner.ts";
import * as Ffmpeg from "./Ffmpeg.ts";
import { colorsOf, downloadProblem, sceneCuts, sheetTimes, stripStarts } from "./reference.ts";
import { bundledVideoTool } from "./runtimeDirectory.ts";
import { unusedFile } from "./unusedFile.ts";

const STUDIED_SECONDS = 180;
const LONGEST_SECONDS = 30 * 60;
const SHEET = { columns: 4, rows: 3, tile: 480 };
const STRIP = { frames: 10, perSecond: 12, tile: 320 };

export type VideoReference = {
  readonly mediaKey: string;
  readonly format: VideoFormat;
  readonly durationMs: number;
  readonly cutsMs: ReadonlyArray<number>;
  readonly averageShotMs: number;
  readonly colors: ReadonlyArray<string>;
  readonly sheets: ReadonlyArray<{
    readonly path: string;
    readonly timesMs: ReadonlyArray<number>;
  }>;
  readonly strips: ReadonlyArray<{ readonly path: string; readonly startMs: number }>;
};

export class VideoReferences extends Context.Service<
  VideoReferences,
  {
    /**
     * Puts the video behind a link into `media/copy-this` and returns its key. Keeps downloading
     * when the caller stops waiting; the same link joins it, or finds the file already there.
     */
    readonly download: (root: string, url: string) => Effect.Effect<string, VideoError>;
    /** Measures the cut and the colours and lays out frames to look at. */
    readonly study: (root: string, mediaKey: string) => Effect.Effect<VideoReference, VideoError>;
  }
>()("t3/video/VideoReferences") {}

const make = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const runner = yield* ProcessRunner.ProcessRunner;
  const ffmpeg = yield* Ffmpeg.Ffmpeg;
  const bundledDownloader = yield* bundledVideoTool("yt-dlp");
  const ffmpegPath = yield* bundledVideoTool("ffmpeg");
  const executable = yield* HostProcess.ExecutablePath;
  const downloading = yield* FiberMap.make<string, string, VideoError>();
  const downloaded = new Map<string, string>();

  const fetchVideo = Effect.fn("VideoReferences.fetchVideo")(
    function* (root: string, url: string) {
      const target = path.join(root, "media", "copy-this");
      yield* fileSystem.makeDirectory(target, { recursive: true });
      const work = yield* fileSystem.makeTempDirectoryScoped({ prefix: "t3-video-reference-" });
      const command = bundledDownloader
        ? ((yield* resolveCommandPath("yt-dlp").pipe(
            Effect.provideService(FileSystem.FileSystem, fileSystem),
            Effect.provideService(Path.Path, path),
          )) ?? bundledDownloader)
        : "yt-dlp";
      const result = yield* runner
        .run({
          command,
          args: [
            "--ignore-config",
            ...(ffmpegPath ? ["--ffmpeg-location", path.dirname(ffmpegPath)] : []),
            ...(bundledDownloader ? ["--js-runtimes", `node:${executable}`] : []),
            "--no-playlist",
            "--no-progress",
            "--windows-filenames",
            "--match-filters",
            `!is_live & duration<=?${LONGEST_SECONDS}`,
            "--max-filesize",
            "1G",
            "--format",
            "bv*[height<=1080]+ba/b[height<=1080]/bv*+ba/b",
            "--merge-output-format",
            "mp4",
            "--output",
            path.join(work, "%(title).70B.%(ext)s"),
            "--",
            url,
          ],
          timeout: "20 minutes",
          outputMode: "truncate",
        })
        .pipe(
          Effect.mapError((cause) =>
            cause._tag === "ProcessSpawnError"
              ? new VideoError({
                  code: "tool_missing",
                  message:
                    "yt-dlp is not installed on this environment. Install it, or attach the video as a file.",
                  cause,
                })
              : new VideoError({ code: "failed", message: "The download did not finish.", cause }),
          ),
        );
      const [name] = yield* fileSystem.readDirectory(work);
      if (result.code !== 0 || name === undefined) {
        return yield* new VideoError({
          code: "failed",
          message: `${downloadProblem(result.stderr)} Ask the user to attach the video as a file.`,
          cause: result.stderr.slice(-2_000),
        });
      }
      const file = yield* unusedFile(target, name).pipe(
        Effect.provideService(FileSystem.FileSystem, fileSystem),
        Effect.provideService(Path.Path, path),
      );
      yield* fileSystem.copyFile(path.join(work, name), file);
      return `media/copy-this/${path.basename(file)}`;
    },
    Effect.scoped,
    Effect.catchTags({ PlatformError: unwritable }),
  );

  const download: VideoReferences["Service"]["download"] = Effect.fn("VideoReferences.download")(
    function* (root, url) {
      const key = `${root}\n${url}`;
      const known = downloaded.get(key);
      if (known !== undefined && (yield* fileSystem.exists(path.join(root, known)))) return known;
      const running = yield* FiberMap.get(downloading, key);
      const fiber = Option.isSome(running)
        ? running.value
        : yield* FiberMap.run(
            downloading,
            key,
            fetchVideo(root, url).pipe(
              Effect.tap((mediaKey) => Effect.sync(() => downloaded.set(key, mediaKey))),
            ),
          );
      return yield* Fiber.join(fiber);
    },
    Effect.catchTags({ PlatformError: unwritable }),
  );

  const study: VideoReferences["Service"]["study"] = Effect.fn("VideoReferences.study")(
    function* (root, mediaKey) {
      const file = path.join(root, mediaKey);
      if (!(yield* fileSystem.exists(file))) {
        return yield* new VideoError({ code: "not_found", message: `${mediaKey} does not exist.` });
      }
      const probe = yield* ffmpeg.probe(file);
      if (probe.kind !== "video") {
        return yield* new VideoError({
          code: "invalid",
          message: "A style is learned from a video; this file has no moving picture.",
        });
      }
      const durationMs = Math.min(probe.durationMs, STUDIED_SECONDS * 1_000);
      const folder = path.join(
        root,
        ".studio",
        "frames",
        `reference-${path.parse(mediaKey).name.replaceAll(/[^\p{L}\p{N}]+/gu, "-")}`,
      );
      yield* fileSystem.makeDirectory(folder, { recursive: true });
      const input = ["-t", String(STUDIED_SECONDS), "-i", file];
      const paletteFile = path.join(folder, "colors.rgb");
      const [scenes] = yield* Effect.all(
        [
          ffmpeg.run([
            ...input,
            "-an",
            "-vf",
            "scale=320:-2,select='gt(scene,0.28)',showinfo",
            "-f",
            "null",
            "-",
          ]),
          ffmpeg.run([
            ...input,
            "-an",
            "-vf",
            "fps=1,scale=96:-2,palettegen=max_colors=10:reserve_transparent=0",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "rgb24",
            paletteFile,
          ]),
        ],
        { concurrency: 2 },
      );
      const cutsMs = sceneCuts(scenes, durationMs);
      const tiles = SHEET.columns * SHEET.rows;
      const sheets = yield* Effect.forEach(
        sheetTimes(cutsMs, durationMs, tiles),
        Effect.fnUntraced(function* (timesMs, index) {
          const target = path.join(folder, `sheet-${index + 1}.jpg`);
          yield* ffmpeg.run([
            ...timesMs.flatMap((ms) => ["-ss", (ms / 1_000).toFixed(3), "-i", file]),
            "-filter_complex",
            [
              ...timesMs.map(
                (_, tile) =>
                  `[${tile}:v]trim=end_frame=1,scale=${SHEET.tile}:-2,setsar=1,setpts=PTS-STARTPTS[t${tile}]`,
              ),
              `${timesMs.map((_, tile) => `[t${tile}]`).join("")}concat=n=${timesMs.length}:v=1,tile=${SHEET.columns}x${SHEET.rows}:padding=6[sheet]`,
            ].join(";"),
            "-map",
            "[sheet]",
            "-frames:v",
            "1",
            "-q:v",
            "4",
            target,
          ]);
          return { path: target, timesMs };
        }),
        { concurrency: 2 },
      );
      const strips = yield* Effect.forEach(
        stripStarts(cutsMs, durationMs),
        Effect.fnUntraced(function* (startMs, index) {
          const target = path.join(folder, `motion-${index + 1}.jpg`);
          yield* ffmpeg.run([
            "-ss",
            (startMs / 1_000).toFixed(3),
            "-i",
            file,
            "-vf",
            `fps=${STRIP.perSecond},scale=${STRIP.tile}:-2,tile=5x${STRIP.frames / 5}:padding=6`,
            "-frames:v",
            "1",
            "-q:v",
            "4",
            target,
          ]);
          return { path: target, startMs };
        }),
        { concurrency: 2 },
      );
      return {
        mediaKey,
        format: probe.height > probe.width ? ("vertical" as const) : ("horizontal" as const),
        durationMs: probe.durationMs,
        cutsMs,
        averageShotMs: Math.round(durationMs / (cutsMs.length + 1)),
        colors: colorsOf(yield* fileSystem.readFile(paletteFile)),
        sheets,
        strips,
      };
    },
    Effect.catchTags({ PlatformError: unwritable }),
  );

  return VideoReferences.of({ download, study });
});

export const layer = Layer.effect(VideoReferences, make);

function unwritable(cause: unknown) {
  return Effect.fail(
    new VideoError({
      code: "failed",
      message: "The project folder could not be read or written.",
      cause,
    }),
  );
}
