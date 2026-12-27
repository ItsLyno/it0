import {
  VIDEO_FPS,
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
  type CompositionTimeline,
  type PlacedCutaway,
  type PlacedSegment,
  type VideoPause,
  type VideoProbe,
  type VideoTimelineSpec,
  type VideoTranscript,
  type VideoWord,
  type VideoZoom,
} from "@t3tools/contracts/video";

export const PAUSE_MIN_MS = 350;
const PAUSE_EDGE_MS = 70;
const FRAME_MS = 1_000 / VIDEO_FPS;
const NO_ZOOM: VideoZoom = { fromPermille: 1_000, toPermille: 1_000 };
const FULL_FRAME = { x: 0, y: 0, width: VIDEO_WIDTH, height: VIDEO_HEIGHT };
const DEFAULT_FRAME = { x: 90, y: 400, width: 900, height: 506 };

type Range = { readonly startMs: number; readonly endMs: number };
type SpecSegment = VideoTimelineSpec["segments"][number];

export type VideoSource = {
  readonly probe: VideoProbe;
  readonly transcript: VideoTranscript | null;
};

export type CompiledTimeline =
  | { readonly ok: true; readonly timeline: CompositionTimeline }
  | { readonly ok: false; readonly issues: ReadonlyArray<string> };

export function compileTimeline(
  spec: VideoTimelineSpec,
  sources: ReadonlyMap<string, VideoSource>,
): CompiledTimeline {
  const sourceIssues = findSourceIssues(spec, sources);
  if (sourceIssues.length > 0) return { ok: false, issues: sourceIssues };

  const segments: Array<PlacedSegment> = [];
  const words: Array<VideoWord> = [];
  let atMs = 0;
  for (const segment of spec.segments) {
    const transcript = sources.get(segment.mediaKey)?.transcript ?? null;
    const ranges = keptRanges(segment, transcript?.pauses ?? []);
    const zooms = splitZoom(segment.zoom ?? NO_ZOOM, ranges);
    for (const [index, range] of ranges.entries()) {
      segments.push({
        id: index === 0 ? segment.id : `${segment.id}_${index + 1}`,
        mediaKey: segment.mediaKey,
        sourceStartMs: range.startMs,
        sourceEndMs: range.endMs,
        atMs,
        cropCenterXPermille: segment.cropCenterXPermille ?? 500,
        zoom: zooms[index] ?? NO_ZOOM,
      });
      words.push(...placeWords(transcript?.words ?? [], range, atMs));
      atMs += range.endMs - range.startMs;
    }
  }

  const issues = findOverruns(spec, atMs);
  if (issues.length > 0) return { ok: false, issues };
  return {
    ok: true,
    timeline: {
      fps: VIDEO_FPS,
      width: VIDEO_WIDTH,
      height: VIDEO_HEIGHT,
      durationMs: atMs,
      segments,
      cutaways: (spec.cutaways ?? []).map(placeCutaway),
      slots: (spec.slots ?? []).map(({ id, startMs, durationMs, content }) => ({
        id,
        startMs,
        endMs: startMs + durationMs,
        content,
      })),
      words,
    },
  };
}

export function clipWordsToSpeech(
  words: ReadonlyArray<VideoWord>,
  pauses: ReadonlyArray<VideoPause>,
): Array<VideoWord> {
  return words.map((word) => {
    let { startMs, endMs } = word;
    for (const pause of pauses) {
      if (startMs >= pause.startMs && startMs < pause.endMs) startMs = pause.endMs;
      else if (startMs < pause.startMs && endMs > pause.startMs) endMs = pause.startMs;
    }
    return { text: word.text, startMs, endMs: Math.max(startMs, endMs) };
  });
}

export function outputWordAt(words: ReadonlyArray<VideoWord>, timeMs: number): string | null {
  return words.findLast((word) => word.startMs <= timeMs)?.text ?? null;
}

