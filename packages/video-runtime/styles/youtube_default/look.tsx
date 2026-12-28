import { AbsoluteFill } from "remotion";
import {
  Broll,
  BrollFrames,
  Slots,
  useBoard,
  useFrame,
  useTimeline,
  useTimeMs,
  Window,
} from "@studio/kit";
import {
  BrollFrame,
  Captions,
  Chapters,
  Points,
  StatCard,
  Title,
  tokens,
  Shade,
} from "@studio/design";

export default function Look() {
  const board = useBoard();
  const frame = useFrame();
  const timeMs = useTimeMs();
  const { cutaways } = useTimeline();
  const punched = cutaways.filter(({ endMs }) => endMs <= timeMs).length % 2 === 1;
  return (
    <AbsoluteFill style={{ backgroundColor: tokens.colors.bg }}>
      <Window box={frame} zoom={punched ? 1.08 : 1} />
      {board > 0 ? <Shade shown={board} /> : null}
      <Slots title={Title} statCard={StatCard} points={Points} />
      <Broll />
      <BrollFrames frame={BrollFrame} />
      {board > 0 ? null : <Captions />}
      <Chapters />
    </AbsoluteFill>
  );
}
