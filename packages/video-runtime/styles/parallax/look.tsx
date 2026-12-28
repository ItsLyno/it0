import { Broll, BrollFrames, FilmedScene, Slots, useReelScene } from "@studio/kit";
import { Title, StatCard, Points, BrollFrame, Captions } from "@studio/design";
export default function Look() {
  const { slot } = useReelScene();
  const title = slot?.content.kind === "title";
  return (
    <>
      <FilmedScene shadow={0.35}>{title && <Slots title={Title} />}</FilmedScene>
      <Broll />
      <BrollFrames frame={BrollFrame} />
      {!title && <Slots points={Points} statCard={StatCard} />}
      {(!slot || title) && <Captions />}
    </>
  );
}
