import { expect, it } from "@effect/vitest";

import { colorsOf, downloadProblem, sceneCuts, sheetTimes, stripStarts } from "./reference.ts";

const log = (...seconds: ReadonlyArray<number>) =>
  seconds.map((at) => `[Parsed_showinfo_2 @ 0x1] n: 0 pts: 1 pts_time:${at} duration:1`).join("\n");

it("a flash is one cut, and the first and last frames are none", () => {
  expect(sceneCuts(log(0.04, 2, 2.1, 5.5, 9.95), 10_000)).toEqual([2_000, 5_500]);
});

it("a sheet shows every shot once and fills up with frames when there are few", () => {
  expect(sheetTimes([4_000], 10_000, 4)).toEqual([[2_000, 2_500, 7_000, 7_500]]);
  const many = Array.from({ length: 99 }, (_, index) => (index + 1) * 1_000);
  const sheets = sheetTimes(many, 100_000, 12);
  expect(sheets.map((times) => times.length)).toEqual([12, 12]);
  expect(new Set(sheets.flat()).size).toBe(24);
});

it("motion is read at the opening and at two later cuts, never past the end", () => {
  expect(stripStarts([3_000, 6_000, 9_900], 10_000)).toEqual([0, 6_000, 9_100]);
  expect(stripStarts([], 600)).toEqual([0]);
});

it("close shades count as one colour", () => {
  expect(colorsOf(new Uint8Array([255, 0, 0, 250, 5, 5, 0, 0, 0]))).toEqual(["#FF0000", "#000000"]);
});

it("a failed download says why, and a filtered one says what the limits are", () => {
  expect(downloadProblem("ERROR: [youtube] x: Sign in to confirm you’re not a bot.")).toContain(
    "signed-in",
  );
  expect(downloadProblem("ERROR: [TikTok] 7: Video not available")).toContain(
    "Video not available",
  );
  expect(downloadProblem("")).toContain("30 minutes");
});
