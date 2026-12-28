import type { ReactNode } from "react";
import { AbsoluteFill, Easing } from "remotion";
import { useTimeMs, useTimeline } from "./context.ts";
import { Cut, Person } from "./Cut.tsx";
import { ramp, usePhrase } from "./phrase.ts";
import { FitText } from "./pieces.tsx";
import type { BrollFrameProps } from "./props.ts";
import { useFrame, useHasPerson } from "./window.tsx";

export function useReelScene() {
  const ms = useTimeMs();
  const { slots, cutaways } = useTimeline();
  const slot = slots.find(({ startMs, endMs }) => startMs <= ms && ms < endMs);
  const covered = cutaways.some(
    ({ layout, startMs, endMs }) => layout === "fullscreen" && startMs <= ms && ms < endMs,
  );
  const person = useHasPerson() && !covered;
  return { ms, slot, person, age: slot ? ms - slot.startMs : 0 };
}

export function splitHeadline(text: string) {
  const words = text.trim().split(/\s+/u);
  const last = words.pop() ?? "";
  return { lead: words.join(" "), last };
}

export function FilmedScene({ children, shadow = 0.46 }: { children: ReactNode; shadow?: number }) {
  const { person, slot, age } = useReelScene();
  const { tall } = useFrame();
  const offset = tall ? "translateY(6%)" : "translateX(13%)";
  const blur = slot && slot.startMs > 0 ? 1 - ramp(age, 160) : 0;
  return (
    <AbsoluteFill
      style={{
        background: "#0E1012",
        filter: blur > 0 ? `blur(${blur * 18}px)` : undefined,
        transform: `scale(${1 + blur * 0.055})`,
      }}
    >
      <AbsoluteFill
        style={{
          transform: offset,
          maskImage: tall
            ? "linear-gradient(transparent, black 14%)"
            : "linear-gradient(90deg, transparent, black 20%)",
        }}
      >
        <Cut framed={false} />
      </AbsoluteFill>
      <AbsoluteFill
        style={{
          background: `linear-gradient(rgba(0,0,0,${shadow + 0.22}),rgba(0,0,0,${shadow}) 33%,transparent 73%)`,
        }}
      />
      {children}
      {person && (
        <AbsoluteFill style={{ transform: offset }}>
          <Person />
        </AbsoluteFill>
      )}
      <AbsoluteFill style={{ background: "linear-gradient(transparent 46%,#0007 76%,#0009)" }} />
    </AbsoluteFill>
  );
}

export function SpokenLine({ serif, color = "#fff" }: { serif: boolean; color?: string }) {
  const { width, tall, height } = useFrame();
  const phrase = usePhrase({ words: 4, chars: tall ? 24 : 36, lines: 1 });
  if (!phrase) return null;
  const text = phrase.words.map((w) => w.text).join(" ");
  const { lead, last } = splitHeadline(text);
  const room = tall ? 810 : 1120;
  const enter = Easing.out(Easing.cubic)(ramp(phrase.sinceMs, 190));
  return (
    <div
      style={{
        position: "absolute",
        left: (width - room) / 2 - (tall ? 22 : 0),
        top: tall ? height * 0.612 : height * 0.765,
        color,
        textShadow: "0 2px 8px #000b",
        transform: `translateY(${12 * (1 - enter)}px)`,
      }}
    >
      <FitText
        text={serif ? lead.toUpperCase() : text}
        width={room}
        maxSize={serif ? 42 : 52}
        family="Onest"
        weight={550}
      />
      {serif && (
        <FitText
          text={last}
          width={room}
          maxSize={tall ? 100 : 82}
          family="Literata"
          weight={500}
          style={{ fontStyle: "italic" }}
        />
      )}
    </div>
  );
}

export function PrintBorder({ cutaway: { rect } }: BrollFrameProps) {
  return (
    <div
      style={{
        position: "absolute",
        left: rect.x,
        top: rect.y,
        width: rect.width,
        height: rect.height,
        boxShadow: "0 0 0 7px #fffef5, 0 12px 26px #0005",
      }}
    />
  );
}
