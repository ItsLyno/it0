const MAX_SHEETS = 2;
const MIN_SHOT_MS = 200;
const STRIP_LENGTH_MS = 900;
const SAME_COLOR = 28;

export function sceneCuts(log: string, durationMs: number): Array<number> {
  const cuts: Array<number> = [];
  for (const [, seconds] of log.matchAll(/pts_time:(\d+(?:\.\d+)?)/gu)) {
    const atMs = Math.round(Number(seconds) * 1_000);
    if (atMs < MIN_SHOT_MS || atMs > durationMs - MIN_SHOT_MS) continue;
    if (atMs - (cuts.at(-1) ?? 0) >= MIN_SHOT_MS) cuts.push(atMs);
  }
  return cuts;
}

export function sheetTimes(
  cutsMs: ReadonlyArray<number>,
  durationMs: number,
  tiles: number,
): Array<Array<number>> {
  const edges = [0, ...cutsMs, durationMs];
  const middles = edges.slice(1).map((end, index) => ((edges[index] ?? 0) + end) / 2);
  const wanted = tiles * MAX_SHEETS;
  const evenly = (count: number) =>
    Array.from({ length: count }, (_, index) => ((index + 0.5) / count) * durationMs);
  const times =
    middles.length > wanted
      ? evenly(wanted).map(
          (_, index) => middles[Math.floor((index * middles.length) / wanted)] ?? 0,
        )
      : [...middles, ...evenly(Math.max(0, tiles - middles.length))].toSorted((a, b) => a - b);
  const rounded = times.map(Math.round);
  return Array.from({ length: Math.ceil(rounded.length / tiles) }, (_, sheet) =>
    rounded.slice(sheet * tiles, (sheet + 1) * tiles),
  );
}

export function stripStarts(cutsMs: ReadonlyArray<number>, durationMs: number): Array<number> {
  const latest = Math.max(0, durationMs - STRIP_LENGTH_MS);
  const early = cutsMs[Math.floor(cutsMs.length / 3)] ?? durationMs * 0.35;
  const late = cutsMs[Math.floor((cutsMs.length * 2) / 3)] ?? durationMs * 0.7;
  return [...new Set([0, early, late].map((at) => Math.round(Math.min(at, latest))))];
}

export function colorsOf(rgb: Uint8Array): Array<string> {
  const kept: Array<readonly [number, number, number]> = [];
  for (let at = 0; at + 2 < rgb.length; at += 3) {
    const color = [rgb[at] ?? 0, rgb[at + 1] ?? 0, rgb[at + 2] ?? 0] as const;
    const isKnown = kept.some(
      (other) =>
        Math.hypot(...color.map((value, index) => value - (other[index] ?? 0))) < SAME_COLOR,
    );
    if (!isKnown) kept.push(color);
  }
  return kept.map(
    (color) =>
      `#${color
        .map((value) => value.toString(16).padStart(2, "0"))
        .join("")
        .toUpperCase()}`,
  );
}

export function downloadProblem(log: string): string {
  if (/sign in|log ?in|cookies|private/iu.test(log)) {
    return "The site gives this video only to signed-in people.";
  }
  if (/unsupported url/iu.test(log)) return "There is no video to download behind this link.";
  const reason = /^ERROR: (?:\[[^\]]+\] )?(.{1,200})/mu.exec(log)?.[1];
  return reason === undefined
    ? "The video is a live stream or longer than 30 minutes."
    : `The video could not be downloaded: ${reason.trim()}.`;
}
