import {
  VIDEO_FPS,
  VIDEO_FRAMES,
  VIDEO_MIN_SLOT_MS,
  type CompositionTimeline,
  type PlacedCutaway,
  type PlacedSegment,
  type PlacedSlotContent,
  type VideoFormat,
  type VideoPause,
  type VideoProbe,
  type VideoSegmentRole,
  type VideoTimelineSpec,
  type VideoTranscript,
  type VideoWord,
  type VideoZoom,
} from "@t3tools/contracts/video";
import { soundDurationMs, soundSyncMs } from "@t3tools/video-runtime/media";

export const PAUSE_MIN_MS = 900;
export const SENTENCE_END = /[.!?…]$/u;
const PAUSE_TOUCH_MS = 80;
const PAUSE_GUARD_MS = 20;
const TIGHT_LEAD_MS = 40;
const TIGHT_TAIL_MS = 60;
const TIGHT_CUT_GAP_MS = 80;
const MIN_PIECE_BETWEEN_AUTO_CUTS_MS = 1_800;
const FORCE_CUT_PAUSE_MS = 1_500;
const CHOPPY_MIN_CUTS = 3;
const CHOPPY_MAX_AVG_SHOT_MS = 3_000;
const SLOT_REACHES_EDGE_MS = 300;
const END_HOLD_MS = 800;
const SAID_NEXT_WITHIN_MS = 1_000;
const SAID_NEXT_WORDS = 14;
const FRAME_MS = 1_000 / VIDEO_FPS;
const NO_ZOOM: VideoZoom = { fromPermille: 1_000, toPermille: 1_000 };
const DEFAULT_FRAMES = {
  vertical: { x: 90, y: 400, width: 900, height: 506 },
  horizontal: { x: 960, y: 270, width: 840, height: 540 },
} as const;

export type PausePolicy = {
  readonly minPauseMs: number;
  readonly tailMs: number;
  readonly leadMs: number;
  readonly minSavingsMs: number;
};

const DEPTH_STYLES = new Set([
  "parallax",
  "marquee",
  "helix",
  "impact",
  "gilded",
  "layercut",
  "billboard",
  "spiral",
  "eclipse",
  "aurora",
]);

export type TimelineOptions = {
  readonly style?: string | null | undefined;
  readonly pace?: number | undefined;
};

export function pausePolicy(pace = 0.5): PausePolicy {
  const clamped = Math.max(0, Math.min(1, pace));
  const lerp = (calm: number, balanced: number, fast: number) =>
    Math.round(
      clamped <= 0.5
        ? calm + (balanced - calm) * (clamped * 2)
        : balanced + (fast - balanced) * ((clamped - 0.5) * 2),
    );
  return {
    minPauseMs: lerp(1_250, PAUSE_MIN_MS, 650),
    tailMs: lerp(240, 200, 150),
    leadMs: lerp(200, 160, 120),
    minSavingsMs: lerp(500, 400, 260),
  };
}

type Range = { readonly startMs: number; readonly endMs: number };
type SpecSegment = VideoTimelineSpec["segments"][number];
type SpokenSegment = Extract<SpecSegment, { firstWord: number }>;
type SpecCutaway = NonNullable<VideoTimelineSpec["cutaways"]>[number];
type SpecSlot = NonNullable<VideoTimelineSpec["slots"]>[number];
type SpecSteps = Extract<SpecSlot["content"], { kind: "scene" }>["steps"];
type OverWords = Extract<SpecSlot, { over: unknown }>["over"];
type Placed<Item> = { readonly item: Item } & Range;

export type VideoSource = {
  readonly probe: VideoProbe;
  readonly transcript: VideoTranscript | null;
};

/** A segment as the viewer meets it, in output time. */
export type Shot = Range & {
  readonly id: string;
  readonly role: VideoSegmentRole | null;
  readonly text: string;
};

export type CompiledTimeline =
  | {
      readonly ok: true;
      readonly timeline: CompositionTimeline;
      readonly shots: ReadonlyArray<Shot>;
      readonly warnings: ReadonlyArray<string>;
    }
  | { readonly ok: false; readonly issues: ReadonlyArray<string> };

