import type { VideoProbe, VideoTimelineSpec, VideoTranscript } from "@t3tools/contracts/video";
import { expect, it } from "@effect/vitest";

import { clipWordsToSpeech, compileTimeline, outputWordAt } from "./timeline.ts";

const probe: VideoProbe = {
  kind: "video",
  width: 1920,
  height: 1080,
  fps: 30,
  durationMs: 10_000,
  hasAudio: true,
};
const transcript: VideoTranscript = {
  language: null,
  words: [
    { text: "Мы", startMs: 100, endMs: 400 },
    { text: "потеряли", startMs: 450, endMs: 1_000 },
    { text: "трёх", startMs: 3_000, endMs: 3_400 },
    { text: "клиентов.", startMs: 3_450, endMs: 4_000 },
  ],
  pauses: [{ startMs: 1_000, endMs: 3_000 }],
};
const sources = new Map([
  ["media/main/take.mp4", { probe, transcript }],
  ["media/b-roll/screen.mp4", { probe: { ...probe, durationMs: 2_000 }, transcript: null }],
]);
const segment = { id: "s1", mediaKey: "media/main/take.mp4", sourceStartMs: 0, sourceEndMs: 4_000 };

function compiled(spec: VideoTimelineSpec) {
  const result = compileTimeline(spec, sources);
  if (!result.ok) throw new Error(result.issues.join("\n"));
  return result.timeline;
}

function issues(spec: VideoTimelineSpec) {
  const result = compileTimeline(spec, sources);
  return result.ok ? [] : result.issues;
}

it("a long pause is cut down to 140 ms and the words after it move up", () => {
  const timeline = compiled({ segments: [segment] });

  expect(timeline.segments).toMatchObject([
    { id: "s1", sourceStartMs: 0, sourceEndMs: 1_070, atMs: 0 },
    { id: "s1_2", sourceStartMs: 2_930, sourceEndMs: 4_000, atMs: 1_070 },
  ]);
  expect(timeline.durationMs).toBe(2_140);
  expect(timeline.words).toEqual([
    { text: "Мы", startMs: 100, endMs: 400 },
    { text: "потеряли", startMs: 450, endMs: 1_000 },
    { text: "трёх", startMs: 1_140, endMs: 1_540 },
    { text: "клиентов.", startMs: 1_590, endMs: 2_140 },
  ]);
});

it("a segment that keeps its pauses plays in one piece", () => {
  const timeline = compiled({ segments: [{ ...segment, keepPauses: true }] });

  expect(timeline.segments).toHaveLength(1);
  expect(timeline.durationMs).toBe(4_000);
});

it("a segment that starts or ends inside a pause loses that silence", () => {
  const timeline = compiled({
    segments: [
      { ...segment, sourceStartMs: 0, sourceEndMs: 2_000 },
      { ...segment, id: "s2", sourceStartMs: 2_000 },
    ],
  });

  expect(timeline.segments).toMatchObject([
    { id: "s1", sourceStartMs: 0, sourceEndMs: 1_070 },
    { id: "s2", sourceStartMs: 2_930, sourceEndMs: 4_000 },
  ]);
});

it("a zoom keeps its speed across the pieces of a segment", () => {
  const timeline = compiled({
    segments: [{ ...segment, zoom: { fromPermille: 1_000, toPermille: 1_200 } }],
  });

  expect(timeline.segments.map(({ zoom }) => zoom)).toEqual([
    { fromPermille: 1_000, toPermille: 1_100 },
    { fromPermille: 1_100, toPermille: 1_200 },
  ]);
});

it("every mistake in a cut is reported at once", () => {
  expect(
    issues({
      segments: [
        { ...segment, sourceEndMs: 12_000 },
        { ...segment, mediaKey: "media/main/gone.mp4" },
      ],
      cutaways: [
        {
          id: "c1",
          mediaKey: "media/b-roll/screen.mp4",
          startMs: 0,
          durationMs: 3_000,
          layout: "fullscreen",
        },
      ],
    }),
  ).toEqual([
    "segment s1: 0-12000 ms is outside media/main/take.mp4, which lasts 10000 ms",
    "segment s1: the id is used twice",
    "segment s1: media/main/gone.mp4 is not ingested; call video_ingest first",
    "cutaway c1: media/b-roll/screen.mp4 has 2000 ms of footage from 0 ms, not 3000",
  ]);
});

