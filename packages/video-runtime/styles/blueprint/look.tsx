import { AbsoluteFill } from "remotion";
import { between, Broll, BrollFrames, Slots, useBoard, useFrame, Window } from "@studio/kit";
import {
  BrollFrame,
  Captions,
  PhotoMarks,
  Points,
  Sheet,
  StatCard,
  Tinted,
  Title,
  tokens,
  useSheet,
} from "@studio/design";

export default function Look() {
  const board = useBoard();
  const frame = useFrame();
  const { photo } = useSheet();
  const box = between(frame, photo, board);
  return (
    <AbsoluteFill style={{ backgroundColor: tokens.colors.sheet }}>
      {board > 0 ? <Sheet /> : null}
      <Window box={box} footageStyle={{ filter: "grayscale(1) contrast(0.92) brightness(1.32)" }}>
        <Tinted />
      </Window>
      {board > 0.95 ? <PhotoMarks box={photo} /> : null}
      <Slots title={Title} statCard={StatCard} points={Points} />
      <Broll />
      <BrollFrames frame={BrollFrame} />
      <Captions />
    </AbsoluteFill>
  );
}
