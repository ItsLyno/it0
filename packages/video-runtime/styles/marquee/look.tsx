import { Broll, BrollFrames, FilmedScene, Slots, useSlotVisible } from "@studio/kit";
import { Title, StatCard, Points, BrollFrame, Captions, Phrase } from "@studio/design";
export default function Look() {
  const on = useSlotVisible();
  return (
    <>
      <FilmedScene>
        <Slots title={Title} statCard={StatCard} points={Points} />
        {!on && <Phrase />}
      </FilmedScene>
      <Broll />
      <BrollFrames frame={BrollFrame} />
      {on && <Captions />}
    </>
  );
}
