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
import { Bars, BrollFrame, Captions, grade, Points, StatCard, Title } from "@studio/design";

export default function Look() {
  const board = useBoard();
  const frame = useFrame();
  const timeMs = useTimeMs();
  const from = useTimeline().segments.findLast(({ atMs }) => atMs <= timeMs)?.atMs ?? 0;
  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      <Window
        box={frame}
        zoom={1.04 + Math.min(0.1, (timeMs - from) / 120_000)}
        footageStyle={{ filter: grade }}
      />
      <AbsoluteFill
        style={
          frame.tall
            ? { background: "linear-gradient(#07070626 36%, #070706D9 57%)", opacity: board }
            : { backgroundColor: "#070706", opacity: board * 0.62 }
        }
      />
      <Broll />
      <BrollFrames frame={BrollFrame} />
      <Bars />
      <Slots title={Title} statCard={StatCard} points={Points} />
      {board > 0 ? null : <Captions />}
    </AbsoluteFill>
  );
}
