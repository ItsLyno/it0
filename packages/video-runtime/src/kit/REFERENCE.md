A look is one TSX file that draws every frame of the video with Remotion: `export default function Look()`.
The cut decides what plays and when; the look decides how it looks — framing, zooms, shakes, colour, transitions,
masks, captions, titles, motion graphics.

Rules:

- Import only from "react", "remotion", "@studio/kit" and "@studio/design". The look must import "@studio/design".
- Colours, fonts, captions, titles, stat cards and cutaway frames come from "@studio/design". Literal colours are
  fine only for effects such as flashes, dims and vignettes.
- Time comes only from useCurrentFrame(). No Date, no Math.random (use random(seed) from remotion), no fetch,
  no eval, no window or document.
- Sizes are in output pixels; multiply by useUnit() to stay proportional across formats.
- Fonts: the families in tokens.fonts from "@studio/design"; "Onest", "Playfair Display" and "Unbounded" are loaded.

@studio/design — the design system of the video, written as code:

- tokens → { colors: { [name]: "#RRGGBB" or "#RRGGBBAA" }, fonts: { display, body } }
- <Captions /> — the spoken words, styled by the design system.
- <Title text timeMs durationMs /> — the hook title; timeMs runs from 0 while it is on screen.
- <StatCard value label timeMs durationMs />.
- <BrollFrame cutaway /> — the frame around a framed cutaway.
- Any other export you see in its code (transitions, grades, lower thirds) is part of the design system too.

@studio/kit:

- <Cut segmentStyle={(segment, index) => CSSProperties} /> — the edited footage: every segment of the cut in
  order with its sound, plus the cutaways in their rects. Wrap it in elements with transforms or filters, or style
  each segment, to zoom, shake, recolour or transition.
- useTimeline() → { fps, width, height, durationMs, segments, cutaways, words, slots }
  - segments: [{ id, mediaKey, sourceStartMs, sourceEndMs, atMs, cropCenterXPermille, zoom }] — source time
    sourceStartMs–sourceEndMs of the file mediaKey plays at output time atMs.
  - cutaways: [{ id, mediaKey, layout: "fullscreen" | "frame", rect: { x, y, width, height }, sourceStartMs, startMs, endMs }]
  - words: [{ text, startMs, endMs }] — the spoken words in output time.
  - slots: [{ id, startMs, endMs, content: { kind: "title", text } | { kind: "stat_card", value, label } }]
- useWords() → words with startFrame and endFrame.
- useMsToFrame() → (ms) => frame. useTimeMs() → the current time in ms. useUnit() → 1 when the short side is 1080 px.
- <Slots title={Title} statCard={StatCard} /> draws the slots on screen with the given components;
  <BrollFrames frame={BrollFrame} /> draws a frame around every framed cutaway on screen.

remotion: AbsoluteFill, Sequence, Img, interpolate, spring, Easing, random, useCurrentFrame, useVideoConfig.

Example — punch in on every cut and flash the accent colour on each new segment:

```tsx
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { BrollFrames, Cut, Slots, useMsToFrame, useTimeline } from "@studio/kit";
import { BrollFrame, Captions, StatCard, Title, tokens } from "@studio/design";

export default function Look() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const toFrame = useMsToFrame();
  const cuts = useTimeline().segments.map((segment) => toFrame(segment.atMs));
  const since = frame - Math.max(0, ...cuts.filter((cut) => cut <= frame));
  const scale = 1 + 0.08 * spring({ frame: since, fps, config: { damping: 14 } });
  const flash = interpolate(since, [0, 6], [0.35, 0], { extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      <AbsoluteFill style={{ transform: `scale(${scale})` }}>
        <Cut />
      </AbsoluteFill>
      <AbsoluteFill style={{ backgroundColor: tokens.colors.accent, opacity: flash }} />
      <BrollFrames frame={BrollFrame} />
      <Slots title={Title} statCard={StatCard} />
      <Captions />
    </AbsoluteFill>
  );
}
```
