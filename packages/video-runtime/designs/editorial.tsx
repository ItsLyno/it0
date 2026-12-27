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
    reveal: "karaoke",
    backing: "scrim",
    textCase: "asIs",
    outline: false,
    gradient: false,
    motion: "rise",
    size: 56,
    position: 68,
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
