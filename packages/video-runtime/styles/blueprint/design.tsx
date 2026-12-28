import { Easing } from "remotion";
import {
  FitBlock,
  fitLines,
  Grain,
  Ink,
  ramp,
  Stroke,
  useFrame,
  usePhrase,
  useTimeMs,
  type Box,
  type BrollFrameProps,
  type PointsProps,
  type StatCardProps,
  type TitleProps,
} from "@studio/kit";

const colors = {
  accent: "#FFB347",
  sheet: "#0F3D78",
  deep: "#0A2C59",
  line: "#DCEBFF",
  faint: "#5C8CC4",
};
const family = "PT Mono";
export const tokens = { colors, fonts: { display: family, body: family } };

const draw = Easing.inOut(Easing.cubic);
const MARGIN = 38;

export function useSheet(): { photo: Box; text: Box; stamp: Box } {
  const { width, height, tall } = useFrame();
  return tall
    ? {
        photo: { x: 140, y: height * 0.41, width: width - 360, height: height * 0.24 },
        text: { x: 110, y: 230, width: width - 290, height: height * 0.24 },
        stamp: { x: MARGIN, y: height * 0.68, width: width - MARGIN * 2, height: 190 },
      }
    : {
        photo: { x: 150, y: 150, width: width * 0.3, height: height * 0.66 },
        text: { x: width * 0.5, y: 130, width: width * 0.43, height: height * 0.6 },
        stamp: {
          x: width * 0.5,
          y: height - MARGIN - 150,
          width: width * 0.5 - MARGIN,
          height: 150,
        },
      };
}

export function Sheet() {
  const { width, height } = useFrame();
  const grid = (step: number, color: string, thick: number) =>
    `repeating-linear-gradient(${color} 0 ${thick}px, transparent ${thick}px ${step}px), repeating-linear-gradient(90deg, ${color} 0 ${thick}px, transparent ${thick}px ${step}px)`;
  return (
    <>
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage: `${grid(150, "#5C8CC44D", 2)}, ${grid(30, "#5C8CC426", 1)}`,
        }}
      />
      <Grain color={colors.deep} amount={0.5} frequency={0.7} />
      <div
        style={{
          position: "absolute",
          left: MARGIN,
          top: MARGIN,
          width: width - MARGIN * 2,
          height: height - MARGIN * 2,
          boxSizing: "border-box",
          border: `4px solid ${colors.line}`,
        }}
      />
    </>
  );
}

export function Tinted() {
  return (
    <>
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundColor: "#B4D7FF",
          mixBlendMode: "multiply",
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundColor: "#0B2F61",
          mixBlendMode: "lighten",
        }}
      />
    </>
  );
}

function Dimension({
  from,
  to,
  text,
  shown,
  color = colors.line,
}: {
  from: readonly [number, number];
  to: readonly [number, number];
  text?: string;
  shown: number;
  color?: string;
}) {
  if (shown <= 0) return null;
  const flat = from[1] === to[1];
  const length = flat ? to[0] - from[0] : to[1] - from[1];
  const tick = 16;
  const reach = (length / 2) * draw(shown);
  const middle = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2] as const;
  const end = (side: number) =>
    flat
      ? ([middle[0] + reach * side, middle[1]] as const)
      : ([middle[0], middle[1] + reach * side] as const);
  const [a, b] = [end(-1), end(1)];
  return (
    <>
      <Ink>
        <Stroke d={`M ${a[0]} ${a[1]} L ${b[0]} ${b[1]}`} color={color} width={3} cap="butt" />
        {[a, b].map((point) => (
          <Stroke
            key={point.join()}
            d={`M ${point[0] - tick} ${point[1] + tick} L ${point[0] + tick} ${point[1] - tick}`}
            color={color}
            width={5}
          />
        ))}
      </Ink>
      {text !== undefined && shown > 0.5 && (
        <span
          style={{
            position: "absolute",
            left: middle[0],
            top: middle[1],
            transform: `translate(-50%, -50%) ${flat ? "" : "rotate(-90deg)"}`,
            backgroundColor: colors.sheet,
            padding: "0 14px",
            color,
            fontFamily: `"${family}"`,
            fontSize: 30,
            lineHeight: 1.2,
            whiteSpace: "nowrap",
          }}
        >
          {text}
        </span>
      )}
    </>
  );
}

