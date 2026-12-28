import { AbsoluteFill } from "remotion";
import { Broll, BrollFrames, useTimeline, useTimeMs, Window } from "@studio/kit";
import { BrollFrame, Captions, Panel, tokens, usePanel } from "@studio/design";

export default function Look() {
  const { face, page } = usePanel();
  const timeMs = useTimeMs();
  const framed = useTimeline().cutaways.some(
    ({ layout, startMs, endMs }) => layout === "frame" && timeMs >= startMs && timeMs < endMs,
  );
  return (
    <AbsoluteFill style={{ backgroundColor: tokens.colors.paper }}>
      <Window box={face} />
      <Captions />
      <Panel />
      {framed ? <Broll box={page} /> : null}
      {framed ? null : <BrollFrames frame={BrollFrame} />}
    </AbsoluteFill>
  );
}
