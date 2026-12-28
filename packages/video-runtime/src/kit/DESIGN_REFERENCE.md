A design system is one TSX module that every video in this style imports as "@studio/design". The look of each
video draws its captions, titles, stat cards and cutaway frames with it and takes its colours and fonts from it, so
everything that makes the style recognisable belongs here as code: colours, fonts, how words appear and move, plates,
outlines, shadows, entrances and exits.

Rules:

- Import only from "react", "remotion" and "@studio/kit". No Date, no Math.random (use random(seed) from remotion),
  no fetch, no eval, no window or document. Time comes only from useCurrentFrame() or the timeMs prop.
- Sizes are in output pixels at a 1080 px short side; multiply by useUnit() to stay proportional across formats.
- Fonts: only the families listed in the look reference.

Required exports:

- tokens → { colors: { [name]: "#RRGGBB" or "#RRGGBBAA" }, fonts: { display, body } }. colors must include accent;
  add any other named colours the style needs.
- Captions() — the spoken words on screen. Read them with useWords() or useTimeline().words and the current time.
- Title({ text, timeMs, durationMs }) — the hook title; timeMs runs from 0 while it is on screen. Its first frame is the
  cover of the video, so it is readable at timeMs 0: let it move in, never fade in.
- StatCard({ value, label, timeMs, durationMs }) — a number with its label.
- BrollFrame({ cutaway }) — what surrounds a framed cutaway; cutaway.rect is { x, y, width, height } in output px.
  Export anything else the style needs (a layout hook, a surface, a Grade, a LowerThird); the looks import it by name.
- Points({ heading?, items: [{ text, sinceMs, shown }], timeMs, durationMs }) — a list, required of a style in the catalog.
  sinceMs is negative until the item's word is spoken; shown eases from 0 to 1 after it.

@studio/kit, for building the components:

- useTimeline() → { width, height, durationMs, words: [{ text, startMs, endMs }], ... }.
- useWords() → words with startFrame and endFrame. useTimeMs() → the current time in ms. useMsToFrame() → (ms) => frame.
  useUnit() → 1 when the short side is 1080 px.
- enterExit({ timeMs, durationMs }, enterMs, exitMs) → { enter, opacity } from 0 to 1 for entrances and exits.
- Ready-made blocks styled by a KitStyle, to start from or wrap:
  <Captions style />, <HookHeader style text timeMs durationMs />, <StatCard style value label timeMs durationMs />,
  <FrameBorder style cutaway />.
  KitStyle = {
  palette: { bg, surface, textPrimary, textMuted, accent, captionActive, captionBg },
  typography: { display: { family, weight }, caption: { family, weight } },
  radius,
  captionStyle: { layout: "phrase" | "word", reveal: "highlight" | "karaoke" | "build",
  backing: "none" | "plate" | "wordBox" | "brackets" | "scrim", textCase: "asIs" | "upper" | "lower",
  outline, gradient, motion: "none" | "rise" | "pop", size, position },
  guardrails: { allowEmoji, maxCaptionLines },
  }
  When the references need something these blocks cannot do, write the component yourself.

remotion: AbsoluteFill, Sequence, Img, interpolate, spring, Easing, random, useCurrentFrame, useVideoConfig.

Example — kit captions with an accent box on the spoken word, and a title that slams in with a spring:

```tsx
import { spring, useVideoConfig } from "remotion";
import {
  Captions as KitCaptions,
  FrameBorder,
  StatCard as KitStatCard,
  enterExit,
  useMsToFrame,
  useUnit,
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

export function Title({ text, timeMs, durationMs }: TitleProps) {
  const u = useUnit();
  const { fps, width, height } = useVideoConfig();
  const slam = spring({ frame: useMsToFrame()(timeMs), fps, config: { damping: 12 } });
  const { opacity } = enterExit({ timeMs, durationMs }, 1, 250);
  return (
    <div
      style={{
        position: "absolute",
        left: 80 * u,
        top: 0.14 * height,
        width: width - 160 * u,
        textAlign: "center",
        opacity,
        transform: `scale(${1.6 - 0.6 * slam})`,
        fontFamily: `"${tokens.fonts.display}"`,
        fontWeight: 800,
        fontSize: 84 * u,
        color: style.palette.textPrimary,
        textTransform: "uppercase",
        textShadow: `0 ${6 * u}px 0 ${style.palette.accent}`,
      }}
    >
      {text}
    </div>
  );
}

export function StatCard(props: StatCardProps) {
  return <KitStatCard style={style} {...props} />;
}

export function BrollFrame(props: BrollFrameProps) {
  return <FrameBorder style={style} {...props} />;
}
```
