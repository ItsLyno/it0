import { AbsoluteFill } from "remotion";
import { Broll, BrollFrames, Slots, useBoard, useHasPerson, Window } from "@studio/kit";
import {
  Board,
  BrollFrame,
  Captions,
  Magnets,
  Points,
  Rails,
  StatCard,
  Title,
  tokens,
  useClass,
} from "@studio/design";

export default function Look() {
  const board = useBoard();
  const stands = useHasPerson() && board > 0;
  const {
    photo: { turn, ...box },
    teacher,
  } = useClass(board);
  return (
    <AbsoluteFill style={{ backgroundColor: tokens.colors.board }}>
      {board > 0 ? <Board /> : null}
      <Slots title={Title} statCard={StatCard} points={Points} />
      <Window
        box={box}
        style={{
          transform: `rotate(${turn}deg)`,
          boxShadow: "6px 16px 26px #0000008C",
          opacity: stands ? 0 : 1,
        }}
      >
        <AbsoluteFill style={{ boxShadow: `inset 0 0 0 ${board * 16}px #FBFAF4` }} />
        {board > 0.6 ? <Magnets /> : null}
      </Window>
      {board > 0 ? <Rails /> : <Captions />}
      {stands ? (
        <Window
          person
          box={teacher}
          zoom={1.16}
          faceAt={0.3}
          style={{ filter: "drop-shadow(10px 12px 18px #0000008C)" }}
        />
      ) : null}
      <Broll />
      <BrollFrames frame={BrollFrame} />
    </AbsoluteFill>
  );
}
