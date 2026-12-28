import type { ReactNode } from "react";
import { Easing } from "remotion";
import {
  between,
  FitBlock,
  Grain,
  Ink,
  jitter,
  ramp,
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
  accent: "#D7263D",
  desk: "#2347B8",
  deskDark: "#1A3796",
  card: "#FBFAF4",
  rule: "#A9C3E8",
  ink: "#1B2A5C",
  yellow: "#FFDF5C",
  mint: "#A9E0C0",
  coral: "#FFAB91",
  tape: "#141414",
};
const hand = "Caveat";
const label = "PT Mono";
export const tokens = { colors, fonts: { display: hand, body: label } };

const land = Easing.out(Easing.back(1.4));
const SHADOW = "0 3px 3px #0B1B5240, 14px 26px 34px #0B1B5266";

export function usePrint(board: number): Box & { turn: number; border: number } {
  const frame = useFrame();
  const { width, height, tall } = frame;
  const lying = tall
    ? { x: 110, y: height * 0.45, width: width - 260, height: height * 0.33 }
    : { x: width * 0.51, y: 110, width: width * 0.43, height: height * 0.74 };
  return { ...between(frame, lying, board), turn: board * 2.4, border: board * 24 };
}

export function useSheet(): Box {
  const { width, height, tall } = useFrame();
  return tall
    ? { x: 90, y: 250, width: width - 230, height: height * 0.255 }
    : { x: 90, y: 130, width: width * 0.4, height: height * 0.66 };
}

export function Desk() {
  const { width, height, tall } = useFrame();
  return (
    <>
      <Grain color={colors.deskDark} amount={0.9} frequency={[0.012, 0.5]} octaves={3} />
      <Grain color="#6E8BE8" amount={0.35} frequency={0.9} bite={0.55} />
      <div
        style={{
          position: "absolute",
          left: tall ? width - 170 : width * 0.46,
          top: tall ? 330 : height - 118,
          transform: tall ? "rotate(82deg)" : "rotate(-4deg)",
          transformOrigin: "0 50%",
        }}
      >
        <Pencil />
      </div>
    </>
  );
}

function Pencil() {
  return (
    <div style={{ display: "flex", height: 30, filter: "drop-shadow(8px 14px 8px #0B1B5280)" }}>
      <div style={{ width: 34, backgroundColor: "#E8848F", borderRadius: "9px 0 0 9px" }} />
      <div style={{ width: 30, backgroundColor: "#C9CDD3" }} />
      <div
        style={{
          width: 430,
          background: "linear-gradient(#F0B323 0 34%, #FFCB3D 34% 68%, #D99A12 68%)",
        }}
      />
      <div
        style={{
          width: 66,
          clipPath: "polygon(0 0, 100% 50%, 0 100%)",
          background: "linear-gradient(90deg, #EBC9A0 0 68%, #2A2A2A 68%)",
        }}
      />
    </div>
  );
}

function Tape({ x, y, turn }: { x: number; y: number; turn: number }) {
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: 150,
        height: 44,
        transform: `rotate(${turn}deg)`,
        backgroundColor: "#F4EFD8B8",
        clipPath:
          "polygon(0 0, 100% 0, 98% 20%, 100% 40%, 98% 60%, 100% 80%, 98% 100%, 0 100%, 2% 80%, 0 60%, 2% 40%, 0 20%)",
      }}
    />
  );
}

function Lying({
  box,
  turn,
  sinceMs,
  color,
  children,
}: {
  box: Box;
  turn: number;
  sinceMs: number;
  color: string;
  children: ReactNode;
}) {
  const down = land(ramp(sinceMs, 340));
  if (sinceMs < 0) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: box.x,
        top: box.y,
        width: box.width,
        height: box.height,
        transform: `rotate(${turn + (1 - down) * 7}deg) scale(${1.25 - 0.25 * down})`,
        backgroundColor: color,
        boxShadow: SHADOW,
        color: colors.ink,
      }}
    >
      {children}
    </div>
  );
}

export function Captions() {
  const { height, tall } = useFrame();
  const phrase = usePhrase({ words: 6, chars: tall ? 18 : 32, lines: tall ? 2 : 1 });
  if (!phrase) return null;
  const rows = tall ? split(phrase.words, 18) : [phrase.words];
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: tall ? height * 0.28 : 70,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 12,
      }}
    >
      {rows.map((row, index) => (
        <div
          key={`${phrase.index}-${index}`}
          style={{
            padding: "12px 30px",
            backgroundColor: colors.tape,
            boxShadow: "inset 0 3px 0 #FFFFFF26, inset 0 -3px 0 #00000080, 0 8px 14px #00000059",
            borderRadius: 4,
            transform: `rotate(${jitter(`${phrase.index}-${index}`, 1.1)}deg)`,
            fontFamily: `"${label}"`,
            fontSize: tall ? 58 : 52,
            letterSpacing: "0.1em",
            color: "#FFFFFF",
            textShadow: "0 2px 0 #00000099, 0 -1px 0 #FFFFFF80",
            textTransform: "uppercase",
            whiteSpace: "pre",
          }}
        >
          {row.map(({ text }) => text).join(" ")}
        </div>
      ))}
    </div>
  );
}

