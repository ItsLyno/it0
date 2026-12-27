import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import type { VideoError, VideoPause, VideoWord } from "@t3tools/contracts/video";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import * as VideoStudio from "../../../video/VideoStudio.ts";
import { threadFolder } from "../../../video/threadFolder.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { loadCaller } from "../../threadAccess.ts";
import { VideoToolkit } from "./tools.ts";

const ANSWER_WITHIN = "50 seconds";
const SENTENCE_END = /[.!?…]$/u;

const toFailure = (error: VideoError) =>
  new OrchestratorMcpFailure({
    code: error.code === "failed" ? "orchestration_error" : "invalid_request",
    message: error.message,
  });

const inProject = Effect.fn("VideoToolkit.inProject")(function* <A, R>(
  use: (
    studio: VideoStudio.VideoStudio["Service"],
    root: string,
  ) => Effect.Effect<A, VideoError, R>,
) {
  const { caller } = yield* loadCaller();
  const root = caller === undefined ? undefined : yield* threadFolder(caller);
  if (root === undefined) {
    return yield* new OrchestratorMcpFailure({
      code: "invalid_request",
      message: "This thread has no project folder.",
    });
  }
  const studio = yield* VideoStudio.VideoStudio;
  return yield* use(studio, root).pipe(Effect.mapError(toFailure));
});

export const layer = McpToolAccess.toLayer(VideoToolkit, {
  video_guide: McpToolAccess.readsAsCaller(() =>
    inProject((studio) => studio.guide.pipe(Effect.map((guide) => ({ guide })))),
  ),
  video_list_media: McpToolAccess.readsAsCaller(() =>
    inProject((studio, root) => studio.project(root).pipe(Effect.map(({ media }) => ({ media })))),
  ),
  video_ingest: McpToolAccess.actsAsCaller(({ mediaKey }) =>
    inProject((studio, root) =>
      studio.ingest(root, mediaKey).pipe(
        Effect.timeoutOption(ANSWER_WITHIN),
        Effect.map(
          Option.match({
            onNone: () => ({ status: "running" as const }),
            onSome: ({ probe, transcript }) => ({
              status: "ready" as const,
              probe,
              words: transcript?.words.length ?? 0,
            }),
          }),
        ),
      ),
    ),
  ),
  video_get_transcript: McpToolAccess.readsAsCaller(({ mediaKey }) =>
    inProject((studio, root) =>
      studio.media(root, mediaKey).pipe(
        Effect.map(({ transcript }) => ({
          transcript: phraseLines(transcript?.words ?? [], transcript?.pauses ?? []),
          pauses: transcript?.pauses ?? [],
        })),
      ),
    ),
  ),
  video_extract_frames: McpToolAccess.readsAsCaller(({ mediaKey, timesMs }) =>
    inProject((studio, root) =>
      studio.extractFrames(root, mediaKey, timesMs).pipe(Effect.map((frames) => ({ frames }))),
    ),
  ),
  video_list_versions: McpToolAccess.readsAsCaller(() =>
    inProject((studio, root) =>
      studio.project(root).pipe(Effect.map(({ versions }) => ({ versions }))),
    ),
  ),
  video_read_version: McpToolAccess.readsAsCaller(({ version }) =>
    inProject((studio, root) =>
      studio.readVersion(root, version).pipe(Effect.map(({ sources: _, ...stored }) => stored)),
    ),
  ),
  video_write_version: McpToolAccess.actsAsCaller(({ timeline: spec, dryRun, ...draft }) =>
    inProject((studio, root) =>
      Effect.gen(function* () {
        const written =
          dryRun === true
            ? { meta: null, timeline: yield* studio.checkVersion(root, { ...draft, spec }) }
            : yield* studio.writeVersion(root, { ...draft, spec });
        const { durationMs, segments, words } = written.timeline;
        return {
          version: written.meta?.version ?? null,
          durationMs,
          segments: segments.map(
            ({ id, atMs, sourceStartMs, sourceEndMs }) =>
              `${id}: source ${sourceStartMs}-${sourceEndMs} plays at ${atMs}`,
          ),
          words: phraseLines(words, []),
        };
      }),
    ),
  ),
  video_render_qc: McpToolAccess.readsAsCaller(({ version }) =>
    inProject((studio, root) =>
      studio.renderQc(root, version).pipe(Effect.map((frames) => ({ frames }))),
    ),
  ),
  video_export_mp4: McpToolAccess.actsAsCaller(({ version }) =>
    inProject((studio, root) =>
      studio.exportVersion(root, version).pipe(
        Effect.timeoutOption(ANSWER_WITHIN),
        Effect.map(
          Option.match({
            onNone: () => ({ status: "running" as const }),
            onSome: (path) => ({ status: "done" as const, path }),
          }),
        ),
      ),
    ),
  ),
});

function phraseLines(words: ReadonlyArray<VideoWord>, pauses: ReadonlyArray<VideoPause>): string {
  const phrases: Array<Array<VideoWord>> = [];
  for (const word of words) {
    const phrase = phrases.at(-1);
    const previous = phrase?.at(-1);
    const continues =
      phrase !== undefined &&
      previous !== undefined &&
      !SENTENCE_END.test(previous.text) &&
      !pauses.some((pause) => pause.startMs >= previous.endMs && pause.endMs <= word.startMs);
    if (continues) phrase.push(word);
    else phrases.push([word]);
  }
  return phrases
    .map((phrase) => {
      const spoken = phrase.map(({ text, startMs }) => `${text}@${startMs}`).join(" ");
      return `${phrase[0]?.startMs}-${phrase.at(-1)?.endMs} | ${spoken}`;
    })
    .join("\n");
}
