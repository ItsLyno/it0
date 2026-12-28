import type { CSSProperties, ReactNode } from "react";
import { Easing } from "remotion";
import {
  between,
  FitBlock,
  ramp,
  useFrame,
  usePhrase,
  type Box,
  type BrollFrameProps,
  type PointsProps,
  type StatCardProps,
  type TitleProps,
} from "@studio/kit";

const colors = { accent: "#FF5A1F", ink: "#0A0A0A", paper: "#FFFFFF", desk: "#A9ADB3" };
const mono = "PT Mono";
const text = "Golos Text";
export const tokens = { colors, fonts: { display: text, body: mono } };

const BAR = 54;
const LINE = 4;
const move = Easing.inOut(Easing.cubic);

export function useWindows(board: number): { camera: Box; file: Box } {
  const frame = useFrame();
  const { width, height, tall } = frame;
  const camera = tall
    ? { x: 70, y: height * 0.47, width: width - 210, height: height * 0.29 }
    : { x: width * 0.67, y: height * 0.46, width: width * 0.28, height: height * 0.44 };
  return {
    camera: between(frame, camera, board),
    file: tall
      ? { x: 40, y: 250, width: width - 170, height: height * 0.24 }
      : { x: 84, y: 130, width: width * 0.66, height: height * 0.74 },
  };
}

export function Desktop() {
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        backgroundColor: colors.desk,
        backgroundImage: `conic-gradient(#8F949B 25%, transparent 0 50%, #8F949B 0 75%, transparent 0)`,
        backgroundSize: "8px 8px",
      }}
    />
  );
}

export function Chrome({
  box,
  name,
  active = true,
  children,
  style,
}: {
  box: Box;
  name: string;
  active?: boolean;
  children?: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <div
      style={{
        position: "absolute",
        left: box.x - LINE,
        top: box.y - BAR,
        width: box.width + LINE * 2,
        height: box.height + BAR + LINE,
        boxSizing: "border-box",
        border: `${LINE}px solid ${colors.ink}`,
        boxShadow: `8px 8px 0 ${colors.ink}`,
        ...style,
      }}
    >
      <div
        style={{
          height: BAR - LINE * 2,
          borderBottom: `${LINE}px solid ${colors.ink}`,
          backgroundColor: colors.paper,
          backgroundImage: active
            ? `repeating-linear-gradient(${colors.ink} 0 3px, transparent 3px 8px)`
            : "none",
          backgroundPosition: "0 5px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          position: "relative",
        }}
      >
        <span
          style={{
            position: "absolute",
            left: 16,
            width: 26,
            height: 26,
            border: `${LINE}px solid ${colors.ink}`,
            backgroundColor: colors.paper,
            outline: `6px solid ${colors.paper}`,
          }}
        />
        <span
          style={{
            backgroundColor: colors.paper,
            color: colors.ink,
            fontFamily: `"${mono}"`,
            fontSize: 30,
            lineHeight: 1,
            padding: "6px 20px",
          }}
        >
          {name}
        </span>
      </div>
      {children}
    </div>
  );
}

function File({
  name,
  sinceMs,
  children,
}: {
  name: string;
  sinceMs: number;
  children: (box: Box) => ReactNode;
}) {
  const { file } = useWindows(1);
  const stage = Math.min(3, Math.floor(ramp(sinceMs, 200) * 3) + 1) / 3;
  if (stage < 1) {
    const box = between(
      { x: file.x + file.width / 2, y: file.y + file.height, width: 0, height: 0 },
      file,
      stage,
    );
    return (
      <div
        style={{
          position: "absolute",
          left: box.x,
          top: box.y,
          width: box.width,
          height: box.height,
          border: `${LINE}px dashed ${colors.ink}`,
        }}
      />
    );
  }
  return (
    <Chrome box={file} name={name} style={{ backgroundColor: colors.paper }}>
      <div style={{ position: "relative", height: file.height, color: colors.ink }}>
        {children(file)}
      </div>
    </Chrome>
  );
}

function Cursor({ x, y, pressed = false }: { x: number; y: number; pressed?: boolean }) {
  return (
    <svg
      width={64}
      height={88}
      viewBox="0 0 16 22"
      style={{ position: "absolute", left: x, top: y, scale: pressed ? "0.86" : "1" }}
    >
      <path
        d="M1 1v16l4-4 3 7 3-1.4-3-6.6h6z"
        fill={colors.ink}
        stroke={colors.paper}
        strokeWidth={1.4}
      />
    </svg>
  );
}

export function Title({ text: words, timeMs }: TitleProps) {
  const caret = Math.floor(timeMs / 420) % 2 === 0;
  return (
    <File name="title.txt" sinceMs={timeMs + 400}>
      {(box) => (
        <div
          style={{
            position: "absolute",
            inset: "30px 44px",
            display: "flex",
            alignItems: "center",
          }}
        >
          <FitBlock
            text={words}
            width={box.width - (box.width > 1000 ? 330 : 100)}
            height={box.height - 70}
            maxSize={210}
            family={text}
            weight={800}
            lineHeight={1}
            tracking={-0.03}
            lineStyle={(index, count) =>
              index === count - 1 && caret
                ? {
                    boxShadow: `inset -14px 0 0 ${colors.accent}`,
                    width: "fit-content",
                    paddingRight: 30,
                  }
                : { width: "fit-content" }
            }
          />
        </div>
      )}
    </File>
  );
}

