import { Broll, BrollFrames, Slots, SpeakerStage, useSlotVisible } from "@studio/kit";
import { Title, StatCard, Points, BrollFrame, Captions, tokens } from "@studio/design";

export default function Look() {
  const on = useSlotVisible();

  return (
    <>
      <SpeakerStage background={tokens.colors.paper} grade="grayscale(1) contrast(1.17)">
        <Slots title={Title} statCard={StatCard} points={Points} />
      </SpeakerStage>
      <Broll />
      <BrollFrames frame={BrollFrame} />
      {!on && <Captions />}
    </>
  );
}
