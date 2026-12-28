import { AbsoluteFill } from "remotion";
import { Broll, BrollFrames, Slots, useBoard, Window } from "@studio/kit";
import {
  BrollFrame,
  Captions,
  Points,
  StatCard,
  Television,
  Title,
  tokens,
  useToy,
  World,
} from "@studio/design";

export default function Look() {
  const board = useBoard();
  const { screen } = useToy(board);
  return (
    <AbsoluteFill style={{ backgroundColor: tokens.colors.sky }}>
      {board > 0 ? <World /> : null}
      <Television box={screen}>
        <Window
          box={screen}
          faceAt={0.31}
          style={{ borderRadius: board * 52, boxShadow: `0 0 0 ${board * 12}px #1B1F5E` }}
        />
      </Television>
      <Slots title={Title} statCard={StatCard} points={Points} />
      <Broll />
      <BrollFrames frame={BrollFrame} />
      {board > 0 ? null : <Captions />}
    </AbsoluteFill>
  );
}
