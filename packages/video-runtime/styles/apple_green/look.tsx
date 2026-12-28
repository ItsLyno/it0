import { AbsoluteFill } from "remotion";
import { Broll, BrollFrames, Slots, useBoard, useFrame, useHasPerson, Window } from "@studio/kit";
import {
  Apple,
  BrollFrame,
  Captions,
  Points,
  StatCard,
  Title,
  tokens,
  useStage,
} from "@studio/design";

export default function Look() {
  const board = useBoard();
  const frame = useFrame();
  const { person } = useStage();
  const cutOut = useHasPerson();
  const on = board > 0.5;
  return (
    <AbsoluteFill style={{ backgroundColor: tokens.colors.accent }}>
      <Window box={on ? person : frame} faceAt={0.3} style={{ opacity: on && cutOut ? 0 : 1 }} />
      {on && cutOut ? (
        <>
          <Apple shown={board} />
          <Slots statCard={StatCard} title={Hidden} points={Hidden} />
          <Window person box={person} zoom={1.2} faceAt={0.3} />
        </>
      ) : null}
      {on ? (
        <Slots title={Title} statCard={cutOut ? Hidden : StatCard} points={Points} />
      ) : (
        <Captions />
      )}
      <Broll />
      <BrollFrames frame={BrollFrame} />
    </AbsoluteFill>
  );
}

const Hidden = () => null;
