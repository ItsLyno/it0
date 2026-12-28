import * as NodeServices from "@effect/platform-node/NodeServices";
import type { VideoProbe, VideoTimelineSpec, VideoTranscript } from "@t3tools/contracts/video";
import { SFX_CATALOG, soundDurationMs, soundSyncMs } from "@t3tools/video-runtime/media";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import { clipWordsToSpeech, compileTimeline, outputWordAt } from "./timeline.ts";

const probe: VideoProbe = {
  kind: "video",
  width: 1920,
  height: 1080,
  fps: 30,
  durationMs: 15_000,
  hasAudio: true,
};
const transcript: VideoTranscript = {
  language: null,
  words: [
    { text: "Мы", startMs: 100, endMs: 900 },
    { text: "потеряли", startMs: 950, endMs: 2_500 },
    { text: "трёх", startMs: 4_500, endMs: 5_200 },
    { text: "клиентов.", startMs: 5_250, endMs: 6_500 },
  ],
  pauses: [{ startMs: 2_500, endMs: 4_500 }],
};
const sources = new Map([
  ["media/main/take.mp4", { probe, transcript }],
  ["media/b-roll/screen.mp4", { probe: { ...probe, durationMs: 2_000 }, transcript: null }],
]);
const segment = { id: "s1", mediaKey: "media/main/take.mp4", sourceStartMs: 0, sourceEndMs: 6_500 };

function compiled(spec: VideoTimelineSpec) {
  const result = compileTimeline(spec, sources);
  if (!result.ok) throw new Error(result.issues.join("\n"));
  return result.timeline;
}

function issues(spec: VideoTimelineSpec) {
  const result = compileTimeline(spec, sources);
  return result.ok ? [] : result.issues;
}

it("a long pause is cut down to a natural breath and the words after it move up", () => {
  const timeline = compiled({ segments: [segment] });

  expect(timeline.segments).toMatchObject([
    { id: "s1", sourceStartMs: 0, sourceEndMs: 2_700, atMs: 0 },
    { id: "s1_2", sourceStartMs: 4_340, sourceEndMs: 6_500, atMs: 2_700 },
  ]);
  expect(timeline.durationMs).toBe(4_860);
  expect(timeline.words).toEqual([
    { text: "Мы", startMs: 100, endMs: 900 },
    { text: "потеряли", startMs: 950, endMs: 2_500 },
    { text: "трёх", startMs: 2_860, endMs: 3_560 },
    { text: "клиентов.", startMs: 3_610, endMs: 4_860 },
  ]);
});

it("keeps natural 0.5-0.8s pauses intact and never auto-chops short clips", () => {
  const naturalSources = new Map([
    [
      "media/main/take.mp4",
      {
        probe,
        transcript: {
          language: null,
          words: [
            { text: "В", startMs: 100, endMs: 200 },
            { text: "пределах", startMs: 200, endMs: 600 },
            { text: "разумного.", startMs: 600, endMs: 1_100 },
            { text: "Золотая", startMs: 1_840, endMs: 2_400 },
            { text: "середина.", startMs: 2_400, endMs: 3_000 },
          ],
          pauses: [{ startMs: 1_100, endMs: 1_840 }],
        },
      },
    ],
  ]);

  const balanced = compileTimeline(
    { segments: [{ id: "s1", mediaKey: "media/main/take.mp4", firstWord: 0, lastWord: 4 }] },
    naturalSources,
  );
  const fast = compileTimeline(
    { segments: [{ id: "s1", mediaKey: "media/main/take.mp4", firstWord: 0, lastWord: 4 }] },
    naturalSources,
    { pace: 0.7 },
  );
  if (!balanced.ok || !fast.ok) throw new Error("expected valid timelines");

  expect(balanced.timeline.segments).toHaveLength(1);
  expect(fast.timeline.segments).toHaveLength(1);
});

