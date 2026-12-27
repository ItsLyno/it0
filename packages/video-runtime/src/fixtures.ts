import type { CompositionTimeline, VideoWord } from "@t3tools/contracts/video";
import type { CaptionStyle, KitStyle } from "./kit/style.ts";

export const editorial: KitStyle = {
  palette: {
    bg: "#0F0F10",
    surface: "#1C1C1E",
    textPrimary: "#FAFAFA",
    textMuted: "#9CA3AF",
    accent: "#E8C468",
    captionActive: "#E8C468",
    captionBg: "#000000B3",
  },
  typography: {
    display: { family: "Playfair Display", weight: 700 },
    caption: { family: "Onest", weight: 600 },
  },
  radius: 12,
  captionStyle: {
    layout: "phrase",
    reveal: "highlight",
    backing: "plate",
    textCase: "asIs",
    outline: false,
    gradient: false,
    motion: "none",
    size: 60,
    position: 64,
  },
  guardrails: { allowEmoji: false, maxCaptionLines: 2 },
};

export function withCaptions(style: Partial<CaptionStyle>): KitStyle {
  return { ...editorial, captionStyle: { ...editorial.captionStyle, ...style } };
}

export function words(...items: Array<[string, number, number]>): VideoWord[] {
  return items.map(([text, startMs, endMs]) => ({ text, startMs, endMs }));
}

export const speech = words(
  ["Мы", 0, 200],
  ["потеряли", 220, 600],
  ["трёх", 620, 900],
  ["клиентов.", 920, 1400],
  ["А", 2400, 2500],
  ["потом", 2520, 2900],
);

export function emptyTimeline(durationMs: number): CompositionTimeline {
  return {
    fps: 30,
    width: 1080,
    height: 1920,
    durationMs,
    segments: [],
    cutaways: [],
    words: [],
    slots: [],
  };
}
