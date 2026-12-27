import {
  type CompositionTimeline,
  styleLabel,
  type StyleCoords,
  type VideoFilmstrip,
} from "@t3tools/contracts/video";

export type FilmstripTile = {
  readonly mediaKey: string;
  readonly column: number;
  readonly row: number;
};

/** The source frames that fill a strip of `count` tiles, in the order the cut plays them. */
export function filmstripTiles(
  timeline: Pick<CompositionTimeline, "segments" | "cutaways" | "durationMs">,
  filmstrips: Readonly<Record<string, VideoFilmstrip | null>>,
  count: number,
): ReadonlyArray<FilmstripTile | null> {
  return Array.from({ length: count }, (_, index) => {
    const timeMs = ((index + 0.5) / count) * timeline.durationMs;
    const cutaway = timeline.cutaways.findLast(
      ({ layout, startMs, endMs }) =>
        layout === "fullscreen" && startMs <= timeMs && timeMs < endMs,
    );
    const segment = timeline.segments.findLast(({ atMs }) => atMs <= timeMs);
    const shown = cutaway ?? segment;
    const strip = shown && filmstrips[shown.mediaKey];
    if (!shown || !strip) return null;
    const sourceMs = shown.sourceStartMs + timeMs - ("atMs" in shown ? shown.atMs : shown.startMs);
    const frame = Math.min(strip.frames - 1, Math.floor(sourceMs / strip.intervalMs));
    return {
      mediaKey: shown.mediaKey,
      column: frame % strip.columns,
      row: Math.floor(frame / strip.columns),
    };
  });
}

export function formatVideoTime(timeMs: number): string {
  const total = Math.floor(Math.max(0, timeMs) / 1_000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function videoStyleRequest(input: {
  readonly version: number;
  readonly coords: StyleCoords;
}): string {
  const pace = input.coords.pace.toFixed(2);
  const effects = input.coords.effects.toFixed(2);
  // oxlint-disable-next-line t3code/no-untranslated-copy -- a request the agent reads
  return `Make v${input.version + 1} from v${input.version} in the "${styleLabel(input.coords)}" style: styleCoords pace ${pace} (0 calmer, 1 faster), effects ${effects} (0 fewer, 1 more). Keep the story and the words; change the cut and the look to match.`;
}
