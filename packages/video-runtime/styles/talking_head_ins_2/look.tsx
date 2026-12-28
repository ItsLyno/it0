import { AbsoluteFill, interpolate } from "remotion";
import { Broll, BrollFrames, Slots, useBoard, useFrame, Window } from "@studio/kit";
import { BrollFrame, Captions, Points, StatCard, Title } from "@studio/design";

export default function Look() {
  const board = useBoard();
  const frame = useFrame();
  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      <Window
        box={frame}
        zoom={interpolate(board, [0, 1], [1, frame.tall ? 1.18 : 1.3])}
        faceAt={frame.tall ? 0.6 : 0.33}
        personAt={frame.tall ? 0.5 : interpolate(board, [0, 1], [0.5, 0.34])}
      />
      <Slots title={Title} statCard={StatCard} points={Points} />
      <Broll />
      <BrollFrames frame={BrollFrame} />
      {board > 0 ? null : <Captions />}
    </AbsoluteFill>
  );
}
