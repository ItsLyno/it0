import {
  type CompositionTimeline,
  type VideoMediaFile,
  styleLabel,
  type StyleCoords,
  type VideoFilmstrip,
  type VideoVersionMeta,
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

const POSTER_FRAME = 2;

/** Places a filmstrip as a CSS background so that one early frame fills the box. */
export function posterBackground(strip: VideoFilmstrip) {
  const frame = Math.min(POSTER_FRAME, strip.frames - 1);
  const share = (index: number, count: number) => (count > 1 ? (index / (count - 1)) * 100 : 0);
  return {
    backgroundSize: `${strip.columns * 100}% ${strip.rows * 100}%`,
    backgroundPosition: `${share(frame % strip.columns, strip.columns)}% ${share(Math.floor(frame / strip.columns), strip.rows)}%`,
  };
}

export function mediaFileName({ mediaKey }: Pick<VideoMediaFile, "mediaKey">): string {
  return mediaKey.split("/").slice(2).join("/");
}

export function formatVideoTime(timeMs: number): string {
  const total = Math.floor(Math.max(0, timeMs) / 1_000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** The rough cuts the user can still choose from; a reworked one replaces the one it opens like. */
export function roughChoices(
  versions: ReadonlyArray<VideoVersionMeta>,
): ReadonlyArray<VideoVersionMeta> {
  const sinceFinal = versions.slice(versions.findLastIndex(({ stage }) => stage === "final") + 1);
  const newest = new Map(sinceFinal.map((meta) => [meta.story?.hookLine, meta.version]));
  return sinceFinal.filter(({ story, version }) => newest.get(story?.hookLine) === version);
}

export function videoFinishRequest(version: number): string {
  // oxlint-disable-next-line t3code/no-untranslated-copy -- a request the agent reads
  return `Build the final video from the rough cut v${version}: stage final, baseVersion ${version}. Keep its opening, words and order; add scenes that show what the key phrases mean, titles, b-roll where the footage fits, and style.`;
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
