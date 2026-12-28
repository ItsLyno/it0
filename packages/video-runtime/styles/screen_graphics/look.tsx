import { AbsoluteFill } from "remotion";
import { Broll, BrollFrames, Slots, useBoard, Window } from "@studio/kit";
import {
  BrollFrame,
  Captions,
  Chrome,
  Desktop,
  Points,
  StatCard,
  Title,
  tokens,
  useWindows,
} from "@studio/design";

export default function Look() {
  const board = useBoard();
  const { camera } = useWindows(board);
  return (
    <AbsoluteFill style={{ backgroundColor: tokens.colors.desk }}>
      {board > 0 ? <Desktop /> : null}
      <Slots title={Title} statCard={StatCard} points={Points} />
      {board > 0 ? <Chrome box={camera} name="camera.mov" active={false} /> : null}
      <Window box={camera} />
      <Broll />
      <BrollFrames frame={BrollFrame} />
      {board > 0 ? null : <Captions />}
    </AbsoluteFill>
  );
}
