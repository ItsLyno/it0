import type { PlacedCutaway, PlacedSegment } from "@t3tools/contracts/video";

export type MediaFile = { url: string; kind: "video" | "image" | "audio"; startsAtMs?: number };
export type MediaFiles = Record<string, MediaFile>;

export const segmentClipKey = (segment: Pick<PlacedSegment, "id">) => `segment:${segment.id}`;
export const cutawayClipKey = (cutaway: Pick<PlacedCutaway, "id">) => `cutaway:${cutaway.id}`;
export const personClipKey = (segment: Pick<PlacedSegment, "id">) => `person:${segment.id}`;

export const soundDurationMs = { hit: 320, whoosh: 520 } as const;
