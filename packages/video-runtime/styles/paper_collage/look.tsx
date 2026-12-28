import { AbsoluteFill } from "remotion";
import {
  Broll,
  BrollFrames,
  Slots,
  torn,
  useBoard,
  useFrame,
  useHasPerson,
  Window,
} from "@studio/kit";
import {
  BrollFrame,
  Captions,
  cutOutStyle,
  Points,
  StatCard,
  Table,
  Title,
  tokens,
  useTable,
} from "@studio/design";

export default function Look() {
  const on = useBoard() > 0;
  const frame = useFrame();
  const cutOut = useHasPerson();
  const { person } = useTable();
  if (!on) {
    return (
      <AbsoluteFill>
        <Window box={frame} />
        <Broll />
        <BrollFrames frame={BrollFrame} />
        <Captions />
      </AbsoluteFill>
    );
  }
  const photo = {
    ...person,
    x: person.x + 40,
    width: person.width - 90,
    height: person.height - 90,
  };
  return (
    <AbsoluteFill style={{ backgroundColor: tokens.colors.kraft }}>
      <Window box={frame} style={{ opacity: 0 }} />
      <Table />
      {cutOut ? (
        <AbsoluteFill style={cutOutStyle}>
          <Window person box={person} />
        </AbsoluteFill>
      ) : (
        <AbsoluteFill style={{ filter: "drop-shadow(8px 14px 10px #0008)" }}>
          <Window
            box={photo}
            style={{ clipPath: torn({ ...photo, seed: "photo", depth: 16 }) }}
            footageStyle={{ filter: "grayscale(1) contrast(1.12) brightness(1.3)" }}
          />
        </AbsoluteFill>
      )}
      <Slots title={Title} statCard={StatCard} points={Points} />
      <Broll />
      <BrollFrames frame={BrollFrame} />
    </AbsoluteFill>
  );
}
