import { AbsoluteFill } from "remotion";
import { Broll, BrollFrames, Slots, useBoard, useFrame, Window } from "@studio/kit";
import { BrollFrame, Captions, Points, StatCard, Title, useCorner } from "@studio/design";

export default function Look() {
  const on = useBoard() > 0;
  const frame = useFrame();
  const corner = useCorner();
  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      <Slots title={Title} statCard={StatCard} points={Points} />
      <Window box={on ? corner : frame} zoom={on ? 1.5 : 1} faceAt={0.31} />
      <Broll />
      <BrollFrames frame={BrollFrame} />
      {on ? null : <Captions />}
    </AbsoluteFill>
  );
}
