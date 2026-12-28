import type { VideoWord } from "@t3tools/contracts/video";
import { paginate, progress, visiblePage } from "./captionPages.ts";
import { useTimeline, useTimeMs } from "./context.ts";

export type PhraseWord = {
  text: string;
  said: boolean;
  active: boolean;
  strong: boolean;
  sinceMs: number;
};
export type Phrase = { index: number; sinceMs: number; words: PhraseWord[] };

const STRONG_LETTERS = 6;

export function usePhrase(limits: {
  words: number;
  chars?: number;
  lines?: number;
}): Phrase | undefined {
  const { words } = useTimeline();
  const timeMs = useTimeMs();
  const { chars, ...rest } = limits;
  const pages = withoutLooseEnds(
    paginate(words, chars === undefined ? rest : { ...rest, charsPerLine: chars }),
  );
  const page = visiblePage(pages, timeMs);
  const first = page?.[0];
  if (!page || !first) return undefined;
  const active = page.findLastIndex(({ startMs }) => startMs <= timeMs);
  const strong = strongest(page.map(({ text }) => text));
  return {
    index: pages.indexOf(page),
    sinceMs: timeMs - first.startMs,
    words: page.map(({ text, startMs }, index) => ({
      text,
      said: index <= active,
      active: index === active,
      strong: index === strong,
      sinceMs: timeMs - startMs,
    })),
  };
}

function withoutLooseEnds(pages: VideoWord[][]): VideoWord[][] {
  const kept: VideoWord[][] = [];
  for (const page of pages) {
    const before = kept.at(-1);
    const last = before?.at(-1);
    if (before && last && before.length > 2 && /^\p{L}{1,2}$/u.test(last.text)) {
      kept[kept.length - 1] = before.slice(0, -1);
      kept.push([last, ...page]);
    } else {
      kept.push(page);
    }
  }
  return kept;
}

export function strongest(words: readonly string[]): number {
  const number = words.findIndex((word) => /\d/u.test(word));
  if (number >= 0) return number;
  const letters = words.map((word) => word.replace(/[^\p{L}]/gu, "").length);
  const longest = Math.max(...letters);
  return longest >= STRONG_LETTERS ? letters.lastIndexOf(longest) : -1;
}

export function bare(text: string): string {
  return text.replace(/[.,;:!…]+$/u, "");
}

export function ramp(sinceMs: number, lengthMs: number): number {
  return progress(sinceMs, 0, lengthMs);
}
