import type { CompositionTimeline } from "@t3tools/contracts/video";
import { expect, it, vi } from "vite-plus/test";
import { commands, page, userEvent } from "vite-plus/test/browser";

import "../../index.css";
import { render } from "../../../test/render";
import { FilmstripScrubber } from "./FilmstripScrubber";
import { MarksOverlay, markPopoverStyle, type VideoTool } from "./MarksOverlay";
import type { VideoPlayer } from "./videoPlayer";

const timeline: CompositionTimeline = {
  fps: 30,
  width: 1080,
  height: 1920,
  durationMs: 10_000,
  segments: [],
  cutaways: [],
  slots: [],
  words: [],
};
const player = () =>
  ({
    frames: { get: () => 60, set: () => {}, subscribe: () => () => {} },
    pause: vi.fn(),
    seek: vi.fn(),
  }) as unknown as VideoPlayer;

const drag = async (
  target: ReturnType<typeof page.getByRole>,
  from: { x: number; y: number },
  to: { x: number; y: number },
) => {
  await userEvent.hover(target, { position: from });
  await commands.pointerDown();
  await userEvent.hover(target, { position: to });
  await commands.pointerUp();
};

it.each<[VideoTool, unknown]>([
  ["point", { kind: "point", x: 0.75, y: 0.5 }],
  ["box", { kind: "box", x: 0.25, y: 0.25, w: 0.5, h: 0.25 }],
  ["auto", { kind: "box", x: 0.25, y: 0.25, w: 0.5, h: 0.25 }],
])("dragging with the %s tool marks the frame on screen", async (tool, shape) => {
  const onDraft = vi.fn();
  // router: the overlay reads no route
  await using _screen = await render(
    <div style={{ position: "relative", width: 200, height: 400 }}>
      <MarksOverlay
        player={player()}
        fps={30}
        tool={tool}
        canMark
        marks={[]}
        draft={null}
        onDraft={onDraft}
      />
    </div>,
    { router: false },
  );

  await drag(page.getByRole("application"), { x: 50, y: 100 }, { x: 150, y: 200 });

  expect(onDraft).toHaveBeenLastCalledWith({ timeMs: 2_000, shape });
});

it("dragging the filmstrip with the time tool marks a stretch", async () => {
  const onPickRange = vi.fn();
  // router: the scrubber reads no route
  await using _screen = await render(
    <div style={{ width: 400 }}>
      <FilmstripScrubber
        player={player()}
        timeline={timeline}
        marks={[]}
        draftRange={null}
        picksRange
        canMark
        onPickRange={onPickRange}
      />
    </div>,
    { router: false },
  );

  await drag(page.getByRole("slider"), { x: 300, y: 20 }, { x: 100, y: 20 });

  expect(onPickRange).toHaveBeenCalledWith({ startMs: 2_500, endMs: 7_500 });
});

it("anchors the mark note popover to the right and slightly above the point, flipping near the right edge", () => {
  expect(markPopoverStyle({ kind: "point", x: 0.4, y: 0.5 })).toEqual({
    left: "calc(40% + 14px)",
    top: "50%",
    transform: "translateY(-72%)",
  });
  expect(markPopoverStyle({ kind: "point", x: 0.85, y: 0.5 })).toEqual({
    right: "calc(15.000000000000002% + 14px)",
    top: "50%",
    transform: "translateY(-72%)",
  });
});
