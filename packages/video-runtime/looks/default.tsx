import { AbsoluteFill } from "remotion";
import { BrollFrames, Cut, Slots } from "@studio/kit";
import { BrollFrame, Captions, StatCard, Title } from "@studio/design";

export default function Look() {
  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      <Cut />
      <BrollFrames frame={BrollFrame} />
      <Slots title={Title} statCard={StatCard} />
      <Captions />
    </AbsoluteFill>
  );
}