export function compileTimeline(
  spec: VideoTimelineSpec,
  sources: ReadonlyMap<string, VideoSource>,
  options: TimelineOptions = {},
): CompiledTimeline {
  const sourceIssues = findSourceIssues(spec, sources);
  if (sourceIssues.length > 0) return { ok: false, issues: sourceIssues };

  const format = spec.format ?? "vertical";
  const policy = pausePolicy(options.pace);
  const segments: Array<PlacedSegment> = [];
  const placedShots: Array<PlacedShot> = [];
  let atMs = 0;
  for (const [segmentIndex, segment] of spec.segments.entries()) {
    const source = sources.get(segment.mediaKey);
    const kept = keptWords(segment, source?.transcript?.words ?? []);
    const joinPrev = isSeamlessBoundary(spec.segments[segmentIndex - 1], segment, source, policy);
    const joinNext = isSeamlessBoundary(segment, spec.segments[segmentIndex + 1], source, policy);
    const ranges = keptRanges(segment, source, policy, { joinPrev, joinNext });
    const zooms = splitZoom(segment.zoom ?? NO_ZOOM, ranges);
    const startMs = atMs;
    const placed: Array<IndexedWord> = [];
    for (const [index, range] of ranges.entries()) {
      segments.push({
        id: index === 0 ? segment.id : `${segment.id}_${index + 1}`,
        mediaKey: segment.mediaKey,
        sourceStartMs: range.startMs,
        sourceEndMs: range.endMs,
        atMs,
        cropCenterXPermille: segment.cropCenterXPermille ?? 500,
        zoom: zooms[index] ?? NO_ZOOM,
        ...(segment.cutout ? { cutout: true } : {}),
      });
      placed.push(...placeWords(kept, range, atMs));
      atMs += range.endMs - range.startMs;
    }
    placedShots.push({ segment, words: placed, startMs, endMs: atMs });
  }
  const speechEndMs = atMs;
  const lastPlaced = segments.at(-1);
  const lastSegment = spec.segments.at(-1);
  if (lastPlaced && lastSegment) {
    const held = holdEnd(lastPlaced, lastSegment, sources.get(lastSegment.mediaKey));
    segments[segments.length - 1] = held;
    atMs += held.sourceEndMs - lastPlaced.sourceEndMs;
  }
  const warnings = [
    ...collectCutWarnings(spec.segments, segments, atMs, sources),
    ...saidAfterEnd(lastSegment, sources),
  ];
  const spoken = new Map(
    placedShots.map((shot, index) => [
      shot.segment.id,
      isSpokenOn(shot, placedShots[index + 1]) ? shot.words : endPhrase(shot.words),
    ]),
  );
  const shots = placedShots.map(({ segment: { id, role = null }, startMs, endMs }): Shot => ({
    id,
    role,
    startMs,
    endMs,
    text: (spoken.get(id) ?? []).map(({ word }) => word.text).join(" "),
  }));

  const issues: Array<string> = [];
  const placeAll = <Item extends SpecCutaway | SpecSlot>(
    kind: string,
    items: ReadonlyArray<Item>,
    minMs: number,
  ) =>
    items.flatMap((item): Array<Placed<Item>> => {
      const range = "over" in item ? rangeOver(item.over, spoken, minMs, atMs) : outputRange(item);
      if (range === null && "over" in item) {
        const { segment, firstWord, lastWord } = item.over;
        issues.push(
          `${kind} ${item.id}: segment ${segment} does not speak words ${firstWord}-${lastWord}`,
        );
      }
      if (range === null) return [];
      if (range.endMs > atMs) {
        issues.push(
          `${kind} ${item.id}: ends at ${range.endMs} ms, after the cut, which lasts ${atMs} ms`,
        );
      }
      return [{ item, ...range }];
    });
  const cutaways = placeAll("cutaway", spec.cutaways ?? [], 0);
  const slots = placeAll("slot", spec.slots ?? [], VIDEO_MIN_SLOT_MS).map((slot) =>
    "over" in slot.item ? reachEdges(slot, speechEndMs, atMs) : slot,
  );
  for (const { item, startMs, endMs } of cutaways) {
    const issue = "over" in item && footageIssue(item, endMs - startMs, sources);
    if (issue) issues.push(issue);
  }
  const placedSlots = slots.map(({ item, startMs, endMs }) => {
    const { id } = item;
    const content = placeContent(item, { startMs, endMs }, spoken, issues);
    return { id, startMs, endMs, content };
  });
  const behind = placedSlots.filter(
    ({ content }) => content.kind === "scene" && content.layer === "behind",
  );
  const depthStyle = DEPTH_STYLES.has(options.style?.toLowerCase() ?? "");
  for (const [index, segment] of segments.entries()) {
    const end = segment.atMs + segment.sourceEndMs - segment.sourceStartMs;
    const needsPerson = behind.some(({ startMs, endMs }) => startMs < end && endMs > segment.atMs);
    if (sources.get(segment.mediaKey)?.probe.kind === "image") {
      if (needsPerson) issues.push(`segment ${segment.id}: cutout works on video only`);
    } else if (needsPerson || depthStyle) {
      segments[index] = { ...segment, cutout: true };
    }
  }
  const sfx = spec.sfx?.flatMap((cue) => {
    const anchorMs =
      "startMs" in cue
        ? cue.startMs
        : spoken.get(cue.segment)?.find(({ index }) => index === cue.word)?.word.startMs;
    if (anchorMs === undefined || anchorMs >= atMs) {
      issues.push(
        `sfx ${cue.sound}: ${"startMs" in cue ? cue.startMs + " ms" : cue.segment + " word " + cue.word} is outside the cut`,
      );
      return [];
    }
    const startMs =
      cue.align === "peak" ? Math.max(0, anchorMs - soundSyncMs[cue.sound]) : anchorMs;
    const endMs = Math.min(atMs, startMs + soundDurationMs[cue.sound]);
    return [
      {
        sound: cue.sound,
        startMs,
        endMs,
        ...(cue.volume !== undefined ? { volume: cue.volume } : {}),
      },
    ];
  });
  if (issues.length > 0) return { ok: false, issues };
  return {
    ok: true,
    shots,
    warnings,
    timeline: {
      fps: VIDEO_FPS,
      ...VIDEO_FRAMES[format],
      durationMs: atMs,
      ...(spec.color && { color: spec.color }),
      ...(spec.music && { music: spec.music }),
      ...(sfx && { sfx }),
      segments,
      cutaways: cutaways.map((placed) => placeCutaway(placed, format)),
      slots: placedSlots,
      words: [...spoken.values()].flat().map(({ word }) => word),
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

  if (spec.music) {
    const { mediaKey } = spec.music;
    const source = sources.get(mediaKey);
    if (!source) issues.push(`music: ${notIngested(mediaKey)}`);
    else if (
      source.probe.kind !== "audio" ||
      !source.probe.hasAudio ||
      source.probe.durationMs < FRAME_MS
    )
      issues.push(`music: ${mediaKey} must be a playable audio file`);
  }
  for (const segment of spec.segments) {
    const { id, mediaKey } = segment;
    checkId("segment", id);
    const source = sources.get(mediaKey);
    if (!source) issues.push(`segment ${id}: ${notIngested(mediaKey)}`);
    else if (source.probe.kind === "audio")
      issues.push(`segment ${id}: ${mediaKey} has no picture`);
    else if (segment.cutout && source.probe.kind === "image")
      issues.push(`segment ${id}: ${mediaKey} is a picture; cutout works on video`);
    else if ("firstWord" in segment) issues.push(...wordIssues(segment, source));
    else if (segment.sourceEndMs - segment.sourceStartMs < FRAME_MS) {
      issues.push(`segment ${id}: sourceEndMs must be at least one frame after sourceStartMs`);
    } else if (source.probe.kind === "video" && segment.sourceEndMs > source.probe.durationMs) {
      issues.push(
        `segment ${id}: ${segment.sourceStartMs}-${segment.sourceEndMs} ms is outside ${mediaKey}, which lasts ${source.probe.durationMs} ms`,
      );
    }
  }
  for (const cutaway of spec.cutaways ?? []) {
    checkId("cutaway", cutaway.id);
    const issue = footageIssue(cutaway, "over" in cutaway ? 0 : cutaway.durationMs, sources);
    if (issue) issues.push(issue);
  }
  for (const { id } of spec.slots ?? []) checkId("slot", id);
  return issues;
}

const notIngested = (key: string) => `${key} is not ingested; call video_ingest first`;

function wordIssues(segment: SpokenSegment, { transcript }: VideoSource): Array<string> {
  const { id, mediaKey, firstWord, lastWord } = segment;
  const words = transcript?.words ?? [];
  if (words.length === 0) {
    return [`segment ${id}: ${mediaKey} has no speech; use sourceStartMs and sourceEndMs`];
  }
  if (firstWord > lastWord || lastWord >= words.length) {
    return [
      `segment ${id}: words ${firstWord}-${lastWord} are not in ${mediaKey}, which has words 0-${words.length - 1}`,
    ];
  }
  return keptWords(segment, words).length === 0 ? [`segment ${id}: every word is cut`] : [];
}

function footageIssue(
  { id, mediaKey, sourceStartMs = 0 }: SpecCutaway,
  durationMs: number,
  sources: ReadonlyMap<string, VideoSource>,
): string | null {
  const source = sources.get(mediaKey);
  if (!source) return `cutaway ${id}: ${notIngested(mediaKey)}`;
  if (source.probe.kind === "audio") return `cutaway ${id}: ${mediaKey} has no picture`;
  const left = Math.max(0, source.probe.durationMs - sourceStartMs);
  if (source.probe.kind === "image" || durationMs <= left) return null;
  return `cutaway ${id}: ${mediaKey} has ${left} ms of footage from ${sourceStartMs} ms, not ${durationMs}`;
}

const outputRange = ({ startMs, durationMs }: { startMs: number; durationMs: number }): Range => ({
  startMs,
  endMs: startMs + durationMs,
});

function reachEdges<Item>(slot: Placed<Item>, speechEndMs: number, videoMs: number): Placed<Item> {
  return {
    ...slot,
    startMs: slot.startMs <= SLOT_REACHES_EDGE_MS ? 0 : slot.startMs,
    endMs: speechEndMs - slot.endMs <= SLOT_REACHES_EDGE_MS ? videoMs : slot.endMs,
  };
}

function rangeOver(
  { segment, firstWord, lastWord }: OverWords,
  spoken: ReadonlyMap<string, ReadonlyArray<IndexedWord>>,
  minMs: number,
  limitMs: number,
): Range | null {
  const over = (spoken.get(segment) ?? []).filter(
    ({ index }) => index >= firstWord && index <= lastWord,
  );
  const first = over[0]?.word;
  const last = over.at(-1)?.word;
  if (!first || !last) return null;
  const endMs = Math.min(limitMs, Math.max(last.endMs, first.startMs + minMs));
  return { startMs: Math.max(0, Math.min(first.startMs, endMs - minMs)), endMs };
}

function placeContent(
  slot: SpecSlot,
  { startMs, endMs }: Range,
  spoken: ReadonlyMap<string, ReadonlyArray<IndexedWord>>,
  issues: Array<string>,
): PlacedSlotContent {
  const { content } = slot;
  if (content.kind === "points") {
    const steps = content.items.map(({ text: _, ...at }, index) => ({
      id: String(index + 1),
      ...at,
    }));
    const placed = placeSteps(slot, steps, { startMs, endMs }, spoken, issues);
    return {
      ...content,
      items: content.items.map(({ text }, index) => ({
        text,
        startMs: placed[index]?.startMs ?? startMs,
      })),
    };
  }
  if (content.kind !== "scene") return content;
  return { ...content, steps: placeSteps(slot, content.steps, { startMs, endMs }, spoken, issues) };
}

function placeSteps(
  slot: SpecSlot,
  wanted: SpecSteps,
  { startMs, endMs }: Range,
  spoken: ReadonlyMap<string, ReadonlyArray<IndexedWord>>,
  issues: Array<string>,
): Array<{ id: string; startMs: number }> {
  const { id } = slot;
  const steps: Array<{ id: string; startMs: number }> = [];
  for (const step of wanted) {
    const issue = (problem: string) => issues.push(`slot ${id}: step ${step.id}${problem}`);
    let atMs: number;
    if ("afterMs" in step) atMs = startMs + step.afterMs;
    else if (!("over" in slot)) {
      issue(" names a word, but the scene is not over words; use afterMs");
      continue;
    } else {
      const { segment, firstWord, lastWord } = slot.over;
      const spokenWord = (spoken.get(segment) ?? []).find(
        ({ index }) => index === step.word && index >= firstWord && index <= lastWord,
      );
      if (!spokenWord) {
        issue(`: segment ${segment} does not speak word ${step.word} inside the scene`);
        continue;
      }
      atMs = Math.max(startMs, spokenWord.word.startMs);
    }
    if (steps.some((earlier) => earlier.id === step.id)) issue(": the id is used twice");
    if (atMs < (steps.at(-1)?.startMs ?? 0)) issue(" starts before the step above it");
    if (atMs >= endMs) issue(" starts after the scene ends");
    steps.push({ id: step.id, startMs: atMs });
  }
  return steps;
}

type IndexedWord = { readonly index: number; readonly word: VideoWord };
type PlacedShot = Range & {
  readonly segment: SpecSegment;
  readonly words: ReadonlyArray<IndexedWord>;
};

const isSpokenOn = (shot: PlacedShot, next: PlacedShot | undefined) =>
  next?.segment.mediaKey === shot.segment.mediaKey &&
  next.words[0]?.index === (shot.words.at(-1)?.index ?? Number.NaN) + 1;

/** Captions break pages at a full stop, so a phrase cut short needs one. */
function endPhrase(words: ReadonlyArray<IndexedWord>): ReadonlyArray<IndexedWord> {
  const last = words.at(-1);
  if (!last || /[.!?…]$/u.test(last.word.text)) return words;
  const text = `${last.word.text.replace(/[,;:–—-]+$/u, "")}.`;
  return [...words.slice(0, -1), { ...last, word: { ...last.word, text } }];
}

function keptWords(segment: SpecSegment, words: ReadonlyArray<VideoWord>): Array<IndexedWord> {
  const all = words.map((word, index) => ({ index, word }));
  if (!("firstWord" in segment)) return all;
  const cut = new Set(segment.cutWords);
  return all.filter(
    ({ index }) => index >= segment.firstWord && index <= segment.lastWord && !cut.has(index),
  );
}

function pauseEndingNear(pauses: ReadonlyArray<VideoPause>, atMs: number): VideoPause | undefined {
  return pauses.find((pause) => atMs >= pause.startMs && atMs <= pause.endMs + PAUSE_TOUCH_MS);
}

function pauseStartingNear(
  pauses: ReadonlyArray<VideoPause>,
  atMs: number,
): VideoPause | undefined {
  return pauses.find((pause) => atMs >= pause.startMs - PAUSE_TOUCH_MS && atMs <= pause.endMs);
}

function isSeamlessBoundary(
  left: SpecSegment | undefined,
  right: SpecSegment | undefined,
  source: VideoSource | undefined,
  policy: PausePolicy,
): boolean {
  if (!left || !right || !("firstWord" in left) || !("firstWord" in right)) return false;
  if (left.mediaKey !== right.mediaKey || left.lastWord + 1 !== right.firstWord) return false;
  if (left.cutWords?.includes(left.lastWord) || right.cutWords?.includes(right.firstWord)) {
    return false;
  }
  if (left.keepPauses || right.keepPauses) return true;
  const words = source?.transcript?.words ?? [];
  const pauses = source?.transcript?.pauses ?? [];
  const prevWord = words[left.lastWord];
  const nextWord = words[right.firstWord];
  if (!prevWord || !nextWord) return true;
  const betweenPause = pauses.find(
    (pause) =>
      pause.startMs >= prevWord.endMs - PAUSE_TOUCH_MS &&
      pause.endMs <= nextWord.startMs + PAUSE_TOUCH_MS,
  );
  return (
    betweenPause === undefined || betweenPause.endMs - betweenPause.startMs <= policy.minPauseMs
  );
}

type BoundaryJoins = { readonly joinPrev: boolean; readonly joinNext: boolean };

function spokenRanges(
  segment: SpokenSegment,
  { probe, transcript }: VideoSource,
  policy: PausePolicy,
  joins: BoundaryJoins,
): Array<Range> {
  const words = transcript?.words ?? [];
  const pauses = transcript?.pauses ?? [];
  const middleBefore = (index: number) => {
    const word = words[index];
    return ((words[index - 1]?.endMs ?? 0) + (word?.startMs ?? probe.durationMs)) / 2;
  };
  const headOf = ({ index, word }: IndexedWord, isSegmentStart: boolean) => {
    if (isSegmentStart && joins.joinPrev) return Math.round(middleBefore(index));
    const floor = index === 0 ? 0 : middleBefore(index);
    const pause = pauseEndingNear(pauses, word.startMs);
    if (pause) {
      const safeFloor = Math.max(floor, Math.min(word.startMs, pause.startMs + PAUSE_GUARD_MS));
      return Math.round(Math.max(safeFloor, word.startMs - policy.leadMs));
    }
    return Math.round(Math.max(floor, word.startMs - TIGHT_LEAD_MS));
  };
  const tailOf = ({ index, word }: IndexedWord, isSegmentEnd: boolean) => {
    if (isSegmentEnd && joins.joinNext) return Math.round(middleBefore(index + 1));
    const ceil = index === words.length - 1 ? probe.durationMs : middleBefore(index + 1);
    const pause = pauseStartingNear(pauses, word.endMs);
    if (pause) {
      const safeCeil = Math.min(ceil, Math.max(word.endMs, pause.endMs - PAUSE_GUARD_MS));
      return Math.round(Math.min(safeCeil, word.endMs + policy.tailMs));
    }
    const margin = index === words.length - 1 ? policy.tailMs : TIGHT_TAIL_MS;
    return Math.round(Math.min(ceil, word.endMs + margin));
  };
  const runs: Array<{ readonly first: IndexedWord; last: IndexedWord }> = [];
  for (const kept of keptWords(segment, words)) {
    const run = runs.at(-1);
    if (run && run.last.index === kept.index - 1) run.last = kept;
    else runs.push({ first: kept, last: kept });
  }
  return runs.map(({ first, last }, runIndex) => ({
    startMs: headOf(first, runIndex === 0),
    endMs: tailOf(last, runIndex === runs.length - 1),
  }));
}

function keptRanges(
  segment: SpecSegment,
  source: VideoSource | undefined,
  policy: PausePolicy,
  joins: BoundaryJoins,
): Array<Range> {
  const wholes =
    "firstWord" in segment
      ? source
        ? spokenRanges(segment, source, policy, joins)
        : []
      : [{ startMs: segment.sourceStartMs, endMs: segment.sourceEndMs }];
  if (segment.keepPauses) return wholes;
  return wholes.flatMap((whole) => withoutPauses(whole, source?.transcript?.pauses ?? [], policy));
}

function withoutPauses(
  whole: Range,
  pauses: ReadonlyArray<VideoPause>,
  policy: PausePolicy,
): Array<Range> {
  const ranges: Array<Range> = [];
  let from = whole.startMs;
  for (const pause of pauses) {
    const pauseDuration = pause.endMs - pause.startMs;
    if (pauseDuration <= policy.minPauseMs) continue;
    const cutStart = Math.max(from, pause.startMs + policy.tailMs);
    const cutEnd = Math.min(whole.endMs, pause.endMs - policy.leadMs);
    if (cutEnd <= cutStart) continue;
    const isInterior = cutStart > from && cutEnd < whole.endMs;
    if (isInterior) {
      if (cutEnd - cutStart < policy.minSavingsMs) continue;
      const leavesMicroClip =
        cutStart - from < MIN_PIECE_BETWEEN_AUTO_CUTS_MS ||
        whole.endMs - cutEnd < MIN_PIECE_BETWEEN_AUTO_CUTS_MS;
      if (leavesMicroClip && pauseDuration < FORCE_CUT_PAUSE_MS) continue;
    }
    ranges.push({ startMs: from, endMs: cutStart });
    from = cutEnd;
  }
  ranges.push({ startMs: from, endMs: whole.endMs });
  const visible = ranges.filter((range) => range.endMs - range.startMs >= FRAME_MS);
  return visible.length > 0 ? visible : [whole];
}

function collectCutWarnings(
  segments: ReadonlyArray<SpecSegment>,
  placedSegments: ReadonlyArray<PlacedSegment>,
  durationMs: number,
  sources: ReadonlyMap<string, VideoSource>,
): Array<string> {
  const warnings: Array<string> = [];
  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];
    if (!segment || !("firstWord" in segment)) continue;
    const transcript = sources.get(segment.mediaKey)?.transcript;
    const words = transcript?.words ?? [];
    const pauses = transcript?.pauses ?? [];
    const prevSeg = segments[i - 1];
    const nextSeg = segments[i + 1];

    const continuesFromPrev =
      prevSeg !== undefined &&
      "firstWord" in prevSeg &&
      prevSeg.mediaKey === segment.mediaKey &&
      prevSeg.lastWord + 1 === segment.firstWord;
    if (!continuesFromPrev && segment.firstWord > 0) {
      const unheard = unheardBefore(words, segment.firstWord);
      if (unheard) {
        warnings.push(
          `segment ${segment.id}: opens inside a sentence; the viewer does not hear "${unheard}"`,
        );
      }
      const before = words[segment.firstWord - 1];
      const first = words[segment.firstWord];
      if (
        before &&
        first &&
        first.startMs - before.endMs < TIGHT_CUT_GAP_MS &&
        !pauseEndingNear(pauses, first.startMs)
      ) {
        warnings.push(
          `segment ${segment.id}: starts mid-speech after ${segment.firstWord - 1}:${before.text} (no pause; prefer a [pause] boundary)`,
        );
      }
    }

    const continuesToNext =
      nextSeg !== undefined &&
      "firstWord" in nextSeg &&
      nextSeg.mediaKey === segment.mediaKey &&
      segment.lastWord + 1 === nextSeg.firstWord;
    if (!continuesToNext && segment.lastWord < words.length - 1) {
      const unheard = unheardAfter(words, segment.lastWord);
      if (unheard) {
        warnings.push(
          `segment ${segment.id}: stops inside a sentence; the viewer does not hear "${unheard}"`,
        );
      }
      const last = words[segment.lastWord];
      const after = words[segment.lastWord + 1];
      if (
        last &&
        after &&
        after.startMs - last.endMs < TIGHT_CUT_GAP_MS &&
        !pauseStartingNear(pauses, last.endMs)
      ) {
        warnings.push(
          `segment ${segment.id}: ends mid-speech before ${segment.lastWord + 1}:${after.text} (no pause; prefer a [pause] boundary)`,
        );
      }
    }
  }

  let jumpCuts = 0;
  for (let i = 1; i < placedSegments.length; i++) {
    const prev = placedSegments[i - 1];
    const curr = placedSegments[i];
    if (
      prev &&
      curr &&
      !(prev.mediaKey === curr.mediaKey && prev.sourceEndMs === curr.sourceStartMs)
    ) {
      jumpCuts += 1;
    }
  }
  if (jumpCuts >= CHOPPY_MIN_CUTS && durationMs / (jumpCuts + 1) < CHOPPY_MAX_AVG_SHOT_MS) {
    const avgSec = (durationMs / (jumpCuts + 1) / 1_000).toFixed(1);
    const totalSec = (durationMs / 1_000).toFixed(1);
    warnings.push(
      `timeline has ${jumpCuts} jump cuts in ${totalSec}s (avg shot ${avgSec}s); prefer fewer, longer continuous takes (4-8s) instead of choppy micro-cuts`,
    );
  }
  return warnings;
}

