import { AbsoluteFill, Easing } from "remotion";
import {
  FitText,
  Grain,
  PrintBorder,
  SpokenLine,
  ramp,
  splitHeadline,
  useFrame,
  useReelScene,
  type TitleProps,
  type StatCardProps,
  type PointsProps,
} from "@studio/kit";

export const tokens = {
  colors: { accent: "#84D7FF", ink: "#15191F" },
  fonts: { display: "Sofia Sans Extra Condensed", body: "Onest" },
};
export const BrollFrame = PrintBorder;
export function Captions() {
  return <SpokenLine serif />;
}

function Dial({ amount }: { amount: number }) {
  return (
    <svg
      viewBox="0 0 980 560"
      style={{
        position: "absolute",
        width: 980,
        left: "50%",
        transform: "translateX(-50%)",
        top: 20,
        opacity: 0.72,
      }}
    >
      <path
        d="M75 515 A415 415 0 0 1 905 515"
        stroke="#fff9"
        strokeWidth="43"
        strokeDasharray="2 30.6"
        fill="none"
      />
      <path
        d="M106 515 A384 384 0 0 1 874 515"
        pathLength="1"
        stroke="#FFF"
        strokeWidth="6"
        strokeDasharray="1"
        strokeDashoffset={1 - amount}
        fill="none"
        style={{ filter: "drop-shadow(0 0 14px white)" }}
      />
      <circle
        cx={490 - 384 * Math.cos(Math.PI * amount)}
        cy={515 - 384 * Math.sin(Math.PI * amount)}
        r={13}
        fill="white"
      />
    </svg>
  );
}

export function Title({ text, timeMs }: TitleProps) {
  const { lead, last } = splitHeadline(text);
  const { tall } = useFrame();
  const { person } = useReelScene();
  const room = tall ? 880 : 790;
  return (
    <>
      <Dial amount={0.28 + 0.65 * Easing.out(Easing.cubic)(ramp(timeMs, 1740))} />
      <div
        style={{
          position: "absolute",
          left: tall ? 74 : 90,
          bottom: tall ? (person ? "70.5%" : "76%") : "48%",
          color: "white",
        }}
      >
        <FitText text={lead.toUpperCase()} family="Onest" weight={610} maxSize={40} width={room} />
        <FitText
          text={last.toUpperCase()}
          family={tokens.fonts.display}
          weight={850}
          maxSize={person ? 300 : 190}
          width={room}
          style={{
            lineHeight: 0.92,
            background: "linear-gradient(white 16%, #9CA4AE 56%, #F7FDFF 74%,#A6B1BB)",
            backgroundClip: "text",
            color: "transparent",
            filter: "drop-shadow(0 4px 10px #0005)",
          }}
        />
      </div>
    </>
  );
}
export function StatCard({ value, label, timeMs }: StatCardProps) {
  const { tall, width, height } = useFrame();
  const room = tall ? 838 : 1160;
  const enter = Easing.out(Easing.cubic)(ramp(timeMs, 500));
  return (
    <AbsoluteFill
      style={{
        background:
          "repeating-linear-gradient(90deg,#ffffff06,#0002 24px,#ffffff0c 46px),radial-gradient(ellipse at 40% 56%,#48505A,#121519 78%)",
        color: "white",
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          clipPath: "polygon(100% 0,100% 100%,0 100%)",
          background: "#FFFFFF0D",
        }}
      />
      <div
        style={{
          position: "absolute",
          top: height * 0.17,
          left: (width - room) / 2 - 20,
          transform: `perspective(1200px) translateZ(${(enter - 1) * 420}px)`,
        }}
      >
        <FitText text={label.toUpperCase()} width={room} maxSize={50} weight={650} family="Onest" />
        <FitText
          text={value}
          width={room}
          maxSize={tall ? 510 : 320}
          weight={830}
          family={tokens.fonts.display}
          style={{
            lineHeight: 0.92,
            background: "linear-gradient(white,#A8B1BC 60%,#fff)",
            backgroundClip: "text",
            color: "transparent",
          }}
        />
      </div>
      <svg
        viewBox="0 0 1080 390"
        style={{
          position: "absolute",
          width: tall ? 1080 : 1150,
          top: height * 0.48,
          left: "50%",
          transform: "translateX(-50%)",
        }}
      >
        {Array.from({ length: 27 }, (_, i) => {
          const x = 98 + (i % 9) * 109;
          const y = 55 + Math.floor(i / 9) * 110;
          const hot = i === 13;
          return (
            <g
              key={x + "-" + y}
              fill={hot ? tokens.colors.accent : "#D7E2EA"}
              opacity={hot ? 1 : 0.22 + 0.38 * ramp(timeMs - i * 29, 300)}
              transform={`translate(${x},${y}) scale(${hot ? 1 + 0.52 * enter : 1})`}
              style={hot ? { filter: "drop-shadow(0 0 18px #65CDFF)" } : undefined}
            >
              <circle r={15} />
              <path d="M-26 39 Q-26 19 0 19 Q26 19 26 39 V46 H-26 Z" />
            </g>
          );
        })}
      </svg>
      <Grain amount={0.12} />
    </AbsoluteFill>
  );
}

export function Points({ items, heading }: PointsProps) {
  const { width, tall, height } = useFrame();
  const room = tall ? 848 : 1350;
  const cell = room / items.length;
  return (
    <div
      style={{
        position: "absolute",
        left: (width - room) / 2 - (tall ? 28 : 0),
        bottom: tall ? height * 0.265 : 85,
        color: "#fff",
        background: "repeating-linear-gradient(90deg,#ffffff08,transparent 24px),#15171EDA",
        border: "2px solid #FFF4",
        borderRadius: 31,
        width: room,
        padding: "30px 0 36px",
        boxShadow: "0 18px 34px #0004",
      }}
    >
      {heading && (
        <FitText
          text={heading.toUpperCase()}
          width={room}
          family="Onest"
          maxSize={33}
          weight={600}
        />
      )}
      <div style={{ display: "flex", position: "relative", marginTop: 24 }}>
        <div
          style={{
            position: "absolute",
            height: 2,
            top: 22,
            left: cell / 2,
            right: cell / 2,
            background: "#FFF5",
          }}
        />
        {items.map(({ text, shown, sinceMs }, i) => (
          <div
            key={text}
            style={{
              width: cell,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 20,
            }}
          >
            <div
              style={{
                zIndex: 1,
                width: 44,
                height: 44,
                borderRadius: "50%",
                border: "2px solid #fff9",
                background: sinceMs < 0 ? "#292D33" : tokens.colors.accent,
                boxShadow: sinceMs < 0 ? "none" : "0 0 24px #84D7FFAA",
                textAlign: "center",
                font: "28px/44px PT Mono",
                color: sinceMs < 0 ? "#FFF" : "#0E1822",
              }}
            >
              {i + 1}
            </div>
            <FitText
              text={text}
              width={cell - 20}
              maxSize={38}
              family="Onest"
              weight={580}
              style={{ opacity: shown }}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
