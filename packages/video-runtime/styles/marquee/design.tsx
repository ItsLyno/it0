import { Easing } from "remotion";
import {
  FitText,
  PrintBorder,
  ramp,
  splitHeadline,
  useFrame,
  useReelScene,
  usePhrase,
  type TitleProps,
  type StatCardProps,
  type PointsProps,
} from "@studio/kit";

export const tokens = {
  colors: { accent: "#DBFF73", text: "#FFFFF8" },
  fonts: { display: "Onest", body: "Onest" },
};
export const BrollFrame = PrintBorder;

function Word({ lead, word, age }: { lead: string; word: string; age: number }) {
  const { width, tall } = useFrame();
  const { person, slot } = useReelScene();
  const entry = slot?.startMs === 0 ? 1 : Easing.out(Easing.cubic)(ramp(age, 235));
  const room = tall ? 887 : 913;
  return (
    <div
      style={{
        position: "absolute",
        left: tall ? 78 : width * 0.046,
        bottom: tall ? (person ? "71.5%" : "76%") : "54%",
        color: tokens.colors.text,
        textShadow: "0 4px 18px #0004",
      }}
    >
      {lead && (
        <FitText
          text={lead}
          width={room}
          maxSize={tall ? 50 : 46}
          weight={400}
          family="Onest"
          style={{ marginBottom: -3 }}
        />
      )}
      <FitText
        text={word}
        width={room}
        maxSize={person ? 240 : 178}
        weight={800}
        family="Onest"
        style={{
          letterSpacing: "-0.058em",
          lineHeight: 0.91,
          color: tokens.colors.accent,
          transform: `translateX(${(1 - entry) * 215}px)`,
          filter: entry < 1 ? `blur(${(1 - entry) * 21}px)` : undefined,
        }}
      />
    </div>
  );
}

export function Title({ text, timeMs }: TitleProps) {
  const { lead, last } = splitHeadline(text);
  return <Word lead={lead} word={last} age={timeMs} />;
}

export function StatCard({ value, label, timeMs }: StatCardProps) {
  return <Word lead={label} word={value} age={timeMs} />;
}

export function Points({ heading, items, timeMs }: PointsProps) {
  const item = items.findLast(({ sinceMs }) => sinceMs >= 0);
  if (!item) return heading ? <Title text={heading} timeMs={timeMs} durationMs={500} /> : null;
  const { lead, last } = splitHeadline(item.text);
  return <Word lead={lead || heading || ""} word={last} age={item.sinceMs} />;
}

export function Phrase() {
  const page = usePhrase({ words: 4, chars: 23, lines: 1 });
  if (!page) return null;
  const text = page.words.map((w) => w.text).join(" ");
  return <Title text={text} timeMs={page.sinceMs} durationMs={1000} />;
}

export function Captions() {
  const { tall, width } = useFrame();
  const page = usePhrase({ words: 4, chars: 23, lines: 1 });
  if (!page) return null;
  const { lead, last } = splitHeadline(page.words.map((w) => w.text).join(" "));
  const room = tall ? 810 : 920;
  return (
    <div
      style={{
        position: "absolute",
        left: (width - room) / 2 - (tall ? 30 : 0),
        bottom: tall ? 487 : 84,
        color: "white",
        textShadow: "0 1px 5px #0008",
      }}
    >
      {lead && <FitText width={room} text={lead} maxSize={45} family="Onest" weight={400} />}
      <FitText
        width={room}
        text={last}
        maxSize={91}
        family="Onest"
        weight={750}
        style={{ color: "#ffffff08", WebkitTextStroke: "2px #DBFF73", letterSpacing: "-0.04em" }}
      />
    </div>
  );
}
