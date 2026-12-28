import { Easing } from "remotion";
import {
  FitBlock,
  fitLines,
  Grain,
  ramp,
  useFrame,
  useHold,
  usePhrase,
  type BrollFrameProps,
  type PointsProps,
  type StatCardProps,
  type TitleProps,
} from "@studio/kit";

const colors = { accent: "#E9D9B4", black: "#070706", text: "#F3EDE0", muted: "#A79F8D" };
const display = "Prata";
const body = "Literata";
export const tokens = { colors, fonts: { display, body } };

const slow = Easing.inOut(Easing.quad);

export function useBars(): number {
  const { height, tall } = useFrame();
  return tall ? height * 0.115 : height * 0.13;
}

export const grade = "contrast(1.12) saturate(0.72) sepia(0.16) brightness(0.94)";

export function Bars() {
  const bar = useBars();
  const beat = useHold(12);
  return (
    <>
      <Grain
        color="#FFFFFF"
        amount={0.16}
        frequency={0.95}
        seed={(beat % 5) + 1}
        style={{ mixBlendMode: "overlay" }}
      />
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 0,
          height: bar,
          backgroundColor: colors.black,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: bar,
          backgroundColor: colors.black,
        }}
      />
    </>
  );
}

function useCard() {
  const { width, height, tall } = useFrame();
  return tall
    ? { x: 80, y: height * 0.5, width: width - 190, height: height * 0.24 }
    : { x: width * 0.12, y: height * 0.28, width: width * 0.76, height: height * 0.44 };
}

export function Title({ text, timeMs, durationMs }: TitleProps) {
  const box = useCard();
  const tracking = 0.12 + 0.05 * slow(ramp(timeMs, durationMs));
  const { size, lines } = fitLines({
    text: text.toUpperCase(),
    width: box.width,
    height: box.height,
    maxSize: 118,
    family: display,
    weight: 400,
    lineHeight: 1.34,
    tracking: 0.18,
  });
  return (
    <div
      style={{
        position: "absolute",
        left: box.x,
        top: box.y,
        width: box.width,
        height: box.height,
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        alignItems: "center",
        color: colors.text,
        fontFamily: `"${display}"`,
        fontSize: size,
        lineHeight: 1.34,
        whiteSpace: "nowrap",
        letterSpacing: `${tracking}em`,
        opacity: 1 - ramp(timeMs - durationMs + 400, 400),
      }}
    >
      {lines.map((line) => (
        <div key={line} style={{ marginRight: `-${tracking}em` }}>
          {line}
        </div>
      ))}
    </div>
  );
}

export function StatCard({ value, label, timeMs, durationMs }: StatCardProps) {
  const box = useCard();
  const shown = slow(ramp(timeMs, 700)) * (1 - ramp(timeMs - durationMs + 400, 400));
  return (
    <div
      style={{
        position: "absolute",
        left: box.x,
        top: box.y,
        width: box.width,
        height: box.height,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        color: colors.text,
        textAlign: "center",
        opacity: shown,
      }}
    >
      <FitBlock
        text={value}
        width={box.width}
        height={box.height * 0.66}
        maxSize={330}
        family={display}
        weight={400}
        lineHeight={1}
      />
      <FitBlock
        text={label}
        width={box.width}
        height={box.height * 0.26}
        maxSize={62}
        family={body}
        weight={400}
        lineHeight={1.2}
        style={{ fontStyle: "italic", color: colors.accent, marginTop: 20 }}
      />
    </div>
  );
}

const roman = ["I", "II", "III", "IV", "V", "VI"];

export function Points({ heading, items }: PointsProps) {
  const box = useCard();
  const row = Math.min(118, (box.height - (heading ? 110 : 0)) / items.length);
  return (
    <div
      style={{
        position: "absolute",
        left: box.x,
        top: box.y,
        width: box.width,
        height: box.height,
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        color: colors.text,
      }}
    >
      {heading && (
        <FitBlock
          text={heading}
          width={box.width}
          height={70}
          maxSize={54}
          family={body}
          weight={400}
          style={{
            fontStyle: "italic",
            color: colors.accent,
            textAlign: "center",
            marginBottom: 40,
          }}
        />
      )}
      {items.map(({ text, sinceMs }, index) => {
        const shown = slow(ramp(sinceMs, 520));
        return (
          <div
            key={text}
            style={{
              height: row,
              display: "flex",
              alignItems: "center",
              opacity: shown,
              transform: `translateY(${(1 - shown) * 34}px)`,
            }}
          >
            <span
              style={{
                width: "22%",
                textAlign: "right",
                fontFamily: `"${display}"`,
                fontSize: 40,
                color: colors.muted,
              }}
            >
              {roman[index]}
            </span>
            <span style={{ width: 44 }} />
            <FitBlock
              text={text}
              width={box.width * 0.78 - 50}
              height={row * 0.95}
              maxSize={66}
              family={display}
              weight={400}
              lineHeight={1.1}
            />
          </div>
        );
      })}
    </div>
  );
}

export function Captions() {
  const { height, tall } = useFrame();
  const bar = useBars();
  const phrase = usePhrase({ words: 8, chars: tall ? 26 : 52, lines: tall ? 2 : 1 });
  if (!phrase) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: tall ? 80 : 100,
        right: tall ? 130 : 100,
        bottom: tall ? height * 0.27 : bar * 0.5 - 34,
        textAlign: "center",
        fontFamily: `"${body}"`,
        fontStyle: "italic",
        fontWeight: 500,
        fontSize: tall ? 60 : 52,
        lineHeight: 1.28,
        color: colors.text,
        textShadow: "0 2px 10px #000000CC, 0 0 2px #000000",
        opacity: ramp(phrase.sinceMs, 140),
      }}
    >
      {phrase.words.map(({ text }) => text).join(" ")}
    </div>
  );
}

export function BrollFrame({ cutaway: { rect } }: BrollFrameProps) {
  return (
    <div
      style={{
        position: "absolute",
        left: rect.x,
        top: rect.y,
        width: rect.width,
        height: rect.height,
        boxShadow: "0 0 0 2px #070706, 0 0 0 22px #070706",
      }}
    />
  );
}
