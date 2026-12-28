import type { ReactNode } from "react";
import {
  bare,
  FitText,
  useFrame,
  useHasPerson,
  usePhrase,
  type Box,
  type BrollFrameProps,
  type PointsProps,
  type StatCardProps,
  type TitleProps,
} from "@studio/kit";

const colors = { accent: "#F0142F", ink: "#0A0A0A", paper: "#F2F2F0" };
const family = "Sofia Sans Extra Condensed";
export const tokens = { colors, fonts: { display: family, body: family } };

export const grade = "grayscale(1) contrast(1.14) brightness(1.3)";

export function useSpread(): { person: Box; words: Box } {
  const { width, height, tall } = useFrame();
  const cutOut = useHasPerson();
  if (tall) {
    return {
      person: { x: 0, y: height * 0.34, width, height: height * 0.66 },
      words: { x: 44, y: cutOut ? 200 : height * 0.46, width: width - 88, height: height * 0.36 },
    };
  }
  return {
    person: { x: width * 0.48, y: 0, width: width * 0.52, height },
    words: { x: 56, y: 56, width: width * 0.5, height: height - 112 },
  };
}

function Stack({ children }: { children: ReactNode }) {
  const { words } = useSpread();
  return (
    <div
      style={{
        position: "absolute",
        left: words.x,
        top: words.y,
        width: words.width,
        height: words.height,
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        textTransform: "uppercase",
      }}
    >
      {children}
    </div>
  );
}

function Line({ text, color, tallest }: { text: string; color: string; tallest: number }) {
  const { words } = useSpread();
  return (
    <FitText
      text={text}
      width={words.width}
      maxSize={tallest * 1.18}
      family={family}
      weight={900}
      style={{ color, lineHeight: 0.8, marginBottom: "0.04em", textAlign: "left" }}
    />
  );
}

export function Title({ text, timeMs }: TitleProps) {
  const {
    words: { height },
  } = useSpread();
  const words = text.toUpperCase().split(/\s+/u);
  const lines = words.length > 4 ? pairs(words) : words;
  const shown = Math.max(1, Math.ceil((timeMs + 400) / 130));
  return (
    <Stack>
      {lines.slice(0, shown).map((line, index) => (
        <Line
          key={line}
          text={line}
          color={index % 2 === 0 ? colors.paper : colors.ink}
          tallest={height / Math.max(2, lines.length)}
        />
      ))}
    </Stack>
  );
}

function pairs(words: string[]): string[] {
  const lines: string[] = [];
  for (let index = 0; index < words.length; index += 2) {
    lines.push(words.slice(index, index + 2).join(" "));
  }
  return lines;
}

export function StatCard({ value, label, timeMs }: StatCardProps) {
  const {
    words: { height },
  } = useSpread();
  return (
    <Stack>
      <Line text={value} color={colors.paper} tallest={height * 0.74} />
      {timeMs > 200 ? (
        <Line text={label.toUpperCase()} color={colors.ink} tallest={height * 0.24} />
      ) : null}
    </Stack>
  );
}

export function Points({ items }: PointsProps) {
  const {
    words: { height },
  } = useSpread();
  const said = items.filter(({ sinceMs }) => sinceMs >= 0);
  return (
    <Stack>
      {said.map(({ text }, index) => (
        <Line
          key={text}
          text={text.toUpperCase()}
          color={index === said.length - 1 ? colors.paper : colors.ink}
          tallest={height / Math.max(3, items.length)}
        />
      ))}
    </Stack>
  );
}

export function Captions() {
  const { width, height, tall } = useFrame();
  const phrase = usePhrase({ words: tall ? 3 : 5, chars: tall ? 22 : 34 });
  if (!phrase) return null;
  const room = tall ? width - 200 : width * 0.7;
  const strong = phrase.words.find((word) => word.strong && word.said);
  const rest = phrase.words
    .filter((word) => word !== strong && word.said)
    .map(({ text }) => bare(text))
    .join(" ");
  return (
    <div
      style={{
        position: "absolute",
        left: tall ? 60 : (width - room) / 2,
        width: room,
        bottom: tall ? height * 0.26 : 60,
        textTransform: "uppercase",
        filter: "drop-shadow(0 0 5px #000000CC) drop-shadow(0 2px 12px #00000099)",
      }}
    >
      {rest && (
        <FitText
          text={rest.toUpperCase()}
          width={room}
          maxSize={tall ? 104 : 96}
          family={family}
          weight={800}
          style={{ color: colors.paper, lineHeight: 0.92 }}
        />
      )}
      {strong && (
        <FitText
          text={bare(strong.text).toUpperCase()}
          width={room}
          maxSize={tall ? 230 : 180}
          family={family}
          weight={900}
          style={{ color: colors.accent, lineHeight: 0.86 }}
        />
      )}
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
        height: 34,
        backgroundColor: colors.accent,
      }}
    />
  );
}