export function StatCard({ value, label, timeMs }: StatCardProps) {
  const selected = timeMs > 700;
  return (
    <File name="result.xls" sinceMs={timeMs}>
      {(box) => (
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage: `linear-gradient(#C8CCD1 2px, transparent 2px), linear-gradient(90deg, #C8CCD1 2px, transparent 2px)`,
            backgroundSize: `${box.width / 4}px 76px`,
          }}
        >
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: 0,
              height: "68%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: selected ? colors.paper : colors.ink,
              backgroundColor: selected ? colors.ink : "transparent",
            }}
          >
            <FitBlock
              text={value}
              width={box.width - 80}
              height={box.height * 0.62}
              maxSize={420}
              family={text}
              weight={800}
              lineHeight={1}
              tracking={-0.05}
            />
          </div>
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              height: "32%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <FitBlock
              text={label}
              width={box.width - 70}
              height={box.height * 0.26}
              maxSize={74}
              family={mono}
              weight={400}
              lineHeight={1.05}
              style={{ backgroundColor: colors.paper, padding: "0 16px", textAlign: "center" }}
            />
          </div>
          <Cursor
            x={box.width * (0.96 - 0.2 * move(ramp(timeMs - 200, 480)))}
            y={box.height * (0.9 - 0.38 * move(ramp(timeMs - 200, 480)))}
            pressed={timeMs > 680 && timeMs < 860}
          />
        </div>
      )}
    </File>
  );
}

export function Points({ heading, items, timeMs }: PointsProps) {
  return (
    <File name={heading ?? "list.txt"} sinceMs={timeMs}>
      {(box) => {
        const pad = 40;
        const covered = box.width > 1000 ? 190 : 0;
        const row = Math.min(170, (box.height - pad) / items.length);
        const first = (box.height - row * items.length) / 2;
        const side = Math.min(72, row * 0.5);
        const spot = (index: number) => ({
          x: pad + side * 0.5,
          y: first + row * index + row / 2,
        });
        const last = items.findLastIndex(({ sinceMs }) => sinceMs >= 0);
        const to = last < 0 ? { x: box.width * 0.8, y: box.height } : spot(last);
        const from = last <= 0 ? { x: box.width * 0.8, y: box.height } : spot(last - 1);
        const sinceMs = items[last]?.sinceMs ?? 0;
        const share = last < 0 ? 0 : move(ramp(sinceMs, 260));
        return (
          <>
            {items.map(({ text: words, sinceMs: since }, index) => {
              const ticked = since > 260;
              return (
                <div
                  key={words}
                  style={{
                    position: "absolute",
                    left: pad,
                    right: 0,
                    top: first + row * index,
                    height: row,
                    display: "flex",
                    alignItems: "center",
                    gap: 34,
                  }}
                >
                  <div
                    style={{
                      width: side,
                      height: side,
                      flexShrink: 0,
                      boxSizing: "border-box",
                      border: `6px solid ${colors.ink}`,
                      backgroundColor: ticked ? colors.accent : colors.paper,
                    }}
                  >
                    {ticked && (
                      <svg viewBox="0 0 10 10" width="100%" height="100%">
                        <path
                          d="M2 5l2.4 2.6L8.4 2.4"
                          fill="none"
                          stroke={colors.paper}
                          strokeWidth={1.8}
                        />
                      </svg>
                    )}
                  </div>
                  <FitBlock
                    text={words}
                    width={box.width - side - pad * 2 - 40 - covered}
                    height={row * 0.86}
                    maxSize={108}
                    family={text}
                    weight={700}
                    lineHeight={1}
                    tracking={-0.02}
                    style={{ opacity: since >= 0 ? 1 : 0.28 }}
                  />
                </div>
              );
            })}
            <Cursor
              x={from.x + (to.x - from.x) * share}
              y={from.y + (to.y - from.y) * share}
              pressed={sinceMs > 240 && sinceMs < 420}
            />
          </>
        );
      }}
    </File>
  );
}

export function Captions() {
  const { height, tall } = useFrame();
  const phrase = usePhrase({ words: 7, chars: tall ? 19 : 38, lines: tall ? 2 : 1 });
  if (!phrase) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: tall ? height * 0.27 : 70,
        display: "flex",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          maxWidth: tall ? 860 : 1500,
          padding: "16px 26px",
          backgroundColor: colors.paper,
          border: `${LINE}px solid ${colors.ink}`,
          boxShadow: `6px 6px 0 ${colors.ink}`,
          fontFamily: `"${mono}"`,
          fontSize: tall ? 60 : 52,
          lineHeight: 1.25,
          color: colors.ink,
          textAlign: "center",
        }}
      >
        {phrase.words.map(({ text: word, active }, index) => (
          <span key={`${phrase.index}-${index}`}>
            <span
              style={
                active
                  ? {
                      backgroundColor: colors.ink,
                      color: colors.paper,
                      boxShadow: `0 0 0 6px ${colors.ink}`,
                    }
                  : {}
              }
            >
              {word}
            </span>{" "}
          </span>
        ))}
      </div>
    </div>
  );
}

export function BrollFrame({ cutaway: { rect, id } }: BrollFrameProps) {
  return <Chrome box={rect} name={`${id}.mov`} />;
}