function split<Word extends { text: string }>(words: Word[], chars: number): Word[][] {
  const rows: Word[][] = [];
  let used = 0;
  for (const word of words) {
    const row = rows[rows.length - 1];
    if (row && used + word.text.length + 1 <= chars) {
      row.push(word);
      used += word.text.length + 1;
    } else {
      rows.push([word]);
      used = word.text.length;
    }
  }
  return rows;
}

export function Title({ text, timeMs }: TitleProps) {
  const box = useSheet();
  const line = 66;
  return (
    <Lying box={box} turn={-2.6} sinceMs={timeMs + 340} color={colors.card}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `repeating-linear-gradient(transparent 0 ${line - 3}px, ${colors.rule} ${line - 3}px ${line}px)`,
          backgroundPosition: `0 ${line}px`,
          backgroundRepeat: "no-repeat",
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: line * 1.45,
          height: 4,
          backgroundColor: "#E46A76",
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 50,
          right: 40,
          top: line * 1.4,
          bottom: 20,
          display: "flex",
          alignItems: "center",
        }}
      >
        <FitBlock
          text={text}
          width={box.width - 90}
          height={box.height - line * 1.4 - 30}
          maxSize={220}
          family={hand}
          weight={700}
          lineHeight={0.86}
        />
      </div>
      <Tape x={box.width / 2 - 75} y={-24} turn={-3} />
    </Lying>
  );
}

export function StatCard({ value, label: under, timeMs }: StatCardProps) {
  const sheet = useSheet();
  const side = Math.min(sheet.width * 0.92, sheet.height * 0.96);
  const box = {
    x: sheet.x + (sheet.width - side) / 2,
    y: sheet.y + (sheet.height - side) / 2,
    width: side,
    height: side,
  };
  const circled = ramp(timeMs - 420, 520);
  return (
    <Lying box={box} turn={-3.4} sinceMs={timeMs} color={colors.yellow}>
      <Ink>
        <Stroke
          d={sketchLoop(
            { x: side * 0.1, y: side * 0.13, width: side * 0.8, height: side * 0.5 },
            "stat",
            9,
          )}
          color={colors.accent}
          width={11}
          shown={circled}
        />
      </Ink>
      <div
        style={{ position: "absolute", left: 0, right: 0, top: side * 0.17, textAlign: "center" }}
      >
        <FitBlock
          text={value}
          width={side * 0.66}
          height={side * 0.42}
          maxSize={360}
          family={hand}
          weight={700}
          lineHeight={0.95}
          style={{ margin: "0 auto" }}
        />
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: side * 0.08,
          textAlign: "center",
        }}
      >
        <FitBlock
          text={under}
          width={side * 0.84}
          height={side * 0.24}
          maxSize={104}
          family={hand}
          weight={600}
          lineHeight={0.86}
          style={{ margin: "0 auto" }}
        />
      </div>
    </Lying>
  );
}

const NOTES = [colors.yellow, colors.mint, colors.coral];

export function Points({ heading, items }: PointsProps) {
  const { tall } = useFrame();
  const sheet = useSheet();
  const top = heading ? (tall ? 96 : 120) : 0;
  const columns = tall ? items.length : items.length > 3 ? 2 : 1;
  const rows = Math.ceil(items.length / columns);
  const cell = { width: sheet.width / columns, height: (sheet.height - top + 60) / rows };
  return (
    <>
      {heading && (
        <div
          style={{
            position: "absolute",
            left: sheet.x,
            top: sheet.y - 30,
            color: "#FFFFFF",
            transform: "rotate(-2deg)",
          }}
        >
          <FitBlock
            text={heading}
            width={sheet.width}
            height={top}
            maxSize={120}
            family={hand}
            weight={700}
          />
        </div>
      )}
      {items.map(({ text, sinceMs }, index) => {
        const column = index % columns;
        const row = Math.floor(index / columns);
        const box = {
          x: sheet.x + column * cell.width + (columns === 1 ? (index % 2) * 70 : 0),
          y: sheet.y + top + row * cell.height,
          width: cell.width * (columns === 1 ? 0.86 : 0.93),
          height: cell.height * 0.9,
        };
        return (
          <Lying
            key={text}
            box={box}
            turn={jitter(`note-${index}`, 3.6)}
            sinceMs={sinceMs}
            color={NOTES[index % NOTES.length] ?? colors.yellow}
          >
            <div
              style={{
                position: "absolute",
                inset: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                textAlign: "center",
              }}
            >
              <FitBlock
                text={text}
                width={box.width - 50}
                height={box.height - 30}
                maxSize={118}
                family={hand}
                weight={700}
                lineHeight={0.88}
              />
            </div>
          </Lying>
        );
      })}
    </>
  );
}

export function BrollFrame({ cutaway: { rect } }: BrollFrameProps) {
  return (
    <>
      <div
        style={{
          position: "absolute",
          left: rect.x - 20,
          top: rect.y - 20,
          width: rect.width + 40,
          height: rect.height + 40,
          boxSizing: "border-box",
          border: `20px solid ${colors.card}`,
          boxShadow: SHADOW,
        }}
      />
      <Tape x={rect.x + rect.width / 2 - 75} y={rect.y - 44} turn={2} />
    </>
  );
}

export function PrintEdge({ border }: { border: number }) {
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        boxShadow: `inset 0 0 0 ${border}px ${colors.card}`,
      }}
    />
  );
}

export const printShadow = SHADOW;
