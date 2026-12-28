import { Easing } from "remotion";
import {
  between,
  FitBlock,
  fitLines,
  jitter,
  ramp,
  useFrame,
  useHold,
  usePhrase,
  type Box,
  type BrollFrameProps,
  type PointsProps,
  type StatCardProps,
  type TitleProps,
} from "@studio/kit";

const colors = {
  accent: "#FF8DBB",
  wine: "#6B0F2F",
  cream: "#FFF3E2",
  tomato: "#F2432B",
  butter: "#FFD35C",
};
const display = "Dela Gothic One";
const body = "Rubik";
export const tokens = { colors, fonts: { display, body } };

const pop = Easing.out(Easing.back(2));
const BUMP = 108;

export function usePanel(board: number): { panel: Box; face: Box; text: Box } {
  const frame = useFrame();
  const { width, height, tall } = frame;
  if (tall) {
    const top = height * 0.43;
    return {
      panel: { x: 0, y: -(top + BUMP) * (1 - board), width, height: top },
      face: between(frame, { x: 0, y: top, width, height: height - top }, board),
      text: { x: 70, y: 210, width: width - 170, height: top - 240 },
    };
  }
  const split = width * 0.46;
  return {
    panel: { x: -(split + BUMP) * (1 - board), y: 0, width: split, height },
    face: between(frame, { x: split, y: 0, width: width - split, height }, board),
    text: { x: 80, y: 110, width: split - 130, height: height - 220 },
  };
}

export function Panel({ board }: { board: number }) {
  const { tall } = useFrame();
  const { panel } = usePanel(board);
  const length = tall ? panel.width : panel.height;
  const bumps = Math.round(length / BUMP);
  const size = length / bumps;
  return (
    <div
      style={{
        position: "absolute",
        left: panel.x,
        top: panel.y,
        width: panel.width,
        height: panel.height,
        backgroundColor: colors.accent,
      }}
    >
      {Array.from({ length: bumps }, (_, index) => (
        <div
          key={index}
          style={{
            position: "absolute",
            width: size + 1,
            height: size + 1,
            borderRadius: size,
            backgroundColor: colors.accent,
            left: tall ? index * size : panel.width - size / 2,
            top: tall ? panel.height - size / 2 : index * size,
          }}
        />
      ))}
    </div>
  );
}

function Daisy({
  size,
  turn,
  petals = colors.cream,
}: {
  size: number;
  turn: number;
  petals?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="-50 -50 100 100"
      style={{ transform: `rotate(${turn}deg)`, flexShrink: 0 }}
    >
      {Array.from({ length: 8 }, (_, index) => (
        <ellipse
          key={index}
          cx={0}
          cy={-29}
          rx={13.5}
          ry={20}
          fill={petals}
          transform={`rotate(${index * 45})`}
        />
      ))}
      <circle r={14} fill={colors.butter} />
    </svg>
  );
}

export function Title({ text, timeMs }: TitleProps) {
  const { text: box } = usePanel(1);
  const beat = useHold(4);
  const { size, lines } = fitLines({
    text,
    width: box.width,
    height: box.height,
    maxSize: 180,
    family: display,
    weight: 400,
    lineHeight: 1.06,
    tracking: -0.02,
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
        color: colors.wine,
        fontFamily: `"${display}"`,
        fontSize: size,
        lineHeight: 1.06,
        letterSpacing: "-0.02em",
        whiteSpace: "nowrap",
      }}
    >
      {lines.map((line, index) => (
        <div
          key={line}
          style={{
            transform: `translateY(${(1 - pop(ramp(timeMs + 80 - index * 60, 320))) * 22}px)`,
          }}
        >
          {line}
        </div>
      ))}
      <div style={{ position: "absolute", right: -30, bottom: -20 }}>
        <Daisy size={210} turn={(beat % 2) * 14} />
      </div>
    </div>
  );
}

