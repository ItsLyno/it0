import type { CSSProperties, ReactNode } from "react";
import {
  between,
  FitBlock,
  Grain,
  grain,
  Ink,
  ramp,
  sketchLine,
  sketchLoop,
  Stroke,
  useFrame,
  usePhrase,
  type Box,
  type BrollFrameProps,
  type PointsProps,
  type StatCardProps,
  type TitleProps,
} from "@studio/kit";

const colors = {
  accent: "#FFD66B",
  board: "#23513F",
  boardDark: "#1A4031",
  chalk: "#F4F3EA",
  pink: "#FF9FA8",
  wood: "#A8713F",
  woodDark: "#7D4F27",
};
const family = "Neucha";
export const tokens = { colors, fonts: { display: family, body: family } };

const RAIL = 34;

const chalky: CSSProperties = {
  maskImage: grain({ amount: 1.6, bite: 0.24, frequency: 0.55, octaves: 2, seed: 4 }),
  maskSize: "512px 512px",
};

export function useClass(board: number): {
  photo: Box & { turn: number };
  teacher: Box;
  text: Box;
} {
  const frame = useFrame();
  const { width, height, tall } = frame;
  const pinned = tall
    ? { x: 150, y: height * 0.47, width: width - 330, height: height * 0.29 }
    : { x: 110, y: 150, width: width * 0.32, height: height * 0.64 };
  return {
    photo: { ...between(frame, pinned, board), turn: board * -1.8 },
    teacher: tall
      ? { x: 0, y: height * 0.42, width, height: height * 0.58 }
      : { x: -40, y: height * 0.08, width: width * 0.5, height: height * 0.92 },
    text: tall
      ? { x: 90, y: 250, width: width - 220, height: height * 0.2 }
      : { x: width * 0.47, y: 110, width: width * 0.45, height: height - 250 },
  };
}

export function Board() {
  return (
    <>
      <Grain color={colors.boardDark} amount={0.8} frequency={0.006} octaves={3} scale={2.4} />
      <Grain
        color="#DCE8DF"
        amount={0.16}
        bite={0.52}
        frequency={[0.004, 0.12]}
        octaves={4}
        scale={2}
      />
    </>
  );
}

export function Rails() {
  const { width, height } = useFrame();
  const plank = (box: Box, across: boolean) => (
    <div
      style={{
        position: "absolute",
        left: box.x,
        top: box.y,
        width: box.width,
        height: box.height,
        backgroundColor: colors.wood,
        boxShadow: "0 4px 12px #00000073, inset 0 0 0 2px #0000001F",
      }}
    >
      <Grain
        color={colors.woodDark}
        amount={0.9}
        frequency={across ? [0.01, 0.35] : [0.35, 0.01]}
        octaves={3}
      />
    </div>
  );
  return (
    <>
      {plank({ x: 0, y: 0, width: RAIL, height }, false)}
      {plank({ x: width - RAIL, y: 0, width: RAIL, height }, false)}
      {plank({ x: 0, y: 0, width, height: RAIL }, true)}
      {plank({ x: 0, y: height - RAIL * 1.5, width, height: RAIL * 1.5 }, true)}
      <div
        style={{
          position: "absolute",
          left: width * 0.12,
          bottom: RAIL * 1.5,
          width: 92,
          height: 16,
          borderRadius: 5,
          backgroundColor: colors.chalk,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: width * 0.12 + 116,
          bottom: RAIL * 1.5,
          width: 58,
          height: 16,
          borderRadius: 5,
          backgroundColor: colors.pink,
        }}
      />
    </>
  );
}

export function Magnets() {
  const dot = (style: CSSProperties, color: string) => (
    <div
      style={{
        position: "absolute",
        width: 38,
        height: 38,
        borderRadius: 38,
        backgroundColor: color,
        boxShadow: "inset -5px -6px 0 #0000002E, 3px 6px 7px #00000066",
        ...style,
      }}
    />
  );
  return (
    <>
      {dot({ left: 14, top: 14 }, "#D8433B")}
      {dot({ right: 14, top: 14 }, "#2F6FB5")}
    </>
  );
}

function Written({ box, children }: { box: Box; children: ReactNode }) {
  return (
    <div
      style={{
        position: "absolute",
        left: box.x,
        top: box.y,
        width: box.width,
        height: box.height,
        color: colors.chalk,
        fontFamily: `"${family}"`,
        ...chalky,
      }}
    >
      {children}
    </div>
  );
}

const wiped = (shown: number): CSSProperties => ({
  clipPath: `inset(-20% ${(1 - shown) * 100}% -20% -5%)`,
});

