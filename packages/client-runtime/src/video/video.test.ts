import type { VideoMark, VideoStage, VideoVersionMeta } from "@t3tools/contracts/video";
import { expect, it } from "vite-plus/test";

import { parseVideoMarkUrl, videoMarkUrl } from "./videoMarks.ts";
import {
  creatingVideoVersion,
  filmstripTiles,
  groupCaptionWords,
  isInternalVideoPrompt,
  roughChoices,
  stripVideoStyleNote,
  videoFinishRequest,
  videoLearnRequest,
  videoRestyleRequest,
  videoStyleRequest,
  videoVersionTabs,
  withVideoStyle,
} from "./videoStage.ts";

const base = { id: "m1", version: 2, timeMs: 3_200, note: "", spokenWord: "потом" };
const marks: ReadonlyArray<VideoMark> = [
  { ...base, kind: "point", x: 0.25, y: 0.5 },
  { ...base, kind: "box", box: { x: 0.1, y: 0.6, w: 0.8, h: 0.15 } },
  { ...base, kind: "range", endTimeMs: 5_000 },
];

it.each(marks)("a $kind mark keeps its place through a composer annotation", (mark) => {
  const parsed = parseVideoMarkUrl(videoMarkUrl(mark, ".studio/marks/m1.png"));

  expect(parsed).toMatchObject({ id: "m1", version: 2, timeMs: 3_200 });
  expect(parsed?.shape).toEqual(
    mark.kind === "box"
      ? { kind: "box", ...mark.box }
      : mark.kind === "point"
        ? { kind: "point", x: 0.25, y: 0.5 }
        : { kind: "range", endTimeMs: 5_000 },
  );
});

it("other annotations are not video marks", () => {
  expect(parseVideoMarkUrl("https://example.com/?kind=point&markId=m1")).toBeNull();
  expect(parseVideoMarkUrl("t3-video-mark://v1?kind=box&markId=m1&timeMs=0&x=0")).toBeNull();
});

it("the filmstrip shows what the cut plays: segments under fullscreen cutaways", () => {
  const segment = { mediaKey: "media/main/a.mp4", cropCenterXPermille: 500 };
  const zoom = { fromPermille: 1_000, toPermille: 1_000 };
  const tiles = filmstripTiles(
    {
      durationMs: 3_000,
      cutaways: [
        {
          id: "c",
          mediaKey: "media/b-roll/b.mp4",
          layout: "fullscreen",
          sourceStartMs: 1_000,
          startMs: 2_000,
          endMs: 3_000,
          rect: { x: 0, y: 0, width: 1080, height: 1920 },
          zoom,
        },
      ],
      segments: [
        { ...segment, zoom, id: "a", sourceStartMs: 10_000, sourceEndMs: 11_000, atMs: 0 },
        { ...segment, zoom, id: "b", sourceStartMs: 0, sourceEndMs: 2_000, atMs: 1_000 },
      ],
    },
    {
      "media/main/a.mp4": { intervalMs: 500, frames: 30, columns: 20, rows: 2 },
      "media/b-roll/b.mp4": { intervalMs: 500, frames: 6, columns: 20, rows: 1 },
    },
    3,
  );

  expect(tiles).toEqual([
    { mediaKey: "media/main/a.mp4", column: 1, row: 1 },
    { mediaKey: "media/main/a.mp4", column: 1, row: 0 },
    { mediaKey: "media/b-roll/b.mp4", column: 3, row: 0 },
  ]);
});

it("the openings on offer are the rough cuts since the last final, each at its newest", () => {
  const saved = (version: number, stage: VideoStage, hookLine: string): VideoVersionMeta => ({
    version,
    stage,
    story: { idea: "i", hookKind: "question", hookScore: 5, hookReason: "r", hookLine },
    parentVersion: null,
    style: null,
    runId: null,
    lookSha: "",
    designSha: "",
    styleCoords: null,
    createdAt: "2026-12-27T00:00:00.000Z",
    summary: "",
  });
  const versions = [
    saved(1, "rough", "Old"),
    saved(2, "final", "Old"),
    saved(3, "rough", "Why?"),
    saved(4, "rough", "Three clients gone."),
    saved(5, "rough", "Why?"),
  ];

  expect(roughChoices(versions).map(({ version }) => version)).toEqual([4, 5]);
  expect(roughChoices(versions.slice(0, 2))).toEqual([]);
});

