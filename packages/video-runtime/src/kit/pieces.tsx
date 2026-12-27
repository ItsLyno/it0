import type { CSSProperties, ReactNode } from "react";

const MEASURE_SIZE = 100;
const FALLBACK_LETTER = 0.7;

function textWidth(text: string, family: string, weight: number): number {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return text.length * MEASURE_SIZE * FALLBACK_LETTER;
  context.font = `${weight} ${MEASURE_SIZE}px "${family}"`;
  return context.measureText(text).width;
}

type FitTextProps = {
  text: string;
  width: number;
  maxSize: number;
  family: string;
  weight: number;
  style?: CSSProperties;
};

export function FitText({ text, width, maxSize, family, weight, style }: FitTextProps) {
  const fontSize = Math.min(
    maxSize,
    (width / Math.max(1, textWidth(text, family, weight))) * MEASURE_SIZE,
  );
  return (
    <div
      style={{
        width,
        fontFamily: `"${family}"`,
        fontWeight: weight,
        fontSize,
        lineHeight: 1,
        textAlign: "center",
        whiteSpace: "nowrap",
        ...style,
      }}
    >
      {text}
    </div>
  );
}

type Colors = { color: string; track: string };

export function Meter({
  value,
  width,
  height,
  color,
  track,
}: Colors & { value: number; width: number; height: number }) {
  return (
    <div
      style={{ width, height, borderRadius: height, backgroundColor: track, overflow: "hidden" }}
    >
      <div
        style={{
          width: `${value * 100}%`,
          height: "100%",
          borderRadius: height,
          backgroundColor: color,
        }}
      />
    </div>
  );
}

export function Toggle({
  on,
  height,
  color,
  track,
  knob,
}: Colors & { on: number; height: number; knob: string }) {
  const inset = height * 0.1;
  const size = height - inset * 2;
  return (
    <div
      style={{
        position: "relative",
        width: height * 1.8,
        height,
        borderRadius: height,
        backgroundColor: track,
        overflow: "hidden",
      }}
    >
      <div style={{ position: "absolute", inset: 0, backgroundColor: color, opacity: on }} />
      <div
        style={{
          position: "absolute",
          top: inset,
          left: inset + on * height * 0.8,
          width: size,
          height: size,
          borderRadius: size,
          backgroundColor: knob,
        }}
      />
    </div>
  );
}

const MAX_TILT_DEGREES = 9;

export function Balance({
  tilt,
  width,
  color,
  left,
  right,
}: {
  tilt: number;
  width: number;
  color: string;
  left: ReactNode;
  right: ReactNode;
}) {
  const angle = tilt * MAX_TILT_DEGREES;
  const drop = Math.sin((angle * Math.PI) / 180) * (width / 4);
  const thick = width * 0.014;
  const side = (content: ReactNode, y: number) => (
    <div
      style={{
        width: width / 2,
        display: "flex",
        justifyContent: "center",
        alignItems: "flex-end",
        transform: `translateY(${y}px)`,
      }}
    >
      {content}
    </div>
  );
  return (
    <div style={{ width }}>
      <div style={{ display: "flex", alignItems: "flex-end", paddingBottom: thick * 2 }}>
        {side(left, -drop)}
        {side(right, drop)}
      </div>
      <div
        style={{
          height: thick,
          borderRadius: thick,
          backgroundColor: color,
          transform: `rotate(${angle}deg)`,
        }}
      />
      <div
        style={{
          width: width * 0.13,
          height: width * 0.1,
          margin: "0 auto",
          backgroundColor: color,
          clipPath: "polygon(50% 0, 100% 100%, 0 100%)",
        }}
      />
    </div>
  );
}

export function Chain({
  items,
  shown,
  gap,
  color,
}: {
  items: ReadonlyArray<ReactNode>;
  shown: ReadonlyArray<number>;
  gap: number;
  color: string;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
      {items.map((item, index) => {
        const at = shown[index] ?? 0;
        return (
          // oxlint-disable-next-line react/no-array-index-key -- the steps of a scene never reorder
          <div key={index}>
            {index > 0 && (
              <div
                style={{
                  width: gap * 0.12,
                  height: gap,
                  marginLeft: gap * 0.6,
                  backgroundColor: color,
                  transform: `scaleY(${Math.min(1, at * 2)})`,
                  transformOrigin: "50% 0",
                }}
              />
            )}
            <div style={{ opacity: at, transform: `translateX(${(1 - at) * -gap}px)` }}>{item}</div>
          </div>
        );
      })}
    </div>
  );
}