export function Title({ text, timeMs }: TitleProps) {
  const { text: box } = useClass(1);
  const under = ramp(timeMs - 250, 380);
  return (
    <Written box={box}>
      <div style={{ height: "100%", display: "flex", alignItems: "center" }}>
        <div style={{ position: "relative" }}>
          <FitBlock
            text={text}
            width={box.width}
            height={box.height - 70}
            maxSize={210}
            family={family}
            weight={400}
            lineHeight={0.98}
          />
          <Ink style={{ top: "100%" }}>
            <Stroke
              d={sketchLine([0, 26], [box.width * 0.72, 14], "one", 7)}
              color={colors.accent}
              width={11}
              shown={under}
            />
            <Stroke
              d={sketchLine([box.width * 0.08, 50], [box.width * 0.6, 40], "two", 7)}
              color={colors.accent}
              width={9}
              shown={ramp(timeMs - 520, 320)}
            />
          </Ink>
        </div>
      </div>
    </Written>
  );
}

export function StatCard({ value, label, timeMs }: StatCardProps) {
  const { text: box } = useClass(1);
  const high = box.height * 0.62;
  return (
    <Written box={box}>
      <Ink>
        <Stroke
          d={sketchLoop(
            { x: box.width * 0.04, y: 26, width: box.width * 0.88, height: high - 20 },
            "ring",
            12,
          )}
          color={colors.pink}
          width={12}
          shown={ramp(timeMs - 480, 620)}
        />
      </Ink>
      <div
        style={{
          height: high,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          paddingTop: 20,
          ...wiped(ramp(timeMs, 460)),
        }}
      >
        <FitBlock
          text={value}
          width={box.width * 0.7}
          height={high * 0.86}
          maxSize={440}
          family={family}
          weight={400}
          lineHeight={0.95}
        />
      </div>
      <div style={{ marginTop: 40, ...wiped(ramp(timeMs - 700, 460)) }}>
        <FitBlock
          text={label}
          width={box.width}
          height={box.height - high - 50}
          maxSize={104}
          family={family}
          weight={400}
          lineHeight={0.95}
          style={{ textAlign: "center" }}
        />
      </div>
    </Written>
  );
}

export function Points({ heading, items }: PointsProps) {
  const { text: box } = useClass(1);
  const top = heading ? Math.min(170, box.height * 0.26) : 0;
  const row = Math.min(210, (box.height - top) / items.length);
  return (
    <Written box={box}>
      {heading && (
        <div style={{ height: top, color: colors.accent }}>
          <FitBlock
            text={heading}
            width={box.width}
            height={top - 30}
            maxSize={124}
            family={family}
            weight={400}
            lineHeight={1}
          />
          <Ink style={{ top: top - 22 }}>
            <Stroke
              d={sketchLine([0, 0], [box.width * 0.62, -4], "head", 6)}
              color={colors.accent}
              width={8}
            />
          </Ink>
        </div>
      )}
      {items.map(({ text, sinceMs }, index) => {
        if (sinceMs < 0) return null;
        const size = Math.min(76, row * 0.58);
        const middle = row / 2;
        return (
          <div key={text} style={{ height: row, display: "flex", alignItems: "center" }}>
            <div style={{ position: "relative", width: size * 1.5, height: row, flexShrink: 0 }}>
              <Ink>
                <Stroke
                  d={sketchLoop(
                    { x: 4, y: middle - size / 2, width: size, height: size },
                    index,
                    4,
                  )}
                  color={colors.pink}
                  width={7}
                  shown={ramp(sinceMs, 260)}
                />
              </Ink>
              <span
                style={{
                  position: "absolute",
                  left: 4,
                  width: size,
                  top: middle - size * 0.42,
                  textAlign: "center",
                  fontSize: size * 0.76,
                  lineHeight: 1.1,
                }}
              >
                {index + 1}
              </span>
            </div>
            <div style={wiped(ramp(sinceMs - 120, 520))}>
              <FitBlock
                text={text}
                width={box.width - size * 1.6}
                height={row * 0.9}
                maxSize={108}
                family={family}
                weight={400}
                lineHeight={0.95}
              />
            </div>
          </div>
        );
      })}
    </Written>
  );
}

export function Captions() {
  const { width, height, tall } = useFrame();
  const phrase = usePhrase({ words: 7, chars: tall ? 20 : 40, lines: tall ? 2 : 1 });
  if (!phrase) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: tall ? 60 : width * 0.16,
        width: tall ? width - 160 : width * 0.68,
        bottom: tall ? height * 0.27 : 56,
        padding: "20px 34px",
        boxSizing: "border-box",
        backgroundColor: colors.board,
        border: `10px solid ${colors.wood}`,
        boxShadow: "0 10px 22px #00000066",
        textAlign: "center",
      }}
    >
      <div
        style={{
          fontFamily: `"${family}"`,
          fontSize: tall ? 72 : 64,
          lineHeight: 1.05,
          color: colors.chalk,
          ...chalky,
        }}
      >
        {phrase.words
          .filter(({ said }) => said)
          .map(({ text, strong }, index) => (
            <span
              key={`${phrase.index}-${index}`}
              style={{ color: strong ? colors.accent : colors.chalk }}
            >
              {text}{" "}
            </span>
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
        top: rect.y,
        width: rect.width,
        height: rect.height,
        boxSizing: "border-box",
        border: "14px solid #FBFAF4",
        boxShadow: "6px 14px 22px #00000073",
      }}
    >
      <Magnets />
    </div>
  );
}
