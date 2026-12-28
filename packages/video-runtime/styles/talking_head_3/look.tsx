import { AbsoluteFill } from "remotion";
import {
  Broll,
  BrollFrames,
  Slots,
  useBoard,
  useFrame,
  useHasPerson,
  useTimeline,
  useTimeMs,
  Window,
} from "@studio/kit";
import {
  BrollFrame,
  Captions,
  grade,
  Points,
  StatCard,
  Title,
  tokens,
  useSpread,
} from "@studio/design";

export default function Look() {
  const on = useBoard() > 0;
  const frame = useFrame();
  const cutOut = useHasPerson();
  const { person } = useSpread();
  const timeMs = useTimeMs();
  const { slots } = useTimeline();
  const cuts = slots.filter(({ startMs }) => startMs <= timeMs).length;
  const zoom = cuts % 2 === 0 ? 1.12 : 1;
  const footageStyle = { filter: grade };
  return (
    <AbsoluteFill style={{ backgroundColor: tokens.colors.accent }}>
      <Window
        box={frame}
        zoom={on ? 1 : zoom}
        footageStyle={footageStyle}
        style={{ opacity: on && cutOut ? 0 : 1 }}
      />
      {on && !cutOut ? (
        <AbsoluteFill style={{ backgroundColor: tokens.colors.accent, mixBlendMode: "multiply" }} />
      ) : null}
      <Slots title={Title} statCard={StatCard} points={Points} />
      {on && cutOut ? (
        <Window
          person
          box={person}
          zoom={frame.tall ? zoom : zoom * 1.2}
          faceAt={0.28}
          footageStyle={footageStyle}
        />
      ) : null}
      <Broll />
      <BrollFrames frame={BrollFrame} />
      {on ? null : <Captions />}
    </AbsoluteFill>
  );
}
