import { AbsoluteFill, Easing } from "remotion";
import {
  FitText,
  FitBlock,
  PrintBorder,
  ramp,
  splitHeadline,
  torn,
  useFrame,
  usePhrase,
  type TitleProps,
  type StatCardProps,
  type PointsProps,
} from "@studio/kit";

export const tokens = {
  colors: { paper: "#EAE3D5", accent: "#203F6C", ink: "#241E18", sky: "#B6D0DF" },
  fonts: { display: "Playfair Display", body: "Literata" },
};
export const BrollFrame = PrintBorder;
const { colors, fonts } = tokens;
const shade = "drop-shadow(3px 9px 9px #30221340)";
const ease = Easing.out(Easing.cubic);

function Slip({ text, angle = 0 }: { text: string; angle?: number }) {
  const w = Math.min(730, 56 + text.length * 29);
  return (
    <div
      style={{
        position: "relative",
        background: "#FFFBF0",
        width: w,
        padding: "13px 15px 19px",
        boxShadow: "3px 6px 12px #503B2433",
        transform: `rotate(${angle}deg)`,
        color: colors.ink,
      }}
    >
      <FitText text={text} width={w - 30} maxSize={45} family={fonts.body} weight={460} />
    </div>
  );
}

export function Title({ text, timeMs }: TitleProps) {
  const { lead, last } = splitHeadline(text);
  const { tall } = useFrame();
  const slide = 1 - ease(ramp(timeMs, 600));
  return (
    <div
      style={{
        position: "absolute",
        top: tall ? 222 : 206,
        left: tall ? 88 : 98,
        width: 860,
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-end",
        transform: `translateY(${-slide * 18}px)`,
      }}
    >
      {lead && <Slip text={lead} angle={-3} />}
      <FitText
        text={last}
        width={860}
        maxSize={286}
        family={fonts.display}
        weight={840}
        style={{ color: colors.accent, letterSpacing: "-0.058em", lineHeight: 1.04 }}
      />
    </div>
  );
}

function Crowd({ count, timeMs }: { count: number; timeMs: number }) {
  const cols = Math.ceil(Math.sqrt(count * 1.35));
  const rows = Math.ceil(count / cols);
  const step = Math.min(92, 828 / cols, 635 / rows);
  return (
    <svg
      viewBox="0 0 840 660"
      width={840}
      height={660}
      style={{ position: "absolute", bottom: 0, left: 0 }}
    >
      <defs>
        <g id="figure">
          <path
            fill="#3B3027"
            d="M-5 -18 L-11 -13 -14 5 -11 8 -8 -4 -7 5 -8 28 -3 28 0 8 3 28 8 28 7 4 8 -4 11 8 14 5 11 -13 5 -18Z"
          />
          <circle cy="-24" r="6" fill="#534638" />
          <path d="M-5 -18L0 -7 5 -18" fill="#FDF2DF" />
        </g>
      </defs>
      {Array.from({ length: count }, (_, i) => {
        const x = 420 + ((i % cols) - (cols - 1) / 2) * step;
        const y = 330 + (Math.floor(i / cols) - (rows - 1) / 2) * step;
        const show = ramp(timeMs - (800 * i) / count, 195);
        return (
          <use
            key={x + "-" + y}
            href="#figure"
            transform={`translate(${x} ${y + 9 * (1 - show)}) scale(${step / 78})`}
            opacity={show}
          />
        );
      })}
    </svg>
  );
}

export function StatCard({ value, label, timeMs }: StatCardProps) {
  const { tall } = useFrame();
  const count = Number(value);
  const people =
    /человек|ответ|клиент|сотрудник|people|customers|responses|users|staff/iu.test(label) &&
    Number.isInteger(count) &&
    count > 0 &&
    count <= 240;
  return (
    <AbsoluteFill style={{ background: colors.paper }}>
      <div
        style={{
          position: "absolute",
          top: tall ? 263 : 270,
          left: tall ? 86 : 77,
          width: 868,
          transform: `scale(${0.94 + 0.06 * ease(ramp(timeMs, 540))})`,
        }}
      >
        <FitText
          text={value}
          width={868}
          maxSize={335}
          family={fonts.display}
          weight={820}
          style={{ color: colors.accent, letterSpacing: "-0.05em" }}
        />
        <div style={{ float: "right", marginTop: 16 }}>
          <Slip text={label} angle={-2} />
        </div>
      </div>
      <div
        style={{
          position: "absolute",
          left: tall ? 90 : 989,
          top: tall ? 747 : 202,
          width: 840,
          height: 660,
        }}
      >
        {people ? (
          <Crowd timeMs={timeMs} count={count} />
        ) : (
          <div style={{ filter: shade, transform: "rotate(-5deg)" }}>
            <div
              style={{
                width: 824,
                height: 590,
                clipPath: torn({ width: 824, height: 590, seed: "proof" }),
                background: "#FFFCF1",
                padding: 56,
              }}
            >
              <div style={{ borderBlock: "5px double #31281C", padding: 22 }}>
                <FitText
                  text={label}
                  width={660}
                  maxSize={80}
                  family={fonts.display}
                  weight={780}
                />
              </div>
              <div
                style={{
                  marginTop: 32,
                  height: 254,
                  background: "repeating-linear-gradient(#53483988 0 3px,transparent 3px 13px)",
                  maskImage:
                    "repeating-linear-gradient(90deg,black 0 211px,transparent 211px 235px)",
                }}
              />
            </div>
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
}

export function Points({ heading, items }: PointsProps) {
  const { tall } = useFrame();
  const row = Math.min(tall ? 223 : 170, (tall ? 862 : 750) / items.length);
  const w = tall ? 835 : 851;
  return (
    <div
      style={{
        position: "absolute",
        top: tall ? 236 : 98,
        left: tall ? 92 : 88,
        width: w,
        color: colors.accent,
      }}
    >
      {heading && (
        <FitText
          text={heading}
          width={w}
          maxSize={tall ? 145 : 108}
          weight={810}
          family={fonts.display}
          style={{ letterSpacing: "-0.05em", marginBottom: 50 }}
        />
      )}
      {items.map(({ text, shown }, i) => (
        <div
          key={text}
          style={{
            display: "flex",
            alignItems: "center",
            height: row,
            opacity: shown,
            transform: `translateY(${(1 - shown) * 45}px) rotate(${(i % 2 === 0 ? -1 : 1) * 2}deg)`,
            filter: shade,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              width: w,
              height: row * 0.84,
              background: "#FCF9EF",
              clipPath: torn({ width: w, height: row * 0.84, seed: text, depth: 8 }),
            }}
          >
            <span
              style={{
                font: `800 ${Math.min(105, row * 0.57)}px Playfair Display`,
                width: 170,
                textAlign: "center",
              }}
            >
              {i + 1}
            </span>
            <FitBlock
              text={text}
              width={w - 212}
              height={row * 0.63}
              maxSize={61}
              weight={500}
              family={fonts.body}
              style={{ color: colors.ink }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
export function Captions() {
  const page = usePhrase({ words: 4, chars: 23, lines: 1 });
  const { tall } = useFrame();
  if (!page) return null;
  return (
    <div style={{ position: "absolute", top: tall ? 425 : 450, left: 144 }}>
      <Slip text={page.words.map((w) => w.text).join(" ")} angle={2} />
    </div>
  );
}