it("keeps every caption word on its timing within a phrase and breaks at pauses", () => {
  const words = [
    { text: "Два", startMs: 100, endMs: 400 },
    { text: "слова", startMs: 450, endMs: 850 },
    { text: "Пауза", startMs: 1600, endMs: 1900 },
  ];
  expect(groupCaptionWords(words)).toMatchObject([
    { text: "Два слова", words: words.slice(0, 2), startMs: 100, endMs: 850 },
    { text: "Пауза", words: words.slice(2), startMs: 1600, endMs: 1900 },
  ]);
});

it("detects internal video requests and keeps normal user prompts visible", () => {
  expect(isInternalVideoPrompt(videoFinishRequest(2, "helix"))).toBe(true);
  expect(isInternalVideoPrompt(videoFinishRequest(1, null))).toBe(true);
  expect(isInternalVideoPrompt(videoRestyleRequest(2, "helix"))).toBe(true);
  expect(
    isInternalVideoPrompt(videoStyleRequest({ version: 2, coords: { pace: 0.7, effects: 0.4 } })),
  ).toBe(true);
  expect(
    isInternalVideoPrompt(
      [
        videoRestyleRequest(2, "helix"),
        videoStyleRequest({ version: 2, coords: { pace: 0.7, effects: 0.4 } }),
      ].join("\n"),
    ),
  ).toBe(true);
  expect(isInternalVideoPrompt(videoLearnRequest({ url: "https://example.com/v" }))).toBe(true);
  expect(isInternalVideoPrompt(videoLearnRequest({ fileName: "ref.mp4" }))).toBe(true);
  expect(isInternalVideoPrompt("Сделай монтаж с титрами")).toBe(false);
  expect(isInternalVideoPrompt(withVideoStyle("Сделай монтаж", "helix"))).toBe(false);
});

it("strips the internal video style note from user messages", () => {
  expect(stripVideoStyleNote(withVideoStyle("Сделай монтаж", "helix"))).toBe("Сделай монтаж");
  expect(stripVideoStyleNote("Обычное сообщение")).toBe("Обычное сообщение");
});

it("tracks in-place final updates in the active run without adding a ghost next version tab", () => {
  const meta = (version: number, stage: VideoStage, runId: string | null) => ({
    version,
    stage,
    runId,
    summary: `s${version}`,
  });
  const roughs = [meta(1, "rough", "r1"), meta(2, "rough", "r1")];
  const finals = [meta(1, "final", "r2")];
  const revised = [meta(1, "final", "r2"), meta(2, "final", "r3")];

  expect(creatingVideoVersion(roughs, false, "r1")).toBeNull();
  expect(creatingVideoVersion(roughs, true, "r1")).toBe(3);
  expect(creatingVideoVersion(roughs, true, "r2")).toBe(3);
  expect(creatingVideoVersion(finals, true, "r2")).toBe(1);
  expect(creatingVideoVersion(finals, true, "r3")).toBe(2);
  expect(creatingVideoVersion(revised, true, "r3")).toBe(2);

  expect(videoVersionTabs(finals, 1, "Creating")).toEqual([
    { version: 1, title: "Creating", creating: true },
  ]);
  expect(videoVersionTabs(finals, 2, "Creating")).toEqual([
    { version: 1, title: "s1", creating: false },
    { version: 2, title: "Creating", creating: true },
  ]);
  expect(videoVersionTabs(revised, 2, "Creating")).toEqual([
    { version: 1, title: "s1", creating: false },
    { version: 2, title: "Creating", creating: true },
  ]);
});
