import type { PlacedCutaway, PlacedSegment, VideoZoom } from "@t3tools/contracts/video";
import type { CSSProperties } from "react";
import { AbsoluteFill, Img, OffthreadVideo, Sequence, useRemotionEnvironment } from "remotion";
import { useLook, useMsToFrame, useTimeMs } from "./context.ts";
import { FollowingVideo, useLeader } from "./FollowingVideo.tsx";
import { cutawayClipKey, personClipKey, segmentClipKey, type MediaFile } from "./media.ts";

export type CutProps = {
  segmentStyle?: (segment: PlacedSegment, index: number) => CSSProperties;
};

export function Cut({ segmentStyle }: CutProps) {
  const { timeline, media } = useLook();
  return (
    <AbsoluteFill>
      <Segments
        {...(segmentStyle ? { segmentStyle } : {})}
        fileOf={(segment) => media[segmentClipKey(segment)] ?? media[segment.mediaKey]}
      />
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

export function Person({ segmentStyle }: CutProps) {
  const { media } = useLook();
  return (
    <AbsoluteFill>
      <Segments
        {...(segmentStyle ? { segmentStyle } : {})}
        fileOf={(segment) => media[personClipKey(segment)]}
        cutout
      />
    </AbsoluteFill>
  );
}

function Segments({
  segmentStyle,
  fileOf,
  cutout = false,
}: CutProps & {
  fileOf: (segment: PlacedSegment) => MediaFile | undefined;
  cutout?: boolean;
}) {
  const { fps, segments } = useLook().timeline;
  const toFrame = useMsToFrame();
  return segments.map((segment, index) => {
    if (cutout && !segment.cutout) return null;
    const from = toFrame(segment.atMs);
    const lengthMs = segment.sourceEndMs - segment.sourceStartMs;
    return (
      <Sequence
        key={segment.id}
        from={from}
        durationInFrames={Math.max(1, toFrame(segment.atMs + lengthMs) - from)}
        premountFor={fps}
      >
        <AbsoluteFill style={{ overflow: "hidden", ...segmentStyle?.(segment, index) }}>
          <Footage
            file={fileOf(segment)}
            sourceStartMs={segment.sourceStartMs}
            centerX={segment.cropCenterXPermille}
            zoom={segment.zoom}
            lengthMs={lengthMs}
            muted={cutout}
            {...(cutout ? { follows: segment.id } : { leads: segment.id })}
          />
        </AbsoluteFill>
      </Sequence>
    );
  });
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
  leads?: string;
  follows?: string;
};

function Footage({
  file,
  sourceStartMs,
  centerX,
  zoom,
  lengthMs,
  muted = false,
  leads,
  follows,
}: FootageProps) {
  const toFrame = useMsToFrame();
  const timeMs = useTimeMs();
  const scale = zoomAt(zoom, timeMs, lengthMs);
  const { isRendering } = useRemotionEnvironment();
  const box = useLeader(leads);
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
      ref={box}
      style={{
        width: "100%",
        height: "100%",
        transform: scale === 1 ? undefined : `scale(${scale})`,
      }}
    >
      {file.kind === "image" ? (
        <Img src={file.url} style={style} />
      ) : follows !== undefined && !isRendering ? (
        <FollowingVideo
          segmentId={follows}
          file={file}
          sourceMs={sourceStartMs + timeMs}
          style={style}
        />
      ) : (
        <OffthreadVideo
          src={file.url}
          {...(trimBefore > 0 ? { trimBefore } : {})}
          muted={muted}
          transparent={follows !== undefined}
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
