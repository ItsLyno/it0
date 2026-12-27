import { afterEach, expect, test } from "vite-plus/test";
import { Thumbnail } from "@remotion/player";
import { cleanup, render, screen } from "@testing-library/react";
import * as React from "react";
import * as jsxRuntime from "react/jsx-runtime";
import * as remotion from "remotion";
import { emptyTimeline, speech } from "./fixtures.ts";
import * as kit from "./kit/index.ts";
import { checkDesign } from "./loader.ts";
import { loadDesign, type DesignModule } from "./loadModule.ts";
import BOLD_CREATOR from "../designs/bold_creator.tsx?raw";
import EDITORIAL from "../designs/editorial.tsx?raw";
import MINIMAL_TECH from "../designs/minimal_tech.tsx?raw";

const FPS = 30;

afterEach(cleanup);
const MODULES = { react: React, "react/jsx-runtime": jsxRuntime, remotion, "@studio/kit": kit };

type Theme = { textPrimary: string; accent: string; display: string; body: string };

const DESIGNS: Array<[string, string, Theme]> = [
  [
    "bold_creator",
    BOLD_CREATOR,
    { textPrimary: "#FFFFFF", accent: "#FF5A1F", display: "Unbounded", body: "Onest" },
  ],
  [
    "editorial",
    EDITORIAL,
    { textPrimary: "#FAFAFA", accent: "#E8C468", display: "Playfair Display", body: "Onest" },
  ],
  [
    "minimal_tech",
    MINIMAL_TECH,
    { textPrimary: "#F5F7FA", accent: "#4F8CFF", display: "Onest", body: "Onest" },
  ],
];

function load(source: string): DesignModule {
  const checked = checkDesign(source);
  if (!checked.ok) throw new Error(checked.error);
  return loadDesign(checked.code, MODULES);
}

function css(color: string): string {
  const probe = document.createElement("div");
  probe.style.color = color;
  return probe.style.color;
}

function show(design: DesignModule, atMs: number) {
  const timeline = { ...emptyTimeline(3000), words: speech };
  const Frame = () => (
    <kit.LookProvider value={{ timeline, media: {} }}>
      <design.Captions />
      <design.Title text="Почему?" timeMs={atMs} durationMs={2000} />
      <design.StatCard value="3×" label="рост выручки" timeMs={atMs} durationMs={2000} />
    </kit.LookProvider>
  );
  render(
    <Thumbnail
      component={Frame}
      frameToDisplay={Math.round((atMs * FPS) / 1000)}
      durationInFrames={90}
      fps={FPS}
      compositionWidth={1080}
      compositionHeight={1920}
    />,
  );
}

test.each(DESIGNS)("the built-in %s design passes the design check", (_, source) => {
  expect(checkDesign(source)).toMatchObject({ ok: true });
});

test.each(DESIGNS)(
  "the built-in %s design draws with the colours and fonts of its theme",
  (_, source, theme) => {
    const design = load(source);

    show(design, 700);

    const title = screen.getByText(/Почему\?/i);
    expect(title.style.color).toBe(css(theme.textPrimary));
    expect(title.parentElement?.style.fontFamily).toContain(theme.display);
    expect(screen.getByText("3×").style.color).toBe(css(theme.accent));
    expect(
      screen.getByText(/трёх/i).closest<HTMLElement>("[style*=font-family]")?.style.fontFamily,
    ).toContain(theme.body);
    expect(design.tokens.colors.accent).toBe(theme.accent);
    expect(design.tokens.fonts).toEqual({ display: theme.display, body: theme.body });
  },
);

test.each(DESIGNS)(
  "the %s title is solid from its first frame, which is the cover",
  (_, source) => {
    show(load(source), 0);

    expect(screen.getByText(/Почему\?/i).parentElement?.style.opacity).toBe("1");
  },
);
