import type { PlacedCutaway, PlacedSegment, VideoZoom } from "@t3tools/contracts/video";
import { useId, type CSSProperties } from "react";
import {
  AbsoluteFill,
  Img,
  OffthreadVideo,
  Sequence,
  useRemotionEnvironment,
  useVideoConfig,
} from "remotion";
import { useLook, useMsToFrame, useTimeMs } from "./context.ts";
import { FollowingVideo, useLeader } from "./FollowingVideo.tsx";
import { cutawayClipKey, personClipKey, segmentClipKey, type MediaFile } from "./media.ts";

export type CutProps = {
  segmentStyle?: (segment: PlacedSegment, index: number) => CSSProperties;
  framed?: boolean;
};

export function Cut({ segmentStyle, framed = true }: CutProps) {
  const { timeline, media } = useLook();
  return (
    <AbsoluteFill>
      <Segments
        {...(segmentStyle ? { segmentStyle } : {})}
        fileOf={(segment) => media[segmentClipKey(segment)] ?? media[segment.mediaKey]}
      />
      {timeline.cutaways
        .filter(({ layout }) => framed || layout === "fullscreen")
        .map((cutaway) => (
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

function isSeamlessJoin(
  previous: PlacedSegment | undefined,
  current: PlacedSegment | undefined,
): boolean {
  return (
    previous !== undefined &&
    current !== undefined &&
    previous.mediaKey === current.mediaKey &&
    previous.sourceEndMs === current.sourceStartMs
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
    const durationInFrames = Math.max(1, toFrame(segment.atMs + lengthMs) - from);
    const fadeIn = !cutout && !isSeamlessJoin(segments[index - 1], segment);
    const fadeOut = !cutout && !isSeamlessJoin(segment, segments[index + 1]);
    return (
      <Sequence key={segment.id} from={from} durationInFrames={durationInFrames} premountFor={fps}>
        <AbsoluteFill style={{ overflow: "hidden", ...segmentStyle?.(segment, index) }}>
          <Footage
            file={fileOf(segment)}
            sourceStartMs={segment.sourceStartMs}
            centerX={segment.cropCenterXPermille}
            zoom={segment.zoom}
            lengthMs={lengthMs}
            durationInFrames={durationInFrames}
            soundFrames={
              segment.soundEndMs === undefined
                ? durationInFrames
                : toFrame(segment.soundEndMs - segment.sourceStartMs)
            }
            fadeIn={fadeIn}
            fadeOut={fadeOut}
            muted={cutout}
            {...(cutout ? { follows: segment.id } : { leads: segment.id })}
          />
        </AbsoluteFill>
      </Sequence>
    );
  });
}

export function Broll({ box }: { box?: PlacedCutaway["rect"] }) {
  const { timeline, media } = useLook();
  return timeline.cutaways
    .filter(({ layout }) => layout === "frame")
    .map((cutaway) => (
      <CutawayView
        key={cutaway.id}
        cutaway={box ? { ...cutaway, rect: box } : cutaway}
        file={media[cutawayClipKey(cutaway)] ?? media[cutaway.mediaKey]}
      />
    ));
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
  durationInFrames?: number;
  soundFrames?: number;
  fadeIn?: boolean;
  fadeOut?: boolean;
  muted?: boolean;
  leads?: string;
  follows?: string;
};

const EDGE_FADE_VOLUME = 0.35;
const FACE_HEIGHT_PERCENT = 25;

function Footage({
  file,
  sourceStartMs,
  centerX,
  zoom,
  lengthMs,
  durationInFrames = 0,
  soundFrames = durationInFrames,
  fadeIn = false,
  fadeOut = false,
  muted = false,
  leads,
  follows,
}: FootageProps) {
  const toFrame = useMsToFrame();
  const timeMs = useTimeMs();
  const scale = zoomAt(zoom, timeMs, lengthMs);
  const { isRendering } = useRemotionEnvironment();
  const { width: frameWidth, height: frameHeight } = useVideoConfig();
  const box = useLeader(leads);
  const { color } = useLook().timeline;
  const filterId = useId();
  const temperature = (color?.warmth ?? 0) * 0.16;
  if (!file) return null;
  const trimBefore = toFrame(sourceStartMs - (file.startsAtMs ?? 0));
  const volume =
    muted || isRendering || (!fadeIn && !fadeOut) || durationInFrames < 3
      ? undefined
      : (frame: number) => {
          if (fadeIn && frame === 0) return EDGE_FADE_VOLUME;
          if (frame >= soundFrames && soundFrames < durationInFrames) return 0;
          if (fadeOut && frame >= soundFrames - 1) return EDGE_FADE_VOLUME;
          return 1;
        };
  const style: CSSProperties = {
    width: "100%",
    height: "100%",
    filter: color
      ? `brightness(${color.brightness}) contrast(${color.contrast}) saturate(${color.saturation}) ${temperature ? `url(#${filterId})` : ""}`
      : undefined,
    objectFit: "cover",
    objectPosition: `${centerX / 10}% ${frameWidth > frameHeight ? FACE_HEIGHT_PERCENT : 50}%`,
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
      {temperature !== 0 && (
        <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden>
          <filter id={filterId} colorInterpolationFilters="sRGB">
            <feComponentTransfer>
              <feFuncR type="linear" slope={1 + temperature} />
              <feFuncB type="linear" slope={1 - temperature} />
            </feComponentTransfer>
          </filter>
        </svg>
      )}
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
          {...(volume ? { volume } : {})}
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
