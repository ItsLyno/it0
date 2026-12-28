import type { CompositionTimeline, VideoVersionView } from "@t3tools/contracts/video";
import { personClipKey, type MediaFiles } from "../kit/media.ts";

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

export function shownVersion(
  view: VideoVersionView,
  resolveUrl: (relativeUrl: string) => string,
): ShownVersion {
  return {
    source: view.look,
    design: view.design,
    timeline: view.timeline,
    media: Object.fromEntries([
      ...Object.entries(view.media).map(([key, { kind, relativeUrl }]) => [
        key,
        { kind, url: resolveUrl(relativeUrl) },
      ]),
      ...Object.entries(view.people ?? {}).map(([id, { relativeUrl, startsAtMs }]) => [
        personClipKey({ id }),
        { kind: "video", url: resolveUrl(relativeUrl), startsAtMs },
      ]),
    ]),
  };
}
