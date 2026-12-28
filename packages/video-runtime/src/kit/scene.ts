import type { PlacedSlotContent } from "@t3tools/contracts/video";
import { Easing } from "remotion";
import { easeOutCubic, progress } from "./captionPages.ts";
import { useTimeline, useTimeMs } from "./context.ts";
import type { SceneProps } from "./props.ts";

export const STEP_ENTER_MS = 400;
const PRESENCE_MS = 350;

type SceneContent = Extract<PlacedSlotContent, { kind: "scene" }>;

export type SceneState = SceneProps & {
  presence: number;
};

export function sceneStep({ name, steps }: SceneContent, timeMs: number): SceneProps["step"] {
  return (id, enterMs = STEP_ENTER_MS) => {
    const step = steps.find((candidate) => candidate.id === id);
    if (!step) throw new Error(`scene "${name}" has no step "${id}"`);
    return easeOutCubic(progress(timeMs, step.startMs, step.startMs + enterMs));
  };
}

export function useScene(name: string): SceneState {
  const timeMs = useTimeMs();
  const { slots, durationMs: videoMs } = useTimeline();
  for (const { content, startMs, endMs } of slots) {
    if (content.kind !== "scene" || content.name !== name) continue;
    if (timeMs < startMs || timeMs >= endMs) continue;
    const enter = startMs === 0 ? 1 : progress(timeMs, startMs, startMs + PRESENCE_MS);
    const exit = endMs >= videoMs ? 0 : progress(timeMs, endMs - PRESENCE_MS, endMs);
    return {
      presence: Easing.inOut(Easing.cubic)(Math.min(enter, 1 - exit)),
      step: sceneStep(content, timeMs),
      timeMs: timeMs - startMs,
      durationMs: endMs - startMs,
    };
  }
  return { presence: 0, step: () => 0, timeMs: 0, durationMs: 0 };
}

const BOARD_STAYS_MS = 700;

export function useBoard(): number {
  const timeMs = useTimeMs();
  const { slots, durationMs: videoMs } = useTimeline();
  const spans: Array<{ startMs: number; endMs: number }> = [];
  for (const { startMs, endMs } of slots.toSorted((a, b) => a.startMs - b.startMs)) {
    const last = spans.at(-1);
    if (last && startMs - last.endMs < BOARD_STAYS_MS) last.endMs = Math.max(last.endMs, endMs);
    else spans.push({ startMs, endMs });
  }
  const on = spans.find(({ startMs, endMs }) => timeMs >= startMs && timeMs < endMs);
  if (!on) return 0;
  const enter = on.startMs === 0 ? 1 : progress(timeMs, on.startMs, on.startMs + PRESENCE_MS);
  const exit = on.endMs >= videoMs ? 0 : progress(timeMs, on.endMs - PRESENCE_MS, on.endMs);
  return Easing.inOut(Easing.cubic)(Math.min(enter, 1 - exit));
}

export function useAnySceneOn(): boolean {
  const timeMs = useTimeMs();
  return useTimeline().slots.some(
    ({ content, startMs, endMs }) =>
      content.kind === "scene" && timeMs >= startMs && timeMs < endMs,
  );
}