function holdEnd(
  placed: PlacedSegment,
  segment: SpecSegment,
  source: VideoSource | undefined,
): PlacedSegment {
  const words = source?.transcript?.words ?? [];
  const last = keptWords(segment, words).at(-1);
  if (!("firstWord" in segment) || !source || !last) return placed;
  const sourceEndMs = Math.max(
    placed.sourceEndMs,
    Math.min(source.probe.durationMs, last.word.endMs + END_HOLD_MS),
  );
  const isQuiet = source.transcript?.pauses.some(
    ({ startMs, endMs }) => startMs <= placed.sourceEndMs && endMs >= sourceEndMs,
  );
  return {
    ...placed,
    sourceEndMs,
    ...(isQuiet || sourceEndMs === placed.sourceEndMs ? {} : { soundEndMs: placed.sourceEndMs }),
  };
}

function saidAfterEnd(
  segment: SpecSegment | undefined,
  sources: ReadonlyMap<string, VideoSource>,
): Array<string> {
  if (!segment || !("firstWord" in segment)) return [];
  const words = sources.get(segment.mediaKey)?.transcript?.words ?? [];
  const last = keptWords(segment, words).at(-1);
  const next = last && words[last.index + 1];
  if (!last || !next || next.startMs - last.word.endMs > SAID_NEXT_WITHIN_MS) return [];
  const said = textOf(words.slice(last.index + 1, last.index + 1 + SAID_NEXT_WORDS));
  return [
    `the video ends on "${last.word.text}"; right after it the speaker says "${said}" Take it in if it finishes the thought.`,
  ];
}

