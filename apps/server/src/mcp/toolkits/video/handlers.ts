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
    place: VideoStudio.VideoPlace & { readonly title: string },
  ) => Effect.Effect<A, VideoError, R>,
) {
  const { caller } = yield* loadCaller();
  const root = caller === undefined ? undefined : yield* threadFolder(caller);
  if (caller === undefined || root === undefined) {
    return yield* new OrchestratorMcpFailure({
      code: "invalid_request",
      message: "This thread has no project folder.",
    });
  }
  const studio = yield* VideoStudio.VideoStudio;
  const place = { root, videoId: caller.id, title: caller.title };
  return yield* use(studio, place).pipe(Effect.mapError(toFailure));
});

export const layer = McpToolAccess.toLayer(VideoToolkit, {
  video_guide: McpToolAccess.readsAsCaller(() =>
    inProject((studio) => studio.guide.pipe(Effect.map((guide) => ({ guide })))),
  ),
  video_list_media: McpToolAccess.readsAsCaller(() =>
    inProject((studio, place) =>
      studio.project(place).pipe(Effect.map(({ media }) => ({ media }))),
    ),
  ),
  video_ingest: McpToolAccess.actsAsCaller(({ mediaKey }) =>
    inProject((studio, { root }) =>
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
    inProject((studio, { root }) =>
      studio.media(root, mediaKey).pipe(
        Effect.map(({ transcript }) => ({
          transcript: phraseLines(transcript?.words ?? [], transcript?.pauses ?? []),
          pauses: transcript?.pauses ?? [],
        })),
      ),
    ),
  ),
  video_extract_frames: McpToolAccess.readsAsCaller(({ mediaKey, timesMs }) =>
    inProject((studio, { root }) =>
      studio.extractFrames(root, mediaKey, timesMs).pipe(Effect.map((frames) => ({ frames }))),
    ),
  ),
  video_list_versions: McpToolAccess.readsAsCaller(() =>
    inProject((studio, place) =>
      studio.project(place).pipe(Effect.map(({ versions }) => ({ versions }))),
    ),
  ),
  video_read_version: McpToolAccess.readsAsCaller(({ version }) =>
    inProject((studio, place) =>
      studio.readVersion(place, version).pipe(Effect.map(({ sources: _, ...stored }) => stored)),
    ),
  ),
  video_write_version: McpToolAccess.actsAsCaller(({ timeline: spec, dryRun, ...draft }) =>
    inProject((studio, place) =>
      Effect.gen(function* () {
        const written =
          dryRun === true
            ? { meta: null, ...(yield* studio.checkVersion(place, { ...draft, spec })) }
            : yield* studio.writeVersion(place, { ...draft, spec });
        return {
          version: written.meta?.version ?? null,
          durationMs: written.timeline.durationMs,
          script: written.shots
            .map(
              ({ id, role, startMs, endMs, text }) =>
                `${role ?? "segment"} ${id} ${startMs}-${endMs} | ${text}`,
            )
            .join("\n"),
        };
      }),
    ),
  ),
  video_render_qc: McpToolAccess.readsAsCaller(({ version }) =>
    inProject((studio, place) =>
      studio.renderQc(place, version).pipe(Effect.map((frames) => ({ frames }))),
    ),
  ),
  video_export_mp4: McpToolAccess.actsAsCaller(({ version }) =>
    inProject((studio, place) =>
      studio.exportVersion(place, version, place.title).pipe(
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
  const phrases: Array<Array<VideoWord & { readonly index: number }>> = [];
  for (const [index, word] of words.entries()) {
    const phrase = phrases.at(-1);
    const previous = phrase?.at(-1);
    const continues =
      phrase !== undefined &&
      previous !== undefined &&
      !SENTENCE_END.test(previous.text) &&
      !pauses.some((pause) => pause.startMs >= previous.endMs && pause.endMs <= word.startMs);
    if (continues) phrase.push({ ...word, index });
    else phrases.push([{ ...word, index }]);
  }
  return phrases
    .map((phrase) => {
      const spoken = phrase.map(({ text, index }) => `${index}:${text}`).join(" ");
      return `${phrase[0]?.startMs}-${phrase.at(-1)?.endMs} | ${spoken}`;
    })
    .join("\n");
}
