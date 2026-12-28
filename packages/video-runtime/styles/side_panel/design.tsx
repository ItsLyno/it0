import { Easing } from "remotion";
import {
  FitBlock,
  ramp,
  useFrame,
  usePhrase,
  useTimeline,
  useTimeMs,
  type Box,
  type BrollFrameProps,
  type PointsProps,
  type StatCardProps,
  type TitleProps,
} from "@studio/kit";

const colors = {
  accent: "#A3172E",
  paper: "#E3E7EA",
  ink: "#14202E",
  muted: "#66727F",
  line: "#B9C2CA",
};
const serif = "Literata";
const sans = "Golos Text";
export const tokens = { colors, fonts: { display: serif, body: sans } };

const settle = Easing.out(Easing.cubic);

export function usePanel(): { face: Box; panel: Box; page: Box } {
  const { width, height, tall } = useFrame();
  if (tall) {
    const top = height * 0.5;
    return {
      face: { x: 0, y: 0, width, height: top },
      panel: { x: 0, y: top, width, height: height - top },
      page: { x: 70, y: top + 184, width: width - 190, height: height * 0.21 },
    };
  }
  const split = width * 0.6;
  return {
    face: { x: 0, y: 0, width: split, height },
    panel: { x: split, y: 0, width: width - split, height },
    page: { x: split + 72, y: 230, width: width - split - 140, height: height - 420 },
  };
}

export function Panel() {
  const timeMs = useTimeMs();
  const { panel, page } = usePanel();
  const { slots, durationMs } = useTimeline();
  const started = slots.filter(({ startMs }) => startMs <= timeMs);
  const current = started.at(-1);
  const heading = started.findLast(({ content }) => content.kind === "title");
  const showsHeading = heading && heading !== current && heading.content.kind === "title";
  const since = { timeMs: timeMs - (current?.startMs ?? 0), durationMs };
  return (
    <div
      style={{
        position: "absolute",
        left: panel.x,
        top: panel.y,
        width: panel.width,
        height: panel.height,
        backgroundColor: colors.paper,
      }}
    >
      <div style={{ position: "absolute", left: -panel.x, top: -panel.y }}>
        {showsHeading && heading.content.kind === "title" ? (
          <div
            style={{
              position: "absolute",
              left: page.x,
              top: page.y - 140,
              width: page.width,
              color: colors.accent,
            }}
          >
            <FitBlock
              text={heading.content.text}
              width={page.width}
              height={84}
              maxSize={42}
              family={sans}
              weight={600}
              lineHeight={1.15}
            />
          </div>
        ) : null}
        {current?.content.kind === "title" ? (
          <Heading text={current.content.text} {...since} />
        ) : null}
        {current?.content.kind === "stat_card" ? (
          <Figure value={current.content.value} label={current.content.label} {...since} />
        ) : null}
        {current?.content.kind === "points" ? (
          <Outline
            {...(current.content.heading === undefined ? {} : { heading: current.content.heading })}
            items={current.content.items.map(({ text, startMs }) => ({
              text,
              sinceMs: timeMs - startMs,
              shown: settle(ramp(timeMs - startMs, 400)),
            }))}
            {...since}
          />
        ) : null}
        <Folio page={page} shown={started.length} of={slots.length} />
      </div>
    </div>
  );
}

function Folio({ page, shown, of }: { page: Box; shown: number; of: number }) {
  const { height, tall } = useFrame();
  if (tall) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: page.x,
        top: height - 110,
        width: page.width,
        display: "flex",
        gap: 10,
      }}
    >
      {Array.from({ length: of }, (_, index) => (
        <div
          key={index}
          style={{
            flex: 1,
            height: 5,
            backgroundColor: index < shown ? colors.accent : colors.line,
          }}
        />
      ))}
    </div>
  );
}