export function PhotoMarks({ box }: { box: Box }) {
  const out = 26;
  const long = 64;
  const { x, y, width, height } = box;
  const corners = [
    [x, y, -1, -1],
    [x + width, y, 1, -1],
    [x, y + height, -1, 1],
    [x + width, y + height, 1, 1],
  ] as const;
  return (
    <>
      <Ink>
        <Stroke
          d={`M ${x} ${y} h ${width} v ${height} h ${-width} z`}
          color={colors.line}
          width={4}
          cap="butt"
        />
        {corners.map(([cx, cy, sx, sy]) => (
          <Stroke
            key={`${cx}-${cy}`}
            d={`M ${cx + sx * out} ${cy} h ${sx * long} M ${cx} ${cy + sy * out} v ${sy * long}`}
            color={colors.faint}
            width={3}
          />
        ))}
      </Ink>
      <Dimension from={[x, y - 56]} to={[x + width, y - 56]} shown={1} />
      <Dimension from={[x + width + 58, y]} to={[x + width + 58, y + height]} shown={1} />
    </>
  );
}

export function Title({ text, timeMs }: TitleProps) {
  const { text: box } = useSheet();
  const { size, lines } = fitLines({
    text: text.toUpperCase(),
    width: box.width,
    height: box.height - 90,
    maxSize: 128,
    family,
    weight: 400,
    lineHeight: 1.28,
  });
  const shown = draw(ramp(timeMs + 200, 700));
  return (
    <div style={{ position: "absolute", left: box.x, top: box.y, color: colors.line }}>
      {lines.map((line, index) => (
        <div
          key={line}
          style={{
            position: "relative",
            height: size * 1.28,
            width: box.width,
            fontFamily: `"${family}"`,
            fontSize: size,
            lineHeight: 1.28,
          }}
        >
          <Ink>
            <Stroke
              d={`M -40 ${size * 1.18} H ${box.width * shown + 30}`}
              color={colors.faint}
              width={2}
              cap="butt"
            />
          </Ink>
          <span
            style={{
              position: "relative",
              whiteSpace: "nowrap",
              color: index === lines.length - 1 ? colors.accent : colors.line,
            }}
          >
            {line}
          </span>
        </div>
      ))}
      <div style={{ position: "relative", height: 90 }}>
        <Dimension from={[0, 60]} to={[box.width, 60]} shown={ramp(timeMs - 250, 600)} />
      </div>
    </div>
  );
}

export function StatCard({ value, label, timeMs }: StatCardProps) {
  const { text: box } = useSheet();
  const { size } = fitLines({
    text: value,
    width: box.width - 70,
    height: box.height * 0.56,
    maxSize: 420,
    family,
    weight: 400,
    lineHeight: 1,
  });
  return (
    <div
      style={{
        position: "absolute",
        left: box.x,
        top: box.y,
        width: box.width,
        color: colors.line,
      }}
    >
      <div
        style={{
          position: "relative",
          height: size,
          fontFamily: `"${family}"`,
          fontSize: size,
          lineHeight: 1,
          marginLeft: 70,
          clipPath: `inset(${(1 - draw(ramp(timeMs, 520))) * 100}% -20px 0 -20px)`,
          color: colors.accent,
        }}
      >
        {value}
      </div>
      <Dimension from={[10, size * 0.08]} to={[10, size * 0.92]} shown={ramp(timeMs - 200, 500)} />
      <div style={{ position: "relative", height: 80 }}>
        <Dimension from={[70, 50]} to={[box.width, 50]} shown={ramp(timeMs - 320, 560)} />
      </div>
      <div style={{ marginLeft: 70, marginTop: 26, opacity: timeMs > 600 ? 1 : 0 }}>
        <FitBlock
          text={label}
          width={box.width - 70}
          height={130}
          maxSize={62}
          family={family}
          weight={400}
          lineHeight={1.1}
        />
      </div>
    </div>
  );
}

