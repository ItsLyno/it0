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
