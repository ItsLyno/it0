import type { AttachedVideoMark } from "@t3tools/client-runtime/video-marks";
import { filmstripTiles, formatVideoTime } from "@t3tools/client-runtime/video-stage";
import type { CompositionTimeline, VideoFilmstrip } from "@t3tools/contracts/video";
import { useGT } from "gt-react";
import { useState, type KeyboardEvent, type PointerEvent } from "react";

import { useVideoFrame, type VideoPlayer } from "./videoPlayer";

const TILES = 14;
const MIN_RANGE_MS = 200;

export type StripImages = Readonly<
  Record<string, { readonly strip: VideoFilmstrip; readonly url: string } | null>
>;
export type TimeRange = { readonly startMs: number; readonly endMs: number };

export function FilmstripScrubber(props: {
  readonly player: VideoPlayer;
  readonly timeline: CompositionTimeline;
  readonly images: StripImages;
  readonly marks: ReadonlyArray<AttachedVideoMark>;
  readonly draftRange: TimeRange | null;
  /** Dragging picks a stretch instead of moving the playhead. */
  readonly picksRange: boolean;
  readonly canMark: boolean;
  readonly onPickRange: (range: TimeRange) => void;
}) {
  const { player, timeline, images, picksRange, canMark } = props;
  const gt = useGT();
  const [picking, setPicking] = useState<{ fromMs: number; toMs: number } | null>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const { durationMs, fps } = timeline;

  const timeAt = (event: PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const share = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width));
    return Math.round(share * durationMs);
  };
  const seekTo = (timeMs: number) => player.seek((timeMs * fps) / 1_000);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    player.pause();
    const timeMs = timeAt(event);
    if (canMark && (picksRange || event.metaKey || event.ctrlKey)) {
      setPicking({ fromMs: timeMs, toMs: timeMs });
    } else {
      setScrubbing(true);
      seekTo(timeMs);
    }
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (picking) setPicking({ fromMs: picking.fromMs, toMs: timeAt(event) });
    else if (scrubbing) seekTo(timeAt(event));
  };
  const onPointerUp = () => {
    setScrubbing(false);
    setPicking(null);
    if (!picking) return;
    const startMs = Math.min(picking.fromMs, picking.toMs);
    const endMs = Math.max(picking.fromMs, picking.toMs);
    if (endMs - startMs < MIN_RANGE_MS) return;
    seekTo(startMs);
    props.onPickRange({ startMs, endMs });
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? fps : 1;
    if (event.key === "ArrowLeft") player.seek(player.frames.get() - step);
    else if (event.key === "ArrowRight") player.seek(player.frames.get() + step);
    else return;
    event.preventDefault();
  };

  const strips = Object.fromEntries(
    Object.entries(images).map(([key, image]) => [key, image?.strip ?? null]),
  );
  const tiles = filmstripTiles(timeline, strips, TILES);
  const shownRange = picking
    ? {
        startMs: Math.min(picking.fromMs, picking.toMs),
        endMs: Math.max(picking.fromMs, picking.toMs),
      }
    : props.draftRange;

  return (
    <ScrubberTrack
      player={player}
      timeline={timeline}
      label={gt`Timeline`}
      cursor={picksRange ? "cursor-col-resize" : "cursor-pointer"}
      handlers={{ onPointerDown, onPointerMove, onPointerUp, onKeyDown }}
    >
      <div className="absolute inset-0 flex overflow-hidden rounded-md bg-muted">
        {tiles.map((tile, index) => {
          const image = tile && images[tile.mediaKey];
          return (
            <div
              // oxlint-disable-next-line react/no-array-index-key -- a tile is its place in the strip
              key={index}
              className="h-full min-w-0 flex-1 bg-no-repeat opacity-80"
              style={
                tile && image
                  ? {
                      backgroundImage: `url("${image.url}")`,
                      backgroundSize: `${image.strip.columns * 100}% ${image.strip.rows * 100}%`,
                      backgroundPosition: `${spritePosition(tile.column, image.strip.columns)} ${spritePosition(tile.row, image.strip.rows)}`,
                    }
                  : undefined
              }
            />
          );
        })}
      </div>
      {props.marks.map((mark) => (
        <RangeBand
          key={mark.id}
          durationMs={durationMs}
          startMs={mark.timeMs}
          endMs={mark.shape.kind === "range" ? mark.shape.endTimeMs : mark.timeMs}
        />
      ))}
      {shownRange ? <RangeBand durationMs={durationMs} {...shownRange} /> : null}
      <Playhead player={player} timeline={timeline} />
    </ScrubberTrack>
  );
}

const spritePosition = (index: number, count: number) =>
  count <= 1 ? "0%" : `${(index / (count - 1)) * 100}%`;

function ScrubberTrack(props: {
  readonly player: VideoPlayer;
  readonly timeline: CompositionTimeline;
  readonly label: string;
  readonly cursor: string;
  readonly handlers: {
    readonly onPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
    readonly onPointerMove: (event: PointerEvent<HTMLDivElement>) => void;
    readonly onPointerUp: () => void;
    readonly onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  };
  readonly children: React.ReactNode;
}) {
  const { fps, durationMs } = props.timeline;
  const second = useVideoFrame(props.player.frames, (frame) => Math.floor(frame / fps));
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={props.label}
      aria-valuemin={0}
      aria-valuemax={Math.floor(durationMs / 1_000)}
      aria-valuenow={second}
      aria-valuetext={formatVideoTime(second * 1_000)}
      className={`relative h-11 w-full touch-none rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset ${props.cursor}`}
      {...props.handlers}
      onPointerCancel={props.handlers.onPointerUp}
    >
      {props.children}
    </div>
  );
}

function RangeBand(props: TimeRange & { readonly durationMs: number }) {
  const left = (props.startMs / props.durationMs) * 100;
  const width = ((props.endMs - props.startMs) / props.durationMs) * 100;
  return (
    <span
      className="pointer-events-none absolute inset-y-0 min-w-0.5 rounded-sm border-info border-x-2 bg-info/30"
      style={{ left: `${left}%`, width: `${width}%` }}
    />
  );
}

function Playhead(props: { readonly player: VideoPlayer; readonly timeline: CompositionTimeline }) {
  const { fps, durationMs } = props.timeline;
  const share = useVideoFrame(props.player.frames, (frame) =>
    Math.min(1, (frame * 1_000) / fps / Math.max(1, durationMs)),
  );
  return (
    <span
      className="pointer-events-none absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-full bg-white ring-1 ring-black/45"
      style={{ left: `${share * 100}%` }}
    />
  );
}

export function VideoClock(props: {
  readonly player: VideoPlayer;
  readonly timeline: CompositionTimeline;
}) {
  const { fps, durationMs } = props.timeline;
  const now = useVideoFrame(props.player.frames, (frame) => formatVideoTime((frame * 1_000) / fps));
  return (
    <span className="whitespace-nowrap font-mono text-muted-foreground text-xs tabular-nums">
      <span className="text-foreground">{now}</span> / {formatVideoTime(durationMs)}
    </span>
  );
}
