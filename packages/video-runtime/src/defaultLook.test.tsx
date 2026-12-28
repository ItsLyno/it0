import { afterEach, expect, test } from "vite-plus/test";
import type { CompositionTimeline, PlacedSegment } from "@t3tools/contracts/video";
import { Thumbnail } from "@remotion/player";
import { cleanup, render, screen } from "@testing-library/react";
import { editorial, emptyTimeline, speech } from "./fixtures.ts";
import type { MediaFile } from "./kit/index.ts";
import { compileLook } from "./loader.ts";
import { musicGain } from "./kit/Sound.tsx";
import { LookFrame } from "./LookFrame.tsx";
import DEFAULT_LOOK from "../looks/default.tsx?raw";
import EDITORIAL_DESIGN from "./editorialDesign.tsx?raw";

const FPS = 30;

afterEach(cleanup);

function show(
  timeline: CompositionTimeline,
  atMs: number,
  media: Record<string, MediaFile> = {},
  design = EDITORIAL_DESIGN,
) {
  return render(
    <Thumbnail
      component={LookFrame}
      inputProps={{ source: DEFAULT_LOOK, design, timeline, media }}
      frameToDisplay={Math.round((atMs * FPS) / 1000)}
      durationInFrames={Math.ceil((timeline.durationMs * FPS) / 1000)}
      fps={FPS}
      compositionWidth={timeline.width}
      compositionHeight={timeline.height}
    />,
  ).container;
}

function css(color: string): string {
  const probe = document.createElement("div");
  probe.style.color = color;
  return probe.style.color;
}

function segment(
  sourceId: string,
  atMs: number,
  lengthMs: number,
  zoom = { fromPermille: 1000, toPermille: 1000 },
): PlacedSegment {
  return {
    id: sourceId,
    mediaKey: `media/main/${sourceId}.png`,
    sourceStartMs: 0,
    sourceEndMs: lengthMs,
    atMs,
    cropCenterXPermille: 500,
    zoom,
  };
}

const spoken = { ...emptyTimeline(3000), words: speech };

test("the built-in look passes the look check", () => {
  expect(compileLook(DEFAULT_LOOK)).toMatchObject({ ok: true });
});

test("captions show the spoken page with the active word highlighted", () => {
  show(spoken, 700);

  expect(screen.getByText("трёх").style.color).toBe(css(editorial.palette.captionActive));
  expect(screen.getByText("потеряли").style.color).toBe(css(editorial.palette.textPrimary));
  expect(screen.getByText("клиентов.")).toBeTruthy();
});

test("captions sit on a plate at the position and size of the caption style", () => {
  show(
    spoken,
    700,
    {},
    EDITORIAL_DESIGN.replace('backing: "scrim"', 'backing: "plate"')
      .replace("size: 56", "size: 90")
      .replace("position: 68", "position: 40"),
  );

  const plate = screen.getByText("трёх").parentElement;
  const line = plate?.parentElement;
  expect(plate?.style.backgroundColor).toBe(css(editorial.palette.captionBg));
  expect(line?.style.top).toBe(`${0.4 * 1920}px`);
  expect(line?.style.fontSize).toBe("90px");
  expect(line?.style.fontFamily).toContain("Onest");
});

test("a hook header shows only while its slot lasts", () => {
  const timeline = {
    ...emptyTimeline(3000),
    slots: [
      {
        id: "slot_1",
        startMs: 0,
        endMs: 1000,
        content: { kind: "title" as const, text: "Почему?" },
      },
    ],
  };

  show(timeline, 500);
  expect(screen.getByText("Почему?")).toBeTruthy();

  cleanup();
  show(timeline, 1500);
  expect(screen.queryByText("Почему?")).toBeNull();
});

test("a stat card shows its value in the accent and its label", () => {
  const content = { kind: "stat_card" as const, value: "3×", label: "рост выручки" };
  show(
    { ...emptyTimeline(3000), slots: [{ id: "slot_1", startMs: 0, endMs: 2000, content }] },
    1000,
  );

  expect(screen.getByText("3×").style.color).toBe(css(editorial.palette.accent));
  expect(screen.getByText("рост выручки")).toBeTruthy();
});

test("the cut shows the footage of the segment on screen, zoomed as the shot asks", () => {
  const timeline = {
    ...emptyTimeline(4000),
    segments: [
      segment("a", 0, 2000),
      segment("b", 2000, 2000, { fromPermille: 1000, toPermille: 1500 }),
    ],
  };
  const media = {
    "media/main/a.png": { url: "http://media/a.png", kind: "image" as const },
    "media/main/b.png": { url: "http://media/b.png", kind: "image" as const },
  };

  const container = show(timeline, 3000, media);

  const shown = [...container.querySelectorAll("img")];
  expect(shown.map((img) => img.getAttribute("src"))).toEqual(["http://media/b.png"]);
  expect(shown[0]?.parentElement?.style.transform).toBe("scale(1.25)");
});

test("a framed cutaway gets a border in the surface colour and a fullscreen one does not", () => {
  const cutaway = (id: string, layout: "frame" | "fullscreen") => ({
    id,
    mediaKey: `media/b-roll/${id}.png`,
    layout,
    rect: { x: 90, y: 400, width: 900, height: 506 },
    sourceStartMs: 0,
    startMs: 0,
    endMs: 1000,
    zoom: { fromPermille: 1000, toPermille: 1000 },
  });
  const media = {
    "media/b-roll/framed.png": { url: "http://media/f.png", kind: "image" as const },
    "media/b-roll/full.png": { url: "http://media/g.png", kind: "image" as const },
  };

  const framed = show(
    { ...emptyTimeline(1000), cutaways: [cutaway("framed", "frame")] },
    500,
    media,
  );
  const bordered = (root: Element) =>
    [...root.querySelectorAll<HTMLElement>("div")].filter(
      (d) => d.style.borderColor === css(editorial.palette.surface),
    );
  expect(bordered(framed)).toHaveLength(1);

  cleanup();
  const full = show(
    { ...emptyTimeline(1000), cutaways: [cutaway("full", "fullscreen")] },
    500,
    media,
  );
  expect(bordered(full)).toHaveLength(0);
});

test("the shot grade leaves the captions in their own palette", () => {
  const clip = segment("still", 0, 3000);
  const container = show(
    {
      ...spoken,
      segments: [clip],
      color: { mood: "cool", brightness: 1.1, contrast: 1.2, saturation: 0.8, warmth: -0.3 },
    },
    700,
    { [clip.mediaKey]: { kind: "image", url: "still.png" } },
  );
  expect(container.querySelector("img")?.style.filter).toContain("saturate(0.8)");
  expect(screen.getByText("трёх").closest('[style*="saturate"]')).toBeNull();
});

test("music ducks before speech, holds through word gaps and rises between phrases", () => {
  const gain = (ms: number) => musicGain(speech, ms, 3000);
  expect(gain(620)).toBeLessThan(gain(2000));
  expect(gain(610)).toEqual(gain(620));
  expect(gain(2360)).toBeLessThan(gain(2000));
  expect(gain(3000)).toBe(0);
});
