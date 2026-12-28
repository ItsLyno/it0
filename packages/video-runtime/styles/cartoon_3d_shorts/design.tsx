import type { CSSProperties, ReactNode } from "react";
import { spring, useVideoConfig } from "remotion";
import {
  between,
  FitBlock,
  fitLines,
  jitter,
  useFrame,
  useMsToFrame,
  usePhrase,
  useTimeMs,
  type Box,
  type BrollFrameProps,
  type PointsProps,
  type StatCardProps,
  type TitleProps,
} from "@studio/kit";

const colors = {
  accent: "#FFC21A",
  accentDark: "#C9630A",
  sky: "#58C7FF",
  cloud: "#FFFFFF",
  cloudShade: "#CDEBFF",
  grass: "#5FD04B",
  grassDark: "#2F9A3A",
  red: "#FF5147",
  redDark: "#B01F2E",
  violet: "#8A63FF",
  violetDark: "#4F2FC2",
  navy: "#1B1F5E",
  white: "#FFFFFF",
};
const family = "Rubik";
export const tokens = { colors, fonts: { display: family, body: family } };

const BLOCKS = [
  [colors.red, colors.redDark],
  [colors.violet, colors.violetDark],
  [colors.accent, colors.accentDark],
] as const;

function extrude(color: string, depth: number, outline: string): CSSProperties {
  const layers = Array.from({ length: depth }, (_, index) => `0 ${index + 1}px 0 ${color}`);
  return {
    textShadow: [...layers, `0 ${depth + 10}px 14px #1B1F5E59`].join(", "),
    WebkitTextStroke: `10px ${outline}`,
    paintOrder: "stroke fill",
  };
}

function useBounce() {
  const { fps } = useVideoConfig();
  const toFrame = useMsToFrame();
  return (sinceMs: number) =>
    sinceMs < 0
      ? 0
      : spring({ frame: toFrame(sinceMs), fps, config: { damping: 9, mass: 0.7, stiffness: 150 } });
}

export function useToy(board: number): { screen: Box; text: Box } {
  const frame = useFrame();
  const { width, height, tall } = frame;
  const small = tall
    ? { x: 170, y: height * 0.46, width: width - 390, height: height * 0.3 }
    : { x: width * 0.56, y: 230, width: width * 0.35, height: height * 0.52 };
  return {
    screen: between(frame, small, board),
    text: tall
      ? { x: 60, y: 220, width: width - 150, height: height * 0.21 }
      : { x: 80, y: 120, width: width * 0.45, height: height * 0.68 },
  };
}

function Cloud({ x, y, size }: { x: number; y: number; size: number }) {
  const puff = (left: number, top: number, wide: number, color: string) => (
    <div
      key={`${left}-${top}-${color}`}
      style={{
        position: "absolute",
        left: left * size,
        top: top * size,
        width: wide * size,
        height: wide * size,
        borderRadius: size,
        backgroundColor: color,
      }}
    />
  );
  const puffs = [
    [0, 0.34, 0.5],
    [0.3, 0.06, 0.66],
    [0.74, 0.28, 0.54],
  ] as const;
  return (
    <div style={{ position: "absolute", left: x, top: y }}>
      {puffs.map(([left, top, wide]) => puff(left, top + 0.07, wide, colors.cloudShade))}
      {puffs.map(([left, top, wide]) => puff(left, top, wide, colors.cloud))}
    </div>
  );
}

export function World() {
  const { width, height, tall } = useFrame();
  const drift = useTimeMs() / 90;
  return (
    <>
      <Cloud x={-90 + drift} y={tall ? 60 : 30} size={tall ? 300 : 260} />
      <Cloud x={width - 330 - drift * 0.7} y={tall ? height * 0.36 : 60} size={tall ? 340 : 300} />
      <Cloud x={width * 0.38 + drift * 0.4} y={tall ? 40 : height * 0.02} size={180} />
      <div
        style={{
          position: "absolute",
          left: -width * 0.25,
          top: height * (tall ? 0.72 : 0.76),
          width: width * 1.5,
          height: width * 1.2,
          borderRadius: "50%",
          backgroundColor: colors.grass,
          boxShadow: `inset 0 26px 0 #8BE86F, inset 0 -400px 0 ${colors.grassDark}`,
        }}
      />
    </>
  );
}

