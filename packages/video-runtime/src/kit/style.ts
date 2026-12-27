export type Color = string;

export type CaptionStyle = {
  layout: "phrase" | "word";
  reveal: "highlight" | "karaoke" | "build";
  backing: "none" | "plate" | "wordBox" | "brackets" | "scrim";
  textCase: "asIs" | "upper" | "lower";
  outline: boolean;
  gradient: boolean;
  motion: "none" | "rise" | "pop";
  size: number;
  position: number;
};

type FontRef = { family: string; weight: number };

export type KitStyle = {
  palette: {
    bg: Color;
    surface: Color;
    textPrimary: Color;
    textMuted: Color;
    accent: Color;
    captionActive: Color;
    captionBg: Color;
  };
  typography: { display: FontRef; caption: FontRef };
  radius: number;
  captionStyle: CaptionStyle;
  guardrails: { allowEmoji: boolean; maxCaptionLines: number };
};
