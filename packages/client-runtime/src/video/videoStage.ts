import {
  type CompositionTimeline,
  type VideoMediaFile,
  styleLabel,
  type StyleCoords,
  type VideoFilmstrip,
  type VideoVersionMeta,
  type VideoWord,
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

export function roughChoices(
  versions: ReadonlyArray<VideoVersionMeta>,
): ReadonlyArray<VideoVersionMeta> {
  const sinceFinal = versions.slice(versions.findLastIndex(({ stage }) => stage === "final") + 1);
  const newest = new Map(sinceFinal.map((meta) => [meta.story?.hookLine, meta.version]));
  return sinceFinal.filter(({ story, version }) => newest.get(story?.hookLine) === version);
}

export function creatingVideoVersion(
  versions: ReadonlyArray<Pick<VideoVersionMeta, "version" | "stage" | "runId">>,
  isCreating: boolean,
  activeRunId: string | null,
): number | null {
  if (!isCreating) return null;
  const latest = versions.at(-1);
  if (
    latest !== undefined &&
    latest.stage === "final" &&
    activeRunId !== null &&
    latest.runId === activeRunId
  ) {
    return latest.version;
  }
  return (latest?.version ?? 0) + 1;
}

export type VideoVersionTab = {
  readonly version: number;
  readonly title: string;
  readonly creating: boolean;
};

export function videoVersionTabs(
  versions: ReadonlyArray<Pick<VideoVersionMeta, "version" | "summary">>,
  creatingVersion: number | null,
  creatingTitle: string,
): ReadonlyArray<VideoVersionTab> {
  const hasCreating =
    creatingVersion !== null && versions.some(({ version }) => version === creatingVersion);
  return [
    ...versions.map(({ version, summary }) =>
      version === creatingVersion
        ? { version, title: creatingTitle, creating: true }
        : { version, title: summary, creating: false },
    ),
    ...(creatingVersion === null || hasCreating
      ? []
      : [{ version: creatingVersion, title: creatingTitle, creating: true }]),
  ];
}

export function videoFinishRequest(version: number, style: string | null = null): string {
  const look =
    style === null
      ? "Choose the style from video_list_styles that fits this story and say why."
      : `Pass style: "${style}" to video_write_version; read it first with video_read_style and follow its rules.`;
  // oxlint-disable-next-line t3code/no-untranslated-copy -- a request the agent reads
  return `Build the final video from the rough cut v${version}: stage final, baseVersion ${version}. Keep its story, opening and order; change its words only to finish a thought it breaks off. Add scenes that show what the key phrases mean, titles and b-roll where the footage fits. ${look}`;
}

export function videoRestyleRequest(version: number, style: string): string {
  // oxlint-disable-next-line t3code/no-untranslated-copy -- a request the agent reads
  return `Make v${version + 1} from v${version} with style: "${style}" in video_write_version; read it first with video_read_style and follow its rules. Keep the story, the words and what the graphics say; redraw the scenes in this style.`;
}

export function withVideoStyle(prompt: string, style: string): string {
  // oxlint-disable-next-line t3code/no-untranslated-copy -- a request the agent reads
  return `${prompt}\n\nVideo style: ${style} (video_read_style)`;
}

export function videoLearnRequest(
  source: { readonly url: string } | { readonly fileName: string },
): string {
  const reference = "url" in source ? source.url : `media/copy-this/${source.fileName}`;
  // oxlint-disable-next-line t3code/no-untranslated-copy -- a request the agent reads
  return `Learn the style of this video and save it to my styles: ${reference}\nStart with video_guide, "Learn a style". Take layout, type, colour, materials and motion; leave its people, logos and words.`;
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

const VIDEO_STYLE_NOTE_SUFFIX =
  /\r?\n\r?\nVideo style: [a-z0-9][a-z0-9_-]* \(video_read_style\)\s*$/u;

const INTERNAL_VIDEO_FINISH =
  /^Build the final video from the rough cut v\d+: stage final, baseVersion \d+\. Keep its story, opening and order; change its words only to finish a thought it breaks off\. Add scenes that show what the key phrases mean, titles and b-roll where the footage fits\. (?:Choose the style from video_list_styles that fits this story and say why\.|Pass style: "[a-z0-9][a-z0-9_-]*" to video_write_version; read it first with video_read_style and follow its rules\.)$/u;

const INTERNAL_VIDEO_RESTYLE =
  /^Make v\d+ from v\d+ with style: "[a-z0-9][a-z0-9_-]*" in video_write_version; read it first with video_read_style and follow its rules\. Keep the story, the words and what the graphics say; redraw the scenes in this style\.$/u;

const INTERNAL_VIDEO_STYLE_COORDS =
  /^Make v\d+ from v\d+ in the "[^"]+" style: styleCoords pace \d+\.\d{2} \(0 calmer, 1 faster\), effects \d+\.\d{2} \(0 fewer, 1 more\)\. Keep the story and the words; change the cut and the look to match\.$/u;

const INTERNAL_VIDEO_LEARN =
  /^Learn the style of this video and save it to my styles: \S+\r?\nStart with video_guide, "Learn a style"\. Take layout, type, colour, materials and motion; leave its people, logos and words\.$/u;

export function stripVideoStyleNote(text: string): string {
  return text.replace(VIDEO_STYLE_NOTE_SUFFIX, "");
}

export function isInternalVideoPrompt(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length === 0) return false;
  if (INTERNAL_VIDEO_FINISH.test(trimmed) || INTERNAL_VIDEO_LEARN.test(trimmed)) return true;
  const lines = trimmed.split(/\r?\n/u);
  return (
    lines.length > 0 &&
    lines.every(
      (line) => INTERNAL_VIDEO_RESTYLE.test(line) || INTERNAL_VIDEO_STYLE_COORDS.test(line),
    )
  );
}

type CaptionPhrase = {
  readonly startMs: number;
  readonly endMs: number;
  readonly text: string;
  readonly words: ReadonlyArray<VideoWord>;
};

export function groupCaptionWords(words: ReadonlyArray<VideoWord>): ReadonlyArray<CaptionPhrase> {
  const phrases: CaptionPhrase[] = [];
  let bucket: VideoWord[] = [];
  const flush = () => {
    const first = bucket[0];
    const last = bucket.at(-1);
    if (!first || !last) return;
    phrases.push({
      startMs: first.startMs,
      endMs: last.endMs,
      words: bucket,
      text: bucket.map((w) => w.text).join(" "),
    });
    bucket = [];
  };

  for (const word of words) {
    const prev = bucket.at(-1);
    const gap = prev ? word.startMs - prev.endMs : 0;
    if (bucket.length >= 6 || gap > 600 || (prev && /[.!?…]$/u.test(prev.text))) {
      flush();
    }
    bucket.push(word);
  }
  flush();
  return phrases;
}
