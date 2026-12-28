import type { AttachedVideoMark } from "@t3tools/client-runtime/video-marks";
import { formatVideoTime } from "@t3tools/client-runtime/video-stage";
import type { CompositionTimeline } from "@t3tools/contracts/video";
import { useGT } from "gt-react";
import { useState, type KeyboardEvent, type PointerEvent } from "react";

import { useVideoFrame, type VideoPlayer } from "./videoPlayer";

const MIN_RANGE_MS = 200;

export type TimeRange = { readonly startMs: number; readonly endMs: number };

export function FilmstripScrubber(props: {
  readonly player: VideoPlayer;
  readonly timeline: CompositionTimeline;
  readonly marks: ReadonlyArray<AttachedVideoMark>;
  readonly draftRange: TimeRange | null;
  readonly picksRange: boolean;
  readonly canMark: boolean;
  readonly onPickRange: (range: TimeRange) => void;
}) {
  const { player, timeline, picksRange, canMark } = props;
  const gt = useGT();
  const [picking, setPicking] = useState<{ fromMs: number; toMs: number } | null>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const [hoverShare, setHoverShare] = useState<number | null>(null);
  const { durationMs, fps } = timeline;

  const shareAt = (event: PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return Math.min(1, Math.max(0, (event.clientX - bounds.left) / Math.max(1, bounds.width)));
  };
  const timeAt = (event: PointerEvent<HTMLDivElement>) => Math.round(shareAt(event) * durationMs);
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
    setHoverShare(shareAt(event));
    if (picking) setPicking({ fromMs: picking.fromMs, toMs: timeAt(event) });
    else if (scrubbing) seekTo(timeAt(event));
  };
  const onPointerLeave = () => {
    setHoverShare(null);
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
      handlers={{ onPointerDown, onPointerMove, onPointerLeave, onPointerUp, onKeyDown }}
    >
      <div className="relative h-1.5 w-full rounded-full bg-muted transition-[height] group-hover/scrubber:h-2">
        <PlayedFill player={player} timeline={timeline} />
        {props.marks.map((mark) =>
          mark.shape.kind === "range" ? (
            <RangeBand
              key={mark.id}
              durationMs={durationMs}
              startMs={mark.timeMs}
              endMs={mark.shape.endTimeMs}
            />
          ) : (
            <MarkTick key={mark.id} durationMs={durationMs} timeMs={mark.timeMs} />
          ),
        )}
        {shownRange ? <RangeBand durationMs={durationMs} {...shownRange} /> : null}
        <Playhead player={player} timeline={timeline} />
      </div>
      {hoverShare !== null && !scrubbing && !picking ? (
        <HoverCursor share={hoverShare} durationMs={durationMs} />
      ) : null}
    </ScrubberTrack>
  );
}

function ScrubberTrack(props: {
  readonly player: VideoPlayer;
  readonly timeline: CompositionTimeline;
  readonly label: string;
  readonly cursor: string;
  readonly handlers: {
    readonly onPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
    readonly onPointerMove: (event: PointerEvent<HTMLDivElement>) => void;
    readonly onPointerLeave: () => void;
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
      className={`group/scrubber relative flex h-6 w-full touch-none items-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset ${props.cursor}`}
      {...props.handlers}
      onPointerCancel={props.handlers.onPointerUp}
    >
      {props.children}
    </div>
  );
}

function PlayedFill(props: {
  readonly player: VideoPlayer;
  readonly timeline: CompositionTimeline;
}) {
  const { fps, durationMs } = props.timeline;
  const share = useVideoFrame(props.player.frames, (frame) =>
    Math.min(1, (frame * 1_000) / fps / Math.max(1, durationMs)),
  );
  return (
    <span
      className="pointer-events-none absolute inset-y-0 left-0 rounded-full bg-foreground/85"
      style={{ width: `${share * 100}%` }}
    />
  );
}

function RangeBand(props: TimeRange & { readonly durationMs: number }) {
  const left = (props.startMs / Math.max(1, props.durationMs)) * 100;
  const width = ((props.endMs - props.startMs) / Math.max(1, props.durationMs)) * 100;
  return (
    <span
      className="pointer-events-none absolute -inset-y-0.5 min-w-1 rounded-full bg-info/45 ring-1 ring-info"
      style={{ left: `${left}%`, width: `${width}%` }}
    />
  );
}

function MarkTick(props: { readonly timeMs: number; readonly durationMs: number }) {
  const left = (props.timeMs / Math.max(1, props.durationMs)) * 100;
  return (
    <span
      className="pointer-events-none absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-info ring-1 ring-background"
      style={{ left: `${left}%` }}
    />
  );
}

function HoverCursor(props: { readonly share: number; readonly durationMs: number }) {
  const leftPercent = props.share * 100;
  const clampedLabelPercent = Math.min(92, Math.max(8, leftPercent));
  return (
    <>
      <span
        className="pointer-events-none absolute top-1/2 h-3.5 w-px -translate-x-1/2 -translate-y-1/2 bg-foreground/45"
        style={{ left: `${leftPercent}%` }}
      />
      <span
        className="pointer-events-none absolute -top-5 -translate-x-1/2 rounded bg-popover/95 px-1.5 py-0.5 font-mono text-2xs text-foreground tabular-nums shadow-sm ring-1 ring-border/70"
        style={{ left: `${clampedLabelPercent}%` }}
      >
        {formatVideoTime(props.share * props.durationMs)}
      </span>
    </>
  );
}

function Playhead(props: { readonly player: VideoPlayer; readonly timeline: CompositionTimeline }) {
  const { fps, durationMs } = props.timeline;
  const share = useVideoFrame(props.player.frames, (frame) =>
    Math.min(1, (frame * 1_000) / fps / Math.max(1, durationMs)),
  );
  return (
    <span
      className="pointer-events-none absolute top-1/2 z-10 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground shadow-sm ring-2 ring-background transition-transform group-hover/scrubber:scale-110"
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
      <span className="text-foreground">{now}</span>
      <span className="mx-1 text-muted-foreground/60">/</span>
      {formatVideoTime(durationMs)}
    </span>
  );
}