export function Points({ heading, items }: PointsProps) {
  const { text: box, photo } = useSheet();
  const { tall } = useFrame();
  const top = heading ? 100 : 0;
  const row = Math.min(180, (box.height - top) / items.length);
  const round = Math.min(38, row * 0.3);
  return (
    <>
      <Ink>
        {items.map(({ text, sinceMs }, index) => {
          const y = box.y + top + row * (index + 0.5);
          const end = {
            x: photo.x + photo.width,
            y: photo.y + photo.height * (0.22 + (0.56 * index) / Math.max(1, items.length - 1)),
          };
          const start = box.x - 24;
          const bend = photo.x + photo.width + 150 - index * 26;
          const shown = draw(ramp(sinceMs, 620));
          return shown > 0 && !tall ? (
            <g key={text}>
              <Stroke
                d={`M ${start} ${y} H ${bend} L ${end.x} ${end.y}`}
                color={colors.accent}
                width={4}
                cap="butt"
                shown={shown}
              />
              {shown > 0.95 && <circle cx={end.x} cy={end.y} r={10} fill={colors.accent} />}
            </g>
          ) : null;
        })}
      </Ink>
      {heading && (
        <div style={{ position: "absolute", left: box.x, top: box.y - 6, color: colors.faint }}>
          <FitBlock
            text={heading.toUpperCase()}
            width={box.width}
            height={70}
            maxSize={52}
            family={family}
            weight={400}
            style={{ color: "#A9CBF2" }}
          />
        </div>
      )}
      {items.map(({ text, sinceMs }, index) => (
        <div
          key={text}
          style={{
            position: "absolute",
            left: box.x,
            top: box.y + top + row * index,
            width: box.width,
            height: row,
            display: "flex",
            alignItems: "center",
            gap: 26,
            color: colors.line,
            opacity: sinceMs >= 0 ? 1 : 0,
          }}
        >
          <div
            style={{
              width: round * 2,
              height: round * 2,
              flexShrink: 0,
              boxSizing: "border-box",
              borderRadius: round * 2,
              border: `4px solid ${colors.accent}`,
              color: colors.accent,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: `"${family}"`,
              fontSize: round * 1.1,
            }}
          >
            {index + 1}
          </div>
          <div style={{ clipPath: `inset(0 ${(1 - ramp(sinceMs - 100, 380)) * 100}% 0 0)` }}>
            <FitBlock
              text={text}
              width={box.width - round * 2 - 30}
              height={row * 0.86}
              maxSize={66}
              family={family}
              weight={400}
              lineHeight={1.06}
            />
          </div>
        </div>
      ))}
    </>
  );
}

export function Captions() {
  const { stamp } = useSheet();
  const { tall } = useFrame();
  const timeMs = useTimeMs();
  const phrase = usePhrase({ words: 8, chars: tall ? 24 : 30, lines: 2 });
  if (!phrase) return null;
  const side = 150;
  const cell = {
    boxSizing: "border-box",
    borderLeft: `3px solid ${colors.line}`,
    height: "100%",
  } as const;
  const seconds = (timeMs / 1000).toFixed(1).padStart(4, "0");
  return (
    <div
      style={{
        position: "absolute",
        left: stamp.x,
        top: stamp.y,
        width: stamp.width,
        height: stamp.height,
        boxSizing: "border-box",
        border: `4px solid ${colors.line}`,
        backgroundColor: colors.sheet,
        color: colors.line,
        fontFamily: `"${family}"`,
        display: "flex",
      }}
    >
      <div style={{ flex: 1, padding: "0 28px", display: "flex", alignItems: "center" }}>
        <span style={{ fontSize: tall ? 50 : 44, lineHeight: 1.2 }}>
          {phrase.words.map(({ text, said }, index) => (
            <span key={`${phrase.index}-${index}`} style={{ opacity: said ? 1 : 0.62 }}>
              {text}{" "}
            </span>
          ))}
        </span>
      </div>
      <div
        style={{
          ...cell,
          width: side,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <span style={{ fontSize: 36, color: colors.accent }}>{seconds}</span>
      </div>
    </div>
  );
}

export function BrollFrame({ cutaway: { rect } }: BrollFrameProps) {
  return <PhotoMarks box={rect} />;
}
