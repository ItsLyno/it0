import { AbsoluteFill } from "remotion";
import { Broll, BrollFrames, Slots, useBoard, useFrame, useHasPerson, Window } from "@studio/kit";
import {
  Barcode,
  BrollFrame,
  Captions,
  Cover,
  Masthead,
  Points,
  StatCard,
  Title,
} from "@studio/design";

export default function Look() {
  const on = useBoard() > 0;
  const frame = useFrame();
  const cutOut = useHasPerson();
  const shot = {
    box: frame,
    faceAt: 0.3,
    footageStyle: { filter: "contrast(1.08) saturate(1.12)" },
  };
  return (
    <AbsoluteFill style={{ backgroundColor: "white" }}>
      <Window {...shot} />
      {on ? (
        <>
          <Masthead />
          {cutOut ? <Window person {...shot} /> : null}
          <Slots title={Title} statCard={StatCard} points={Points} />
          <Barcode />
          <Cover />
        </>
      ) : (
        <Captions />
      )}
      <Broll />
      <BrollFrames frame={BrollFrame} />
    </AbsoluteFill>
  );
}
