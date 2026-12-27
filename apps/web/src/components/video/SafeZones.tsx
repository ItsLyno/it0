export type SafeZonePlatform = "tiktok" | "reels" | "shorts";

export const SAFE_ZONE_PLATFORMS: ReadonlyArray<{
  readonly id: SafeZonePlatform;
  readonly name: string;
}> = [
  { id: "tiktok", name: "TikTok" },
  { id: "reels", name: "Reels" },
  { id: "shorts", name: "Shorts" },
];

/** What each app draws over the video, in pixels of a 1080x1920 frame. */
const COVERED = {
  tiktok: { top: 130, right: 140, bottom: 480, left: 60 },
  reels: { top: 220, right: 120, bottom: 420, left: 60 },
  shorts: { top: 180, right: 140, bottom: 400, left: 60 },
};

export function SafeZoneOverlay(props: { readonly platform: SafeZonePlatform }) {
  const covered = COVERED[props.platform];
  const top = `${(covered.top / 1920) * 100}%`;
  const bottom = `${(covered.bottom / 1920) * 100}%`;
  const left = `${(covered.left / 1080) * 100}%`;
  const right = `${(covered.right / 1080) * 100}%`;
  return (
    <div className="pointer-events-none absolute inset-0 *:absolute">
      <span className="inset-x-0 top-0 bg-black/45" style={{ height: top }} />
      <span className="inset-x-0 bottom-0 bg-black/45" style={{ height: bottom }} />
      <span className="left-0 bg-black/45" style={{ top, bottom, width: left }} />
      <span className="right-0 bg-black/45" style={{ top, bottom, width: right }} />
      <span
        className="rounded-xs border border-white/80 border-dashed"
        style={{ top, bottom, left, right }}
      />
    </div>
  );
}
