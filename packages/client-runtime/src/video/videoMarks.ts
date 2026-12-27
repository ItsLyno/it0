import type { VideoMark } from "@t3tools/contracts/video";

import { formatVideoTime } from "./videoStage.ts";

const MARK_URL_PREFIX = "t3-video-mark://";

export type AttachedVideoMark = {
  readonly id: string;
  readonly version: number;
  readonly timeMs: number;
  readonly shape:
    | { readonly kind: "point"; readonly x: number; readonly y: number }
    | {
        readonly kind: "box";
        readonly x: number;
        readonly y: number;
        readonly w: number;
        readonly h: number;
      }
    | { readonly kind: "range"; readonly endTimeMs: number };
};

const fraction = (value: number) => value.toFixed(3);

export function videoMarkTitle(mark: Pick<VideoMark, "version" | "timeMs">): string {
  // oxlint-disable-next-line t3code/no-untranslated-copy -- names the marked frame for the agent
  return `Video v${mark.version} at ${formatVideoTime(mark.timeMs)}`;
}

/** Carries a mark inside a composer annotation, readable by the agent and by the video stage. */
export function videoMarkUrl(mark: VideoMark, snapshotPath: string): string {
  const query = new URLSearchParams({
    markId: mark.id,
    kind: mark.kind,
    timeMs: String(mark.timeMs),
    ...(mark.kind === "point" ? { x: fraction(mark.x), y: fraction(mark.y) } : {}),
    ...(mark.kind === "box"
      ? {
          x: fraction(mark.box.x),
          y: fraction(mark.box.y),
          w: fraction(mark.box.w),
          h: fraction(mark.box.h),
        }
      : {}),
    ...(mark.kind === "range" ? { endTimeMs: String(mark.endTimeMs) } : {}),
    ...(mark.spokenWord === null ? {} : { word: mark.spokenWord }),
    frame: snapshotPath,
  });
  return `${MARK_URL_PREFIX}v${mark.version}?${query.toString()}`;
}

export function parseVideoMarkUrl(url: string): AttachedVideoMark | null {
  const match = /^t3-video-mark:\/\/v([1-9]\d*)\?(.+)$/u.exec(url);
  if (!match) return null;
  const query = new URLSearchParams(match[2]);
  const number = (name: string) => Number(query.get(name) ?? Number.NaN);
  const shape = parseShape(query.get("kind"), number);
  const timeMs = number("timeMs");
  const id = query.get("markId");
  if (shape === null || id === null || !Number.isFinite(timeMs)) return null;
  return { id, version: Number(match[1]), timeMs, shape };
}

function parseShape(
  kind: string | null,
  number: (name: string) => number,
): AttachedVideoMark["shape"] | null {
  const shape =
    kind === "point"
      ? { kind, x: number("x"), y: number("y") }
      : kind === "box"
        ? { kind, x: number("x"), y: number("y"), w: number("w"), h: number("h") }
        : kind === "range"
          ? { kind, endTimeMs: number("endTimeMs") }
          : null;
  if (shape === null) return null;
  const { kind: _, ...values } = shape;
  return Object.values(values).every(Number.isFinite) ? shape : null;
}
