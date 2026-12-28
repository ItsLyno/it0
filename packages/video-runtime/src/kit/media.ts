import type { PlacedCutaway, PlacedSegment, SoundEffect } from "@t3tools/contracts/video";

export type MediaFile = { url: string; kind: "video" | "image" | "audio"; startsAtMs?: number };
export type MediaFiles = Record<string, MediaFile>;

export const segmentClipKey = (segment: Pick<PlacedSegment, "id">) => `segment:${segment.id}`;
export const cutawayClipKey = (cutaway: Pick<PlacedCutaway, "id">) => `cutaway:${cutaway.id}`;
export const personClipKey = (segment: Pick<PlacedSegment, "id">) => `person:${segment.id}`;
export const sfxClipKey = (sound: SoundEffect) => `sfx:${sound}`;

export {
  SFX_CATALOG,
  resolveSfxEntry,
  sfxFileName,
  soundDurationMs,
  soundSyncMs,
  type SfxCatalogEntry,
} from "./sfxCatalog.ts";