it("titles and cutaways past the end of the cut are refused with its length", () => {
  expect(
    issues({
      segments: [segment],
      slots: [
        { id: "t1", startMs: 1_000, durationMs: 2_000, content: { kind: "title", text: "Hi" } },
      ],
    }),
  ).toEqual(["slot t1: ends at 3000 ms, after the cut, which lasts 2140 ms"]);
});

it("words the model stretched over silence are clipped to the speech", () => {
  expect(
    clipWordsToSpeech(
      [
        { text: "неделю.", startMs: 2_080, endMs: 3_520 },
        { text: "А", startMs: 3_840, endMs: 4_160 },
      ],
      [{ startMs: 2_516, endMs: 4_108 }],
    ),
  ).toEqual([
    { text: "неделю.", startMs: 2_080, endMs: 2_516 },
    { text: "А", startMs: 4_108, endMs: 4_160 },
  ]);
});

it("the spoken word at a moment is the last one that has started", () => {
  const { words } = compiled({ segments: [segment] });

  expect(outputWordAt(words, 1_200)).toBe("трёх");
  expect(outputWordAt(words, 50)).toBeNull();
});

const spoken = { id: "a", mediaKey: "media/main/take.mp4" };

it("a segment cut by words keeps them whole and closes the gap a dropped word leaves", () => {
  const timeline = compiled({
    segments: [{ ...spoken, firstWord: 0, lastWord: 3, cutWords: [2] }],
  });

  expect(timeline.words.map(({ text }) => text)).toEqual(["Мы", "потеряли", "клиентов."]);
  expect(timeline.segments).toMatchObject([
    { id: "a", sourceStartMs: 40, sourceEndMs: 1_070 },
    { id: "a_2", sourceStartMs: 3_425, sourceEndMs: 4_100 },
  ]);
});

it("words that follow each other in the take still join when two segments split them", () => {
  const timeline = compiled({
    segments: [
      { ...spoken, firstWord: 0, lastWord: 0 },
      { ...spoken, id: "b", firstWord: 1, lastWord: 1 },
    ],
  });

  expect(timeline.segments).toMatchObject([{ sourceEndMs: 425 }, { sourceStartMs: 425 }]);
});

it("a title and a cutaway stay on their words when the opening changes", () => {
  const over = { segment: "a", firstWord: 2, lastWord: 3 };
  const spec = {
    cutaways: [{ id: "c", mediaKey: "media/b-roll/screen.mp4", layout: "fullscreen", over }],
    slots: [{ id: "t", content: { kind: "title", text: "Три клиента" }, over }],
  } as const;
  const body = { ...spoken, firstWord: 0, lastWord: 3 };
  const alone = compiled({ ...spec, segments: [body] });
  const opened = compiled({
    ...spec,
    segments: [{ ...spoken, id: "hook", firstWord: 3, lastWord: 3 }, body],
  });

  const wordAt = ({ words }: typeof alone, startMs: number) =>
    words.find((word) => word.startMs === startMs)?.text;
  for (const timeline of [alone, opened]) {
    expect(wordAt(timeline, timeline.cutaways[0]?.startMs ?? -1)).toBe("трёх");
  }
  const title = opened.slots[0];
  expect((title?.endMs ?? 0) - (title?.startMs ?? 0)).toBe(2_000);
  expect(title?.endMs).toBeLessThanOrEqual(opened.durationMs);
});

it("words that are not there are refused by name", () => {
  expect(
    issues({
      segments: [{ ...spoken, firstWord: 2, lastWord: 9 }],
    }),
  ).toEqual(["segment a: words 2-9 are not in media/main/take.mp4, which has words 0-3"]);
  expect(
    issues({
      segments: [{ ...spoken, firstWord: 0, lastWord: 1 }],
      slots: [
        {
          id: "t",
          content: { kind: "title", text: "Hi" },
          over: { segment: "a", firstWord: 2, lastWord: 3 },
        },
      ],
    }),
  ).toEqual(["slot t: segment a does not speak words 2-3"]);
});

