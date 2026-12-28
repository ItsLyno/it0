import { AbsoluteFill, Easing } from "remotion";
import {
  FitText,
  FitBlock,
  PrintBorder,
  SpokenLine,
  ramp,
  splitHeadline,
  useFrame,
  useReelScene,
  useTimeMs,
  type TitleProps,
  type PointsProps,
  type StatCardProps,
} from "@studio/kit";
export const tokens = {
  colors: { accent: "#DAFF87", paper: "#F5F4E9", ink: "#161D22" },
  fonts: { display: "Literata", body: "Onest" },
};
export const BrollFrame = PrintBorder;
export function Captions() {
  return <SpokenLine serif />;
}

export function Ribbon() {
  const { width, height } = useFrame();
  const ms = useTimeMs();
  const wave = Math.sin(ms / 600) * 58;
  return (
    <svg
      viewBox="0 0 1080 1920"
      preserveAspectRatio="none"
      style={{ position: "absolute", width, height }}
    >
      <defs>
        <linearGradient id="silk" x1="0%" y1="0%" x2="95%" y2="20%">
          <stop stopColor="#92C237" stopOpacity=".12" />
          <stop offset=".31" stopColor="#D0FD68" />
          <stop offset=".65" stopColor="#F4FFBD" />
          <stop offset="1" stopColor="#AFEF40" stopOpacity=".47" />
        </linearGradient>
      </defs>
      {[0, 1, 2].map((n) => {
        const y = 305 + 460 * n + wave;
        const d = `M-180 ${y + 420} C 190 ${y - 110} 920 ${y + 440} 1220 ${y - 123} C 950 ${y + 516} 195 ${y + 6 + n * 80} -180 ${y + 420}Z`;
        return (
          <g key={n} opacity={0.43 + n * 0.23}>
            <path d={d} fill="#B2FF33" style={{ filter: "blur(34px)" }} />
            <path d={d} fill="url(#silk)" stroke="#EAFFBC" strokeWidth={3} />
          </g>
        );
      })}
    </svg>
  );
}

export function Title({ text, timeMs }: TitleProps) {
  const { tall } = useFrame();
  const { person } = useReelScene();
  const { lead, last } = splitHeadline(text);
  const room = tall ? 850 : 820;
  return (
    <div
      style={{
        position: "absolute",
        left: tall ? 91 : 86,
        bottom: tall ? (person ? "71.5%" : "76%") : "50%",
        color: tokens.colors.paper,
        transform: `translateY(${12 * (1 - ramp(timeMs, 420))}px)`,
      }}
    >
      <FitText text={lead} width={room} maxSize={46} weight={450} family="Onest" />
      <FitText
        text={last}
        width={room}
        maxSize={person ? 216 : 162}
        weight={800}
        family="Literata"
        style={{
          fontStyle: "italic",
          lineHeight: 1,
          color: tokens.colors.accent,
          letterSpacing: "-0.045em",
        }}
      />
    </div>
  );
}

export function StatCard({ value, label, timeMs }: StatCardProps) {
  const { tall } = useFrame();
  const enter = Easing.out(Easing.cubic)(ramp(timeMs, 400));
  return (
    <div
      style={{
        position: "absolute",
        left: tall ? 74 : 198,
        top: tall ? 194 : 192,
        width: 474,
        height: 266,
        borderRadius: 44,
        background: "linear-gradient(130deg,#FFFFFFEC,#F2F1DFDA)",
        color: tokens.colors.ink,
        padding: 34,
        boxShadow: "0 20px 72px #0003",
        transform: `rotate(-5deg) translateY(${(1 - enter) * 64}px)`,
      }}
    >
      <FitText
        text={value}
        width={398}
        maxSize={122}
        family="Literata"
        weight={620}
        style={{ fontStyle: "italic", textAlign: "left" }}
      />
      <div
        style={{
          background: "#FFFFFFBB",
          borderRadius: 18,
          marginTop: 12,
          width: 410,
          padding: "19px 0",
        }}
      >
        <FitText text={label} width={406} maxSize={42} family="Onest" weight={530} />
      </div>
    </div>
  );
}
export function Points({ heading, items }: PointsProps) {
  const { width, height, tall } = useFrame();
  const room = tall ? 565 : 680;
  const step = (height * (tall ? 0.48 : 0.62)) / Math.max(3, items.length);
  const h = step * 0.79;
  return (
    <AbsoluteFill
      style={{
        background:
          "repeating-linear-gradient(90deg,#0002 0 3px,transparent 3px 40px), radial-gradient(ellipse at 60% 48%,#79942F,#172111 52%,#090C0B 76%)",
      }}
    >
      <Ribbon />
      {items.map(({ text, shown, sinceMs }, i) => {
        const up = items.length - 1 - i;
        return (
          <div
            key={text}
            style={{
              position: "absolute",
              top: height * (tall ? 0.145 : 0.1) + up * step,
              left: (width - room) / 2 + (i % 2 === 0 ? -85 : 85),
              width: room,
              height: h,
              background: "linear-gradient(125deg,#FFFFF6F5,#F0F0D8D6)",
              border: "3px solid #FFFFF5",
              borderRadius: 34,
              boxShadow: "0 16px 34px #0004",
              transform: `translateY(${(1 - shown) * 45}px) rotate(${(i % 2 ? 4 : -4) + Math.sin(sinceMs / 420)}deg)`,
              opacity: shown,
              color: tokens.colors.ink,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-evenly",
            }}
          >
            <span style={{ font: "500 42px Onest", color: "#53623F" }}>0{i + 1}</span>
            <FitBlock
              text={text}
              width={room - 160}
              height={h * 0.82}
              maxSize={51}
              family="Onest"
              weight={560}
            />
          </div>
        );
      })}
      {heading && (
        <FitText
          text={heading}
          width={820}
          family="Literata"
          maxSize={82}
          weight={540}
          style={{
            position: "absolute",
            bottom: tall ? 508 : 93,
            left: (width - 820) / 2,
            color: "white",
            textShadow: "0 2px 8px #000,0 4px 23px #000",
            fontStyle: "italic",
          }}
        />
      )}
    </AbsoluteFill>
  );
}
