import type { ReactNode } from "react";
import { Easing } from "remotion";
import {
  FitBlock,
  fitLines,
  Ink,
  ramp,
  sketchLine,
  sketchLoop,
  Stroke,
  strongest,
  useFrame,
  usePhrase,
  type Box,
  type BrollFrameProps,
  type PointsProps,
  type StatCardProps,
  type TitleProps,
} from "@studio/kit";

const colors = { accent: "#FFE500", ink: "#0C0C0C", text: "#FFFFFF" };
const family = "Golos Text";
export const tokens = { colors, fonts: { display: family, body: family } };

const swipe = Easing.out(Easing.cubic);

export function useBoardBox(): Box {
  const { width, height, tall } = useFrame();
  return tall
    ? { x: 70, y: height * 0.505, width: width - 200, height: height * 0.245 }
    : { x: 90, y: 110, width: width * 0.39, height: height - 220 };
}

function Area({ children, end = false }: { children: ReactNode; end?: boolean }) {
  const box = useBoardBox();
  const { tall } = useFrame();
  return (
    <div
      style={{
        position: "absolute",
        left: box.x,
        top: box.y,
        width: box.width,
        height: box.height,
        display: "flex",
        flexDirection: "column",
        justifyContent: tall && end ? "flex-end" : "center",
        color: colors.text,
      }}
    >
      {children}
    </div>
  );
}

export function Title({ text, timeMs }: TitleProps) {
  const box = useBoardBox();
  const { size, lines } = fitLines({
    text,
    width: box.width - 40,
    height: box.height,
    maxSize: 170,
    family,
    weight: 800,
    lineHeight: 1.06,
    tracking: -0.04,
  });
  const words = text.split(/\s+/u);
  const key = words[words.length - 1];
  const strong = words[strongest(words)] ?? key;
  return (
    <Area end>
      {lines.map((line, index) => {
        const marked = line.split(" ").includes(strong ?? "");
        const sweep = swipe(ramp(timeMs - 180, 420));
        return (
          <div
            key={line}
            style={{
              position: "relative",
              width: "fit-content",
              fontFamily: `"${family}"`,
              fontWeight: 800,
              fontSize: size,
              lineHeight: 1.06,
              letterSpacing: "-0.04em",
              whiteSpace: "nowrap",
              transform: `translateY(${(1 - swipe(ramp(timeMs, 380))) * (18 + index * 10)}px)`,
            }}
          >
            {marked && (
              <div
                style={{
                  position: "absolute",
                  left: -18,
                  right: -18,
                  top: "8%",
                  bottom: "2%",
                  backgroundColor: colors.accent,
                  transform: `scaleX(${sweep}) skewX(-7deg) rotate(-1deg)`,
                  transformOrigin: "0 50%",
                }}
              />
            )}
            <span
              style={{
                position: "relative",
                color: marked && sweep > 0.4 ? colors.ink : colors.text,
              }}
            >
              {line}
            </span>
          </div>
        );
      })}
    </Area>
  );
}

export function StatCard({ value, label, timeMs }: StatCardProps) {
  const box = useBoardBox();
  const { size, lines } = fitLines({
    text: value,
    width: box.width * 0.74,
    height: box.height * 0.6,
    maxSize: 380,
    family,
    weight: 800,
    lineHeight: 1,
    tracking: -0.06,
  });
  const wide = Math.min(box.width, (lines[0]?.length ?? 1) * size * 0.64 + 110);
  const rise = swipe(ramp(timeMs, 300));
  return (
    <Area>
      <div style={{ position: "relative", height: size * 1.16, width: wide }}>
        <Ink>
          <Stroke
            d={sketchLoop({ x: 0, y: 0, width: wide, height: size * 1.12 }, "stat", 10)}
            color={colors.accent}
            width={15}
            shown={ramp(timeMs - 260, 560)}
          />
        </Ink>
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: `"${family}"`,
            fontWeight: 800,
            fontSize: size,
            lineHeight: 1,
            letterSpacing: "-0.06em",
            transform: `scale(${0.86 + 0.14 * rise})`,
          }}
        >
          {value}
        </div>
      </div>
      <FitBlock
        text={label}
        width={box.width}
        height={box.height * 0.28}
        maxSize={82}
        family={family}
        weight={700}
        lineHeight={1.05}
        tracking={-0.03}
        style={{ marginTop: 36 }}
      />
    </Area>
  );
}

