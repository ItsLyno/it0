import type { ComponentType } from "react";
import { AbsoluteFill, useVideoConfig } from "remotion";
import { easeOutCubic, guard, progress } from "./captionPages.ts";
import { useTimeline, useTimeMs, useUnit } from "./context.ts";
import { sceneStep, STEP_ENTER_MS } from "./scene.ts";
import type {
  BrollFrameProps,
  PointsProps,
  SceneProps,
  SlotTiming,
  StatCardProps,
  TitleProps,
} from "./props.ts";
import type { KitStyle } from "./style.ts";

const BROLL_BORDER = 10;

export function enterExit({ timeMs, durationMs }: SlotTiming, enterMs: number, exitMs: number) {
  const enter = easeOutCubic(progress(timeMs, 0, enterMs));
  const exit = progress(timeMs, durationMs - exitMs, durationMs);
  return { enter, opacity: enter * (1 - exit) };
}

export function HookHeader({
  style: tokens,
  text,
  ...timing
}: { style: KitStyle; text: string } & SlotTiming) {
  const u = useUnit();
  const { width, height } = useVideoConfig();
  const { enter } = enterExit(timing, 350, 250);
  const { opacity } = enterExit(timing, 0, 250);
  return (
    <div
      style={{
        position: "absolute",
        left: 80 * u,
        top: 0.14 * height,
        width: width - 160 * u,
        textAlign: "center",
        opacity,
        transform: `translateY(${(1 - enter) * 24 * u}px)`,
        fontFamily: `"${tokens.typography.display.family}"`,
        fontWeight: tokens.typography.display.weight,
        fontSize: 76 * u,
        lineHeight: 1.12,
      }}
    >
      <span
        style={{
          display: "inline-block",
          color: tokens.palette.textPrimary,
          backgroundColor: tokens.palette.captionBg,
          borderRadius: tokens.radius * u,
          padding: `${20 * u}px ${32 * u}px`,
        }}
      >
        {guard(text, tokens)}
      </span>
    </div>
  );
}

export function StatCard({
  style: tokens,
  value,
  label,
  ...timing
}: { style: KitStyle; value: string; label: string } & SlotTiming) {
  const u = useUnit();
  const { width, height } = useVideoConfig();
  const { enter, opacity } = enterExit(timing, 300, 250);
  const { display, caption } = tokens.typography;
  return (
    <div
      style={{
        position: "absolute",
        left: width / 2,
        top: 0.4 * height,
        opacity,
        transform: `scale(${1 - 0.1 * (1 - enter)})`,
        transformOrigin: "0 0",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: -360 * u,
          top: -170 * u,
          width: 720 * u,
          height: 340 * u,
          borderRadius: tokens.radius * 2 * u,
          backgroundColor: tokens.palette.surface,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: -360 * u,
          top: -150 * u,
          width: 720 * u,
          textAlign: "center",
          fontFamily: `"${display.family}"`,
          fontWeight: display.weight,
          fontSize: 150 * u,
          lineHeight: 1,
          color: tokens.palette.accent,
        }}
      >
        {guard(value, tokens)}
      </div>
      <div
        style={{
          position: "absolute",
          left: -320 * u,
          top: 50 * u,
          width: 640 * u,
          textAlign: "center",
          fontFamily: `"${caption.family}"`,
          fontWeight: caption.weight,
          fontSize: 44 * u,
          lineHeight: 1.2,
          color: tokens.palette.textMuted,
        }}
      >
        {guard(label, tokens)}
      </div>
    </div>
  );
}

export function Slots({
  title: Title,
  statCard: Stat,
  points: Points,
  scenes = {},
  layer = "front",
}: {
  title?: ComponentType<TitleProps>;
  statCard?: ComponentType<StatCardProps>;
  points?: ComponentType<PointsProps>;
  scenes?: Record<string, ComponentType<SceneProps>>;
  layer?: "front" | "behind";
}) {
  const timeMs = useTimeMs();
  const on = useTimeline().slots.filter(
    ({ content, startMs, endMs }) =>
      timeMs >= startMs &&
      timeMs < endMs &&
      layer === ((content.kind === "scene" && content.layer) || "front"),
  );
  return (
    <AbsoluteFill>
      {on.map(({ id, content, startMs, endMs }) => {
        const timing = { timeMs: timeMs - startMs, durationMs: endMs - startMs };
        switch (content.kind) {
          case "title":
            return Title && <Title key={id} text={content.text} {...timing} />;
          case "stat_card":
            return (
              Stat && <Stat key={id} value={content.value} label={content.label} {...timing} />
            );
          case "points": {
            if (!Points) throw new Error("the look draws no lists: pass points to <Slots />");
            const items = content.items.map((item) => ({
              text: item.text,
              sinceMs: timeMs - item.startMs,
              shown: easeOutCubic(progress(timeMs, item.startMs, item.startMs + STEP_ENTER_MS)),
            }));
            const heading = content.heading === undefined ? {} : { heading: content.heading };
            return <Points key={id} {...heading} items={items} {...timing} />;
          }
          case "scene": {
            const Scene = scenes[content.name];
            if (!Scene) {
              throw new Error(`<Slots layer="${layer}"> has no scene named "${content.name}"`);
            }
            return <Scene key={id} step={sceneStep(content, timeMs)} {...timing} />;
          }
        }
      })}
    </AbsoluteFill>
  );
}

export function BrollFrames({ frame: Frame }: { frame: ComponentType<BrollFrameProps> }) {
  const timeMs = useTimeMs();
  const framed = useTimeline().cutaways.filter(
    (c) => c.layout === "frame" && timeMs >= c.startMs && timeMs < c.endMs,
  );
  return (
    <AbsoluteFill>
      {framed.map((cutaway) => (
        <Frame key={cutaway.id} cutaway={cutaway} />
      ))}
    </AbsoluteFill>
  );
}

export function FrameBorder({
  style: tokens,
  cutaway: { rect },
}: { style: KitStyle } & BrollFrameProps) {
  const t = BROLL_BORDER * useUnit();
  return (
    <div
      style={{
        position: "absolute",
        left: rect.x - t,
        top: rect.y - t,
        width: rect.width + 2 * t,
        height: rect.height + 2 * t,
        boxSizing: "border-box",
        borderWidth: t,
        borderStyle: "solid",
        borderColor: tokens.palette.surface,
      }}
    />
  );
}
