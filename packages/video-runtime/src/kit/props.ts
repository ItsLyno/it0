import type { PlacedCutaway } from "@t3tools/contracts/video";

export type SlotTiming = { timeMs: number; durationMs: number };
export type TitleProps = { text: string } & SlotTiming;
export type StatCardProps = { value: string; label: string } & SlotTiming;
export type PointsProps = {
  heading?: string;
  items: ReadonlyArray<{ text: string; sinceMs: number; shown: number }>;
} & SlotTiming;
export type BrollFrameProps = { cutaway: PlacedCutaway };
export type SceneProps = { step: (id: string, enterMs?: number) => number } & SlotTiming;
