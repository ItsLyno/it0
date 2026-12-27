import {
  Captions as KitCaptions,
  FrameBorder,
  HookHeader,
  StatCard as KitStatCard,
  type BrollFrameProps,
  type KitStyle,
  type StatCardProps,
  type TitleProps,
} from "@studio/kit";

const style: KitStyle = {
  palette: {
    bg: "#111111",
    surface: "#1A1A1A",
    textPrimary: "#FFFFFF",
    textMuted: "#D4D4D4",
    accent: "#FF5A1F",
    captionActive: "#FFE14D",
    captionBg: "#000000D9",
  },
  typography: {
    display: { family: "Unbounded", weight: 800 },
    caption: { family: "Onest", weight: 700 },
  },
  radius: 20,
  captionStyle: {
    layout: "phrase",
    reveal: "highlight",
    backing: "wordBox",
    textCase: "upper",
    outline: false,
    gradient: false,
    motion: "pop",
    size: 64,
    position: 66,
  },
  guardrails: { allowEmoji: false, maxCaptionLines: 2 },
};

export const tokens = {
  colors: style.palette,
  fonts: { display: style.typography.display.family, body: style.typography.caption.family },
};

export function Captions() {
  return <KitCaptions style={style} />;
}

export function Title(props: TitleProps) {
  return <HookHeader style={style} {...props} />;
}

export function StatCard(props: StatCardProps) {
  return <KitStatCard style={style} {...props} />;
}

export function BrollFrame(props: BrollFrameProps) {
  return <FrameBorder style={style} {...props} />;
}