function findSourceIssues(
  spec: VideoTimelineSpec,
  sources: ReadonlyMap<string, VideoSource>,
): Array<string> {
  const issues: Array<string> = [];
  const seen = new Set<string>();
  const checkId = (kind: string, id: string) => {
    if (seen.has(id)) issues.push(`${kind} ${id}: the id is used twice`);
    seen.add(id);
  };
  const missing = (key: string) => `${key} is not ingested; call video_ingest first`;

  for (const { id, mediaKey, sourceStartMs, sourceEndMs } of spec.segments) {
    checkId("segment", id);
    const source = sources.get(mediaKey);
    if (!source) issues.push(`segment ${id}: ${missing(mediaKey)}`);
    else if (source.probe.kind === "audio")
      issues.push(`segment ${id}: ${mediaKey} has no picture`);
    else if (sourceEndMs - sourceStartMs < FRAME_MS) {
      issues.push(`segment ${id}: sourceEndMs must be at least one frame after sourceStartMs`);
    } else if (source.probe.kind === "video" && sourceEndMs > source.probe.durationMs) {
      issues.push(
        `segment ${id}: ${sourceStartMs}-${sourceEndMs} ms is outside ${mediaKey}, which lasts ${source.probe.durationMs} ms`,
      );
    }
  }
  for (const { id, mediaKey, sourceStartMs = 0, durationMs } of spec.cutaways ?? []) {
    checkId("cutaway", id);
    const source = sources.get(mediaKey);
    if (!source) issues.push(`cutaway ${id}: ${missing(mediaKey)}`);
    else if (source.probe.kind === "audio")
      issues.push(`cutaway ${id}: ${mediaKey} has no picture`);
    else if (
      source.probe.kind === "video" &&
      sourceStartMs + durationMs > source.probe.durationMs
    ) {
      const left = Math.max(0, source.probe.durationMs - sourceStartMs);
      issues.push(
        `cutaway ${id}: ${mediaKey} has ${left} ms of footage from ${sourceStartMs} ms, not ${durationMs}`,
      );
    }
  }
  for (const { id } of spec.slots ?? []) checkId("slot", id);
  return issues;
}

function findOverruns(spec: VideoTimelineSpec, durationMs: number): Array<string> {
  const placed = [
    ...(spec.cutaways ?? []).map((cutaway) => ({ kind: "cutaway", ...cutaway })),
    ...(spec.slots ?? []).map((slot) => ({ kind: "slot", ...slot })),
  ];
  return placed
    .filter((item) => item.startMs + item.durationMs > durationMs)
    .map(
      (item) =>
        `${item.kind} ${item.id}: ends at ${item.startMs + item.durationMs} ms, after the cut, which lasts ${durationMs} ms`,
    );
}

function keptRanges(segment: SpecSegment, pauses: ReadonlyArray<VideoPause>): Array<Range> {
  const whole = { startMs: segment.sourceStartMs, endMs: segment.sourceEndMs };
  if (segment.keepPauses) return [whole];
  const ranges: Array<Range> = [];
  let from = whole.startMs;
  for (const pause of pauses) {
    if (pause.endMs - pause.startMs <= PAUSE_MIN_MS) continue;
    const cutStart = Math.max(from, pause.startMs + PAUSE_EDGE_MS);
    const cutEnd = Math.min(whole.endMs, pause.endMs - PAUSE_EDGE_MS);
    if (cutEnd <= cutStart) continue;
    ranges.push({ startMs: from, endMs: cutStart });
    from = cutEnd;
  }
  ranges.push({ startMs: from, endMs: whole.endMs });
  const visible = ranges.filter((range) => range.endMs - range.startMs >= FRAME_MS);
  return visible.length > 0 ? visible : [whole];
}

function splitZoom(zoom: VideoZoom, ranges: ReadonlyArray<Range>): Array<VideoZoom> {
  const total = ranges.reduce((sum, range) => sum + range.endMs - range.startMs, 0);
  const zoomAt = (playedMs: number) =>
    Math.round(zoom.fromPermille + ((zoom.toPermille - zoom.fromPermille) * playedMs) / total);
  let playedMs = 0;
  return ranges.map((range) => {
    const fromPermille = zoomAt(playedMs);
    playedMs += range.endMs - range.startMs;
    return { fromPermille, toPermille: zoomAt(playedMs) };
  });
}

function placeWords(words: ReadonlyArray<VideoWord>, range: Range, atMs: number) {
  return words
    .filter((word) => {
      const middle = (word.startMs + word.endMs) / 2;
      return middle >= range.startMs && middle < range.endMs;
    })
    .map((word) => ({
      text: word.text,
      startMs: atMs + Math.max(word.startMs, range.startMs) - range.startMs,
      endMs: atMs + Math.min(word.endMs, range.endMs) - range.startMs,
    }));
}

function placeCutaway(cutaway: NonNullable<VideoTimelineSpec["cutaways"]>[number]): PlacedCutaway {
  const { id, mediaKey, layout, startMs, durationMs } = cutaway;
  return {
    id,
    mediaKey,
    layout,
    sourceStartMs: cutaway.sourceStartMs ?? 0,
    startMs,
    endMs: startMs + durationMs,
    rect: cutaway.rect ?? (layout === "fullscreen" ? FULL_FRAME : DEFAULT_FRAME),
    zoom: cutaway.zoom ?? NO_ZOOM,
  };
}
