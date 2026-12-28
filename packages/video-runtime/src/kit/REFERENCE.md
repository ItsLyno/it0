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
- Fonts: the families in tokens.fonts from "@studio/design". Loaded, all with Cyrillic: "Golos Text", "Roboto Condensed",
  "Sofia Sans Extra Condensed", "Rubik", "TikTok Sans", "Onest", "Unbounded", "Dela Gothic One", "Literata" (with a true
  italic), "Prata", "Playfair Display", "PT Mono", "Caveat" and "Neucha" (handwriting). No others.

@studio/design — the design system of the video, written as code:

- tokens → { colors: { [name]: "#RRGGBB" or "#RRGGBBAA" }, fonts: { display, body } }
- <Captions /> — the spoken words, styled by the design system.
- <Title text timeMs durationMs /> — the hook title; timeMs runs from 0 while it is on screen.
- <StatCard value label timeMs durationMs />.
- <Points heading items timeMs durationMs /> — a list; styles from the catalog have it.
- <BrollFrame cutaway /> — the frame around a framed cutaway.
- Any other export you see in its code (transitions, grades, lower thirds) is part of the design system too.

@studio/kit:

- <Cut segmentStyle={(segment, index) => CSSProperties} /> — the edited footage: every segment of the cut in
  order with its sound, plus the cutaways in their rects. Wrap it in elements with transforms or filters, or style
  each segment, to zoom, shake or transition. The runtime grades the footage and mixes music and effects once per composition.
- useTimeline() → { fps, width, height, durationMs, segments, cutaways, words, slots, color?, music?, sfx? }
  - segments: [{ id, mediaKey, sourceStartMs, sourceEndMs, atMs, cropCenterXPermille, zoom, cutout? }] — source time
    sourceStartMs–sourceEndMs of the file mediaKey plays at output time atMs.
  - cutaways: [{ id, mediaKey, layout: "fullscreen" | "frame", rect: { x, y, width, height }, sourceStartMs, startMs, endMs }]
  - words: [{ text, startMs, endMs }] — the spoken words in output time.
  - slots: [{ id, startMs, endMs, content }]; content is { kind: "title", text }, { kind: "stat_card", value, label },
    { kind: "points", heading?, items: [{ text, startMs }] } or { kind: "scene", name, layer?, steps: [{ id, startMs }] }
- useWords() → words with startFrame and endFrame.
- useMsToFrame() → (ms) => frame. useTimeMs() → the current time in ms. useUnit() → 1 when the short side is 1080 px.
- <Slots title={Title} statCard={StatCard} points={Points} scenes={{ name: Component }} layer /> draws the slots on screen with the
  given components. layer is "front" (default: titles, cards and scenes in front) or "behind" (scenes with that layer);
  a look with scenes behind the person needs both.
  <BrollFrames frame={BrollFrame} /> draws a frame around every framed cutaway on screen.

Layouts:

- useFrame() → { x, y, width, height, tall }. tall is true in a vertical video. A look works in both formats.
- <Window box zoom faceAt personAt person style footageStyle /> — the footage inside box { x, y, width, height }, keeping
  the face in it. faceAt is the height of the face in the footage, 0 to 1; personAt is where the person stands in the box.
  With `person`, only the cut-out person. Use it instead of <Cut />; draw the sound-bearing one once.
- between(boxA, boxB, share) → a box on the way from one to the other.
- useBoard() → 0 while nobody shows graphics, 1 while a slot is on, eased; it stays up between slots less than 0.7 s apart.
- useHasPerson() → true while the segment on screen has `cutout: true`. Give a layout without it too.
- <Broll box /> — framed cutaways in their own rects, or all in `box`. <Window /> leaves them out, so add it.

Words:

- usePhrase({ words, chars, lines }) → { index, sinceMs, words: [{ text, said, active, strong, sinceMs }] } or undefined:
  the piece of speech on screen now, for captions of your own. strong marks its number or longest word.
- <FitBlock text width height maxSize family weight lineHeight tracking lineStyle /> — text broken into balanced lines at the
  largest size that fits. fitLines(…) → { size, lines } for the same without drawing.

Materials:

- <Grain color amount bite frequency octaves scale /> — noise as paper, wood ([0.01, 0.35]), dust; grain(…) is the CSS image,
  also good as maskImage for worn ink and chalk.
- torn({ width, height, seed, depth, edges }) → a clipPath with torn edges.
- <Ink><Stroke d color width shown /></Ink> — a line drawn from 0 to 1. sketchLine(from, to, seed, wobble) and
  sketchLoop(box, seed, wobble) → d of a line and a circle drawn by hand.
