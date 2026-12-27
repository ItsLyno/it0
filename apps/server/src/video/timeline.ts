import {
  VIDEO_FPS,
  VIDEO_HEIGHT,
  VIDEO_MIN_SLOT_MS,
  VIDEO_WIDTH,
  type CompositionTimeline,
  type PlacedCutaway,
  type PlacedSegment,
  type PlacedSlotContent,
  type VideoPause,
  type VideoProbe,
  type VideoSegmentRole,
  type VideoTimelineSpec,
  type VideoTranscript,
  type VideoWord,
  type VideoZoom,
} from "@t3tools/contracts/video";

export const PAUSE_MIN_MS = 350;
const PAUSE_EDGE_MS = 70;
const WORD_LEAD_MS = 60;
const WORD_TAIL_MS = 100;
const SLOT_REACHES_EDGE_MS = 300;
const FRAME_MS = 1_000 / VIDEO_FPS;
const NO_ZOOM: VideoZoom = { fromPermille: 1_000, toPermille: 1_000 };
const FULL_FRAME = { x: 0, y: 0, width: VIDEO_WIDTH, height: VIDEO_HEIGHT };
const DEFAULT_FRAME = { x: 90, y: 400, width: 900, height: 506 };

type Range = { readonly startMs: number; readonly endMs: number };
type SpecSegment = VideoTimelineSpec["segments"][number];
type SpokenSegment = Extract<SpecSegment, { firstWord: number }>;
type SpecCutaway = NonNullable<VideoTimelineSpec["cutaways"]>[number];
type SpecSlot = NonNullable<VideoTimelineSpec["slots"]>[number];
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
    }
  | { readonly ok: false; readonly issues: ReadonlyArray<string> };

export function compileTimeline(
  spec: VideoTimelineSpec,
  sources: ReadonlyMap<string, VideoSource>,
): CompiledTimeline {
  const sourceIssues = findSourceIssues(spec, sources);
  if (sourceIssues.length > 0) return { ok: false, issues: sourceIssues };

  const segments: Array<PlacedSegment> = [];
  const placedShots: Array<PlacedShot> = [];
  let atMs = 0;
  for (const segment of spec.segments) {
    const source = sources.get(segment.mediaKey);
    const kept = keptWords(segment, source?.transcript?.words ?? []);
    const ranges = keptRanges(segment, source);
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
    "over" in slot.item ? reachEdges(slot, atMs) : slot,
  );
  for (const { item, startMs, endMs } of cutaways) {
    const issue = "over" in item && footageIssue(item, endMs - startMs, sources);
    if (issue) issues.push(issue);
  }
  const placedSlots = slots.map(({ item, startMs, endMs }) => {
    const { id } = item;
    const content = placeContent(item, { startMs, endMs }, spoken, issues);
    if (content.kind === "scene" && content.layer === "behind") {
      issues.push(...behindIssues(id, { startMs, endMs }, placedShots));
    }
    return { id, startMs, endMs, content };
  });
  if (issues.length > 0) return { ok: false, issues };
  return {
    ok: true,
    shots,
    timeline: {
      fps: VIDEO_FPS,
      width: VIDEO_WIDTH,
      height: VIDEO_HEIGHT,
      durationMs: atMs,
      segments,
      cutaways: cutaways.map(placeCutaway),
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

function reachEdges<Item>(slot: Placed<Item>, videoMs: number): Placed<Item> {
  return {
    ...slot,
    startMs: slot.startMs <= SLOT_REACHES_EDGE_MS ? 0 : slot.startMs,
    endMs: videoMs - slot.endMs <= SLOT_REACHES_EDGE_MS ? videoMs : slot.endMs,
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
  const { id, content } = slot;
  if (content.kind !== "scene") return content;
  const steps: Array<{ id: string; startMs: number }> = [];
  for (const step of content.steps) {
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
  return { ...content, steps };
}

function behindIssues(
  id: string,
  { startMs, endMs }: Range,
  shots: ReadonlyArray<PlacedShot>,
): Array<string> {
  return shots
    .filter(
      ({ segment, ...shot }) => !segment.cutout && shot.startMs < endMs && shot.endMs > startMs,
    )
    .map(
      ({ segment }) =>
        `slot ${id}: it is behind the person, so segment ${segment.id} needs cutout: true`,
    );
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

/** Edges sit between words, so two segments that split a sentence still join. */
function spokenRanges(segment: SpokenSegment, { probe, transcript }: VideoSource): Array<Range> {
  const words = transcript?.words ?? [];
  const middleBefore = (index: number) => {
    const word = words[index];
    return ((words[index - 1]?.endMs ?? 0) + (word?.startMs ?? probe.durationMs)) / 2;
  };
  const headOf = ({ index, word }: IndexedWord) =>
    Math.round(Math.max(index === 0 ? 0 : middleBefore(index), word.startMs - WORD_LEAD_MS));
  const tailOf = ({ index, word }: IndexedWord) =>
    Math.round(
      Math.min(
        index === words.length - 1 ? probe.durationMs : middleBefore(index + 1),
        word.endMs + WORD_TAIL_MS,
      ),
    );
  const runs: Array<{ readonly first: IndexedWord; last: IndexedWord }> = [];
  for (const kept of keptWords(segment, words)) {
    const run = runs.at(-1);
    if (run && run.last.index === kept.index - 1) run.last = kept;
    else runs.push({ first: kept, last: kept });
  }
  return runs.map(({ first, last }) => ({ startMs: headOf(first), endMs: tailOf(last) }));
}

function keptRanges(segment: SpecSegment, source: VideoSource | undefined): Array<Range> {
  const wholes =
    "firstWord" in segment
      ? source
        ? spokenRanges(segment, source)
        : []
      : [{ startMs: segment.sourceStartMs, endMs: segment.sourceEndMs }];
  if (segment.keepPauses) return wholes;
  return wholes.flatMap((whole) => withoutPauses(whole, source?.transcript?.pauses ?? []));
}

function withoutPauses(whole: Range, pauses: ReadonlyArray<VideoPause>): Array<Range> {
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

function placeCutaway({ item, startMs, endMs }: Placed<SpecCutaway>): PlacedCutaway {
  const { id, mediaKey, layout } = item;
  return {
    id,
    mediaKey,
    layout,
    sourceStartMs: item.sourceStartMs ?? 0,
    startMs,
    endMs,
    rect: item.rect ?? (layout === "fullscreen" ? FULL_FRAME : DEFAULT_FRAME),
    zoom: item.zoom ?? NO_ZOOM,
  };
}
