import { AbsoluteFill } from "remotion";
import {
  FitText,
  FitBlock,
  Grain,
  PrintBorder,
  jitter,
  ramp,
  splitHeadline,
  torn,
  useFrame,
  useHold,
  usePhrase,
  type TitleProps,
  type StatCardProps,
  type PointsProps,
} from "@studio/kit";

export const tokens = {
  colors: { accent: "#FFB827", paper: "#F4E3BD", ink: "#110E0C", red: "#C62010" },
  fonts: { display: "Sofia Sans Extra Condensed", body: "Literata" },
};
export const BrollFrame = PrintBorder;
const { colors, fonts } = tokens;
const papers = [
  "radial-gradient(ellipse,#163F9A,#031541 77%)",
  "repeating-radial-gradient(circle at 50% 46%,#BA2015 0 64px,#E8D6AC 65px 124px)",
  "repeating-linear-gradient(90deg,#FFFFFF0D 0 2px,transparent 2px 54px),repeating-linear-gradient(0deg,#FFFFFF0D 0 2px,transparent 2px 54px),#174520",
  "repeating-conic-gradient(from 6deg,#F0AA32 0 10deg,#D64515 10deg 20deg)",
  "radial-gradient(ellipse at 52% 36%,#C82A0E,#170C08 62%)",
  "repeating-linear-gradient(-23deg,#A0130A 0 69px,#E6A928 69px 138px,#E6D9B3 138px 207px,#122E75 207px 276px)",
  "repeating-conic-gradient(#AE180B 0 25%,#E6D0A7 25% 50%) 0 0/190px 190px",
];
export function Press({ index }: { index: number }) {
  const beat = useHold(16);
  return (
    <AbsoluteFill
      style={{
        background: papers[index % papers.length],
        transform: `scale(1.05) translate(${jitter(beat, 4)}px,${jitter(beat + 11, 4)}px)`,
      }}
    />
  );
}
export function Finish() {
  const beat = useHold(16);
  return (
    <>
      <Grain amount={0.28} seed={1 + (beat % 4)} scale={1.5} style={{ mixBlendMode: "multiply" }} />
      <AbsoluteFill
        style={{ background: "radial-gradient(ellipse,transparent 39%, #14080077 90%, #100400AA)" }}
      />
    </>
  );
}

function Letterpress({
  text,
  subtitle,
  age,
  center = false,
}: {
  text: string;
  subtitle: string;
  age: number;
  center?: boolean;
}) {
  const { tall, width, height } = useFrame();
  const room = tall ? 835 : center ? 1140 : 810;
  const t = Math.floor((age * 16) / 1000) / 16;
  const strip = { width: room + 64, height: tall ? 127 : 111 };
  return (
    <div
      style={{
        position: "absolute",
        top: height * (center ? 0.31 : tall ? 0.125 : 0.26),
        left: tall ? 95 : center ? (width - room) / 2 : 88,
        transform: `rotate(${center ? -3 : -1.5}deg) translateY(${12 * (1 - ramp(t, 0.2))}px)`,
        color: colors.paper,
      }}
    >
      {!center && (
        <FitText
          family={fonts.body}
          text={subtitle}
          width={room}
          weight={550}
          maxSize={tall ? 58 : 44}
          style={{ fontStyle: "italic", textShadow: "3px 4px 2px #170804" }}
        />
      )}
      <FitText
        family={fonts.display}
        weight={900}
        text={text.toUpperCase()}
        width={room}
        maxSize={center ? (tall ? 505 : 314) : tall ? 286 : 212}
        style={{
          lineHeight: 0.98,
          color: center ? colors.red : colors.accent,
          textShadow: "6px 8px 0 #170804, 10px 11px 1px #17080488",
          WebkitTextStroke: "3px #241005",
        }}
      />
      {center && subtitle && (
        <div
          style={{
            ...strip,
            backgroundColor: colors.paper,
            color: colors.ink,
            display: "grid",
            placeItems: "center",
            transform: "rotate(4deg) translateX(-32px)",
            clipPath: torn({ ...strip, seed: "news", depth: 13 }),
          }}
        >
          <FitBlock
            family="Literata"
            weight={550}
            width={room - 36}
            height={strip.height - 26}
            text={subtitle}
            maxSize={59}
            style={{ fontStyle: "italic" }}
          />
        </div>
      )}
    </div>
  );
}
export function Title({ text, timeMs }: TitleProps) {
  const { lead, last } = splitHeadline(text);
  return <Letterpress text={last} subtitle={lead} age={timeMs} />;
}
export function StatCard({ value, label, timeMs }: StatCardProps) {
  return <Letterpress text={value} subtitle={label} age={timeMs} center />;
}
export function Points({ items, heading, timeMs }: PointsProps) {
  const item = items.findLast(({ sinceMs }) => sinceMs >= 0);
  const { lead, last } = splitHeadline(item?.text ?? heading ?? "");
  return (
    <Letterpress
      text={last}
      subtitle={lead || heading || ""}
      age={item?.sinceMs ?? timeMs}
      center
    />
  );
}
export function Captions() {
  const { tall, width, height } = useFrame();
  const page = usePhrase({ words: 5, chars: 31, lines: 1 });
  if (!page) return null;
  const room = tall ? 854 : 1200;
  return (
    <FitText
      text={page.words
        .map((w) => w.text)
        .join(" ")
        .toUpperCase()}
      width={room}
      family={fonts.display}
      weight={750}
      maxSize={tall ? 62 : 55}
      style={{
        position: "absolute",
        bottom: height * (tall ? 0.263 : 0.105),
        left: (width - room) / 2 - 12,
        color: colors.paper,
        textShadow: "0 2px 5px #000, 2px 3px 1px #000",
      }}
    />
  );
}
