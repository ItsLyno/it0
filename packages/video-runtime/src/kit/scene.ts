import type { PlacedSlotContent } from "@t3tools/contracts/video";
import { Easing } from "remotion";
import { easeOutCubic, progress } from "./captionPages.ts";
import { useTimeline, useTimeMs } from "./context.ts";
import type { SceneProps } from "./props.ts";

const STEP_ENTER_MS = 400;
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

export function useAnySceneOn(): boolean {
  const timeMs = useTimeMs();
  return useTimeline().slots.some(
    ({ content, startMs, endMs }) =>
      content.kind === "scene" && timeMs >= startMs && timeMs < endMs,
  );
}
