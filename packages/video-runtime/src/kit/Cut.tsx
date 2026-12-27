import type { PlacedCutaway, PlacedSegment, VideoZoom } from "@t3tools/contracts/video";
import type { CSSProperties } from "react";
import { AbsoluteFill, Img, OffthreadVideo, Sequence } from "remotion";
import { useLook, useMsToFrame, useTimeMs } from "./context.ts";
import { cutawayClipKey, segmentClipKey, type MediaFile } from "./media.ts";

type CutProps = { segmentStyle?: (segment: PlacedSegment, index: number) => CSSProperties };

export function Cut({ segmentStyle }: CutProps) {
  const { timeline, media } = useLook();
  const toFrame = useMsToFrame();
  return (
    <AbsoluteFill>
      {timeline.segments.map((segment, index) => {
        const from = toFrame(segment.atMs);
        const lengthMs = segment.sourceEndMs - segment.sourceStartMs;
        return (
          <Sequence
            key={segment.id}
            from={from}
            durationInFrames={Math.max(1, toFrame(segment.atMs + lengthMs) - from)}
            premountFor={timeline.fps}
          >
            <AbsoluteFill style={{ overflow: "hidden", ...segmentStyle?.(segment, index) }}>
              <Footage
                file={media[segmentClipKey(segment)] ?? media[segment.mediaKey]}
                sourceStartMs={segment.sourceStartMs}
                centerX={segment.cropCenterXPermille}
                zoom={segment.zoom}
                lengthMs={lengthMs}
              />
            </AbsoluteFill>
          </Sequence>
        );
      })}
      {timeline.cutaways.map((cutaway) => (
        <CutawayView
          key={cutaway.id}
          cutaway={cutaway}
          file={media[cutawayClipKey(cutaway)] ?? media[cutaway.mediaKey]}
        />
      ))}
    </AbsoluteFill>
  );
}

function CutawayView({ cutaway, file }: { cutaway: PlacedCutaway; file: MediaFile | undefined }) {
  const { fps } = useLook().timeline;
  const toFrame = useMsToFrame();
  const from = toFrame(cutaway.startMs);
  const { x, y, width, height } = cutaway.rect;
  return (
    <Sequence
      from={from}
      durationInFrames={Math.max(1, toFrame(cutaway.endMs) - from)}
      premountFor={fps}
    >
      <div style={{ position: "absolute", left: x, top: y, width, height, overflow: "hidden" }}>
        <Footage
          file={file}
          sourceStartMs={cutaway.sourceStartMs}
          centerX={500}
          zoom={cutaway.zoom}
          lengthMs={cutaway.endMs - cutaway.startMs}
          muted
        />
      </div>
    </Sequence>
  );
}

type FootageProps = {
  file: MediaFile | undefined;
  sourceStartMs: number;
  centerX: number;
  zoom: VideoZoom;
  lengthMs: number;
  muted?: boolean;
};

function Footage({ file, sourceStartMs, centerX, zoom, lengthMs, muted = false }: FootageProps) {
  const toFrame = useMsToFrame();
  const scale = zoomAt(zoom, useTimeMs(), lengthMs);
  if (!file) return null;
  const trimBefore = toFrame(sourceStartMs - (file.startsAtMs ?? 0));
  const style: CSSProperties = {
    width: "100%",
    height: "100%",
    objectFit: "cover",
    objectPosition: `${centerX / 10}% 50%`,
  };
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        transform: scale === 1 ? undefined : `scale(${scale})`,
      }}
    >
      {file.kind === "image" ? (
        <Img src={file.url} style={style} />
      ) : (
        <OffthreadVideo
          src={file.url}
          {...(trimBefore > 0 ? { trimBefore } : {})}
          muted={muted}
          style={style}
        />
      )}
    </div>
  );
}

function zoomAt(zoom: VideoZoom, timeMs: number, lengthMs: number): number {
  const { fromPermille: from, toPermille: to } = zoom;
  const progress = Math.min(Math.max(timeMs, 0) / Math.max(lengthMs, 1), 1);
  return (from + (to - from) * progress) / 1000;
}
