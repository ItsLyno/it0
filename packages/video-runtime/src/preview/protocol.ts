import type { CompositionTimeline } from "@t3tools/contracts/video";
import type { MediaFiles } from "../kit/media.ts";

export type ShownVersion = {
  source: string;
  design: string;
  timeline: CompositionTimeline;
  media: MediaFiles;
};

export type ParentMessage =
  | ({ type: "show" } & ShownVersion)
  | { type: "seek"; frame: number }
  | { type: "play" }
  | { type: "pause" }
  | { type: "rate"; rate: number }
  | { type: "sound"; volume: number; muted: boolean };

export type FrameMessage =
  | { type: "ready" }
  | { type: "frame"; frame: number }
  | { type: "playing"; playing: boolean }
  | { type: "error"; message: string };
