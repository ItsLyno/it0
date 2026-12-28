import type { CSSProperties, ReactNode } from "react";
import { random } from "remotion";
import {
  bare,
  FitBlock,
  fitLines,
  Grain,
  jitter,
  torn,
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
  accent: "#D9341C",
  kraft: "#D8C3A0",
  cream: "#F3EBDA",
  ink: "#16130F",
  blue: "#2F5D8C",
  mustard: "#E3A72F",
};
export const tokens = { colors, fonts: { display: "Dela Gothic One", body: "PT Mono" } };

const BEATS = 8;
const LETTERS = [
  { family: "Dela Gothic One", weight: 400, paper: colors.ink, ink: colors.cream },
  { family: "Prata", weight: 400, paper: colors.cream, ink: colors.ink },
  { family: "Sofia Sans Extra Condensed", weight: 900, paper: colors.accent, ink: colors.cream },
  { family: "Rubik", weight: 900, paper: colors.mustard, ink: colors.ink },
  { family: "PT Mono", weight: 400, paper: "#FFFFFF", ink: colors.ink },
] as const;

function Scrap({
  width,
  height,
  color,
  seed,
  turn = 0,
  depth = 9,
  children,
  style,
}: {
  width: number;
  height: number;
  color: string;
  seed: string;
  turn?: number;
  depth?: number;
  children?: ReactNode;
  style?: CSSProperties;
}) {
  const beat = useHold(BEATS);
  const shake = jitter(`${seed}-${Math.floor(beat / 2)}`, 0.5);
  return (
    <div
      style={{
        width,
        height,
        transform: `rotate(${turn + shake}deg)`,
        filter: "drop-shadow(3px 7px 5px #00000066)",
        ...style,
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundColor: "#FFFFFF",
          clipPath: torn({ width, height, seed, depth }),
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundColor: color,
          clipPath: torn({ width, height, seed: `${seed}-face`, depth: depth * 2 }),
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Grain color="#000000" amount={0.12} frequency={0.7} />
        {children}
      </div>
    </div>
  );
}

export function useTable(): { person: Box; text: Box } {
  const { width, height, tall } = useFrame();
  return tall
    ? {
        person: { x: 0, y: height * 0.42, width, height: height * 0.58 },
        text: { x: 50, y: 230, width: width - 130, height: height * 0.29 },
      }
    : {
        person: { x: width * 0.47, y: 40, width: width * 0.53, height: height - 40 },
        text: { x: 70, y: 80, width: width * 0.5, height: height - 170 },
      };
}

export function Table() {
  const { width, height, tall } = useFrame();
  const { person } = useTable();
  const red = tall
    ? { x: -60, y: height * 0.55, width: width + 120, height: height * 0.5 }
    : { x: width * 0.55, y: -60, width: width * 0.36, height: height + 120 };
  return (
    <>
      <Grain color="#8A6B3E" amount={0.55} frequency={[0.35, 0.5]} octaves={4} />
      <div style={{ position: "absolute", left: red.x, top: red.y }}>
        <Scrap
          width={red.width}
          height={red.height}
          color={colors.accent}
          seed="red"
          depth={20}
          turn={tall ? -3 : 3}
        />
      </div>
      <div style={{ position: "absolute", left: person.x - 30, top: height - 150 }}>
        <Scrap
          width={person.width + 90}
          height={230}
          color={colors.blue}
          seed="blue"
          depth={16}
          turn={-2}
        />
      </div>
    </>
  );
}

export const cutOutStyle: CSSProperties = {
  filter:
    "grayscale(1) contrast(1.12) brightness(1.34) drop-shadow(7px 0 0 #fff) drop-shadow(-7px 0 0 #fff) drop-shadow(0 -7px 0 #fff) drop-shadow(6px 10px 6px #0008)",
};

function appear(sinceMs: number): CSSProperties {
  if (sinceMs < 0) return { visibility: "hidden" };
  return sinceMs < 125 ? { transform: "scale(1.16) rotate(-5deg)" } : {};
}

export function Title({ text, timeMs }: TitleProps) {
  const { text: box } = useTable();
  const { size, lines } = fitLines({
    text,
    width: box.width * 0.86,
    height: box.height * 0.8,
    maxSize: 150,
    family: "Dela Gothic One",
    weight: 400,
    lineHeight: 1.32,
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
        gap: size * 0.1,
      }}
    >
      {lines.map((line, row) => (
        <div
          key={line}
          style={{ display: "flex", gap: size * 0.14, marginLeft: (row % 2) * size * 0.4 }}
        >
          {line.split(" ").map((piece, column) => {
            const word = lines.slice(0, row).join(" ").split(" ").filter(Boolean).length + column;
            const letters = LETTERS[word % LETTERS.length] ?? LETTERS[0];
            const width = piece.length * size * 0.72 + size * 0.5;
            const height = size * 1.32;
            return (
              <div key={`${row}-${piece}`} style={appear(timeMs + 700 - word * 125)}>
                <Scrap
                  width={width}
                  height={height}
                  color={letters.paper}
                  seed={`title-${word}`}
                  turn={jitter(`turn-${word}`, 4)}
                >
                  <FitBlock
                    text={letters.weight === 900 ? piece.toUpperCase() : piece}
                    width={width - size * 0.42}
                    height={height * 0.86}
                    maxSize={size * 1.25}
                    family={letters.family}
                    weight={letters.weight}
                    lineHeight={1}
                    style={{ color: letters.ink, position: "relative" }}
                  />
                </Scrap>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

export function StatCard({ value, label, timeMs }: StatCardProps) {
  const { text: box } = useTable();
  const digits = [...value];
  const size = Math.min((box.width / Math.max(2, digits.length)) * 1.05, box.height * 0.62);
  return (
    <div style={{ position: "absolute", left: box.x, top: box.y, width: box.width }}>
      <div style={{ display: "flex", marginTop: (box.height - size * 1.5) / 2 }}>
        {digits.map((digit, index) => {
          const letters = LETTERS[(index * 2) % LETTERS.length] ?? LETTERS[0];
          const height = size * (1 + random(`d-${index}`) * 0.12);
          return (
            <div
              key={`${index}-${digit}`}
              style={{
                marginTop: jitter(`up-${index}`, 18),
                marginRight: -size * 0.04,
                ...appear(timeMs - index * 125),
              }}
            >
              <Scrap
                width={size * 0.92}
                height={height}
                color={letters.paper}
                seed={`digit-${index}`}
                turn={jitter(`digit-turn-${index}`, 6)}
              >
                <FitBlock
                  text={digit}
                  width={size * 0.72}
                  height={height * 0.9}
                  maxSize={size}
                  family={letters.family}
                  weight={letters.weight}
                  lineHeight={1}
                  style={{ color: letters.ink, position: "relative", textAlign: "center" }}
                />
              </Scrap>
            </div>
          );
        })}
      </div>
      <div style={{ marginTop: size * 0.12, ...appear(timeMs - digits.length * 125 - 60) }}>
        <Typed text={label} width={box.width * 0.86} height={96} seed="label" turn={-1.6} />
      </div>
    </div>
  );
}

function Typed({
  text,
  width,
  height,
  seed,
  turn,
  color = "#FFFFFF",
  ink = colors.ink,
}: {
  text: string;
  width: number;
  height: number;
  seed: string;
  turn: number;
  color?: string;
  ink?: string;
}) {
  return (
    <Scrap width={width} height={height} color={color} seed={seed} turn={turn}>
      <FitBlock
        text={text}
        width={width - 80}
        height={height * 0.8}
        maxSize={64}
        family="PT Mono"
        weight={400}
        lineHeight={1}
        style={{ color: ink, position: "relative" }}
      />
    </Scrap>
  );
}

export function Points({ heading, items }: PointsProps) {
  const { text: box } = useTable();
  const top = heading ? 170 : 0;
  const row = Math.min(190, (box.height - top) / items.length);
  const papers = ["#FFFFFF", colors.mustard, colors.cream];
  return (
    <div style={{ position: "absolute", left: box.x, top: box.y + 20 }}>
      {heading && (
        <Scrap
          width={box.width * 0.72}
          height={140}
          color={colors.ink}
          seed="heading"
          turn={-2.5}
          style={{ position: "relative", marginBottom: 30 }}
        >
          <FitBlock
            text={heading}
            width={box.width * 0.62}
            height={110}
            maxSize={92}
            family="Dela Gothic One"
            weight={400}
            lineHeight={1}
            style={{ color: colors.cream, position: "relative" }}
          />
        </Scrap>
      )}
      {items.map(({ text, sinceMs }, index) => (
        <div key={text} style={{ height: row, marginLeft: (index % 2) * 46, ...appear(sinceMs) }}>
          <Typed
            text={text}
            width={box.width * 0.88}
            height={row * 0.84}
            seed={`point-${index}`}
            turn={jitter(`point-turn-${index}`, 2.4)}
            color={papers[index % papers.length] ?? "#FFFFFF"}
          />
        </div>
      ))}
    </div>
  );
}

export function Captions() {
  const { height, tall } = useFrame();
  const phrase = usePhrase({ words: tall ? 3 : 5, chars: tall ? 20 : 34 });
  if (!phrase) return null;
  const size = tall ? 62 : 56;
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: tall ? height * 0.29 : 74,
        display: "flex",
        justifyContent: "center",
        gap: 10,
      }}
    >
      {phrase.words
        .filter(({ said }) => said)
        .map(({ text, strong, sinceMs }, index) => {
          const word = bare(text);
          return (
            <div key={`${phrase.index}-${index}`} style={appear(sinceMs)}>
              <Scrap
                width={word.length * size * 0.6 + 56}
                height={size * 1.55}
                color={strong ? colors.accent : "#FFFFFF"}
                seed={`${phrase.index}-${index}`}
                turn={jitter(`${phrase.index}-${index}-t`, 3)}
                depth={5}
              >
                <span
                  style={{
                    position: "relative",
                    fontFamily: '"PT Mono"',
                    fontSize: size,
                    color: strong ? "#FFFFFF" : colors.ink,
                  }}
                >
                  {word}
                </span>
              </Scrap>
            </div>
          );
        })}
    </div>
  );
}

export function BrollFrame({ cutaway: { rect, id } }: BrollFrameProps) {
  const edge = 26;
  const width = rect.width + edge * 2;
  const height = rect.height + edge * 2;
  const strip = (box: Box, side: string) => (
    <div style={{ position: "absolute", left: box.x, top: box.y }}>
      <Scrap width={box.width} height={box.height} color={colors.cream} seed={`${id}-${side}`} />
    </div>
  );
  return (
    <div style={{ position: "absolute", left: rect.x - edge, top: rect.y - edge, width, height }}>
      {strip({ x: 0, y: 0, width, height: edge * 2 }, "top")}
      {strip({ x: 0, y: height - edge * 2, width, height: edge * 2 }, "bottom")}
      {strip({ x: 0, y: 0, width: edge * 2, height }, "left")}
      {strip({ x: width - edge * 2, y: 0, width: edge * 2, height }, "right")}
    </div>
  );
}
