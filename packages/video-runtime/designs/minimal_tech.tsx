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
    bg: "#0B0D10",
    surface: "#15181D",
    textPrimary: "#F5F7FA",
    textMuted: "#8A94A6",
    accent: "#4F8CFF",
    captionActive: "#4F8CFF",
    captionBg: "#0B0D10CC",
  },
  typography: {
    display: { family: "Onest", weight: 700 },
    caption: { family: "Onest", weight: 500 },
  },
  radius: 8,
  captionStyle: {
    layout: "phrase",
    reveal: "highlight",
    backing: "none",
    textCase: "asIs",
    outline: true,
    gradient: false,
    motion: "rise",
    size: 54,
    position: 72,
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
