import type { CSSProperties } from "react";
import {
  fitLines,
  useFrame,
  usePhrase,
  type BrollFrameProps,
  type PointsProps,
  type StatCardProps,
  type TitleProps,
} from "@studio/kit";

const colors = { accent: "#FE2C55", ink: "#000000", text: "#FFFFFF", cyan: "#25F4EE" };
const family = "TikTok Sans";
export const tokens = { colors, fonts: { display: family, body: family } };

function Typed({
  lines,
  size,
  back,
  front,
  align = "center",
}: {
  lines: readonly string[];
  size: number;
  back: string;
  front: string;
  align?: "center" | "flex-start";
}) {
  const round = size * 0.26;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: align }}>
      {lines.map((line, index) => (
        <div
          key={`${index}-${line}`}
          style={{
            marginTop: index === 0 ? 0 : -round,
            padding: `${size * 0.14}px ${size * 0.34}px ${size * 0.2}px`,
            borderRadius: round,
            backgroundColor: back,
            color: front,
            fontFamily: `"${family}"`,
            fontWeight: 700,
            fontSize: size,
            lineHeight: 1.16,
            letterSpacing: "-0.01em",
            whiteSpace: "nowrap",
          }}
        >
          {line}
        </div>
      ))}
    </div>
  );
}

function usePlace(): CSSProperties {
  const { height, tall } = useFrame();
  return {
    position: "absolute",
    left: tall ? 70 : 60,
    right: tall ? 140 : 60,
    ...(tall ? { top: height * 0.56 } : { bottom: 70 }),
  };
}

export function Title({ text }: TitleProps) {
  const { width, height, tall } = useFrame();
  const { size, lines } = fitLines({
    text,
    width: tall ? width - 270 : width * 0.7,
    height: height * (tall ? 0.22 : 0.3),
    maxSize: 88,
    family,
    weight: 700,
    lineHeight: 1.3,
  });
  return (
    <div style={usePlace()}>
      <Typed lines={lines} size={size} back={colors.text} front={colors.ink} />
    </div>
  );
}

export function StatCard({ value, label }: StatCardProps) {
  const { width, tall } = useFrame();
  const { size } = fitLines({
    text: value,
    width: tall ? width - 380 : width * 0.4,
    height: 230,
    maxSize: 190,
    family,
    weight: 700,
    lineHeight: 1.2,
  });
  return (
    <div
      style={{
        ...usePlace(),
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 18,
      }}
    >
      <Typed lines={[value]} size={size} back={colors.accent} front={colors.text} />
      <Typed lines={[label]} size={62} back={colors.text} front={colors.ink} />
    </div>
  );
}

export function Points({ heading, items }: PointsProps) {
  const said = items.filter(({ sinceMs }) => sinceMs >= 0);
  const longest = said.reduce((most, { text }) => Math.max(most, text.length), 12);
  const size = Math.min(66, 1300 / (longest + 3));
  return (
    <div
      style={{
        ...usePlace(),
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-start",
        gap: 14,
      }}
    >
      {heading && <Typed lines={[heading]} size={58} back={colors.accent} front={colors.text} />}
      {said.map(({ text }, index) => (
        <Typed
          key={text}
          lines={[`${index + 1}. ${text}`]}
          size={size}
          back={colors.text}
          front={colors.ink}
          align="flex-start"
        />
      ))}
    </div>
  );
}

export function Captions() {
  const { height, tall } = useFrame();
  const phrase = usePhrase({ words: 4, chars: tall ? 18 : 34, lines: tall ? 2 : 1 });
  if (!phrase) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: 70,
        right: tall ? 140 : 70,
        bottom: tall ? height * 0.3 : 80,
        textAlign: "center",
        fontFamily: `"${family}"`,
        fontWeight: 700,
        fontSize: tall ? 74 : 64,
        lineHeight: 1.16,
        color: colors.text,
        WebkitTextStroke: `14px ${colors.ink}`,
        paintOrder: "stroke fill",
      }}
    >
      {phrase.words.map(({ text }) => text).join(" ")}
    </div>
  );
}

export function BrollFrame(_: BrollFrameProps) {
  return null;
}
