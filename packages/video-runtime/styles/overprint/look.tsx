import { AbsoluteFill } from "remotion";
import {
  Broll,
  BrollFrames,
  Cut,
  Person,
  Slots,
  usePhrase,
  useReelScene,
  useFrame,
} from "@studio/kit";
import { Title, StatCard, Points, BrollFrame, Captions, Press, Finish } from "@studio/design";
export default function Look() {
  const { person, slot, ms } = useReelScene();
  const { tall } = useFrame();
  const phrase = usePhrase({ words: 4, chars: 23, lines: 1 });
  const type = slot?.content.kind;
  const poster = type === "stat_card" || type === "points";
  const beat =
    slot?.content.kind === "points"
      ? slot.content.items.filter((item) => item.startMs <= ms).length
      : 0;
  const paper =
    type === "stat_card"
      ? 5
      : type === "points"
        ? ([3, 3, 6, 5][beat % 4] ?? 3)
        : (phrase?.index ?? 0) % 3;
  return (
    <AbsoluteFill style={{ background: "#100B07" }}>
      <AbsoluteFill
        style={{ opacity: person || poster ? 0 : 1, filter: "contrast(1.11) sepia(0.35)" }}
      >
        <Cut framed={false} />
      </AbsoluteFill>
      {(person || poster) && <Press index={paper} />}
      {!person && !poster && (
        <AbsoluteFill style={{ background: "linear-gradient(#050604BC,transparent 52%)" }} />
      )}
      <Slots title={Title} statCard={StatCard} points={Points} />
      {person && !poster && (
        <AbsoluteFill
          style={{
            transform: tall ? "translateY(12%)" : "translate(20%, 10%)",
            filter: "contrast(1.14) sepia(0.26) saturate(0.78)",
          }}
        >
          <Person />
        </AbsoluteFill>
      )}
      <Broll />
      <BrollFrames frame={BrollFrame} />
      <Captions />
      <Finish />
    </AbsoluteFill>
  );
}