- useHold(perSecond) → a counter that ticks that often, for stop motion. jitter(seed, reach) → a fixed random offset.
- ramp(sinceMs, lengthMs) → 0 to 1, linear; put an Easing around it.

Scenes — graphics you write for one phrase, moved by its words:

- A scene component gets { step, timeMs, durationMs }. step("id") is 0 until the step's word is spoken, then eases to 1
  in 400 ms and stays there; step("id", 900) takes 900 ms. Drive every change with it. timeMs runs from 0.
- useScene("name") → { presence, step, timeMs, durationMs }, for what moves around the scene: the stage, a dim, a zoom.
  presence is 0 while the scene is off, 1 while it is on, eased over 350 ms. A scene that opens the video is on from
  frame 0.
- useAnySceneOn() → true while a scene is on screen. Hide <Captions /> then, unless the scene leaves them room.

The person — segments with `cutout: true` have the people cut out of their background:

- <Stage behind card progress dim backdrop segmentStyle /> — the footage with the person as a layer of their own.
  Use it instead of <Cut />, never with it.
  - behind: what goes between the background and the person, such as <Slots layer="behind" … />.
  - dim: 0 to 1, darkens the background and leaves the person lit.
  - card { x, y, width, height, radius, topAt } with progress 0 to 1: the footage shrinks from the full frame into the
    card, and the head comes out over its top edge. topAt is the height in the footage, 0 to 1, that meets the top edge:
    the forehead, read from an extracted frame. backdrop is the colour around the card.
- <Person segmentStyle /> — only the cut-out people, for a layout <Stage /> cannot do. Move it exactly like <Cut />.

Pieces, all plain and coloured by you; 0-to-1 values usually come from step():

- <FitText text width maxSize family weight style /> — one line, as large as the width allows.
- <Meter value width height color track /> — a bar that fills.
- <Toggle on height color track knob /> — a switch.
- <Balance tilt width color left right /> — scales; tilt -1 left side down, 0 level, 1 right side down.
- <Chain items shown gap color /> — steps joined by a growing line; shown holds 0 to 1 per item.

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

Example — a word behind the head, then the person in a card under scales that tip on a word. The timeline has the
scenes "word" (layer "behind") and "price" with the steps "one" and "rest", over segments with `cutout: true`:

```tsx
import { AbsoluteFill } from "remotion";
import {
  Balance,
  FitText,
  Slots,
  Stage,
  useAnySceneOn,
  useScene,
  type SceneProps,
} from "@studio/kit";
import { Captions, StatCard, Title, tokens } from "@studio/design";

const { colors, fonts } = tokens;
const CARD = { x: 190, y: 1060, width: 700, height: 860, radius: 48, topAt: 0.2 };

function Word({ timeMs }: SceneProps) {
  const settle = Math.max(0, 1 - timeMs / 300);
  return (
    <AbsoluteFill style={{ top: 260, left: 60, transform: `translateY(${settle * 120}px)` }}>
      <FitText
        text="SACRIFICE"
        width={900}
        maxSize={300}
        family={fonts.display}
        weight={800}
        style={{ color: colors.accent }}
      />
    </AbsoluteFill>
  );
}

function Price({ step }: SceneProps) {
  const label = (text: string, shown: number) => (
    <div
      style={{
        opacity: shown,
        fontFamily: `"${fonts.body}"`,
        fontWeight: 700,
        fontSize: 56,
        color: "#141414",
      }}
    >
      {text}
    </div>
  );
  return (
    <AbsoluteFill style={{ top: 420, left: 110 }}>
      <Balance
        tilt={step("rest", 700) - step("one") * 0.4}
        width={860}
        color="#141414"
        left={label("one thing", step("one"))}
        right={label("everything else", step("rest"))}
      />
    </AbsoluteFill>
  );
}

export default function Look() {
  const price = useScene("price");
  const word = useScene("word");
  const sceneOn = useAnySceneOn();
  return (
    <AbsoluteFill>
      <Stage
        card={CARD}
        progress={price.presence}
        backdrop="#ECEAE3"
        dim={0.35 * word.presence}
        behind={<Slots layer="behind" scenes={{ word: Word }} />}
      />
      <Slots title={Title} statCard={StatCard} scenes={{ price: Price }} />
      {sceneOn ? null : <Captions />}
    </AbsoluteFill>
  );
}
```
