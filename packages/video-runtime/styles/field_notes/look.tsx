import { AbsoluteFill } from "remotion";
import { Window, Broll, BrollFrames, Slots, useFrame, useSlotVisible, Grain } from "@studio/kit";
import { Title, StatCard, Points, BrollFrame, Captions, tokens } from "@studio/design";
export default function Look() {
  const { tall } = useFrame();
  const on = useSlotVisible();

  return (
    <AbsoluteFill style={{ background: tokens.colors.paper }}>
      <AbsoluteFill
        style={{
          backgroundImage: "repeating-linear-gradient(transparent 0 57px,#48749625 57px 59px)",
          borderLeft: "46px solid #D6775A35",
        }}
      />
      <Window
        box={
          tall
            ? { x: 96, y: 836, width: 850, height: 800 }
            : { x: 1120, y: 144, width: 688, height: 780 }
        }
        style={{
          transform: "rotate(3deg)",
          boxShadow: "0 0 0 23px white, 8px 25px 48px #35220855",
        }}
      />
      <div
        style={{
          position: "absolute",
          left: tall ? 382 : 1290,
          top: tall ? 794 : 102,
          width: 284,
          height: 76,
          transform: "rotate(-6deg)",
          background: "#FFCB45B0",
        }}
      />
      <Broll />
      <BrollFrames frame={BrollFrame} />
      <Slots title={Title} statCard={StatCard} points={Points} />
      {!on && <Captions />}
      <Grain amount={0.075} />
    </AbsoluteFill>
  );
}
