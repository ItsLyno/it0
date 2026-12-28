import { AbsoluteFill } from "remotion";
import {
  Broll,
  BrollFrames,
  jitter,
  Slots,
  useBoard,
  useFrame,
  usePhrase,
  Window,
} from "@studio/kit";
import { BrollFrame, Captions, Points, StatCard, Title } from "@studio/design";

export default function Look() {
  const on = useBoard() > 0;
  const frame = useFrame();
  const phrase = usePhrase({ words: 4, chars: 18, lines: 2 })?.index ?? 0;
  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      <Window
        box={frame}
        zoom={phrase % 2 === 0 ? 1.02 : 1.12}
        personAt={0.5 + jitter(`shift-${phrase}`, 0.012)}
        faceAt={0.32}
      />
      <Slots title={Title} statCard={StatCard} points={Points} />
      <Broll />
      <BrollFrames frame={BrollFrame} />
      {on ? null : <Captions />}
    </AbsoluteFill>
  );
}
