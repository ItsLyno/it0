import type { CSSProperties } from "react";
import { Easing, random } from "remotion";
import {
  bare,
  FitBlock,
  FitText,
  ramp,
  strongest,
  useFrame,
  usePhrase,
  useTimeline,
  useTimeMs,
  type Box,
  type BrollFrameProps,
  type PointsProps,
  type StatCardProps,
  type TitleProps,
} from "@studio/kit";

const colors = { accent: "#E4251B", ink: "#111111", paper: "#FFFFFF" };
const display = "Prata";
const body = "Golos Text";
export const tokens = { colors, fonts: { display, body } };

const ease = Easing.out(Easing.cubic);
const EDGE = 34;
const boxed: CSSProperties = {
  width: "fit-content",
  backgroundColor: colors.paper,
  color: colors.ink,
  padding: "0.04em 0.24em 0.1em",
};

export function Masthead() {
  const { width, tall } = useFrame();
  const { slots } = useTimeline();
  const title = slots.find(({ content }) => content.kind === "title")?.content;
  if (title?.kind !== "title") return null;
  const words = title.text.split(/\s+/u);
  const name = bare(words[strongest(words)] ?? words[0] ?? "").toUpperCase();
  return (
    <div style={{ position: "absolute", left: EDGE + 26, top: tall ? 190 : EDGE - 6 }}>
      <FitText
        text={name}
        width={width - EDGE * 2 - 52}
        maxSize={tall ? 330 : 400}
        family={display}
        weight={400}
        style={{ color: colors.accent, lineHeight: 1.08, letterSpacing: "-0.01em" }}
      />
    </div>
  );
}

export function Cover() {
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        boxShadow: `inset 0 0 0 ${EDGE}px ${colors.paper}`,
      }}
    />
  );
}

function useColumn(): Box {
  const { width, height, tall } = useFrame();
  return tall
    ? { x: EDGE + 34, y: height * 0.5, width: width * 0.58, height: height * 0.25 }
    : { x: EDGE + 34, y: height * 0.44, width: width * 0.3, height: height * 0.44 };
}

export function Barcode() {
  const { width, height, tall } = useFrame();
  const timeMs = useTimeMs();
  const bars = Array.from({ length: 34 }, (_, index) => 2 + Math.floor(random(`bar-${index}`) * 5));
  const seconds = String(Math.floor(timeMs / 1000)).padStart(2, "0");
  return (
    <div
      style={{
        position: "absolute",
        left: tall ? width - EDGE - 300 : width - EDGE - 290,
        top: tall ? height * 0.685 : height - EDGE - 176,
        padding: "14px 16px 6px",
        backgroundColor: colors.paper,
        color: colors.ink,
      }}
    >
      <div style={{ display: "flex", height: 84, width: 204, justifyContent: "space-between" }}>
        {bars.map((bar, index) => (
          <div key={index} style={{ width: bar, backgroundColor: colors.ink }} />
        ))}
      </div>
      <div
        style={{
          fontFamily: '"PT Mono"',
          fontSize: 24,
          letterSpacing: "0.12em",
          textAlign: "center",
        }}
      >
        00 0001 {seconds}
      </div>
    </div>
  );
}

export function Title({ text, timeMs }: TitleProps) {
  const box = useColumn();
  const up = 1 - ease(ramp(timeMs, 500));
  return (
    <div
      style={{
        position: "absolute",
        left: box.x,
        top: box.y,
        transform: `translateY(${up * 26}px)`,
      }}
    >
      <FitBlock
        text={text}
        width={box.width - 60}
        height={box.height}
        maxSize={116}
        family={display}
        weight={400}
        lineHeight={1.18}
        tracking={-0.02}
        lineStyle={() => boxed}
      />
    </div>
  );
}

export function StatCard({ value, label, timeMs }: StatCardProps) {
  const box = useColumn();
  const shown = ease(ramp(timeMs, 420));
  return (
    <div style={{ position: "absolute", left: box.x, top: box.y }}>
      <div style={{ clipPath: `inset(0 0 ${(1 - shown) * 100}% 0)` }}>
        <FitBlock
          text={value}
          width={box.width - 90}
          height={box.height * 0.66}
          maxSize={360}
          family={display}
          weight={400}
          lineHeight={1}
          tracking={-0.04}
          lineStyle={() => ({ ...boxed, color: colors.accent })}
        />
      </div>
      <FitBlock
        text={label}
        width={box.width}
        height={box.height * 0.3}
        maxSize={64}
        family={body}
        weight={700}
        lineHeight={1.3}
        tracking={-0.02}
        lineStyle={() => boxed}
        style={{ opacity: shown }}
      />
    </div>
  );
}

export function Points({ heading, items }: PointsProps) {
  const box = useColumn();
  const top = heading ? 96 : 0;
  const row = Math.min(118, (box.height - top) / items.length);
  return (
    <div style={{ position: "absolute", left: box.x, top: box.y, width: box.width }}>
      {heading && (
        <FitBlock
          text={heading}
          width={box.width}
          height={80}
          maxSize={72}
          family={display}
          weight={400}
          lineHeight={1.24}
          lineStyle={() => ({ ...boxed, backgroundColor: colors.accent, color: colors.paper })}
          style={{ height: top }}
        />
      )}
      {items.map(({ text, shown, sinceMs }, index) => (
        <div
          key={text}
          style={{
            height: row,
            display: "flex",
            alignItems: "center",
            opacity: sinceMs >= 0 ? 1 : 0,
            transform: `translateX(${(1 - shown) * -24}px)`,
          }}
        >
          <FitBlock
            text={text}
            width={box.width - 40}
            height={row * 0.94}
            maxSize={72}
            family={index % 2 === 0 ? body : display}
            weight={index % 2 === 0 ? 700 : 400}
            lineHeight={1.24}
            tracking={-0.02}
            lineStyle={() => boxed}
          />
        </div>
      ))}
    </div>
  );
}

export function Captions() {
  const { height, tall } = useFrame();
  const phrase = usePhrase({ words: 7, chars: tall ? 24 : 46, lines: tall ? 2 : 1 });
  if (!phrase) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: EDGE,
        bottom: tall ? height * 0.27 : EDGE + 40,
        maxWidth: tall ? 830 : 1300,
        padding: "20px 36px 22px 34px",
        backgroundColor: colors.paper,
        color: colors.ink,
        fontFamily: `"${display}"`,
        fontSize: tall ? 58 : 50,
        lineHeight: 1.2,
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
        boxShadow: `inset 0 0 0 16px ${colors.paper}`,
      }}
    />
  );
}