it("joins consecutive same-take segments seamlessly across a natural pause without creating a jump cut", () => {
  const continuousSources = new Map([
    [
      "media/main/take.mp4",
      {
        probe,
        transcript: {
          language: null,
          words: [
            { text: "Первая", startMs: 100, endMs: 600 },
            { text: "фраза.", startMs: 600, endMs: 1_100 },
            { text: "Вторая", startMs: 1_650, endMs: 2_100 },
            { text: "фраза.", startMs: 2_100, endMs: 2_600 },
          ],
          pauses: [{ startMs: 1_100, endMs: 1_650 }],
        },
      },
    ],
  ]);

  const result = compileTimeline(
    {
      segments: [
        { id: "hook", mediaKey: "media/main/take.mp4", firstWord: 0, lastWord: 1 },
        { id: "body", mediaKey: "media/main/take.mp4", firstWord: 2, lastWord: 3 },
      ],
    },
    continuousSources,
  );
  if (!result.ok) throw new Error(result.issues.join("\n"));

  expect(result.timeline.segments[0]?.sourceEndMs).toBe(result.timeline.segments[1]?.sourceStartMs);
  expect(result.warnings).toEqual([]);
});

it("adapts pause trimming to pace: calmer keeps more room, faster trims tighter", () => {
  const calm = compileTimeline({ segments: [segment] }, sources, { pace: 0 });
  const fast = compileTimeline({ segments: [segment] }, sources, { pace: 1 });
  if (!calm.ok || !fast.ok) throw new Error("expected valid timelines");

  expect(calm.timeline.durationMs).toBeGreaterThan(fast.timeline.durationMs);
  expect(calm.timeline.segments[0]?.sourceEndMs).toBeGreaterThan(
    fast.timeline.segments[0]?.sourceEndMs ?? 0,
  );
  expect(fast.timeline.segments[0]?.sourceEndMs).toBeGreaterThanOrEqual(2_650);
});

it("a segment that keeps its pauses plays in one piece", () => {
  const timeline = compiled({ segments: [{ ...segment, keepPauses: true }] });

  expect(timeline.segments).toHaveLength(1);
  expect(timeline.durationMs).toBe(6_500);
});

it("a segment that starts or ends inside a pause loses that silence", () => {
  const timeline = compiled({
    segments: [
      { ...segment, sourceStartMs: 0, sourceEndMs: 3_500 },
      { ...segment, id: "s2", sourceStartMs: 3_500 },
    ],
  });

  expect(timeline.segments).toMatchObject([
    { id: "s1", sourceStartMs: 0, sourceEndMs: 2_700 },
    { id: "s2", sourceStartMs: 4_340, sourceEndMs: 6_500 },
  ]);
});

it("a zoom keeps its speed across the pieces of a segment", () => {
  const timeline = compiled({
    segments: [{ ...segment, zoom: { fromPermille: 1_000, toPermille: 1_200 } }],
  });

  expect(timeline.segments.map(({ zoom }) => zoom)).toEqual([
    { fromPermille: 1_000, toPermille: 1_111 },
    { fromPermille: 1_111, toPermille: 1_200 },
  ]);
});

it("every mistake in a cut is reported at once", () => {
  expect(
    issues({
      segments: [
        { ...segment, sourceEndMs: 18_000 },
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
    "segment s1: 0-18000 ms is outside media/main/take.mp4, which lasts 15000 ms",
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
        { id: "t1", startMs: 3_000, durationMs: 2_000, content: { kind: "title", text: "Hi" } },
      ],
    }),
  ).toEqual(["slot t1: ends at 5000 ms, after the cut, which lasts 4860 ms"]);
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

  expect(outputWordAt(words, 3_000)).toBe("трёх");
  expect(outputWordAt(words, 50)).toBeNull();
});

const spoken = { id: "a", mediaKey: "media/main/take.mp4" };

it("a segment cut by words keeps them whole and closes the gap a dropped word leaves", () => {
  const timeline = compiled({
    segments: [{ ...spoken, firstWord: 0, lastWord: 3, cutWords: [2] }],
  });

  expect(timeline.words.map(({ text }) => text)).toEqual(["Мы", "потеряли", "клиентов."]);
  expect(timeline.segments).toMatchObject([
    { id: "a", sourceStartMs: 60, sourceEndMs: 2_700 },
    { id: "a_2", sourceStartMs: 5_225, sourceEndMs: 7_300 },
  ]);
});

