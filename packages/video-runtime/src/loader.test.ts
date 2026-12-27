import { expect, test } from "vite-plus/test";
import * as React from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { checkDesign, compileLook } from "./loader.ts";
import { loadDesign, loadLook } from "./loadModule.ts";

const modules = {
  react: React,
  "react/jsx-runtime": jsxRuntime,
  remotion: { useCurrentFrame: () => 12 },
  "@studio/kit": { Cut: () => React.createElement("video") },
  "@studio/design": {
    Title: ({ text }: { text: string }) => React.createElement("h1", null, text),
  },
};

function render(source: string): string {
  const compiled = compileLook(source);
  if (!compiled.ok) throw new Error(compiled.error);
  return renderToStaticMarkup(React.createElement(loadLook(compiled.code, modules), {}));
}

function rejection(source: string): string {
  const compiled = compileLook(source);
  if (compiled.ok) throw new Error("the look was accepted");
  return compiled.error;
}

test("a look written in TSX renders with remotion, the kit and its design system", () => {
  const source = `
    import { useCurrentFrame } from "remotion";
    import { Cut } from "@studio/kit";
    import { Title } from "@studio/design";
    type Props = { label?: string };
    export default function Look({ label = "fetch the data" }: Props) {
      const frame = useCurrentFrame();
      return <div data-frame={frame}><Cut /><Title text={label} /></div>;
    }
  `;

  expect(render(source)).toBe('<div data-frame="12"><video></video><h1>fetch the data</h1></div>');
});

test("a look that does not import its design system is rejected", () => {
  expect(
    rejection(
      `import { Cut } from "@studio/kit";\nexport default function Look() { return <Cut />; }`,
    ),
  ).toBe('the look must import its design system from "@studio/design"');
});

test("a look without a default export is rejected", () => {
  expect(rejection("export const Look = () => null;")).toMatch(/export default/);
});

test("a look that does not parse is rejected with the line of the error", () => {
  expect(rejection("export default function Look() {\n  return <div>;\n}")).toMatch(/line 2/);
});

test.each([
  ["Math.random()", /random\(seed\)/],
  ["Date.now()", /useCurrentFrame/],
  ["new Date()", /useCurrentFrame/],
  ["fetch('https://example.com')", /network/],
  ["new XMLHttpRequest()", /network/],
  ["new WebSocket('ws://x')", /network/],
  ["eval('1')", /eval/],
  ["new Function('return 1')", /eval/],
  ["globalThis['fet' + 'ch']", /globalThis/],
  ["window.location", /window/],
])("a look that uses %s is rejected", (expression, reason) => {
  expect(rejection(`export default function Look() { ${expression}; return null; }`)).toMatch(
    reason,
  );
});

test("a look that imports a module outside the kit is rejected", () => {
  expect(
    rejection(
      `import fs from "fs";\nexport default function Look() { return fs.readFileSync("x"); }`,
    ),
  ).toMatch(/"fs".*remotion/);
});

test("a look that imports a module at runtime is rejected", () => {
  expect(rejection(`export default function Look() { import("fs"); return null; }`)).toMatch(
    /import/,
  );
});

const DESIGN_PARTS: Record<string, string> = {
  tokens: `export const tokens = { colors: { accent: "#ff4d00" }, fonts: { display: "Unbounded", body: "Onest" } };`,
  Captions: "export function Captions() { return null; }",
  Title: "export function Title({ text }: { text: string }) { return <h1>{text}</h1>; }",
  StatCard: "export const StatCard = () => null;",
  BrollFrame: "function Frame() { return null; }\nexport { Frame as BrollFrame };",
};

function design(without?: string): string {
  return Object.entries(DESIGN_PARTS)
    .filter(([name]) => name !== without)
    .map(([, part]) => part)
    .join("\n");
}

test("a design module with every required export passes its check", () => {
  expect(checkDesign(design())).toMatchObject({ ok: true });
});

test.each(Object.keys(DESIGN_PARTS))("a design module without %s is rejected by name", (name) => {
  expect(checkDesign(design(name))).toEqual({
    ok: false,
    error: `the design module must export ${name}`,
  });
});

test("a design module cannot import a design module", () => {
  expect(checkDesign(`import "@studio/design";\n${design()}`)).toMatchObject({
    ok: false,
    error: expect.stringMatching(/"@studio\/design" cannot be imported/),
  });
});

test("a design module goes through the same rules as a look", () => {
  expect(checkDesign(`${design()}\nexport const seed = Math.random();`)).toMatchObject({
    ok: false,
    error: expect.stringMatching(/random\(seed\)/),
  });
});

test("a design module loads with its tokens and components", () => {
  const checked = checkDesign(design());
  if (!checked.ok) throw new Error(checked.error);

  const loaded = loadDesign(checked.code, modules);

  expect(loaded.tokens.colors.accent).toBe("#ff4d00");
  expect(
    renderToStaticMarkup(
      React.createElement(loaded.Title, { text: "Hi", timeMs: 0, durationMs: 1 }),
    ),
  ).toBe("<h1>Hi</h1>");
});

test("a design module whose component is not a function fails to load by name", () => {
  const checked = checkDesign(design("Captions") + "\nexport const Captions = 5;");
  if (!checked.ok) throw new Error(checked.error);

  expect(() => loadDesign(checked.code, modules)).toThrow(
    "the design module must export Captions as a component",
  );
});
