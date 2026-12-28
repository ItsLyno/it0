import { AbsoluteFill } from "remotion";
import { Broll, BrollFrames, Slots, useBoard, Window } from "@studio/kit";
import {
  BrollFrame,
  Captions,
  Panel,
  Points,
  StatCard,
  Title,
  tokens,
  usePanel,
} from "@studio/design";

export default function Look() {
  const board = useBoard();
  const { face } = usePanel(board);
  return (
    <AbsoluteFill style={{ backgroundColor: tokens.colors.accent }}>
      <Window box={face} faceAt={0.3} />
      {board > 0 ? <Panel board={board} /> : null}
      <Slots title={Title} statCard={StatCard} points={Points} />
      <Broll />
      <BrollFrames frame={BrollFrame} />
      {board > 0 ? null : <Captions />}
    </AbsoluteFill>
  );
}
