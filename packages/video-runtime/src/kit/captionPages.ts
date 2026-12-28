import type { VideoWord } from "@t3tools/contracts/video";
import type { CaptionStyle, Color, KitStyle } from "./style.ts";

const PAUSE_BREAK_MS = 600;
const CAPTION_WIDTH = 900;
const UPPER_WIDTH = 0.68;
const MIXED_WIDTH = 0.56;
const HOLD_AFTER_PAGE_MS = 400;
const SENTENCE_END = /[.!?…]$/;
const RISE_MS = 220;
const POP_MS = 180;
const RISE_OFFSET = 28;
const UNSPOKEN_ALPHA = "66";
const HIDDEN_ALPHA = "00";
const EMOJI = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu;

export type CaptionWordView = { text: string; startMs: number; color: Color; boxed: boolean };
export type CaptionView = {
  words: CaptionWordView[];
  opacity: number;
  offsetY: number;
  scale: number;
};

type PageLimits = { words: number; lines?: number; charsPerLine?: number };

export function paginate(words: readonly VideoWord[], limits: PageLimits): VideoWord[][] {
  const pages: VideoWord[][] = [];
  let page: VideoWord[] = [];
  for (const word of words) {
    const previous = page[page.length - 1];
    const breakHere =
      previous !== undefined &&
      (page.length >= limits.words ||
        SENTENCE_END.test(previous.text) ||
        word.startMs - previous.endMs > PAUSE_BREAK_MS ||
        lineCount([...page, word], limits.charsPerLine) > (limits.lines ?? 1));
    if (breakHere) {
      pages.push(page);
      page = [];
    }
    page.push(word);
  }
  if (page.length > 0) pages.push(page);
  return pages;
}

function lineCount(words: readonly VideoWord[], charsPerLine = Number.POSITIVE_INFINITY): number {
  let lines = 1;
  let used = 0;
  for (const { text } of words) {
    if (used > 0 && used + 1 + text.length > charsPerLine) {
      lines += 1;
      used = text.length;
    } else {
      used += (used > 0 ? 1 : 0) + text.length;
    }
  }
  return lines;
}

export function captionView(
  words: readonly VideoWord[],
  timeMs: number,
  tokens: KitStyle,
): CaptionView | undefined {
  const style = tokens.captionStyle;
  const lines = tokens.guardrails.maxCaptionLines;
  const letterWidth = style.size * (style.textCase === "upper" ? UPPER_WIDTH : MIXED_WIDTH);
  const limits =
    style.layout === "word"
      ? { words: 1 }
      : { words: lines * 3, lines, charsPerLine: Math.floor(CAPTION_WIDTH / letterWidth) };
  const page = visiblePage(paginate(words, limits), timeMs);
  if (!page?.[0]) return undefined;
  const active = page.reduce((found, word, i) => (word.startMs <= timeMs ? i : found), 0);
  const shown = page.map((word, i) => {
    const boxed = style.backing === "wordBox" && i === active;
    const text = guard(applyCase(word.text, style), tokens);
    return {
      text,
      startMs: word.startMs,
      boxed,
      color: boxed ? tokens.palette.bg : wordColor(i, active, style, tokens),
    };
  });
  return { words: shown, ...motion(style, timeMs - page[0].startMs) };
}

export function guard(text: string, tokens: KitStyle): string {
  if (tokens.guardrails.allowEmoji) return text;
  return text
    .replace(EMOJI, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function opaque(color: Color): Color {
  return color.slice(0, 7);
}

export function withAlpha(color: Color, alpha: string): Color {
  return `${opaque(color)}${alpha}`;
}

export function easeOutCubic(x: number): number {
  return 1 - (1 - x) ** 3;
}

export function progress(timeMs: number, fromMs: number, toMs: number): number {
  if (toMs <= fromMs) return timeMs >= toMs ? 1 : 0;
  return Math.min(1, Math.max(0, (timeMs - fromMs) / (toMs - fromMs)));
}

export function visiblePage(pages: VideoWord[][], timeMs: number): VideoWord[] | undefined {
  return pages.find((page, i) => {
    const first = page[0];
    const last = page[page.length - 1];
    if (!first || !last) return false;
    const nextStart = pages[i + 1]?.[0]?.startMs ?? Number.POSITIVE_INFINITY;
    return timeMs >= first.startMs && timeMs < Math.min(nextStart, last.endMs + HOLD_AFTER_PAGE_MS);
  });
}

function applyCase(text: string, style: CaptionStyle): string {
  if (style.textCase === "upper") return text.toUpperCase();
  if (style.textCase === "lower") return text.toLowerCase();
  return text;
}

function wordColor(index: number, active: number, style: CaptionStyle, tokens: KitStyle): Color {
  const { textPrimary, captionActive } = tokens.palette;
  if (index === active) return captionActive;
  if (index < active || style.reveal === "highlight") return textPrimary;
  return withAlpha(textPrimary, style.reveal === "karaoke" ? UNSPOKEN_ALPHA : HIDDEN_ALPHA);
}

function motion(style: CaptionStyle, sincePageMs: number) {
  if (style.motion === "rise") {
    const enter = easeOutCubic(progress(sincePageMs, 0, RISE_MS));
    return { opacity: enter, offsetY: (1 - enter) * RISE_OFFSET, scale: 1 };
  }
  if (style.motion === "pop") {
    return {
      opacity: 1,
      offsetY: 0,
      scale: 0.8 + 0.2 * easeOutCubic(progress(sincePageMs, 0, POP_MS)),
    };
  }
  return { opacity: 1, offsetY: 0, scale: 1 };
}
