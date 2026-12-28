import { AbsoluteFill } from "remotion";
import {
  Broll,
  BrollFrames,
  Grain,
  Slots,
  Window,
  ramp,
  torn,
  useFrame,
  useReelScene,
} from "@studio/kit";
import { Title, StatCard, Points, BrollFrame, Captions, tokens } from "@studio/design";

export default function Look() {
  const { tall, width, height } = useFrame();
  const { age, slot, ms } = useReelScene();
  const list = slot?.content.kind === "points";
  const photo = tall
    ? { x: 23, y: list ? 1190 : 716, width: 1034, height: list ? 812 : 961 }
    : { x: 1020, y: 128, width: 826, height: 812 };
  const paper = {
    x: tall ? 29 : 975,
    y: tall ? 145 : 45,
    width: tall ? 1022 : 930,
    height: tall ? 1580 : 967,
  };
  return (
    <AbsoluteFill style={{ background: tokens.colors.paper }}>
      <div
        style={{
          position: "absolute",
          left: paper.x,
          top: paper.y,
          width: paper.width,
          height: paper.height,
          clipPath: torn({ ...paper, seed: 13, depth: 12 }),
          background: "linear-gradient(#A7C6DF,#F2EBD9)",
          transform: "rotate(-1.5deg)",
        }}
      />
      <div
        style={{
          position: "absolute",
          width,
          height,
          filter: "drop-shadow(7px 17px 15px #402C1959)",
          transform: `translateY(${(1 - ramp(age, 520)) * 18}px)`,
        }}
      >
        <Window
          box={photo}
          zoom={1.04 + 0.07 * ramp(ms, 10000)}
          style={{
            clipPath: torn({ ...photo, seed: 21, depth: 22 }),
            transform: "rotate(2deg)",
            border: "18px solid #FFFDF2",
            background: "#FFFDF2",
          }}
          footageStyle={{ filter: "saturate(0.52) sepia(0.32) contrast(1.07)" }}
        />
      </div>
      <Slots title={Title} statCard={StatCard} points={Points} />
      <Broll />
      <BrollFrames frame={BrollFrame} />
      {!slot && <Captions />}
      <Grain amount={0.115} scale={1.35} style={{ mixBlendMode: "multiply" }} />
    </AbsoluteFill>
  );
}
