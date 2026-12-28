import type { CSSProperties } from "react";
import {
  FitBlock,
  useFrame,
  usePhrase,
  useTimeline,
  useTimeMs,
  useUnit,
  ramp,
  type Box,
  type BrollFrameProps,
  type PointsProps,
  type StatCardProps,
  type TitleProps,
} from "@studio/kit";
import { Easing } from "remotion";

const colors = {
  accent: "#FF0033",
  bg: "#0F0F0F",
  line: "#3F3F3F",
  text: "#F1F1F1",
  muted: "#AAAAAA",
  link: "#3EA6FF",
};
const family = "Roboto Condensed";
export const tokens = { colors, fonts: { display: family, body: family } };

const ease = Easing.out(Easing.poly(4));

export function useThird(): Box {
  const { width, height, tall } = useFrame();
  return tall
    ? { x: 60, y: height * 0.5, width: width - 170, height: height * 0.25 }
    : { x: 84, y: height * 0.58, width: width - 168, height: height * 0.34 };
}

export function Shade({ shown }: { shown: number }) {
  const { tall } = useFrame();
  const from = tall ? "30%" : "34%";
  const to = tall ? "56%" : "78%";
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        opacity: shown,
        background: `linear-gradient(#0F0F0F00 ${from}, #0F0F0FEB ${to})`,
      }}
    />
  );
}

const placed = ({ x, y, width, height }: Box): CSSProperties => ({
  position: "absolute",
  left: x,
  top: y,
  width,
  height,
  display: "flex",
  flexDirection: "column",
  justifyContent: "flex-end",
  color: colors.text,
  fontFamily: `"${family}"`,
});

export function Captions() {
  const u = useUnit();
  const { height, tall } = useFrame();
  const phrase = usePhrase({ words: 9, chars: tall ? 24 : 38, lines: 2 });
  if (!phrase) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: tall ? height * 0.28 : 76,
        textAlign: "center",
        fontFamily: `"${family}"`,
        fontWeight: 500,
        fontSize: (tall ? 56 : 50) * u,
        lineHeight: 1.32,
        padding: "0 90px",
      }}
    >
      <span
        style={{
          color: "#FFFFFF",
          backgroundColor: "#080808D9",
          padding: "0.1em 0.32em",
          boxDecorationBreak: "clone",
          WebkitBoxDecorationBreak: "clone",
        }}
      >
        {phrase.words
          .filter(({ said }) => said)
          .map(({ text }) => text)
          .join(" ")}
      </span>
    </div>
  );
}

export function Title({ text, timeMs }: TitleProps) {
  const box = useThird();
  const up = 1 - ease(ramp(timeMs, 500));
  return (
    <div style={placed(box)}>
      <FitBlock
        text={text}
        width={box.width}
        height={box.height}
        maxSize={190}
        family={family}
        weight={800}
        lineHeight={0.96}
        tracking={-0.02}
        lineStyle={(index) => ({ transform: `translateY(${up * (index + 1) * 26}px)` })}
      />
    </div>
  );
}

export function StatCard({ value, label, timeMs }: StatCardProps) {
  const box = useThird();
  const { tall } = useFrame();
  const wipe = ease(ramp(timeMs, 420));
  return (
    <div style={placed(box)}>
      <div
        style={{
          display: "flex",
          flexDirection: tall ? "column" : "row",
          alignItems: tall ? "flex-start" : "flex-end",
          gap: tall ? 20 : 48,
          clipPath: `inset(-20px ${(1 - wipe) * 100}% -20px 0)`,
        }}
      >
        <FitBlock
          text={value}
          width={box.width * (tall ? 1 : 0.55)}
          height={box.height * (tall ? 0.6 : 0.86)}
          maxSize={400}
          family={family}
          weight={800}
          lineHeight={0.84}
          tracking={-0.03}
        />
        <FitBlock
          text={label}
          width={box.width * (tall ? 1 : 0.4)}
          height={150}
          maxSize={84}
          family={family}
          weight={600}
          lineHeight={1}
        />
      </div>
      <div
        style={{
          height: 14,
          marginTop: 34,
          width: `${wipe * 100}%`,
          backgroundColor: colors.accent,
        }}
      />
    </div>
  );
}

const clock = (ms: number) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

export function Points({ heading, items }: PointsProps) {
  const box = useThird();
  const { tall } = useFrame();
  const timeMs = useTimeMs();
  const gap = 36;
  const cell = tall
    ? { width: box.width, height: Math.min(116, (box.height - 80) / items.length) }
    : { width: (box.width - gap * (items.length - 1)) / items.length, height: 210 };
  return (
    <div style={placed(box)}>
      {heading && (
        <div style={{ fontSize: 50, fontWeight: 500, color: colors.muted, marginBottom: 22 }}>
          {heading}
        </div>
      )}
      <div style={{ display: "flex", flexDirection: tall ? "column" : "row", gap: tall ? 0 : gap }}>
        {items.map(({ text, sinceMs, shown }) => (
          <div
            key={text}
            style={{
              ...cell,
              boxSizing: "border-box",
              display: "flex",
              flexDirection: tall ? "row" : "column",
              alignItems: tall ? "center" : "flex-start",
              gap: tall ? 30 : 10,
              paddingTop: tall ? 0 : 16,
              borderTop: `${tall ? 2 : 4}px solid ${tall ? colors.line : colors.text}`,
              opacity: sinceMs >= 0 ? 1 : 0,
              transform: tall
                ? `translateX(${(1 - shown) * -40}px)`
                : `translateY(${(1 - shown) * 40}px)`,
            }}
          >
            <span style={{ width: 104, fontSize: 48, fontWeight: 500, color: colors.link }}>
              {clock(timeMs - sinceMs)}
            </span>
            <FitBlock
              text={text}
              width={tall ? cell.width - 140 : cell.width}
              height={tall ? cell.height - 12 : 126}
              maxSize={72}
              family={family}
              weight={700}
              lineHeight={0.98}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

export function BrollFrame({ cutaway: { rect } }: BrollFrameProps) {
  return (
    <div
      style={{
        position: "absolute",
        left: rect.x,
        top: rect.y + rect.height,
        width: rect.width,
        height: 10,
        backgroundColor: colors.accent,
      }}
    />
  );
}

export function Chapters() {
  const timeMs = useTimeMs();
  const { slots, durationMs } = useTimeline();
  const starts = [0, ...slots.map(({ startMs }) => startMs).filter((at) => at > 0)];
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        height: 12,
        display: "flex",
        gap: 6,
      }}
    >
      {starts.map((start, index) => {
        const length = (starts[index + 1] ?? durationMs) - start;
        return (
          <div key={start} style={{ flexGrow: length, backgroundColor: "#FFFFFF59" }}>
            <div
              style={{
                height: "100%",
                width: `${ramp(timeMs - start, length) * 100}%`,
                backgroundColor: colors.accent,
              }}
            />
          </div>
        );
      })}
    </div>
  );
}
