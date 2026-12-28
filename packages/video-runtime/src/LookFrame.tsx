import type { CompositionTimeline } from "@t3tools/contracts/video";
import * as React from "react";
import { useMemo, type ComponentType } from "react";
import * as jsxRuntime from "react/jsx-runtime";
import * as remotion from "remotion";
import * as kit from "./kit/index.ts";
import { Soundtrack } from "./kit/Sound.tsx";
import { LookProvider } from "./kit/index.ts";
import { checkDesign, compileLook, DESIGN_MODULE } from "./loader.ts";
import { loadDesign, loadLook } from "./loadModule.ts";
import type { ShownVersion } from "./preview/protocol.ts";

const MODULES = { react: React, "react/jsx-runtime": jsxRuntime, remotion, "@studio/kit": kit };

function componentOf(source: string, design: string): ComponentType {
  const checked = checkDesign(design);
  if (!checked.ok) throw new Error(`design system: ${checked.error}`);
  const compiled = compileLook(source);
  if (!compiled.ok) throw new Error(compiled.error);
  return loadLook(compiled.code, {
    ...MODULES,
    [DESIGN_MODULE]: loadDesign(checked.code, MODULES),
  });
}

export function LookFrame({ source, design, timeline, media }: ShownVersion) {
  const look = useMemo(() => React.createElement(componentOf(source, design)), [source, design]);
  const value = useMemo(() => ({ timeline, media }), [timeline, media]);
  return (
    <LookProvider value={value}>
      {look}
      <Soundtrack />
    </LookProvider>
  );
}

export function framesOf({ durationMs, fps }: Pick<CompositionTimeline, "durationMs" | "fps">) {
  return Math.max(1, Math.ceil((durationMs * fps) / 1000));
}