it("a phrase ends where the cut leaves it, so captions never run into the next segment", () => {
  const texts = (first: { lastWord: number }, secondWord: number) =>
    compiled({
      segments: [
        { ...spoken, firstWord: 0, ...first },
        { ...spoken, id: "b", firstWord: secondWord, lastWord: 3 },
      ],
    }).words.map(({ text }) => text);

  expect(texts({ lastWord: 1 }, 3)).toEqual(["Мы", "потеряли.", "клиентов."]);
  expect(texts({ lastWord: 1 }, 2)).toEqual(["Мы", "потеряли", "трёх", "клиентов."]);
});

const scene = {
  id: "sc1",
  over: { segment: "s1", firstWord: 0, lastWord: 3 },
  content: {
    kind: "scene" as const,
    name: "lost",
    steps: [
      { id: "count", word: 2 },
      { id: "clients", word: 3 },
    ],
  },
};
const lostSegment = { id: "s1", mediaKey: "media/main/take.mp4", firstWord: 0, lastWord: 3 };

it("the steps of a scene start on their words, wherever the cut puts them", () => {
  const { words, slots } = compiled({ segments: [lostSegment], slots: [scene] });

  expect(slots[0]?.content).toEqual({
    kind: "scene",
    name: "lost",
    steps: [
      { id: "count", startMs: words[2]?.startMs },
      { id: "clients", startMs: words[3]?.startMs },
    ],
  });
});

it("the steps of a scene over silent footage start after its beginning", () => {
  const { slots } = compiled({
    segments: [segment],
    slots: [
      {
        id: "sc1",
        startMs: 100,
        durationMs: 2_000,
        content: { ...scene.content, steps: [{ id: "count", afterMs: 700 }] },
      },
    ],
  });

  expect(slots[0]?.content).toMatchObject({ steps: [{ id: "count", startMs: 800 }] });
});

it("a scene step on a word nobody says, out of order or after the scene is reported", () => {
  const withSteps = (
    steps: ReadonlyArray<{ id: string; word: number } | { id: string; afterMs: number }>,
  ) =>
    issues({
      segments: [{ ...lostSegment, cutWords: [2] }],
      slots: [{ ...scene, content: { ...scene.content, steps } }],
    });

  expect(withSteps([{ id: "count", word: 2 }])).toEqual([
    "slot sc1: step count: segment s1 does not speak word 2 inside the scene",
  ]);
  expect(
    withSteps([
      { id: "clients", word: 3 },
      { id: "lost", word: 1 },
    ]),
  ).toEqual(["slot sc1: step lost starts before the step above it"]);
  expect(withSteps([{ id: "late", afterMs: 60_000 }])).toEqual([
    "slot sc1: step late starts after the scene ends",
  ]);
});

it("a scene behind the person needs the footage under it cut out", () => {
  const behind = { ...scene, content: { ...scene.content, layer: "behind" as const } };

  expect(issues({ segments: [lostSegment], slots: [behind] })).toEqual([
    "slot sc1: it is behind the person, so segment s1 needs cutout: true",
  ]);
  const { segments } = compiled({ segments: [{ ...lostSegment, cutout: true }], slots: [behind] });
  expect(segments.map(({ cutout }) => cutout)).toEqual([true, true]);
});

it("a scene over the first and last words holds from the first frame to the last", () => {
  const { slots, durationMs, words } = compiled({
    segments: [{ ...lostSegment, keepPauses: true }],
    slots: [scene],
  });

  expect(words[0]?.startMs).toBeGreaterThan(0);
  expect(durationMs).toBeGreaterThan(words.at(-1)?.endMs ?? 0);
  expect(slots).toMatchObject([{ startMs: 0, endMs: durationMs }]);
});
