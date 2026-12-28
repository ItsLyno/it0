import type { ReactNode } from "react";
import { random } from "remotion";
import {
  FitBlock,
  fitLines,
  Grain,
  ramp,
  useFrame,
  usePhrase,
  type Box,
  type BrollFrameProps,
  type PointsProps,
  type StatCardProps,
  type TitleProps,
} from "@studio/kit";

const colors = { accent: "#D92B2B", ink: "#1C1B1A", paper: "#FBFAF6", faint: "#8C8983" };
const family = "PT Mono";
export const tokens = { colors, fonts: { display: family, body: family } };

const TOOTH = 22;

function usePlace(): { x: number; width: number; bottom: number; turn: number } {
  const { width, height, tall } = useFrame();
  return tall
    ? { x: 130, width: 720, bottom: height * 0.75, turn: -1.6 }
    : { x: width - 760, width: 640, bottom: height - 90, turn: 1.4 };
}

function Receipt({
  height,
  sinceMs,
  children,
}: {
  height: number;
  sinceMs: number;
  children: ReactNode;
}) {
  const { x, width, bottom, turn } = usePlace();
  const printed = Math.ceil(ramp(sinceMs, 420) * 10) / 10;
  const teeth = Math.round(width / TOOTH);
  const edge = (y: number, dip: number) =>
    Array.from({ length: teeth * 2 + 1 }, (_, index) => {
      const across = (index / (teeth * 2)) * width;
      return `${across.toFixed(1)}px ${y + (index % 2 === 0 ? 0 : dip)}px`;
    });
  const outline = [
    ...edge(TOOTH * 0.5, -TOOTH * 0.5),
    ...edge(height - TOOTH * 0.5, TOOTH * 0.5).toReversed(),
  ];
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: bottom - height,
        width,
        height,
        transform: `rotate(${turn}deg)`,
        filter: "drop-shadow(0 14px 22px #00000073)",
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          clipPath: `inset(${(1 - printed) * 100}% -40px -40px -40px)`,
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundColor: colors.paper,
            clipPath: `polygon(${outline.join(", ")})`,
            color: colors.ink,
            fontFamily: `"${family}"`,
            padding: "46px 44px",
            boxSizing: "border-box",
          }}
        >
          <Grain color="#6E6A60" amount={0.14} frequency={0.9} />
          <div style={{ position: "relative" }}>{children}</div>
        </div>
      </div>
    </div>
  );
}

function Rule({ sign = "-" }: { sign?: string }) {
  return (
    <div
      style={{
        height: 40,
        overflow: "hidden",
        fontSize: 34,
        lineHeight: "40px",
        color: colors.faint,
        whiteSpace: "nowrap",
      }}
    >
      {sign.repeat(60)}
    </div>
  );
}

function Barcode({ width }: { width: number }) {
  return (
    <div
      style={{ display: "flex", justifyContent: "space-between", width, height: 84, marginTop: 14 }}
    >
      {Array.from({ length: 58 }, (_, index) => (
        <div
          key={index}
          style={{ width: 2 + Math.floor(random(`b${index}`) * 7), backgroundColor: colors.ink }}
        />
      ))}
    </div>
  );
}

export function Title({ text, timeMs }: TitleProps) {
  const { width } = usePlace();
  const room = width - 88;
  const { size, lines } = fitLines({
    text: text.toUpperCase(),
    width: room,
    height: 380,
    maxSize: 96,
    family,
    weight: 400,
    lineHeight: 1.16,
  });
  const body = lines.length * size * 1.16;
  return (
    <Receipt height={body + 92 + 80 + 98} sinceMs={timeMs + 420}>
      <Rule sign="*" />
      <div style={{ fontSize: size, lineHeight: 1.16, textAlign: "center", whiteSpace: "nowrap" }}>
        {lines.map((line) => (
          <div key={line}>{line}</div>
        ))}
      </div>
      <Rule sign="*" />
      <Barcode width={room} />
    </Receipt>
  );
}

