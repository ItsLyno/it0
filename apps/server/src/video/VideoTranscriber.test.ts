import { expect, it } from "@effect/vitest";

import { speechChunks } from "./VideoTranscriber.ts";

it("long speech is split in pauses and covers the whole file", () => {
  const pauses = [
    { startMs: 40_000, endMs: 41_000 },
    { startMs: 55_000, endMs: 57_000 },
  ];

  expect(speechChunks(150_000, pauses)).toEqual([
    { startMs: 0, endMs: 56_000 },
    { startMs: 56_000, endMs: 116_000 },
    { startMs: 116_000, endMs: 150_000 },
  ]);
});
