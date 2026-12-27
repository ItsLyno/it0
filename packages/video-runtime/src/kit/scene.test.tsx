import type { CompositionTimeline, PlacedSlot } from "@t3tools/contracts/video";
import { Thumbnail } from "@remotion/player";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, test } from "vite-plus/test";
import { emptyTimeline } from "../fixtures.ts";
import {
  LookProvider,
  personClipKey,
  Slots,
  Stage,
  useScene,
  type MediaFile,
  type SceneProps,
} from "./index.ts";

afterEach(cleanup);

const slot = (layer?: "behind"): PlacedSlot => ({
  id: "sc1",
  startMs: 1000,
  endMs: 3000,
  content: {
    kind: "scene",
    name: "weights",
    ...(layer ? { layer } : {}),
    steps: [{ id: "drop", startMs: 2000 }],
  },
});

function Weights({ step }: SceneProps) {
  return <p>drop {step("drop")}</p>;
}

function show(
  look: ReactNode,
  timeline: CompositionTimeline,
  atMs: number,
  media: Record<string, MediaFile> = {},
) {
  const Shown = () => <LookProvider value={{ timeline, media }}>{look}</LookProvider>;
  return render(
    <Thumbnail
      component={Shown}
      frameToDisplay={(atMs * 30) / 1000}
      durationInFrames={150}
      fps={30}
      compositionWidth={1080}
      compositionHeight={1920}
    />,
  ).container;
}

test("a scene step stays at 0 until its word and reaches 1 after it", () => {
  const timeline = { ...emptyTimeline(5000), slots: [slot()] };
  const look = <Slots scenes={{ weights: Weights }} />;

  show(look, timeline, 1500);
  expect(screen.getByText("drop 0")).toBeTruthy();
  cleanup();
  show(look, timeline, 2800);
  expect(screen.getByText("drop 1")).toBeTruthy();
});

test("a scene behind the person is drawn only by the slots of that layer", () => {
  const timeline = { ...emptyTimeline(5000), slots: [slot("behind")] };

  show(<Slots />, timeline, 1500);
  expect(screen.queryByText(/drop/)).toBeNull();
  cleanup();
  show(<Slots layer="behind" scenes={{ weights: Weights }} />, timeline, 1500);
  expect(screen.getByText(/drop/)).toBeTruthy();
});

test("the presence of a scene is 0 around it and 1 inside it", () => {
  function Presence() {
    return <p>presence {useScene("weights").presence}</p>;
  }
  const timeline = { ...emptyTimeline(5000), slots: [slot()] };

  for (const [atMs, presence] of [
    [500, 0],
    [2000, 1],
    [4000, 0],
  ] as const) {
    show(<Presence />, timeline, atMs);
    expect(screen.getByText(`presence ${presence}`)).toBeTruthy();
    cleanup();
  }
});

test("the stage draws the cut-out person over what is behind them", () => {
  const segment = {
    id: "s1",
    mediaKey: "media/main/take.mp4",
    sourceStartMs: 0,
    sourceEndMs: 5000,
    atMs: 0,
    cropCenterXPermille: 500,
    zoom: { fromPermille: 1000, toPermille: 1000 },
    cutout: true,
  };
  const timeline = { ...emptyTimeline(5000), segments: [segment] };
  const container = show(<Stage behind={<p>word</p>} />, timeline, 1000, {
    [segment.mediaKey]: { url: "take.png", kind: "image" },
    [personClipKey(segment)]: { url: "person.png", kind: "image" },
  });

  const order = [...container.querySelectorAll("img, p")].map(
    (element) => element.getAttribute("src") ?? element.textContent,
  );
  expect(order.map((name) => name?.split("/").at(-1))).toEqual(["take.png", "word", "person.png"]);
});