export function StatCard({ value, label, timeMs }: StatCardProps) {
  const { width } = usePlace();
  const room = width - 88;
  const stamped = timeMs > 620;
  return (
    <Receipt height={560} sinceMs={timeMs}>
      <FitBlock
        text={label}
        width={room}
        height={88}
        maxSize={58}
        family={family}
        weight={400}
        style={{ height: 80 }}
      />
      <Rule sign="=" />
      <div
        style={{ height: 290, display: "flex", alignItems: "center", justifyContent: "flex-end" }}
      >
        <FitBlock
          text={value}
          width={room}
          height={280}
          maxSize={300}
          family={family}
          weight={400}
          lineHeight={1}
          tracking={-0.05}
        />
      </div>
      <Rule sign="=" />
      {stamped && (
        <svg
          width={room}
          height={360}
          viewBox="0 0 552 360"
          style={{ position: "absolute", left: 0, top: 80, overflow: "visible" }}
        >
          <ellipse
            cx={room - 236}
            cy={190}
            rx={248}
            ry={138}
            fill="none"
            stroke={colors.accent}
            strokeWidth={9}
            transform={`rotate(-7 ${room - 236} 190)`}
            opacity={0.88}
          />
        </svg>
      )}
    </Receipt>
  );
}

export function Points({ heading, items, timeMs }: PointsProps) {
  const { width } = usePlace();
  const room = width - 88;
  const row = 104;
  const head = heading ? 128 : 0;
  return (
    <Receipt height={92 + head + row * items.length + 40 + 98} sinceMs={timeMs}>
      {heading && (
        <>
          <FitBlock
            text={heading.toUpperCase()}
            width={room}
            height={80}
            maxSize={62}
            family={family}
            weight={400}
            style={{ textAlign: "center", height: 84 }}
          />
          <Rule />
        </>
      )}
      {items.map(({ text, sinceMs }, index) => {
        const letters = Math.ceil(ramp(sinceMs, 420) * text.length);
        const { size, lines } = fitLines({
          text,
          width: room - 76,
          height: row,
          maxSize: 52,
          family,
          weight: 400,
          lineHeight: 0.98,
        });
        const flat = lines.join("\n");
        return (
          <div
            key={text}
            style={{
              height: row,
              display: "flex",
              alignItems: "center",
              fontSize: size,
              lineHeight: 0.98,
            }}
          >
            <span style={{ width: 76, color: sinceMs >= 0 ? colors.accent : colors.faint }}>
              {index + 1}.
            </span>
            <span style={{ whiteSpace: "pre" }}>{flat.slice(0, sinceMs >= 0 ? letters : 0)}</span>
          </div>
        );
      })}
      <Rule />
      <Barcode width={room} />
    </Receipt>
  );
}

export function Captions() {
  const { height, tall } = useFrame();
  const phrase = usePhrase({ words: 6, chars: tall ? 22 : 40, lines: tall ? 2 : 1 });
  if (!phrase) return null;
  const letters = phrase.words
    .filter(({ said }) => said)
    .map(({ text }) => text)
    .join(" ");
  return (
    <div
      style={{
        position: "absolute",
        left: tall ? 70 : 0,
        right: tall ? 130 : 0,
        bottom: tall ? height * 0.27 : 84,
        textAlign: "center",
        fontFamily: `"${family}"`,
        fontSize: tall ? 58 : 52,
        lineHeight: 1.5,
        color: colors.ink,
      }}
    >
      <span
        style={{
          backgroundColor: colors.paper,
          padding: "0.16em 0.5em",
          boxDecorationBreak: "clone",
          WebkitBoxDecorationBreak: "clone",
        }}
      >
        {letters}
      </span>
    </div>
  );
}

export function BrollFrame({ cutaway: { rect } }: BrollFrameProps) {
  const box: Box = rect;
  return (
    <div
      style={{
        position: "absolute",
        left: box.x,
        top: box.y,
        width: box.width,
        height: box.height,
        boxShadow: `inset 0 0 0 14px ${colors.paper}, 0 14px 26px #00000066`,
      }}
    />
  );
}
