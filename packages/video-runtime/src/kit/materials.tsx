import type { CSSProperties, ReactNode } from "react";
import { AbsoluteFill, random, useCurrentFrame, useVideoConfig } from "remotion";

const TILE = 512;

export type GrainProps = {
  color?: string;
  amount?: number;
  bite?: number;
  frequency?: number | readonly [number, number];
  octaves?: number;
  seed?: number;
  scale?: number;
  style?: CSSProperties;
};

export function grain({
  color = "#000000",
  amount = 1,
  bite = 0.45,
  frequency = 0.8,
  octaves = 3,
  seed = 1,
}: GrainProps): string {
  const channel = (at: number) => Number.parseInt(color.slice(at, at + 2), 16) / 255;
  const frequencies = typeof frequency === "number" ? frequency : frequency.join(" ");
  const matrix = [
    `0 0 0 0 ${channel(1)}`,
    `0 0 0 0 ${channel(3)}`,
    `0 0 0 0 ${channel(5)}`,
    `${amount * 3} 0 0 0 ${-amount * 3 * bite}`,
  ].join(" ");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${TILE}" height="${TILE}"><filter id="n" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="${frequencies}" numOctaves="${octaves}" seed="${seed}" stitchTiles="stitch"/><feColorMatrix values="${matrix}"/></filter><rect width="100%" height="100%" filter="url(#n)"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

export function Grain({ style, scale = 1, ...look }: GrainProps) {
  return (
    <AbsoluteFill
      style={{
        backgroundImage: grain(look),
        backgroundSize: `${TILE * scale}px ${TILE * scale}px`,
        pointerEvents: "none",
        ...style,
      }}
    />
  );
}

export function useHold(perSecond: number): number {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return Math.floor((frame * perSecond) / fps);
}

export function jitter(seed: string | number, reach: number): number {
  return (random(seed) - 0.5) * 2 * reach;
}

type Edge = "top" | "right" | "bottom" | "left";

export function torn({
  width,
  height,
  seed,
  depth = 10,
  step = 14,
  edges = ["top", "right", "bottom", "left"],
}: {
  width: number;
  height: number;
  seed: string | number;
  depth?: number;
  step?: number;
  edges?: readonly Edge[];
}): string {
  const bite = (edge: Edge, index: number) => {
    if (!edges.includes(edge)) return 0;
    const wave = random(`${seed}-${edge}-w${Math.floor(index / 4)}`) * 0.6;
    return depth * (wave + random(`${seed}-${edge}-${index}`) * 0.4);
  };
  const along = (length: number) => Math.max(2, Math.round(length / step));
  const across = along(width);
  const down = along(height);
  const points: string[] = [];
  const add = (x: number, y: number) => points.push(`${x.toFixed(1)}px ${y.toFixed(1)}px`);
  for (let i = 0; i <= across; i += 1) add((width * i) / across, bite("top", i));
  for (let i = 1; i < down; i += 1) add(width - bite("right", i), (height * i) / down);
  for (let i = across; i >= 0; i -= 1) add((width * i) / across, height - bite("bottom", i));
  for (let i = down - 1; i > 0; i -= 1) add(bite("left", i), (height * i) / down);
  return `polygon(${points.join(", ")})`;
}

type Point = readonly [number, number];

export function sketchLine(from: Point, to: Point, seed: string | number, wobble = 4): string {
  const at = (share: number, name: string): string => {
    const x = from[0] + (to[0] - from[0]) * share + jitter(`${seed}-${name}x`, wobble);
    const y = from[1] + (to[1] - from[1]) * share + jitter(`${seed}-${name}y`, wobble);
    return `${x.toFixed(1)} ${y.toFixed(1)}`;
  };
  return `M ${at(0, "a")} C ${at(0.33, "b")}, ${at(0.66, "c")}, ${at(1, "d")}`;
}

export function sketchLoop(
  { x, y, width, height }: { x: number; y: number; width: number; height: number },
  seed: string | number,
  wobble = 8,
): string {
  const steps = 14;
  const turns = 1.12;
  const start = -2.2;
  const points = Array.from({ length: steps + 1 }, (_, index): Point => {
    const angle = start + (index / steps) * Math.PI * 2 * turns;
    const grow = 1 + index * 0.004;
    return [
      x + width / 2 + Math.cos(angle) * (width / 2) * grow + jitter(`${seed}-${index}x`, wobble),
      y + height / 2 + Math.sin(angle) * (height / 2) * grow + jitter(`${seed}-${index}y`, wobble),
    ];
  });
  return curve(points);
}

function curve(points: readonly Point[]): string {
  const [first, ...rest] = points;
  if (!first) return "";
  let path = `M ${first[0].toFixed(1)} ${first[1].toFixed(1)}`;
  rest.forEach((point, index) => {
    const before = points[index - 1] ?? first;
    const from = points[index] ?? first;
    const after = points[index + 2] ?? point;
    const control = (a: Point, b: Point, c: Point, side: number) =>
      `${(b[0] + ((c[0] - a[0]) / 6) * side).toFixed(1)} ${(b[1] + ((c[1] - a[1]) / 6) * side).toFixed(1)}`;
    path += ` C ${control(before, from, point, 1)}, ${control(from, point, after, -1)}, ${point[0].toFixed(1)} ${point[1].toFixed(1)}`;
  });
  return path;
}

export function Ink({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <svg
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: 1,
        height: 1,
        overflow: "visible",
        ...style,
      }}
    >
      {children}
    </svg>
  );
}

export function Stroke({
  d,
  color,
  width,
  shown = 1,
  cap = "round",
  opacity = 1,
}: {
  d: string;
  color: string;
  width: number;
  shown?: number;
  cap?: "round" | "butt";
  opacity?: number;
}) {
  if (shown <= 0) return null;
  return (
    <path
      d={d}
      fill="none"
      stroke={color}
      strokeWidth={width}
      strokeLinecap={cap}
      strokeLinejoin="round"
      opacity={opacity}
      {...(shown < 1 ? { pathLength: 1, strokeDasharray: "1 1", strokeDashoffset: 1 - shown } : {})}
    />
  );
}
