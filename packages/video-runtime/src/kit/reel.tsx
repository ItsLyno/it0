import type { ComponentType, CSSProperties, ReactNode } from "react";
import { AbsoluteFill, Easing } from "remotion";
import { useTimeline, useTimeMs } from "./context.ts";
import { ramp, usePhrase } from "./phrase.ts";
import { FitBlock, FitText, fitLines } from "./pieces.tsx";
import type { BrollFrameProps, PointsProps, StatCardProps, TitleProps } from "./props.ts";
import { useFrame, useHasPerson, Window, type Box } from "./window.tsx";

export type ReelPanelProps = {
  box: Box;
  kind: "title" | "stat" | "points";
  timeMs: number;
  children: ReactNode;
};

export function reelType({
  colors,
  fonts,
  weight,
  useBox,
  Panel,
  caps = false,
  captionWords = 4,
  captionColor = colors.accent,
  captionStyle,
  captionInPanel = false,
  lineStyle,
}: {
  colors: { accent: string; text: string; paper: string };
  fonts: { display: string; body: string };
  weight: number;
  useBox: () => Box;
  Panel: ComponentType<ReelPanelProps>;
  caps?: boolean;
  captionWords?: number;
  captionColor?: string;
  captionStyle?: CSSProperties;
  captionInPanel?: boolean;
  lineStyle?: (index: number, timeMs: number) => CSSProperties;
}) {
  const display = { family: fonts.display, weight };
  const body = { family: fonts.body, weight: 700 };
  function Title({ text, timeMs }: TitleProps) {
    const box = useBox();
    return (
      <Panel box={box} kind="title" timeMs={timeMs}>
        <FitBlock
          {...display}
          text={caps ? text.toUpperCase() : text}
          width={box.width}
          height={box.height}
          maxSize={box.height * 0.88}
          lineHeight={1.04}
          lineStyle={(index) => lineStyle?.(index, timeMs) ?? {}}
        />
      </Panel>
    );
  }
  function StatCard({ value, label, timeMs }: StatCardProps) {
    const box = useBox();
    return (
      <Panel box={box} kind="stat" timeMs={timeMs}>
        <FitText
          {...display}
          text={value}
          width={box.width}
          maxSize={box.height * 0.64}
          style={{
            color: colors.accent,
            transform: `scale(${0.85 + 0.15 * Easing.out(Easing.cubic)(ramp(timeMs, 340))})`,
          }}
        />
        <FitBlock
          {...body}
          text={label}
          width={box.width}
          height={box.height * 0.28}
          maxSize={64}
        />
      </Panel>
    );
  }
  function Points({ heading, items, timeMs }: PointsProps) {
    const box = useBox();
    const row = box.height / (items.length + (heading ? 1 : 0));
    return (
      <Panel box={box} kind="points" timeMs={timeMs}>
        {heading && (
          <FitText
            {...display}
            text={heading}
            width={box.width}
            maxSize={row * 0.72}
            style={{ color: colors.accent, height: row, lineHeight: `${row}px` }}
          />
        )}
        {items.map(({ text, shown, sinceMs }, index) => (
          <div
            key={`${text}-${timeMs - sinceMs}`}
            style={{
              display: "flex",
              alignItems: "center",
              height: row,
              width: box.width,
              opacity: shown,
              transform: `translateX(${(1 - shown) * 45}px)`,
            }}
          >
            <span
              style={{
                fontFamily: "PT Mono",
                fontSize: Math.min(42, row * 0.55),
                width: "14%",
                color: colors.accent,
              }}
            >
              0{index + 1}
            </span>
            <FitText
              {...body}
              text={text}
              width={box.width * 0.86}
              maxSize={Math.min(72, row * 0.73)}
              style={{ textAlign: "left" }}
            />
          </div>
        ))}
      </Panel>
    );
  }
  function Captions() {
    const { tall, width, height } = useFrame();
    const box = useBox();
    const page = usePhrase({ words: captionWords, chars: tall ? 21 : 32, lines: 1 });
    if (!page) return null;
    const room = captionInPanel ? box.width : tall ? 822 : 1320;
    const { size } = fitLines({
      ...body,
      text: page.words.map((word) => word.text).join(" "),
      width: room,
      height: 115,
      maxSize: captionWords === 1 ? 98 : 76,
      lineHeight: 1.15,
    });
    return (
      <div
        style={{
          position: "absolute",
          bottom: captionInPanel ? height - box.y - box.height * 0.65 : tall ? height * 0.26 : 84,
          left: captionInPanel ? box.x : (width - room) / 2 - (tall ? 28 : 0),
          width: room,
          textAlign: "center",
          fontFamily: fonts.body,
          fontWeight: 700,
          fontSize: size,
          whiteSpace: "nowrap",
          color: "white",
          textShadow: "0 3px 12px #000b, 0 1px 3px #000",
          ...captionStyle,
        }}
      >
        {page.words.map(({ text, active, sinceMs }, index) => (
          <span
            key={`${text}-${page.sinceMs - sinceMs}`}
            style={{
              color: active ? captionColor : undefined,
              display: "inline-block",
              transform:
                captionWords === 1 ? `scale(${1 + 0.08 * (1 - ramp(sinceMs, 130))})` : undefined,
            }}
          >
            {index ? "\u00a0" : ""}
            {text}
          </span>
        ))}
      </div>
    );
  }
  function BrollFrame({ cutaway: { rect } }: BrollFrameProps) {
    return (
      <div
        style={{
          position: "absolute",
          left: rect.x,
          top: rect.y,
          width: rect.width,
          height: rect.height,
          boxShadow: `0 0 0 8px ${colors.accent}, 0 12px 30px #0005`,
        }}
      />
    );
  }
  return { Title, StatCard, Points, Captions, BrollFrame };
}