export function StatCard({ value, label, timeMs }: StatCardProps) {
  const { text: box } = usePanel(1);
  const beat = useHold(4);
  const size = Math.min(box.width * 0.62, box.height * 1.04);
  const shown = pop(ramp(timeMs, 360));
  const points = Array.from({ length: 192 }, (_, index) => {
    const angle = (index / 192) * Math.PI * 2;
    const reach = 47 + 3 * Math.cos(angle * 12);
    return `${(Math.cos(angle) * reach).toFixed(2)},${(Math.sin(angle) * reach).toFixed(2)}`;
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
        alignItems: "center",
        gap: 30,
        flexWrap: "wrap",
        alignContent: "center",
      }}
    >
      <div
        style={{ position: "relative", width: size, height: size, transform: `scale(${shown})` }}
      >
        <svg
          width={size}
          height={size}
          viewBox="-50 -50 100 100"
          style={{ position: "absolute", inset: 0, transform: `rotate(${(beat % 2) * 8}deg)` }}
        >
          <polygon
            points={points.join(" ")}
            fill={colors.tomato}
            stroke={colors.tomato}
            strokeWidth={2}
            strokeLinejoin="round"
          />
        </svg>
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <FitBlock
            text={value}
            width={size * 0.76}
            height={size * 0.5}
            maxSize={260}
            family={display}
            weight={400}
            lineHeight={1.1}
            tracking={-0.03}
            style={{ color: colors.cream, transform: "rotate(-7deg)" }}
          />
        </div>
      </div>
      <FitBlock
        text={label}
        width={Math.max(260, box.width - size - 34)}
        height={box.height * 0.6}
        maxSize={78}
        family={body}
        weight={800}
        lineHeight={1.02}
        tracking={-0.03}
        style={{ color: colors.wine }}
      />
    </div>
  );
}

export function Points({ heading, items }: PointsProps) {
  const { text: box } = usePanel(1);
  const beat = useHold(4);
  const top = heading ? Math.min(130, box.height * 0.26) : 0;
  const row = Math.min(170, (box.height - top) / items.length);
  return (
    <div
      style={{
        position: "absolute",
        left: box.x,
        top: box.y,
        width: box.width,
        color: colors.wine,
      }}
    >
      {heading && (
        <FitBlock
          text={heading}
          width={box.width}
          height={top - 20}
          maxSize={92}
          family={display}
          weight={400}
          lineHeight={1.05}
          tracking={-0.02}
          style={{ height: top }}
        />
      )}
      {items.map(({ text, sinceMs }, index) => {
        const shown = pop(ramp(sinceMs, 320));
        return (
          <div key={text} style={{ height: row, display: "flex", alignItems: "center", gap: 22 }}>
            <div style={{ transform: `scale(${sinceMs < 0 ? 0 : shown})` }}>
              <Daisy size={row * 0.76} turn={((beat + index) % 2) * 16} />
            </div>
            <div
              style={{ opacity: sinceMs >= 0 ? 1 : 0, transform: `rotate(${jitter(index, 1)}deg)` }}
            >
              <FitBlock
                text={text}
                width={box.width - row * 0.76 - 24}
                height={row * 0.86}
                maxSize={78}
                family={body}
                weight={800}
                lineHeight={1}
                tracking={-0.035}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Captions() {
  const { height, tall } = useFrame();
  const phrase = usePhrase({ words: tall ? 3 : 5, chars: tall ? 15 : 32, lines: tall ? 2 : 1 });
  if (!phrase) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: 60,
        right: tall ? 130 : 60,
        bottom: tall ? height * 0.27 : 80,
        textAlign: "center",
        fontFamily: `"${display}"`,
        fontSize: tall ? 72 : 62,
        lineHeight: 1.42,
        transform: `scale(${0.92 + 0.08 * pop(ramp(phrase.sinceMs, 220))})`,
      }}
    >
      <span
        style={{
          color: colors.wine,
          backgroundColor: colors.accent,
          padding: "0.1em 0.42em 0.14em",
          borderRadius: "0.42em",
          boxDecorationBreak: "clone",
          WebkitBoxDecorationBreak: "clone",
        }}
      >
        {phrase.words.map(({ text }) => text).join(" ")}
      </span>
    </div>
  );
}

export function BrollFrame({ cutaway: { rect } }: BrollFrameProps) {
  return (
    <div
      style={{
        position: "absolute",
        left: rect.x - 20,
        top: rect.y - 20,
        width: rect.width + 40,
        height: rect.height + 40,
        boxSizing: "border-box",
        border: `26px dotted ${colors.accent}`,
        boxShadow: `inset 0 0 0 12px ${colors.accent}`,
      }}
    />
  );
}