function Heading({ text, timeMs }: TitleProps) {
  const { page } = usePanel();
  const down = 1 - settle(ramp(timeMs, 500));
  return (
    <div
      style={{
        position: "absolute",
        left: page.x,
        top: page.y - 90,
        color: colors.ink,
        transform: `translateY(${down * 24}px)`,
      }}
    >
      <FitBlock
        text={text}
        width={page.width}
        height={page.height + 90}
        maxSize={142}
        family={serif}
        weight={600}
        lineHeight={1.02}
        tracking={-0.025}
      />
    </div>
  );
}

function Figure({ value, label, timeMs }: StatCardProps) {
  const { page } = usePanel();
  const shown = settle(ramp(timeMs, 450));
  return (
    <div
      style={{ position: "absolute", left: page.x, top: page.y, color: colors.ink, opacity: shown }}
    >
      <FitBlock
        text={value}
        width={page.width}
        height={page.height * 0.62}
        maxSize={360}
        family={serif}
        weight={500}
        lineHeight={0.95}
        tracking={-0.05}
        style={{ fontVariantNumeric: "lining-nums" }}
      />
      <div
        style={{
          width: page.width * shown,
          height: 3,
          backgroundColor: colors.ink,
          margin: "26px 0",
        }}
      />
      <FitBlock
        text={label}
        width={page.width}
        height={page.height * 0.3}
        maxSize={58}
        family={sans}
        weight={400}
        lineHeight={1.15}
      />
    </div>
  );
}

function Outline({ heading, items }: PointsProps) {
  const { page } = usePanel();
  const top = heading ? 110 : 0;
  const row = Math.min(170, (page.height - top) / items.length);
  return (
    <div
      style={{
        position: "absolute",
        left: page.x,
        top: page.y,
        width: page.width,
        color: colors.ink,
      }}
    >
      {heading && (
        <FitBlock
          text={heading}
          width={page.width}
          height={90}
          maxSize={78}
          family={serif}
          weight={600}
          lineHeight={1}
          tracking={-0.02}
          style={{ height: top }}
        />
      )}
      {items.map(({ text, shown }, index) => (
        <div
          key={text}
          style={{
            position: "relative",
            height: row,
            display: "flex",
            alignItems: "center",
            borderTop: `2px solid ${colors.line}`,
          }}
        >
          <span
            style={{
              width: 76,
              fontFamily: `"${serif}"`,
              fontStyle: "italic",
              fontSize: 54,
              color: shown > 0 ? colors.accent : colors.line,
            }}
          >
            {index + 1}
          </span>
          <div style={{ opacity: shown, transform: `translateY(${(1 - shown) * 14}px)` }}>
            <FitBlock
              text={text}
              width={page.width - 80}
              height={row * 0.84}
              maxSize={56}
              family={sans}
              weight={500}
              lineHeight={1.08}
              tracking={-0.01}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

export const Title = Heading;
export const StatCard = Figure;
export const Points = Outline;

export function Captions() {
  const { face } = usePanel();
  const { tall } = useFrame();
  const phrase = usePhrase({ words: 8, chars: tall ? 26 : 34, lines: 2 });
  if (!phrase) return null;
  return (
    <div
      style={{
        position: "absolute",
        left: face.x + 70,
        width: face.width - 140,
        top: face.y,
        height: face.height - 56,
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "center",
        textAlign: "center",
        fontFamily: `"${sans}"`,
        fontWeight: 500,
        fontSize: tall ? 52 : 44,
        textWrap: "balance",
        lineHeight: 1.36,
      }}
    >
      <span>
        <span
          style={{
            backgroundColor: colors.paper,
            color: colors.ink,
            padding: "0.12em 0.4em",
            boxDecorationBreak: "clone",
            WebkitBoxDecorationBreak: "clone",
          }}
        >
          {phrase.words.map(({ text }) => text).join(" ")}
        </span>
      </span>
    </div>
  );
}

export function BrollFrame({ cutaway: { rect } }: BrollFrameProps) {
  return (
    <div
      style={{
        position: "absolute",
        left: rect.x,
        top: rect.y,
        width: rect.width,
        height: rect.height,
        boxSizing: "border-box",
        border: `3px solid ${colors.ink}`,
      }}
    />
  );
}