it("clamps word tail inside an adjacent pause so sounds after the pause never leak in", () => {
  const groanSources = new Map([
    [
      "media/main/take.mp4",
      {
        probe,
        transcript: {
          language: null,
          words: [
            { text: "работает.", startMs: 1_000, endMs: 1_400 },
            { text: "Опять", startMs: 2_400, endMs: 2_800 },
          ],
          pauses: [{ startMs: 1_400, endMs: 1_500 }],
        },
      },
    ],
  ]);

  const result = compileTimeline(
    { segments: [{ ...spoken, firstWord: 0, lastWord: 0 }] },
    groanSources,
  );
  if (!result.ok) throw new Error(result.issues.join("\n"));

  expect(result.timeline.segments[0]?.soundEndMs).toBeLessThanOrEqual(1_480);
});

it("warns when a cut slices through continuous speech without a pause", () => {
  const tightSources = new Map([
    [
      "media/main/take.mp4",
      {
        probe,
        transcript: {
          language: null,
          words: [
            { text: "Сделал.", startMs: 100, endMs: 500 },
            { text: "Мне", startMs: 500, endMs: 700 },
            { text: "прилетают.", startMs: 700, endMs: 1_200 },
            { text: "А", startMs: 1_200, endMs: 1_300 },
          ],
          pauses: [],
        },
      },
    ],
  ]);

  const tight = compileTimeline(
    { segments: [{ ...spoken, firstWord: 1, lastWord: 2 }] },
    tightSources,
  );
  const seamless = compileTimeline(
    {
      segments: [
        { ...spoken, firstWord: 0, lastWord: 1 },
        { ...spoken, id: "b", firstWord: 2, lastWord: 3 },
      ],
    },
    tightSources,
  );
  if (!tight.ok || !seamless.ok) throw new Error("expected valid timelines");

  expect(tight.warnings[0]).toContain("starts mid-speech");
  expect(tight.warnings[1]).toContain("ends mid-speech");
  expect(seamless.warnings).toEqual([]);
});

it("the last picture stays a moment after the last word, without the words cut off after it", () => {
  const spoken = { id: "a", mediaKey: "media/main/take.mp4", firstWord: 0 };
  const speech = new Map([
    [
      spoken.mediaKey,
      {
        probe,
        transcript: {
          language: "en",
          words: [
            { text: "Ours", startMs: 100, endMs: 500 },
            { text: "takes", startMs: 500, endMs: 900 },
            { text: "350.", startMs: 900, endMs: 1_500 },
            { text: "In", startMs: 1_600, endMs: 1_800 },
            { text: "two", startMs: 1_800, endMs: 2_000 },
            { text: "coats.", startMs: 2_000, endMs: 2_400 },
          ],
          pauses: [{ startMs: 2_400, endMs: 10_000 }],
        },
      },
    ],
  ]);
  const cutAt = (lastWord: number) => {
    const slots = [
      {
        id: "sum",
        content: { kind: "title" as const, text: "350" },
        over: { segment: "a", firstWord: 0, lastWord },
      },
    ];
    const result = compileTimeline({ segments: [{ ...spoken, lastWord }], slots }, speech);
    if (!result.ok) throw new Error(result.issues.join("\n"));
    return result;
  };

  const broken = cutAt(2);
  expect(broken.timeline.segments).toMatchObject([{ sourceEndMs: 2_300, soundEndMs: 1_550 }]);
  expect(broken.timeline.slots[0]?.endMs).toBe(broken.timeline.durationMs);
  expect(broken.warnings).toContain(
    'the video ends on "350."; right after it the speaker says "In two coats." Take it in if it finishes the thought.',
  );

  const whole = cutAt(5);
  expect(whole.timeline.segments[0]?.sourceEndMs).toBe(3_200);
  expect(whole.timeline.segments[0]?.soundEndMs).toBeUndefined();
  expect(whole.warnings).toEqual([]);
});

