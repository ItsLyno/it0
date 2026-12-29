import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import type { VideoError, VideoPause, VideoWord } from "@t3tools/contracts/video";
import { SFX_CATALOG } from "@t3tools/video-runtime/media";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import * as VideoReferences from "../../../video/VideoReferences.ts";
import * as VideoStudio from "../../../video/VideoStudio.ts";
import * as VideoStyles from "../../../video/VideoStyles.ts";
import { threadFolder } from "../../../video/threadFolder.ts";
import { SENTENCE_END } from "../../../video/timeline.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { loadCaller } from "../../threadAccess.ts";
import { VideoToolkit } from "./tools.ts";

const ANSWER_WITHIN = "50 seconds";

const toFailure = (error: VideoError) =>
  new OrchestratorMcpFailure({
    code: error.code === "failed" ? "orchestration_error" : "invalid_request",
    message: error.message,
  });

const inProject = Effect.fn("VideoToolkit.inProject")(function* <A, R>(
  use: (
    studio: VideoStudio.VideoStudio["Service"],
    place: VideoStudio.VideoPlace & {
      readonly title: string;
      readonly runId: string | undefined;
    },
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
  const place = {
    root,
    videoId: caller.id,
    title: caller.title,
    runId: caller.activeRunId ?? undefined,
  };
  return yield* use(studio, place).pipe(Effect.mapError(toFailure));
});

const DEFAULT_POSTER_MS = 1_300;

const withStyles = Effect.fn("VideoToolkit.withStyles")(function* <A>(
  use: (styles: VideoStyles.VideoStyles["Service"]) => Effect.Effect<A, VideoError>,
) {
  return yield* use(yield* VideoStyles.VideoStyles).pipe(Effect.mapError(toFailure));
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
          transcript: formatTranscript(transcript?.words ?? [], transcript?.pauses ?? []),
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
  video_list_styles: McpToolAccess.readsAsCaller(() =>
    withStyles((styles) =>
      styles.list.pipe(
        Effect.map((all) => ({
          styles: all.map(({ posterFile: _, clipFile: __, ...style }) => style),
        })),
      ),
    ),
  ),
  video_list_sfx: McpToolAccess.readsAsCaller(({ category }) =>
    Effect.succeed({
      sounds: SFX_CATALOG.filter(
        (entry) => category === undefined || entry.category === category,
      ).map(({ file: _, ...item }) => item),
    }),
  ),
  video_read_style: McpToolAccess.readsAsCaller(({ style }) =>
    withStyles((styles) => styles.read(style)),
  ),
  video_study_reference: McpToolAccess.actsAsCaller(({ source }) =>
    inProject((_, { root }) =>
      Effect.gen(function* () {
        const references = yield* VideoReferences.VideoReferences;
        const mediaKey =
          "url" in source ? yield* references.download(root, source.url) : source.mediaKey;
        return yield* references.study(root, mediaKey);
      }).pipe(
        Effect.timeoutOption(ANSWER_WITHIN),
        Effect.map(
          Option.match({
            onNone: () => ({ status: "running" as const }),
            onSome: (reference) => ({ status: "ready" as const, ...reference }),
          }),
        ),
      ),
    ),
  ),
  video_save_style: McpToolAccess.actsAsCaller(({ posterMs = DEFAULT_POSTER_MS, ...style }) =>
    withStyles((styles) => styles.save({ ...style, posterMs })),
  ),
  video_write_version: McpToolAccess.actsAsCaller(({ timeline: spec, dryRun, ...draft }) =>
    inProject((studio, place) =>
      Effect.gen(function* () {
        const fullDraft = { ...draft, spec, runId: place.runId };
        const written =
          dryRun === true
            ? { meta: null, ...(yield* studio.checkVersion(place, fullDraft)) }
            : yield* studio.writeVersion(place, fullDraft);
        return {
          version: written.meta?.version ?? null,
          durationMs: written.timeline.durationMs,
          script: written.shots
            .map(
              ({ id, role, startMs, endMs, text }) =>
                `${role ?? "segment"} ${id} ${startMs}-${endMs} | ${text}`,
            )
            .join("\n"),
          warnings: [...written.warnings],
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

const PAUSE_BOUNDARY_TOLERANCE_MS = 80;
const MID_SENTENCE_BREAK_PAUSE_MS = 1_000;

function pauseBetween(
  pauses: ReadonlyArray<VideoPause>,
  fromMs: number,
  toMs: number,
): VideoPause | undefined {
  return pauses.find(
    (pause) =>
      pause.startMs >= fromMs - PAUSE_BOUNDARY_TOLERANCE_MS &&
      pause.endMs <= toMs + PAUSE_BOUNDARY_TOLERANCE_MS,
  );
}

export function formatTranscript(
  words: ReadonlyArray<VideoWord>,
  pauses: ReadonlyArray<VideoPause>,
): string {
  const phrases: Array<Array<VideoWord & { readonly index: number }>> = [];
  for (const [index, word] of words.entries()) {
    const phrase = phrases.at(-1);
    const previous = phrase?.at(-1);
    const gapPause = previous ? pauseBetween(pauses, previous.endMs, word.startMs) : undefined;
    const isLongDeadAir =
      gapPause !== undefined && gapPause.endMs - gapPause.startMs >= MID_SENTENCE_BREAK_PAUSE_MS;
    const continues =
      phrase !== undefined &&
      previous !== undefined &&
      !SENTENCE_END.test(previous.text) &&
      !isLongDeadAir;
    if (continues) phrase.push({ ...word, index });
    else phrases.push([{ ...word, index }]);
  }
  const lines: Array<string> = [];
  for (const [index, phrase] of phrases.entries()) {
    const previousLast = phrases[index - 1]?.at(-1);
    const currentFirst = phrase[0];
    if (previousLast && currentFirst) {
      const pause = pauseBetween(pauses, previousLast.endMs, currentFirst.startMs);
      if (pause) {
        const isCleanBoundary =
          SENTENCE_END.test(previousLast.text) ||
          pause.endMs - pause.startMs >= MID_SENTENCE_BREAK_PAUSE_MS;
        if (isCleanBoundary) lines.push(`[pause ${pause.endMs - pause.startMs}ms]`);
      }
    }
    const spoken = phrase.map(({ text, index: wordIndex }) => `${wordIndex}:${text}`).join(" ");
    lines.push(`${phrase[0]?.startMs}-${phrase.at(-1)?.endMs} | ${spoken}`);
  }
  return lines.join("\n");
}