export function Television({ box, children }: { box: Box; children: ReactNode }) {
  const rim = 46;
  const depth = 40;
  const shell = {
    position: "absolute",
    left: box.x - rim,
    width: box.width + rim * 2,
    height: box.height + rim * 2 + 30,
    borderRadius: 84,
  } as const;
  const leg = (left: number, lean: number) => (
    <div
      style={{
        position: "absolute",
        left,
        top: box.y + box.height + rim,
        width: 46,
        height: 130,
        borderRadius: 24,
        backgroundColor: colors.accentDark,
        transform: `rotate(${lean}deg)`,
      }}
    />
  );
  const aerial = (lean: number, color: string) => (
    <div
      style={{
        position: "absolute",
        left: box.x + box.width / 2 - 8,
        top: box.y - rim - 120,
        width: 16,
        height: 140,
        borderRadius: 8,
        backgroundColor: colors.navy,
        transform: `rotate(${lean}deg)`,
        transformOrigin: "50% 100%",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: -14,
          top: -22,
          width: 44,
          height: 44,
          borderRadius: 44,
          backgroundColor: color,
          boxShadow: "inset -7px -8px 0 #00000026",
        }}
      />
    </div>
  );
  return (
    <>
      {aerial(-32, colors.accent)}
      {aerial(30, colors.violet)}
      {leg(box.x + 24, 14)}
      {leg(box.x + box.width - 70, -14)}
      <div style={{ ...shell, top: box.y - rim + depth, backgroundColor: colors.redDark }} />
      <div
        style={{
          ...shell,
          top: box.y - rim,
          backgroundColor: colors.red,
          boxShadow: "inset 0 14px 0 #FF8B7F, inset 0 -12px 0 #D93440",
        }}
      />
      {children}
    </>
  );
}

function Letters({
  text,
  sinceMs,
  seed,
  style,
}: {
  text: string;
  sinceMs: number;
  seed: string;
  style: CSSProperties;
}) {
  const bounce = useBounce();
  return (
    <span style={{ whiteSpace: "pre" }}>
      {[...text].map((letter, index) => {
        const shown = bounce(sinceMs - index * 22);
        return (
          <span
            key={`${index}-${letter}`}
            style={{
              ...style,
              display: "inline-block",
              whiteSpace: "pre",
              transform: `translateY(${(1 - shown) * 60}px) rotate(${jitter(`${seed}${index}`, 5)}deg) scale(${1.24 - 0.24 * shown}, ${0.6 + 0.4 * shown})`,
              transformOrigin: "50% 100%",
            }}
          >
            {letter}
          </span>
        );
      })}
    </span>
  );
}

export function Title({ text, timeMs }: TitleProps) {
  const { text: box } = useToy(1);
  const { size, lines } = fitLines({
    text,
    width: box.width - 30,
    height: box.height,
    maxSize: 190,
    family,
    weight: 900,
    lineHeight: 1.12,
    tracking: -0.01,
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
        fontFamily: `"${family}"`,
        fontWeight: 900,
        fontSize: size,
        lineHeight: 1.12,
        whiteSpace: "nowrap",
      }}
    >
      {lines.map((line, index) => (
        <div key={line} style={{ zIndex: lines.length - index }}>
          <Letters
            text={line}
            sinceMs={timeMs + 420 - index * 90}
            seed={`l${index}`}
            style={{
              color: index % 2 === 0 ? colors.white : colors.accent,
              ...extrude(
                index % 2 === 0 ? colors.violetDark : colors.accentDark,
                Math.round(size * 0.13),
                index % 2 === 0 ? colors.violet : colors.accentDark,
              ),
            }}
          />
        </div>
      ))}
    </div>
  );
}

