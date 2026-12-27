import type { CompositionTimeline, VideoWord } from "@t3tools/contracts/video";
import { createContext, useContext } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import type { MediaFiles } from "./media.ts";

export type LookProps = { timeline: CompositionTimeline; media: MediaFiles };
export type TimedWord = VideoWord & { startFrame: number; endFrame: number };

const LookContext = createContext<LookProps | null>(null);
export const LookProvider = LookContext.Provider;

export function useLook(): LookProps {
  const look = useContext(LookContext);
  if (!look) throw new Error("kit hooks work only inside a look");
  return look;
}

export function useTimeline(): CompositionTimeline {
  return useLook().timeline;
}

export function useMsToFrame(): (ms: number) => number {
  const { fps } = useVideoConfig();
  return (ms) => Math.round((ms * fps) / 1000);
}

export function useTimeMs(): number {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (frame * 1000) / fps;
}

export function useUnit(): number {
  const { width, height } = useVideoConfig();
  return Math.min(width, height) / 1080;
}

export function useWords(): TimedWord[] {
  const toFrame = useMsToFrame();
  return useTimeline().words.map((word) => ({
    ...word,
    startFrame: toFrame(word.startMs),
    endFrame: toFrame(word.endMs),
  }));
}
