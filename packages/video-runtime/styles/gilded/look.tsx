import { Broll, BrollFrames, Slots, SpeakerStage, useSlotVisible } from "@studio/kit";
import { Title, StatCard, Points, BrollFrame, Captions } from "@studio/design";

export default function Look() {
  const on = useSlotVisible();

  return (
    <>
      <SpeakerStage
        background={"radial-gradient(ellipse at 56% 65%, #80552B, #1D1610 66%, #100E0D)"}
        grade="saturate(0.86) sepia(0.15)"
      >
        <Slots title={Title} statCard={StatCard} points={Points} />
      </SpeakerStage>
      <Broll />
      <BrollFrames frame={BrollFrame} />
      {!on && <Captions />}
    </>
  );
}
