import { Easing } from "remotion";
import {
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

const colors = { accent: "#8CC24A", shade: "#72A834", ink: "#11180B", paper: "#FFFFFF" };
const family = "Golos Text";
export const tokens = { colors, fonts: { display: family, body: family } };

const out = Easing.out(Easing.poly(5));

export function useStage(): { person: Box; text: Box; apple: Box } {
  const { width, height, tall } = useFrame();
  if (tall) {
    const size = width * 1.12;
    return {
      person: { x: 0, y: height * 0.4, width, height: height * 0.6 },
      text: { x: 64, y: 230, width: width - 150, height: height * 0.3 },
      apple: { x: (width - size) / 2, y: height * 0.5, width: size, height: size },
    };
  }
  const size = height * 1.02;
  return {
    person: { x: width * 0.46, y: 0, width: width * 0.54, height },
    text: { x: 84, y: 90, width: width * 0.47, height: height - 180 },
    apple: { x: width * 0.73 - size / 2, y: height * 0.2, width: size, height: size },
  };
}

export function Captions() {
  const { height, tall } = useFrame();
  const phrase = usePhrase({ words: 6, chars: tall ? 18 : 30, lines: tall ? 2 : 1 });
  if (!phrase) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: tall ? 64 : 84,
        width: tall ? 840 : 1300,
        bottom: tall ? height * 0.27 : 84,
        fontFamily: `"${family}"`,
        fontWeight: 700,
        fontSize: tall ? 74 : 66,
        letterSpacing: "-0.03em",
        lineHeight: 1.24,
      }}
    >
      <span
        style={{
          color: colors.ink,
          backgroundColor: colors.accent,
          padding: "0.06em 0.22em",
          boxDecorationBreak: "clone",
          WebkitBoxDecorationBreak: "clone",
        }}
      >
        {phrase.words.map(({ text }) => text).join(" ")}
      </span>
    </div>
  );
}

export function Title({ text, timeMs }: TitleProps) {
  const { text: box } = useStage();
  const up = 1 - out(ramp(timeMs, 600));
  return (
    <div
      style={{
        position: "absolute",
        left: box.x,
        top: box.y,
        width: box.width,
        height: box.height,
        display: "flex",
        alignItems: "center",
        color: colors.ink,
      }}
    >
      <FitBlock
        text={text}
        width={box.width}
        height={box.height}
        maxSize={210}
        family={family}
        weight={800}
        lineHeight={0.94}
        tracking={-0.05}
        lineStyle={(index) => ({ transform: `translateX(${up * (18 + index * 16)}px)` })}
      />
    </div>
  );
}

export function StatCard({ value, label, timeMs }: StatCardProps) {
  const { width, height, tall } = useFrame();
  const { text: box } = useStage();
  const rise = out(ramp(timeMs, 520));
  const label_ = out(ramp(timeMs - 260, 400));
  return (
    <>
      <div
        style={{
          position: "absolute",
          left: box.x - 20,
          top: height * 0.12,
          color: colors.paper,
          clipPath: `inset(0 -40px ${(1 - rise) * 100}% -40px)`,
        }}
      >
        <div style={{ transform: `translateY(${(1 - rise) * 160}px)` }}>
          <FitBlock
            text={value}
            width={tall ? width - 90 : width * 0.52}
            height={tall ? height * 0.24 : height * 0.6}
            maxSize={620}
            family={family}
            weight={800}
            lineHeight={0.92}
            tracking={-0.07}
          />
        </div>
      </div>
      <div
        style={{
          position: "absolute",
          left: box.x,
          bottom: tall ? height * 0.585 : 110,
          width: box.width,
          color: colors.ink,
          opacity: label_,
          transform: `translateY(${(1 - label_) * 30}px)`,
        }}
      >
        <FitBlock
          text={label}
          width={box.width}
          height={180}
          maxSize={92}
          family={family}
          weight={700}
          tracking={-0.04}
          lineHeight={1}
        />
      </div>
    </>
  );
}

export function Points({ items }: PointsProps) {
  const { text: box } = useStage();
  const said = items.filter(({ sinceMs }) => sinceMs >= 0);
  const current = said.length - 1;
  const row = box.height / items.length;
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
        justifyContent: "center",
      }}
    >
      {said.map(({ text, sinceMs }, index) => {
        const enter = out(ramp(sinceMs, 460));
        return (
          <div
            key={text}
            style={{
              height: row,
              display: "flex",
              alignItems: "center",
              color: index === current ? colors.paper : colors.ink,
              transform: `translateX(${(1 - enter) * -120}px)`,
            }}
          >
            <FitBlock
              text={text}
              width={box.width}
              height={row * 0.92}
              maxSize={150}
              family={family}
              weight={800}
              lineHeight={0.94}
              tracking={-0.05}
            />
          </div>
        );
      })}
    </div>
  );
}

export function BrollFrame({ cutaway: { rect } }: BrollFrameProps) {
  return (
    <div
      style={{
        position: "absolute",
        left: rect.x - 28,
        top: rect.y - 28,
        width: rect.width + 56,
        height: rect.height + 56,
        boxSizing: "border-box",
        border: `28px solid ${colors.accent}`,
      }}
    />
  );
}

export function Apple({ shown }: { shown: number }) {
  const { apple } = useStage();
  return (
    <div
      style={{
        position: "absolute",
        left: apple.x,
        top: apple.y,
        width: apple.width,
        height: apple.height,
        borderRadius: "46% 54% 48% 52% / 44% 45% 55% 56%",
        backgroundColor: colors.shade,
        transform: `scale(${0.7 + 0.3 * shown})`,
      }}
    />
  );
}