export function panelStyle(box: Box): CSSProperties {
  return {
    position: "absolute",
    left: box.x,
    top: box.y,
    width: box.width,
    height: box.height,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    textAlign: "center",
  };
}

export function useHeadlineBox(): Box {
  return useFrame().tall
    ? { x: 90, y: 242, width: 850, height: 480 }
    : { x: 105, y: 165, width: 910, height: 660 };
}

export function useSlotVisible() {
  const ms = useTimeMs();
  return useTimeline().slots.some(({ startMs, endMs }) => startMs <= ms && ms < endMs);
}

export function SpeakerStage({
  children,
  background,
  grade,
  foreground,
  keepSpace = false,
}: {
  children: ReactNode;
  background: string;
  grade: string;
  foreground?: ReactNode;
  keepSpace?: boolean;
}) {
  const frame = useFrame();
  const cutout = useHasPerson();
  const timeMs = useTimeMs();
  const { cutaways } = useTimeline();
  const fullscreen = cutaways.some(
    ({ layout, startMs, endMs }) => layout === "fullscreen" && startMs <= timeMs && timeMs < endMs,
  );
  const visible = useSlotVisible();
  const space = keepSpace || visible;
  const person = frame.tall
    ? { x: 0, y: 430, width: frame.width, height: frame.height - 430 }
    : { x: 945, y: 0, width: 975, height: frame.height };
  const picture = frame.tall
    ? { x: 0, y: 790, width: frame.width, height: frame.height - 790 }
    : { x: 1100, y: 0, width: 820, height: frame.height };
  return (
    <AbsoluteFill style={{ background }}>
      <Window
        box={fullscreen || !space ? frame : picture}
        footageStyle={{ filter: grade }}
        style={{ opacity: cutout && !fullscreen ? 0 : 1 }}
      />
      {children}
      {cutout && !fullscreen && (
        <Window person box={space ? person : frame} footageStyle={{ filter: grade }} />
      )}
      {foreground}
    </AbsoluteFill>
  );
}
