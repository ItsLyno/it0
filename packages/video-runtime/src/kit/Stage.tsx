import type { ReactNode } from "react";
import { AbsoluteFill, interpolate, useVideoConfig } from "remotion";
import { Cut, Person, type CutProps } from "./Cut.tsx";

export type StageCard = {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  /** The height in the footage, 0 to 1, that meets the top edge of the card. */
  topAt: number;
};

export type StageProps = CutProps & {
  card?: StageCard;
  progress?: number;
  backdrop?: string;
  dim?: number;
  behind?: ReactNode;
};

export function Stage({
  segmentStyle,
  card,
  progress = 0,
  backdrop = "black",
  dim = 0,
  behind,
}: StageProps) {
  const { width, height } = useVideoConfig();
  const p = card ? progress : 0;
  const { x, y, width: cardWidth, height: cardHeight, radius, topAt } = card ?? FULL;
  const inCard = Math.max(cardWidth / width, cardHeight / (height * (1 - topAt)));
  const between = (full: number, carded: number) => interpolate(p, [0, 1], [full, carded]);
  const transform = [
    `translate(${between(0, x + cardWidth / 2 - (width * inCard) / 2)}px,`,
    `${between(0, y - topAt * height * inCard)}px)`,
    `scale(${between(1, inCard)})`,
  ].join(" ");
  const top = between(0, y);
  const right = between(0, width - x - cardWidth);
  const bottom = between(0, height - y - cardHeight);
  const left = between(0, x);
  const r = between(0, radius);
  const footage = { transform, transformOrigin: "0 0" };
  const cut = segmentStyle ? { segmentStyle } : {};
  return (
    <AbsoluteFill style={{ backgroundColor: backdrop }}>
      <AbsoluteFill
        style={{ clipPath: `inset(${top}px ${right}px ${bottom}px ${left}px round ${r}px)` }}
      >
        <AbsoluteFill style={footage}>
          <Cut {...cut} />
        </AbsoluteFill>
        <AbsoluteFill style={{ backgroundColor: "black", opacity: dim }} />
      </AbsoluteFill>
      {behind}
      <AbsoluteFill
        style={{
          clipPath: `inset(0px ${right}px ${bottom}px ${left}px round 0px 0px ${r}px ${r}px)`,
        }}
      >
        <AbsoluteFill style={footage}>
          <Person {...cut} />
        </AbsoluteFill>
      </AbsoluteFill>
    </AbsoluteFill>
  );
}

const FULL: StageCard = { x: 0, y: 0, width: 1, height: 1, radius: 0, topAt: 0 };