it("a segment that drops part of its sentence says which words the viewer misses", () => {
  const word = (text: string, index: number) => ({
    text,
    startMs: index * 1_000,
    endMs: index * 1_000 + 500,
  });
  const spoken = { id: "a", mediaKey: "media/main/take.mp4" };
  const sentences = new Map([
    [
      spoken.mediaKey,
      {
        probe,
        transcript: {
          language: "en",
          words: "Fine. If we make a small mistake, nobody dies here.".split(" ").map(word),
          pauses: [],
        },
      },
    ],
  ]);
  const warningsOf = (...segments: VideoTimelineSpec["segments"]) => {
    const result = compileTimeline({ segments }, sentences);
    if (!result.ok) throw new Error(result.issues.join("\n"));
    return result.warnings;
  };

  expect(warningsOf({ ...spoken, firstWord: 5, lastWord: 7 })).toEqual([
    'segment a: opens inside a sentence; the viewer does not hear "If we make a"',
    'segment a: stops inside a sentence; the viewer does not hear "dies here."',
    'the video ends on "nobody"; right after it the speaker says "dies here." Take it in if it finishes the thought.',
  ]);
  expect(warningsOf({ ...spoken, firstWord: 1, lastWord: 9 })).toEqual([]);
  expect(
    warningsOf(
      { ...spoken, firstWord: 1, lastWord: 4 },
      { ...spoken, id: "b", firstWord: 5, lastWord: 9 },
    ),
  ).toEqual([]);
});

it("warns on mid-sentence cuts and excessive choppiness", () => {
  const frankenSources = new Map([
    [
      "media/main/take.mp4",
      {
        probe,
        transcript: {
          language: null,
          words: [
            { text: "Мы", startMs: 100, endMs: 400 },
            { text: "запускаем,", startMs: 400, endMs: 1_000 },
            { text: "если", startMs: 1_600, endMs: 1_900 },
            { text: "допустим", startMs: 1_900, endMs: 2_300 },
            { text: "небольшую", startMs: 2_800, endMs: 3_400 },
            { text: "ошибку.", startMs: 3_400, endMs: 4_000 },
            { text: "относиться", startMs: 5_000, endMs: 5_500 },
            { text: "в", startMs: 6_200, endMs: 6_300 },
            { text: "пределах.", startMs: 6_300, endMs: 7_000 },
            { text: "Финал.", startMs: 8_000, endMs: 8_600 },
          ],
          pauses: [
            { startMs: 1_000, endMs: 1_600 },
            { startMs: 2_300, endMs: 2_800 },
            { startMs: 4_000, endMs: 5_000 },
            { startMs: 5_500, endMs: 6_200 },
            { startMs: 7_000, endMs: 8_000 },
          ],
        },
      },
    ],
  ]);

  const choppy = compileTimeline(
    {
      segments: [
        { id: "s1", mediaKey: "media/main/take.mp4", firstWord: 0, lastWord: 1 },
        { id: "s2", mediaKey: "media/main/take.mp4", firstWord: 4, lastWord: 5 },
        { id: "s3", mediaKey: "media/main/take.mp4", firstWord: 7, lastWord: 8 },
        { id: "s4", mediaKey: "media/main/take.mp4", firstWord: 9, lastWord: 9 },
      ],
    },
    frankenSources,
  );
  if (!choppy.ok) throw new Error(choppy.issues.join("\n"));

  expect(choppy.warnings.some((w) => w.includes("stops inside a sentence"))).toBe(true);
  expect(choppy.warnings.some((w) => w.includes("opens inside a sentence"))).toBe(true);
  expect(choppy.warnings.some((w) => w.includes("jump cuts"))).toBe(true);
});