export function StatCard({ value, label, timeMs }: StatCardProps) {
  const { text: box } = useToy(1);
  const { tall } = useFrame();
  const high = box.height * (tall ? 0.68 : 0.62);
  const { size } = fitLines({
    text: value,
    width: box.width * 0.86,
    height: high,
    maxSize: 340,
    family,
    weight: 900,
    lineHeight: 1,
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
        fontFamily: `"${family}"`,
        fontWeight: 900,
        fontSize: size,
        lineHeight: 1,
      }}
    >
      <Letters
        text={value}
        sinceMs={timeMs}
        seed="stat"
        style={{
          color: colors.accent,
          ...extrude(colors.accentDark, Math.round(size * 0.14), colors.accentDark),
        }}
      />
      <div style={{ marginTop: size * 0.2 }}>
        <Block
          text={label}
          width={box.width * 0.9}
          height={box.height * 0.24}
          sinceMs={timeMs - 220}
          tone={1}
        />
      </div>
    </div>
  );
}

function Block({
  text,
  width,
  height,
  sinceMs,
  tone,
}: {
  text: string;
  width: number;
  height: number;
  sinceMs: number;
  tone: number;
}) {
  const bounce = useBounce();
  const shown = bounce(sinceMs);
  const [face, side] = BLOCKS[tone % BLOCKS.length] ?? BLOCKS[0];
  const depth = 20;
  return (
    <div
      style={{
        width,
        height: height - depth,
        marginBottom: depth,
        borderRadius: height * 0.34,
        backgroundColor: face,
        boxShadow: `inset 0 9px 0 #FFFFFF59, 0 ${depth}px 0 ${side}, 0 ${depth + 14}px 18px #1B1F5E40`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        opacity: sinceMs >= 0 ? 1 : 0,
        transform: `translateY(${(1 - shown) * -90}px) scale(${1.1 - 0.1 * shown}, ${0.7 + 0.3 * shown})`,
        transformOrigin: "50% 100%",
      }}
    >
      <FitBlock
        text={text}
        width={width - 80}
        height={(height - depth) * 0.86}
        maxSize={86}
        family={family}
        weight={900}
        lineHeight={1}
        tracking={-0.02}
        style={{ color: tone % 3 === 2 ? colors.navy : colors.white, textAlign: "center" }}
      />
    </div>
  );
}

export function Points({ items }: PointsProps) {
  const { text: box } = useToy(1);
  const row = Math.min(190, box.height / items.length);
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
      }}
    >
      {items.map(({ text, sinceMs }, index) => (
        <div key={text} style={{ height: row, transform: `rotate(${jitter(`p${index}`, 2)}deg)` }}>
          <Block
            text={text}
            width={box.width * 0.94}
            height={row * 0.92}
            sinceMs={sinceMs}
            tone={index}
          />
        </div>
      ))}
    </div>
  );
}

export function Captions() {
  const { height, tall } = useFrame();
  const bounce = useBounce();
  const phrase = usePhrase({ words: tall ? 3 : 5, chars: tall ? 14 : 30, lines: tall ? 2 : 1 });
  if (!phrase) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: 50,
        right: tall ? 120 : 50,
        bottom: tall ? height * 0.27 : 90,
        textAlign: "center",
        fontFamily: `"${family}"`,
        fontWeight: 900,
        fontSize: tall ? 98 : 82,
        lineHeight: 1.24,
        wordSpacing: "0.16em",
      }}
    >
      {phrase.words.map(({ text, active, sinceMs }, index) => (
        <span key={`${phrase.index}-${index}`}>
          <span
            style={{
              display: "inline-block",
              margin: "0 0.08em",
              color: active ? colors.accent : colors.white,
              transform: active
                ? `scale(${1 + 0.14 * (1 - Math.abs(1 - bounce(sinceMs)))}) rotate(-2deg)`
                : "none",
              ...extrude(colors.navy, 13, colors.navy),
            }}
          >
            {text}
          </span>{" "}
        </span>
      ))}
    </div>
  );
}

export function BrollFrame({ cutaway: { rect } }: BrollFrameProps) {
  return (
    <div
      style={{
        position: "absolute",
        left: rect.x - 30,
        top: rect.y - 30,
        width: rect.width + 60,
        height: rect.height + 60,
        boxSizing: "border-box",
        border: `30px solid ${colors.violet}`,
        borderRadius: 64,
        boxShadow: `0 28px 0 ${colors.violetDark}`,
      }}
    />
  );
}
