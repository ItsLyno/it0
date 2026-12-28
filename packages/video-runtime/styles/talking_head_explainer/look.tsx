import { AbsoluteFill, interpolate } from "remotion";
import { Broll, BrollFrames, Slots, useBoard, useFrame, useHasPerson, Window } from "@studio/kit";
import { BrollFrame, Captions, Points, StatCard, Title } from "@studio/design";

export default function Look() {
  const board = useBoard();
  const frame = useFrame();
  const cutOut = useHasPerson();
  const aside = {
    box: frame,
    zoom: frame.tall ? 1 : interpolate(board, [0, 1], [1, 1.34]),
    personAt: frame.tall ? 0.5 : interpolate(board, [0, 1], [0.5, 0.7]),
  };
  const dim = board * (cutOut ? 0.6 : 0.45);
  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      <Window {...aside} />
      <AbsoluteFill
        style={
          frame.tall
            ? { background: "linear-gradient(#0000 41%, #000000B8 56%, #000000B8)", opacity: board }
            : { backgroundColor: "black", opacity: dim }
        }
      />
      {cutOut && !frame.tall ? <Window person {...aside} /> : null}
      <Slots title={Title} statCard={StatCard} points={Points} />
      <Broll />
      <BrollFrames frame={BrollFrame} />
      {board > 0 ? null : <Captions />}
    </AbsoluteFill>
  );
}
