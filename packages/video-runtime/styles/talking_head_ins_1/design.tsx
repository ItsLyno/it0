import type { ReactNode } from "react";
import {
  FitBlock,
  useFrame,
  usePhrase,
  type Box,
  type BrollFrameProps,
  type PointsProps,
  type StatCardProps,
  type TitleProps,
} from "@studio/kit";

const colors = {
  accent: "#F2452E",
  ink: "#121212",
  paper: "#F6F5F1",
  blue: "#2A32F0",
  butter: "#FFD23F",
  lilac: "#C9B6FF",
};
const family = "Golos Text";
export const tokens = { colors, fonts: { display: family, body: family } };

const CARDS = [
  { back: colors.accent, front: colors.paper },
  { back: colors.butter, front: colors.ink },
  { back: colors.blue, front: colors.paper },
  { back: colors.lilac, front: colors.ink },
] as const;

export function useCorner(): Box {
  const { width, height, tall } = useFrame();
  const side = tall ? 470 : 460;
  return tall
    ? { x: 70, y: height * 0.75 - side, width: side, height: side }
    : { x: width - side - 70, y: height - side - 70, width: side, height: side };
}

function useText(): Box {
  const { width, height, tall } = useFrame();
  return tall
    ? { x: 70, y: 230, width: width - 190, height: height * 0.75 - 470 - 40 - 230 }
    : { x: 90, y: 80, width: width * 0.64, height: height - 160 };
}

function Card({
  index,
  children,
}: {
  index: number;
  children: (front: string, box: Box) => ReactNode;
}) {
  const box = useText();
  const { back, front } = CARDS[index % CARDS.length] ?? CARDS[0];
  return (
    <div style={{ position: "absolute", inset: 0, backgroundColor: back, color: front }}>
      <div
        style={{
          position: "absolute",
          left: box.x,
          top: box.y,
          width: box.width,
          height: box.height,
        }}
      >
        {children(front, box)}
      </div>
    </div>
  );
}

const type = { family, weight: 800, lineHeight: 0.94, tracking: -0.055 } as const;

export function Title({ text }: TitleProps) {
  return (
    <Card index={0}>
      {(_, box) => (
        <FitBlock {...type} text={text} width={box.width} height={box.height} maxSize={250} />
      )}
    </Card>
  );
}

export function StatCard({ value, label, timeMs }: StatCardProps) {
  return (
    <Card index={2}>
      {(_, box) => (
        <>
          <FitBlock
            {...type}
            text={value}
            width={box.width}
            height={box.height * 0.64}
            maxSize={560}
          />
          {timeMs > 330 && (
            <FitBlock
              {...type}
              text={label}
              width={box.width}
              height={box.height * 0.3}
              maxSize={120}
              lineHeight={1}
              style={{ marginTop: 24 }}
            />
          )}
        </>
      )}
    </Card>
  );
}

export function Points({ heading, items }: PointsProps) {
  const current = items.findLastIndex(({ sinceMs }) => sinceMs >= 0);
  const text = current < 0 ? (heading ?? "") : (items[current]?.text ?? "");
  return (
    <Card index={current < 0 ? 1 : current + 3}>
      {(front, box) => (
        <>
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              gap: 26,
              height: 96,
              fontFamily: `"${family}"`,
              fontWeight: 800,
              fontSize: 62,
              letterSpacing: "-0.04em",
              color: front,
            }}
          >
            {current < 0 ? null : <span>{`${current + 1}/${items.length}`}</span>}
            {current < 0 ? null : <span style={{ opacity: 0.72 }}>{heading}</span>}
          </div>
          <FitBlock
            {...type}
            text={text}
            width={box.width}
            height={box.height - 110}
            maxSize={210}
          />
        </>
      )}
    </Card>
  );
}

export function Captions() {
  const { height, tall } = useFrame();
  const phrase = usePhrase({ words: tall ? 3 : 5, chars: tall ? 15 : 30, lines: tall ? 2 : 1 });
  if (!phrase) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: 70,
        right: tall ? 130 : 70,
        bottom: tall ? height * 0.27 : 80,
        fontFamily: `"${family}"`,
        fontWeight: 800,
        fontSize: tall ? 104 : 84,
        lineHeight: 1,
        letterSpacing: "-0.05em",
        color: colors.paper,
        textShadow: "0 2px 18px #00000099",
      }}
    >
      {phrase.words.map(({ text }) => text).join(" ")}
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
        boxShadow: `inset 0 0 0 18px ${colors.butter}`,
      }}
    />
  );
}
