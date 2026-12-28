import { Broll, BrollFrames, FilmedScene, Slots, useReelScene } from "@studio/kit";
import { Title, StatCard, Points, BrollFrame, Captions, Ribbon } from "@studio/design";
export default function Look() {
  const { slot, person } = useReelScene();
  const board = slot?.content.kind === "points";
  return (
    <>
      <FilmedScene shadow={0.66}>
        {person && <Ribbon />}
        {!board && <Slots title={Title} statCard={StatCard} />}
      </FilmedScene>
      <Broll />
      <BrollFrames frame={BrollFrame} />
      {board ? <Slots points={Points} /> : <Captions />}
    </>
  );
}
