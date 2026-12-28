import type { CSSProperties, ReactNode } from "react";
import { AbsoluteFill, useVideoConfig } from "remotion";
import { useTimeline, useTimeMs } from "./context.ts";
import { Cut, Person, type CutProps } from "./Cut.tsx";

export type Box = { x: number; y: number; width: number; height: number };

export function between(from: Box, to: Box, share: number): Box {
  const at = (a: number, b: number) => a + (b - a) * share;
  return {
    x: at(from.x, to.x),
    y: at(from.y, to.y),
    width: at(from.width, to.width),
    height: at(from.height, to.height),
  };
}

export function useFrame(): Box & { tall: boolean } {
  const { width, height } = useVideoConfig();
  return { x: 0, y: 0, width, height, tall: height > width };
}

function useSegment() {
  const timeMs = useTimeMs();
  return useTimeline().segments.findLast(({ atMs }) => atMs <= timeMs);
}

export function useHasPerson(): boolean {
  return useSegment()?.cutout === true;
}

export type WindowProps = CutProps & {
  box: Box;
  zoom?: number;
  faceAt?: number;
  personAt?: number;
  person?: boolean;
  style?: CSSProperties;
  footageStyle?: CSSProperties;
  children?: ReactNode;
};

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export function Window({
  box,
  zoom = 1,
  faceAt = 0.33,
  personAt = 0.5,
  person = false,
  style,
  footageStyle,
  children,
  ...cut
}: WindowProps) {
  const { width, height, tall } = useFrame();
  const segment = useSegment();
  const across = tall ? 0.5 : (segment?.cropCenterXPermille ?? 500) / 1000;
  const scale = Math.max(box.width / width, box.height / height) * zoom;
  const left = clamp(box.width * personAt - across * width * scale, box.width - width * scale, 0);
  const top = clamp(box.height * 0.42 - faceAt * height * scale, box.height - height * scale, 0);
  return (
    <div
      style={{
        position: "absolute",
        left: box.x,
        top: box.y,
        width: box.width,
        height: box.height,
        overflow: "hidden",
        ...style,
      }}
    >
      <AbsoluteFill
        style={{
          width,
          height,
          transform: `translate(${left}px, ${top}px) scale(${scale})`,
          transformOrigin: "0 0",
          ...footageStyle,
        }}
      >
        {person ? <Person {...cut} /> : <Cut framed={false} {...cut} />}
      </AbsoluteFill>
      {children}
    </div>
  );
}
