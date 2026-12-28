import { Fragment, type CSSProperties } from "react";
import { AbsoluteFill, useVideoConfig } from "remotion";
import { captionView, opaque, withAlpha, type CaptionWordView } from "./captionPages.ts";
import { useTimeline, useTimeMs, useUnit } from "./context.ts";
import type { Color, KitStyle } from "./style.ts";

const LINE_HEIGHT = 1.2;
const REFERENCE_GRADIENT_ALPHA = [0, 18, 42, 68, 100, 133, 163, 193, 220, 241, 255];
const REFERENCE_GRADIENT_SHARE = 9 / 16;

export function Captions({ style: tokens }: { style: KitStyle }) {
  const words = useTimeline().words;
  const timeMs = useTimeMs();
  const u = useUnit();
  const { width, height } = useVideoConfig();
  const style = tokens.captionStyle;
  const view = captionView(words, timeMs, tokens);
  const size = style.size * u;
  const top = (style.position / 100) * height;
  return (
    <AbsoluteFill>
      {style.gradient && <ReferenceGradient fill={tokens.palette.captionBg} height={height} />}
      {view && style.backing === "scrim" && (
        <Scrim top={top} size={size} fill={tokens.palette.captionBg} opacity={view.opacity} />
      )}
      {view && (
        <div
          style={{
            position: "absolute",
            left: 90 * u,
            top,
            width: width - 180 * u,
            textAlign: "center",
            fontFamily: `"${tokens.typography.caption.family}"`,
            fontWeight: tokens.typography.caption.weight,
            fontSize: size,
            lineHeight: LINE_HEIGHT,
            opacity: view.opacity,
            transform: `translateY(${view.offsetY * u}px) scale(${view.scale})`,
            transformOrigin: `50% ${(size * LINE_HEIGHT) / 2}px`,
            ...outline(tokens, size, u),
          }}
        >
          <span style={backing(tokens, size, u)}>
            {view.words.map((word, i) => (
              <Fragment key={`${word.startMs}-${word.text}`}>
                {i > 0 && " "}
                <Word word={word} tokens={tokens} u={u} />
              </Fragment>
            ))}
            {tokens.captionStyle.backing === "brackets" && (
              <Brackets color={tokens.palette.textPrimary} size={size} u={u} />
            )}
          </span>
        </div>
      )}
    </AbsoluteFill>
  );
}

function Word({ word, tokens, u }: { word: CaptionWordView; tokens: KitStyle; u: number }) {
  const box: CSSProperties = word.boxed
    ? {
        backgroundColor: tokens.palette.accent,
        borderRadius: tokens.radius * 0.5 * u,
        padding: `${4 * u}px ${12 * u}px`,
        margin: `0 ${-12 * u}px`,
      }
    : {};
  return <span style={{ color: word.color, ...box }}>{word.text}</span>;
}

function backing(tokens: KitStyle, size: number, u: number): CSSProperties {
  switch (tokens.captionStyle.backing) {
    case "plate":
      return {
        display: "inline-block",
        backgroundColor: tokens.palette.captionBg,
        borderRadius: tokens.radius * u,
        padding: `${14 * u}px ${24 * u}px`,
      };
    case "brackets":
      return {
        display: "inline-block",
        position: "relative",
        padding: `${0.3 * size}px ${0.5 * size}px`,
      };
    default:
      return {};
  }
}

function outline(tokens: KitStyle, size: number, u: number): CSSProperties {
  if (!tokens.captionStyle.outline) return {};
  const width = Math.max(2 * u, 0.08 * size);
  return {
    WebkitTextStroke: `${2 * width}px ${opaque(tokens.palette.captionBg)}`,
    paintOrder: "stroke fill",
  };
}

function Brackets({ color, size, u }: { color: Color; size: number; u: number }) {
  const length = 0.5 * size;
  const line = `${3 * u}px solid ${color}`;
  const corner = (place: CSSProperties): CSSProperties => ({
    position: "absolute",
    width: length,
    height: length,
    ...place,
  });
  return (
    <>
      <span style={corner({ left: 0, top: 0, borderLeft: line, borderTop: line })} />
      <span style={corner({ right: 0, top: 0, borderRight: line, borderTop: line })} />
      <span style={corner({ left: 0, bottom: 0, borderLeft: line, borderBottom: line })} />
      <span style={corner({ right: 0, bottom: 0, borderRight: line, borderBottom: line })} />
    </>
  );
}

function Scrim({
  top,
  size,
  fill,
  opacity,
}: {
  top: number;
  size: number;
  fill: Color;
  opacity: number;
}) {
  const fade = 2.5 * size;
  return (
    <AbsoluteFill style={{ opacity }}>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: top - fade,
          height: fade,
          background: `linear-gradient(${withAlpha(fill, "00")}, ${fill})`,
        }}
      />
      <div
        style={{ position: "absolute", left: 0, right: 0, top, bottom: 0, backgroundColor: fill }}
      />
    </AbsoluteFill>
  );
}

function ReferenceGradient({ fill, height }: { fill: Color; height: number }) {
  const last = REFERENCE_GRADIENT_ALPHA.length - 1;
  const stops = REFERENCE_GRADIENT_ALPHA.map(
    (alpha, i) => `${withAlpha(fill, alpha.toString(16).padStart(2, "0"))} ${(i / last) * 100}%`,
  );
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        height: height * REFERENCE_GRADIENT_SHARE,
        background: `linear-gradient(${stops.join(", ")})`,
      }}
    />
  );
}