it("words that follow each other in the take still join when two segments split them", () => {
  const timeline = compiled({
    segments: [
      { ...spoken, firstWord: 0, lastWord: 0 },
      { ...spoken, id: "b", firstWord: 1, lastWord: 1 },
    ],
  });

  expect(timeline.segments).toMatchObject([{ sourceEndMs: 925 }, { sourceStartMs: 925 }]);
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
  expect((title?.endMs ?? 0) - (title?.startMs ?? 0)).toBeGreaterThanOrEqual(2_000);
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

  const { segments } = compiled({ segments: [lostSegment], slots: [behind] });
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

it("a horizontal video fills 1920x1080 and a list arrives word by word", () => {
  const timeline = compiled({
    format: "horizontal",
    segments: [{ id: "s1", mediaKey: "media/main/take.mp4", firstWord: 0, lastWord: 3 }],
    cutaways: [
      {
        id: "c1",
        mediaKey: "media/b-roll/screen.mp4",
        layout: "fullscreen",
        startMs: 0,
        durationMs: 500,
      },
    ],
    slots: [
      {
        id: "list",
        over: { segment: "s1", firstWord: 0, lastWord: 3 },
        content: {
          kind: "points",
          items: [
            { text: "Потеряли", word: 1 },
            { text: "Трёх", word: 2 },
          ],
        },
      },
    ],
  });
  const said = timeline.words.map(({ startMs }) => startMs);

  expect(timeline).toMatchObject({ width: 1920, height: 1080 });
  expect(timeline.cutaways[0]?.rect).toEqual({ x: 0, y: 0, width: 1920, height: 1080 });
  expect(timeline.slots[0]?.content).toEqual({
    kind: "points",
    items: [
      { text: "Потеряли", startMs: said[1] },
      { text: "Трёх", startMs: said[2] },
    ],
  });
});

it("keeps the grade and music across cuts and moves effects with the spoken word", () => {
  const music = { mediaKey: "media/extras/calm.wav" };
  const color = { mood: "warm dusk", brightness: 1, contrast: 1.1, saturation: 0.9, warmth: 0.2 };
  const result = compileTimeline(
    {
      segments: [lostSegment],
      color,
      music,
      sfx: [
        { sound: "hit", segment: "s1", word: 2 },
        { sound: "whoosh", startMs: 5400 },
      ],
    },
    new Map([
      ...sources,
      [music.mediaKey, { probe: { ...probe, kind: "audio" as const }, transcript: null }],
    ]),
  );
  if (!result.ok) throw new Error(result.issues.join());
  expect(result.timeline).toMatchObject({
    music,
    color,
    sfx: [
      { sound: "hit", startMs: result.timeline.words[2]?.startMs },
      { sound: "whoosh", startMs: 5400, endMs: result.timeline.durationMs },
    ],
  });
});

it("rejects unavailable music and effects without an audible position", () => {
  expect(issues({ segments: [lostSegment], music: { mediaKey: segment.mediaKey } })).toEqual([
    expect.stringContaining("audio"),
  ]);
  expect(
    issues({
      segments: [lostSegment],
      sfx: [
        { sound: "hit", segment: "s1", word: 44 },
        { sound: "whoosh", startMs: 90000 },
      ],
    }),
  ).toHaveLength(2);
});

it.effect("supports curated catalog SFX, peak alignment, volume, and bundled audio files", () =>
  Effect.gen(function* () {
    const result = compileTimeline(
      {
        segments: [lostSegment],
        sfx: [
          { sound: "ui-click", segment: "s1", word: 2, volume: 0.5 },
          { sound: "reverse-whoosh", startMs: 2_000, align: "peak", volume: 0.7 },
          { sound: "sliding-trailer-whoosh", startMs: 100, align: "peak" },
        ],
      },
      sources,
    );
    if (!result.ok) throw new Error(result.issues.join());
    const word2Start = result.timeline.words[2]!.startMs;
    expect(result.timeline.sfx).toEqual([
      {
        sound: "ui-click",
        startMs: word2Start,
        endMs: Math.min(result.timeline.durationMs, word2Start + soundDurationMs["ui-click"]),
        volume: 0.5,
      },
      {
        sound: "reverse-whoosh",
        startMs: 2_000 - soundSyncMs["reverse-whoosh"],
        endMs: Math.min(
          result.timeline.durationMs,
          2_000 - soundSyncMs["reverse-whoosh"] + soundDurationMs["reverse-whoosh"],
        ),
        volume: 0.7,
      },
      {
        sound: "sliding-trailer-whoosh",
        startMs: 0,
        endMs: Math.min(result.timeline.durationMs, soundDurationMs["sliding-trailer-whoosh"]),
      },
    ]);

    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const sfxDir = path.resolve(import.meta.dirname, "../../../../packages/video-runtime/sfx");
    for (const entry of SFX_CATALOG) {
      expect(yield* fs.exists(path.join(sfxDir, entry.file))).toBe(true);
    }
  }).pipe(Effect.provide(NodeServices.layer)),
);

it("automatically separates the speaker in depth styles without changing the saved cut", () => {
  const spec = { segments: [lostSegment] };
  const result = compileTimeline(spec, sources, { style: "helix" });
  if (!result.ok) throw new Error(result.issues.join());
  expect(result.timeline.segments.map(({ cutout }) => cutout)).toEqual([true, true]);
  expect(compiled(spec).segments.some((segment) => segment.cutout)).toBe(false);
});
