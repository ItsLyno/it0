import type { VideoMark } from "@t3tools/contracts/video";
import { AbsoluteFill } from "remotion";
import { LookFrame } from "./LookFrame.tsx";
import type { ShownVersion } from "./preview/protocol.ts";

const MARK_COLOR = "#FF3B30";

export type MarkedFrameProps = ShownVersion & { mark?: VideoMark };

export function MarkedFrame({ mark, ...version }: MarkedFrameProps) {
  return (
    <>
      <LookFrame {...version} />
      {mark && <MarkOverlay mark={mark} />}
    </>
  );
}

function MarkOverlay({ mark }: { mark: VideoMark }) {
  if (mark.kind === "range") return null;
  if (mark.kind === "point") {
    return (
      <AbsoluteFill>
        <div
          style={{
            position: "absolute",
            left: `${mark.x * 100}%`,
            top: `${mark.y * 100}%`,
            width: 72,
            height: 72,
            margin: -36,
            borderRadius: 36,
            border: `10px solid ${MARK_COLOR}`,
            boxShadow: "0 0 0 4px white",
            boxSizing: "border-box",
          }}
        />
      </AbsoluteFill>
    );
  }
  const { x, y, w, h } = mark.box;
  return (
    <AbsoluteFill>
      <div
        style={{
          position: "absolute",
          left: `${x * 100}%`,
          top: `${y * 100}%`,
          width: `${w * 100}%`,
          height: `${h * 100}%`,
          border: `10px solid ${MARK_COLOR}`,
          boxShadow: "0 0 0 4px white",
          boxSizing: "border-box",
        }}
      />
    </AbsoluteFill>
  );
}