export function Points({ heading, items }: PointsProps) {
  const box = useBoardBox();
  const top = heading ? 96 : 0;
  const row = Math.min(170, (box.height - top) / items.length);
  const side = Math.min(74, row * 0.6);
  return (
    <Area>
      {heading && (
        <div style={{ position: "relative", height: top }}>
          <FitBlock
            text={heading}
            width={box.width}
            height={64}
            maxSize={60}
            family={family}
            weight={700}
            tracking={-0.03}
            lineHeight={1}
            style={{ color: colors.accent }}
          />
        </div>
      )}
      {items.map(({ text, sinceMs }, index) => (
        <div
          key={text}
          style={{
            height: row,
            display: "flex",
            alignItems: "center",
            gap: 26,
            visibility: sinceMs >= 0 ? "visible" : "hidden",
          }}
        >
          <div style={{ position: "relative", width: side, height: side, flexShrink: 0 }}>
            <Ink>
              <Stroke
                d={`${sketchLine([4, side * 0.5], [side * 0.38, side * 0.86], `a${index}`, 3)} ${sketchLine([side * 0.38, side * 0.86], [side, side * 0.06], `b${index}`, 3).replace("M", "L")}`}
                color={colors.accent}
                width={14}
                shown={ramp(sinceMs, 300)}
              />
            </Ink>
          </div>
          <div style={{ transform: `translateX(${(1 - swipe(ramp(sinceMs, 280))) * 40}px)` }}>
            <FitBlock
              text={text}
              width={box.width - side - 30}
              height={row * 0.9}
              maxSize={96}
              family={family}
              weight={800}
              lineHeight={1}
              tracking={-0.035}
            />
          </div>
        </div>
      ))}
    </Area>
  );
}

export function Captions() {
  const { height, tall } = useFrame();
  const phrase = usePhrase({ words: tall ? 4 : 6, chars: tall ? 16 : 32, lines: tall ? 2 : 1 });
  if (!phrase) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: 60,
        right: tall ? 130 : 60,
        bottom: tall ? height * 0.27 : 90,
        textAlign: "center",
        fontFamily: `"${family}"`,
        fontWeight: 800,
        fontSize: tall ? 84 : 68,
        letterSpacing: "-0.035em",
        lineHeight: 1.14,
        color: colors.text,
        textShadow: "0 3px 16px #000000B3, 0 1px 3px #00000099",
      }}
    >
      {phrase.words.map(({ text, strong, sinceMs }, index) => (
        <span key={`${phrase.index}-${index}`}>
          <span style={{ position: "relative", display: "inline-block" }}>
            {strong && sinceMs >= 0 ? (
              <span
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  bottom: "0.02em",
                  height: "0.16em",
                  backgroundColor: colors.accent,
                  transform: `scaleX(${swipe(ramp(sinceMs, 260))}) rotate(-1deg)`,
                  transformOrigin: "0 50%",
                }}
              />
            ) : null}
            <span style={{ position: "relative" }}>{text}</span>
          </span>{" "}
        </span>
      ))}
    </div>
  );
}

export function BrollFrame({ cutaway: { rect, id } }: BrollFrameProps) {
  const { x, y, width, height } = rect;
  const sides = [
    sketchLine([x, y], [x + width, y], `${id}t`, 5),
    sketchLine([x + width, y], [x + width, y + height], `${id}r`, 5),
    sketchLine([x + width, y + height], [x, y + height], `${id}b`, 5),
    sketchLine([x, y + height], [x, y], `${id}l`, 5),
  ];
  return (
    <Ink>
      {sides.map((d) => (
        <Stroke key={d} d={d} color={colors.accent} width={14} />
      ))}
    </Ink>
  );
}
