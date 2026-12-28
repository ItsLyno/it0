import { AbsoluteFill } from "remotion";
import { Broll, BrollFrames, Slots, useBoard, Window } from "@studio/kit";
import {
  BrollFrame,
  Captions,
  Desk,
  Points,
  PrintEdge,
  printShadow,
  StatCard,
  Title,
  tokens,
  usePrint,
} from "@studio/design";

export default function Look() {
  const board = useBoard();
  const { turn, border, ...box } = usePrint(board);
  return (
    <AbsoluteFill style={{ backgroundColor: tokens.colors.desk }}>
      {board > 0 ? <Desk /> : null}
      <Window
        box={box}
        style={{ transform: `rotate(${turn}deg)`, boxShadow: board > 0 ? printShadow : "none" }}
      >
        <PrintEdge border={border} />
      </Window>
      <Slots title={Title} statCard={StatCard} points={Points} />
      <Broll />
      <BrollFrames frame={BrollFrame} />
      {board > 0 ? null : <Captions />}
    </AbsoluteFill>
  );
}
