import { afterEach, expect, test } from "vite-plus/test";
import { Thumbnail } from "@remotion/player";
import { cleanup, render, screen } from "@testing-library/react";
import DEMO from "../styles/demo/timeline.json";
import { LookFrame } from "./LookFrame.tsx";
import BOLD_CREATOR from "../designs/bold_creator.tsx?raw";
import DEFAULT_LOOK from "../looks/default.tsx?raw";

const raw = (files: Record<string, unknown>) =>
  new Map(Object.entries(files).map(([path, text]) => [path.split("/")[2] ?? "", String(text)]));
const designs = raw(
  import.meta.glob("../styles/*/design.tsx", { query: "?raw", import: "default", eager: true }),
);
const looks = raw(
  import.meta.glob("../styles/*/look.tsx", { query: "?raw", import: "default", eager: true }),
);
const infos = raw(
  import.meta.glob("../styles/*/style.json", { query: "?raw", import: "default", eager: true }),
);
const guides = raw(
  import.meta.glob("../styles/*/guide.md", { query: "?raw", import: "default", eager: true }),
);

const FRAMES = {
  vertical: { width: 1080, height: 1920 },
  horizontal: { width: 1920, height: 1080 },
};

afterEach(cleanup);

function show(
  { source, design }: { source: string; design: string },
  format: keyof typeof FRAMES,
  atMs: number,
  cutout = true,
) {
  const segment = {
    id: "demo",
    mediaKey: "media/main/demo.mp4" as never,
    sourceStartMs: 0,
    sourceEndMs: DEMO.durationMs,
    atMs: 0,
    cropCenterXPermille: 500,
    zoom: { fromPermille: 1000, toPermille: 1000 },
    cutout,
  };
  const timeline = { ...DEMO, ...FRAMES[format], segments: [segment] } as never;
  render(
    <Thumbnail
      component={LookFrame}
      inputProps={{ source, design, timeline, media: {} }}
      frameToDisplay={Math.round((atMs * DEMO.fps) / 1000)}
      durationInFrames={306}
      fps={DEMO.fps}
      compositionWidth={FRAMES[format].width}
      compositionHeight={FRAMES[format].height}
      errorFallback={({ error }) => <p role="alert">{error.message}</p>}
    />,
  );
  expect(screen.queryByRole("alert")?.textContent).toBeUndefined();
  return (document.body.textContent ?? "").toLowerCase().replaceAll(/\s+/gu, "");
}

test("every style of the catalog has its parts", () => {
  expect(designs.size).toBe(26);
  for (const files of [looks, infos, guides]) {
    expect([...files.keys()].toSorted()).toEqual([...designs.keys()].toSorted());
  }
});

test.each([...designs.keys()])("the %s style draws a title, a number and a list", (id) => {
  const style = { source: looks.get(id) ?? "", design: designs.get(id) ?? "" };
  for (const format of ["vertical", "horizontal"] as const) {
    expect(show(style, format, 0)).toContain("молча");
    cleanup();
    expect(show(style, format, 1300, false)).toContain("молча");
    cleanup();
    expect(show(style, format, 4700)).toContain("200");
    cleanup();
    expect(show(style, format, 9800)).toContain("забываем");
    cleanup();
  }
});

test("the plain design of rough cuts shows its captions", () => {
  expect(show({ source: DEFAULT_LOOK, design: BOLD_CREATOR }, "vertical", 3000)).toContain(
    "спросили",
  );
});
