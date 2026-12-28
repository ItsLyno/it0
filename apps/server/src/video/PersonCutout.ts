import {
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
  VideoError,
  type CompositionTimeline,
} from "@t3tools/contracts/video";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Semaphore from "effect/Semaphore";

import * as ProcessRunner from "../processRunner.ts";
import * as Ffmpeg from "./Ffmpeg.ts";
import type { IngestedMedia } from "./VideoMedia.ts";
import { bundledVideoDirectory, runtimeDirectory } from "./runtimeDirectory.ts";

const RANGE_STEP_MS = 1_000;
const JOIN_WITHIN_MS = 1_000;
const SOFT_EDGE = "format=gray,erosion,erosion,gblur=sigma=0.8";

export type CutoutRange = {
  readonly mediaKey: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly segmentIds: ReadonlyArray<string>;
};

export type PersonClip = { readonly path: string; readonly startsAtMs: number };
export type PeopleClips = ReadonlyMap<string, PersonClip>;

export function cutoutRanges({
  segments,
}: Pick<CompositionTimeline, "segments">): ReadonlyArray<CutoutRange> {
  const ranges: Array<CutoutRange> = [];
  const wanted = segments
    .filter(({ cutout }) => cutout)
    .toSorted((a, b) => a.mediaKey.localeCompare(b.mediaKey) || a.sourceStartMs - b.sourceStartMs);
  for (const { id, mediaKey, sourceStartMs, sourceEndMs } of wanted) {
    const startMs = Math.floor(sourceStartMs / RANGE_STEP_MS) * RANGE_STEP_MS;
    const endMs = Math.ceil(sourceEndMs / RANGE_STEP_MS) * RANGE_STEP_MS;
    const last = ranges.at(-1);
    if (last?.mediaKey === mediaKey && startMs - last.endMs <= JOIN_WITHIN_MS) {
      ranges[ranges.length - 1] = {
        ...last,
        endMs: Math.max(last.endMs, endMs),
        segmentIds: [...last.segmentIds, id],
      };
    } else ranges.push({ mediaKey, startMs, endMs, segmentIds: [id] });
  }
  return ranges;
}

export class PersonCutout extends Context.Service<
  PersonCutout,
  {
    readonly cut: (
      media: IngestedMedia,
      range: CutoutRange,
    ) => Effect.Effect<PersonClip, VideoError>;
  }
>()("t3/video/PersonCutout") {}

const make = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const runner = yield* ProcessRunner.ProcessRunner;
  const ffmpeg = yield* Ffmpeg.Ffmpeg;
  const platform = yield* HostProcess.Platform;
  const directory = yield* runtimeDirectory;
  const bundled = yield* bundledVideoDirectory;
  const oneAtATime = yield* Semaphore.make(1);

  const exec = Effect.fn("PersonCutout.exec")(function* (
    command: string,
    args: ReadonlyArray<string>,
    failure: string,
  ) {
    const result = yield* runner
      .run({ command, args, timeout: "1 hour", outputMode: "truncate" })
      .pipe(
        Effect.mapError(
          (cause) => new VideoError({ code: "tool_missing", message: failure, cause }),
        ),
      );
    if (result.code !== 0) {
      return yield* new VideoError({
        code: "failed",
        message: failure,
        cause: result.stderr.slice(-2_000),
      });
    }
  });

  const modifiedAt = (file: string) =>
    fileSystem.stat(file).pipe(
      Effect.map(({ mtime }) => (mtime._tag === "Some" ? mtime.value.getTime() : 0)),
      Effect.orElseSucceed(() => 0),
    );

  const matteTool = Effect.fn("PersonCutout.matteTool")(function* () {
    if (platform !== "darwin") {
      return yield* new VideoError({
        code: "tool_missing",
        message:
          "People can be cut out of the background only on a Mac. Leave out cutout and scenes behind the person.",
      });
    }
    if (bundled) return path.join(bundled, "bin", "person-matte");
    if (directory === undefined) {
      return yield* new VideoError({
        code: "tool_missing",
        message: "Cutting people out needs an it0base source checkout.",
      });
    }
    const source = path.join(directory, "native", "PersonMatte.swift");
    const tool = path.join(directory, "dist", "person-matte");
    if ((yield* modifiedAt(tool)) >= (yield* modifiedAt(source))) return tool;
    const partial = `${tool}.part`;
    yield* fileSystem.makeDirectory(path.dirname(tool), { recursive: true });
    yield* exec(
      "xcrun",
      ["swiftc", "-O", "-swift-version", "5", "-parse-as-library", source, "-o", partial],
      "The tool that cuts people out could not be built. Install the Xcode Command Line Tools and try again.",
    );
    yield* fileSystem.rename(partial, tool);
    return tool;
  });

  const cut: PersonCutout["Service"]["cut"] = Effect.fn("PersonCutout.cut")(
    function* (media, { startMs, endMs }) {
      const folder = path.join(path.dirname(media.filmstripFile), "people");
      const target = path.join(folder, `${startMs}-${endMs}.webm`);
      const clip = { path: target, startsAtMs: startMs };
      if (yield* fileSystem.exists(target)) return clip;
      const tool = yield* matteTool();
      yield* fileSystem.makeDirectory(folder, { recursive: true });
      const work = yield* fileSystem.makeTempDirectoryScoped({
        directory: folder,
        prefix: "part-",
      });
      const picture = path.join(work, "picture.mp4");
      const mask = path.join(work, "mask.mov");
      const person = path.join(work, "person.webm");
      const { width, height } = media.probe;
      const cover = Math.min(1, Math.max(VIDEO_WIDTH / width, VIDEO_HEIGHT / height));
      yield* ffmpeg.run([
        ...Ffmpeg.MAC_DECODER,
        "-ss",
        String(startMs / 1_000),
        "-t",
        String((endMs - startMs) / 1_000),
        "-i",
        media.file,
        "-an",
        "-vf",
        `scale=${Math.ceil((width * cover) / 2) * 2}:-2,fps=30`,
        ...Ffmpeg.flags("-c:v libx264 -preset veryfast -crf 14 -pix_fmt yuv420p"),
        picture,
      ]);
      yield* exec(tool, [picture, mask], "The people in this clip could not be cut out.");
      yield* ffmpeg.run([
        "-i",
        picture,
        "-i",
        mask,
        "-filter_complex",
        `[1:v]${SOFT_EDGE}[mask];[0:v][mask]alphamerge,format=yuva420p[person]`,
        "-map",
        "[person]",
        ...Ffmpeg.flags("-c:v libvpx-vp9 -deadline realtime -cpu-used 6 -row-mt 1"),
        ...Ffmpeg.flags("-b:v 0 -crf 22 -g 30 -auto-alt-ref 0"),
        person,
      ]);
      yield* fileSystem.rename(person, target);
      return clip;
    },
    Effect.scoped,
    Effect.catchTags({
      PlatformError: (cause) =>
        Effect.fail(
          new VideoError({
            code: "failed",
            message: "The cut-out person could not be saved.",
            cause,
          }),
        ),
    }),
    oneAtATime.withPermits(1),
  );

  return PersonCutout.of({ cut });
});

export const layer = Layer.effect(PersonCutout, make);