const textOf = (words: ReadonlyArray<VideoWord>) => words.map(({ text }) => text).join(" ");
const endsSentence = ({ text }: VideoWord) => SENTENCE_END.test(text);

function unheardBefore(words: ReadonlyArray<VideoWord>, firstWord: number): string {
  return textOf(words.slice(words.slice(0, firstWord).findLastIndex(endsSentence) + 1, firstWord));
}

function unheardAfter(words: ReadonlyArray<VideoWord>, lastWord: number): string {
  const last = words[lastWord];
  if (!last || endsSentence(last)) return "";
  const end = words.findIndex((word, index) => index > lastWord && endsSentence(word));
  return textOf(words.slice(lastWord + 1, end === -1 ? undefined : end + 1));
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

function placeWords(
  words: ReadonlyArray<IndexedWord>,
  range: Range,
  atMs: number,
): Array<IndexedWord> {
  return words
    .filter(({ word }) => {
      const middle = (word.startMs + word.endMs) / 2;
      return middle >= range.startMs && middle < range.endMs;
    })
    .map(({ index, word }) => ({
      index,
      word: {
        text: word.text,
        startMs: atMs + Math.max(word.startMs, range.startMs) - range.startMs,
        endMs: atMs + Math.min(word.endMs, range.endMs) - range.startMs,
      },
    }));
}

function placeCutaway(
  { item, startMs, endMs }: Placed<SpecCutaway>,
  format: VideoFormat,
): PlacedCutaway {
  const { id, mediaKey, layout } = item;
  return {
    id,
    mediaKey,
    layout,
    sourceStartMs: item.sourceStartMs ?? 0,
    startMs,
    endMs,
    rect:
      item.rect ??
      (layout === "fullscreen" ? { x: 0, y: 0, ...VIDEO_FRAMES[format] } : DEFAULT_FRAMES[format]),
    zoom: item.zoom ?? NO_ZOOM,
  };
}
