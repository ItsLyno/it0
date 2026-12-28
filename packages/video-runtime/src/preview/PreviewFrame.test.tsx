import { afterEach, expect, test, vi } from "vite-plus/test";
import { act, cleanup, render, screen } from "@testing-library/react";
import DEFAULT_LOOK from "../../looks/default.tsx?raw";
import DESIGN from "../../designs/bold_creator.tsx?raw";
import { emptyTimeline, speech } from "../fixtures.ts";
import { PreviewFrame } from "./PreviewFrame.tsx";
import type { FrameMessage, ParentMessage, ShownVersion } from "./protocol.ts";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const shown: ShownVersion = {
  source: DEFAULT_LOOK,
  design: DESIGN,
  timeline: { ...emptyTimeline(3000), words: speech },
  media: {},
};

function fromParent(data: ParentMessage) {
  act(() => {
    window.dispatchEvent(new MessageEvent("message", { data, source: window.parent }));
  });
}

function sentToParent(post: ReturnType<typeof vi.spyOn>): FrameMessage[] {
  return post.mock.calls.map((call: unknown[]) => call[0] as FrameMessage);
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test("the frame says it is ready and shows the look it is sent at the requested frame", () => {
  const post = vi.spyOn(window.parent, "postMessage");
  render(<PreviewFrame />);
  expect(sentToParent(post)).toContainEqual({ type: "ready" });

  fromParent({ type: "show", ...shown });
  fromParent({ type: "seek", frame: 21 });

  expect(screen.getByText("ТРЁХ")).toBeTruthy();
});

test("the frame tells the parent where the playhead is after a seek", async () => {
  const post = vi.spyOn(window.parent, "postMessage");
  render(<PreviewFrame />);
  fromParent({ type: "show", ...shown });

  fromParent({ type: "seek", frame: 21 });

  await vi.waitFor(() => expect(sentToParent(post)).toContainEqual({ type: "frame", frame: 21 }));
});

test("a look that fails is reported to the parent with its reason", () => {
  const post = vi.spyOn(window.parent, "postMessage");
  render(<PreviewFrame />);

  fromParent({
    type: "show",
    ...shown,
    source: "export default function Look() { return Math.random(); }",
  });

  expect(sentToParent(post)).toContainEqual({
    type: "error",
    message: expect.stringContaining("random(seed)"),
  });
  expect(screen.getByRole("alert").textContent).toContain("random(seed)");
});

test("a design system that fails is reported to the parent with its reason", () => {
  const post = vi.spyOn(window.parent, "postMessage");
  render(<PreviewFrame />);

  fromParent({ type: "show", ...shown, design: "export const tokens = {};" });

  expect(sentToParent(post)).toContainEqual({
    type: "error",
    message: expect.stringContaining("must export Captions"),
  });
});

test("messages from anything but the parent window are ignored", () => {
  render(<PreviewFrame />);

  act(() => {
    window.dispatchEvent(
      new MessageEvent("message", { data: { type: "show", ...shown }, source: null }),
    );
  });

  expect(screen.queryByText("МЫ")).toBeNull();
});
