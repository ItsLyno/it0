import { AbsoluteFill } from "remotion";
import {
  Window,
  Broll,
  BrollFrames,
  Slots,
  useFrame,
  useSlotVisible,
  useTimeMs,
} from "@studio/kit";
import { Title, StatCard, Points, BrollFrame, Captions, tokens } from "@studio/design";
export default function Look() {
  const { tall } = useFrame();
  const ms = useTimeMs();
  const on = useSlotVisible();
  const t = 0.5 - 0.5 * Math.cos(ms / 1400);
  const a = 1 - t;
  const x = 3 * a * a * t * 250 + 3 * a * t * t * 290 + t * t * t * 480;
  const y = a * a * a * 176 + 3 * a * a * t * 220 + t * t * t * 125;
  return (
    <AbsoluteFill
      style={{ background: "radial-gradient(ellipse at 68% 35%,#8A1833,#2B0512 66%,#100209)" }}
    >
      <svg
        viewBox="0 0 1000 240"
        style={{ position: "absolute", width: "100%", top: tall ? 700 : 684 }}
      >
        <path
          d="M0 176 C250 220 290 0 480 125 S790 190 1000 45"
          stroke="#FE3D59"
          strokeWidth="4"
          fill="none"
        />
        <circle
          cx={x}
          cy={y}
          r="12"
          fill={tokens.colors.accent}
          style={{ filter: "drop-shadow(0 0 12px #FFAD5C)" }}
        />
      </svg>
      <Window
        box={
          tall
            ? { x: 148, y: 942, width: 764, height: 836 }
            : { x: 1160, y: 100, width: 626, height: 880 }
        }
        style={{ borderRadius: 72, boxShadow: "0 0 0 5px #FFDBC96B, 0 18px 80px #190209" }}
        footageStyle={{ filter: "sepia(0.15) contrast(1.06)" }}
      />
      <Broll />
      <BrollFrames frame={BrollFrame} />
      <Slots title={Title} statCard={StatCard} points={Points} />
      {!on && <Captions />}
    </AbsoluteFill>
  );
}
