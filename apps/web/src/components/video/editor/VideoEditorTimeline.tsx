import type { AttachedVideoMark } from "@t3tools/client-runtime/video-marks";
import { formatVideoTime, groupCaptionWords } from "@t3tools/client-runtime/video-stage";
import type {
  CompositionTimeline,
  PlacedSegment,
  VideoMediaFile,
  VideoProject,
  VideoWord,
} from "@t3tools/contracts/video";
import {
  CaptionsIcon,
  CircleDotIcon,
  CodeIcon,
  AudioLinesIcon,
  MusicIcon,
  PaletteIcon,
  FilmIcon,
  LayersIcon,
  Maximize2Icon,
  MousePointerClickIcon,
  MoveHorizontalIcon,
  PauseIcon,
  PlayIcon,
  SkipBackIcon,
  SkipForwardIcon,
  SquareDashedIcon,
  VideoIcon,
  Volume2Icon,
  VolumeXIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "lucide-react";
import { T, useGT } from "gt-react";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";

import { cn } from "~/lib/utils";
import { Button } from "../../ui/button";
import { Kbd } from "../../ui/kbd";
import { SharedTooltipTrigger } from "../../ui/shared-tooltip";
import type { TimeRange } from "../FilmstripScrubber";
import { MarkNoteForm, type VideoTool } from "../MarksOverlay";
import { useMediaPreview } from "../MediaTile";
import type { ThreadVideo } from "../useThreadVideo";
import { useVideoFrame, type VideoPlayer } from "../videoPlayer";

const MIN_RANGE_MS = 200;
const MIN_ZOOM = 1;
const MAX_ZOOM = 6;
const RATES = [1, 1.5, 2];

function formatPreciseTimecode(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const hours = Math.floor(safe / 3_600_000);
  const minutes = Math.floor((safe % 3_600_000) / 60_000);
  const seconds = Math.floor((safe % 60_000) / 1_000);
  const millis = safe % 1_000;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(millis).padStart(3, "0")}`;
}

function chooseTickStepMs(durationMs: number, zoom: number): number {
  const effectiveMs = durationMs / Math.max(1, zoom);
  if (effectiveMs <= 12_000) return 1_000;
  if (effectiveMs <= 30_000) return 5_000;
  if (effectiveMs <= 90_000) return 10_000;
  if (effectiveMs <= 240_000) return 30_000;
  return 60_000;
}

function formatRulerTick(ms: number): string {
  const totalSeconds = Math.round(ms / 1_000);
  if (totalSeconds === 0) return "0s";
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function computeSpeechBars(
  atMs: number,
  sourceStartMs: number,
  durationMs: number,
  soundEndMs: number | undefined,
  words: ReadonlyArray<VideoWord>,
  barCount: number,
): ReadonlyArray<{ readonly id: string; readonly height: number }> {
  if (durationMs <= 0 || barCount <= 0) return [];
  const stepMs = durationMs / barCount;
  const segmentWords = words.filter(
    (word) => word.endMs >= atMs && word.startMs <= atMs + durationMs,
  );
  const bars: Array<{ readonly id: string; readonly height: number }> = [];

  for (let i = 0; i < barCount; i++) {
    const bucketStart = atMs + i * stepMs;
    const bucketEnd = bucketStart + stepMs;
    const bucketMid = (bucketStart + bucketEnd) / 2;
    const sourceMid = sourceStartMs + (bucketMid - atMs);

    if (soundEndMs !== undefined && sourceMid >= soundEndMs) {
      bars.push({ id: `${Math.round(bucketStart)}`, height: 5 });
      continue;
    }

    let bestOverlap = 0;
    let wordPhase = 0.5;
    let wordSeed = 0;
    for (const word of segmentWords) {
      if (word.endMs <= bucketStart) continue;
      if (word.startMs >= bucketEnd) break;
      const overlap = Math.min(bucketEnd, word.endMs) - Math.max(bucketStart, word.startMs);
      const ratio = overlap / Math.max(1, stepMs);
      if (ratio > bestOverlap) {
        bestOverlap = ratio;
        const wordLen = Math.max(1, word.endMs - word.startMs);
        wordPhase = Math.min(1, Math.max(0, (bucketMid - word.startMs) / wordLen));
        wordSeed = word.text.length * 13 + word.startMs;
      }
    }

    if (bestOverlap <= 0.05) {
      bars.push({ id: `${Math.round(bucketStart)}`, height: 8 });
    } else {
      const envelope = Math.sin(wordPhase * Math.PI);
      const syllable = 0.65 + 0.35 * Math.abs(Math.sin((wordSeed + i * 2.3) * 0.85));
      const energy = bestOverlap * (0.35 + 0.65 * envelope) * syllable;
      const height = Math.round(Math.min(96, Math.max(18, energy * 96)));
      bars.push({ id: `${Math.round(bucketStart)}`, height });
    }
  }
  return bars;
}

export function VideoEditorTimeline(props: {
  readonly video: ThreadVideo | null;
  readonly project: VideoProject | null;
  readonly timeline: CompositionTimeline | null;
  readonly player: VideoPlayer;
  readonly tool: VideoTool;
  readonly canMark: boolean;
  readonly marks: ReadonlyArray<AttachedVideoMark>;
  readonly draftRange: TimeRange | null;
  readonly savingMark: boolean;
  readonly heightPx?: number;
  readonly onTool: (tool: VideoTool) => void;
  readonly onPickRange: (range: TimeRange) => void;
  readonly onSaveRangeMark: (note: string) => void;
  readonly onCancelRangeMark: () => void;
}) {
  const gt = useGT();
  const [zoom, setZoom] = useState(1);
  const { player, timeline, tool, canMark } = props;
  const durationMs = timeline?.durationMs ?? 0;
  const fps = timeline?.fps ?? 30;
  const effectiveVolume = player.muted ? 0 : player.volume;

  const tools: ReadonlyArray<{
    readonly id: VideoTool;
    readonly key: string;
    readonly label: string;
    readonly icon: ReactNode;
  }> = [
    { id: "auto", key: "A", label: gt`Click or drag to mark`, icon: <MousePointerClickIcon /> },
    { id: "point", key: "P", label: gt`Mark a point`, icon: <CircleDotIcon /> },
    { id: "box", key: "R", label: gt`Mark an area`, icon: <SquareDashedIcon /> },
    { id: "range", key: "T", label: gt`Mark a stretch of time`, icon: <MoveHorizontalIcon /> },
  ];

  const hasCutaways = (timeline?.cutaways.length ?? 0) > 0;

  return (
    <section
      aria-label={gt`Timeline`}
      className="flex shrink-0 flex-col border-t border-border/70 bg-sidebar/60"
      style={{ height: `${props.heightPx ?? 320}px` }}
    >
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-border/70 bg-sidebar px-3">
        <div className="flex items-center gap-2">
          <ToolbarClock player={player} durationMs={durationMs} fps={fps} />
          <span className="hidden h-4 w-px bg-border/70 sm:inline-block" aria-hidden />
          <div
            className="hidden items-center gap-0.5 sm:flex"
            role="toolbar"
            aria-label={gt`Marking tools`}
          >
            {tools.map(({ id, key, label, icon }) => (
              <SharedTooltipTrigger
                key={id}
                side="top"
                label={
                  <>
                    {label} <Kbd>{key}</Kbd>
                  </>
                }
                render={
                  <Button
                    size="icon-xs"
                    variant={tool === id ? "secondary" : "ghost-muted"}
                    aria-label={label}
                    aria-pressed={tool === id}
                    disabled={!canMark}
                    onClick={() => props.onTool(id)}
                  />
                }
              >
                {icon}
              </SharedTooltipTrigger>
            ))}
          </div>
          <span className="hidden h-4 w-px bg-border/70 sm:inline-block" aria-hidden />
          <div className="hidden items-center gap-1 sm:flex">
            <Button
              size="icon-xs"
              variant="ghost-muted"
              aria-label={effectiveVolume === 0 ? gt`Unmute` : gt`Mute`}
              disabled={!player.ready}
              onClick={player.toggleMute}
            >
              {effectiveVolume === 0 ? <VolumeXIcon /> : <Volume2Icon />}
            </Button>
            <Button
              size="compact"
              variant="ghost-muted"
              aria-label={gt`Playback speed`}
              disabled={!player.ready}
              onClick={() =>
                player.setRate(RATES[(RATES.indexOf(player.rate) + 1) % RATES.length] ?? 1)
              }
            >
              {player.rate}×
            </Button>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <Button
            size="icon-xs"
            variant="ghost-muted"
            aria-label={gt`Jump to start`}
            disabled={!player.ready}
            onClick={() => {
              player.pause();
              player.seek(0);
            }}
          >
            <SkipBackIcon />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={player.playing ? gt`Pause` : gt`Play`}
            disabled={!player.ready}
            onClick={player.toggle}
          >
            {player.playing ? <PauseIcon /> : <PlayIcon />}
          </Button>
          <Button
            size="icon-xs"
            variant="ghost-muted"
            aria-label={gt`Jump to end`}
            disabled={!player.ready || durationMs <= 0}
            onClick={() => {
              player.pause();
              player.seek((durationMs * fps) / 1_000);
            }}
          >
            <SkipForwardIcon />
          </Button>
        </div>

        <div className="flex items-center gap-1.5">
          <SharedTooltipTrigger
            label={gt`Fit timeline to view`}
            side="top"
            render={
              <Button
                size="icon-xs"
                variant={zoom === 1 ? "secondary" : "ghost-muted"}
                aria-label={gt`Fit timeline to view`}
                onClick={() => setZoom(1)}
              />
            }
          >
            <Maximize2Icon />
          </SharedTooltipTrigger>
          <div className="hidden items-center gap-1.5 rounded-full border border-border/70 bg-background/60 px-2 h-7 md:flex">
            <button
              type="button"
              aria-label={gt`Zoom out`}
              onClick={() => setZoom((z) => Math.max(MIN_ZOOM, Number((z - 0.5).toFixed(2))))}
              className="text-muted-foreground hover:text-foreground outline-none"
            >
              <ZoomOutIcon className="size-3.5" />
            </button>
            <input
              type="range"
              aria-label={gt`Timeline zoom`}
              min={MIN_ZOOM}
              max={MAX_ZOOM}
              step={0.05}
              value={zoom}
              onChange={(event) => setZoom(Number(event.target.value))}
              className="h-1 w-20 accent-foreground cursor-pointer"
            />
            <button
              type="button"
              aria-label={gt`Zoom in`}
              onClick={() => setZoom((z) => Math.min(MAX_ZOOM, Number((z + 0.5).toFixed(2))))}
              className="text-muted-foreground hover:text-foreground outline-none"
            >
              <ZoomInIcon className="size-3.5" />
            </button>
          </div>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
        <div className="flex w-28 shrink-0 flex-col border-r border-border/70 bg-sidebar/70 sm:w-36">
          <div className="sticky top-0 z-10 flex h-7 shrink-0 items-center justify-center border-b border-border/50 bg-sidebar px-2">
            <PreciseTimecode player={player} fps={fps} />
          </div>
          <div className="flex flex-1 flex-col py-1">
            <div className="flex h-16 shrink-0 items-center justify-between px-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5 font-medium text-foreground/90">
                <VideoIcon className="size-3.5 text-muted-foreground" />
                <T>Video</T>
              </span>
              <Button
                size="icon-micro"
                variant="ghost-muted"
                aria-label={effectiveVolume === 0 ? gt`Unmute` : gt`Mute`}
                disabled={!player.ready}
                onClick={player.toggleMute}
              >
                {effectiveVolume === 0 ? <VolumeXIcon /> : <Volume2Icon />}
              </Button>
            </div>
            {hasCutaways ? (
              <div className="flex h-7 shrink-0 items-center gap-1.5 px-3 text-xs text-muted-foreground">
                <FilmIcon className="size-3.5" />
                <T>Cutaways</T>
              </div>
            ) : null}
            {timeline && (
              <>
                <div className="flex h-8 shrink-0 items-center gap-1.5 px-3 text-xs text-muted-foreground">
                  <CaptionsIcon className="size-3.5 text-guest" />
                  <T>Captions</T>
                </div>
                <div className="flex h-8 shrink-0 items-center gap-1.5 px-3 text-xs text-muted-foreground">
                  <LayersIcon className="size-3.5 text-info" />
                  <T>Graphics</T>
                </div>
                <div className="flex h-7 shrink-0 items-center gap-1.5 px-3 text-xs text-muted-foreground">
                  <PaletteIcon className="size-3.5 text-warning" />
                  <T>Color</T>
                </div>
                <div className="flex h-7 shrink-0 items-center gap-1.5 px-3 text-xs text-muted-foreground">
                  <MusicIcon className="size-3.5 text-success" />
                  <T>Music</T>
                </div>
                <div className="flex h-7 shrink-0 items-center gap-1.5 px-3 text-xs text-muted-foreground">
                  <AudioLinesIcon className="size-3.5 text-success" />
                  <T>SFX</T>
                </div>
              </>
            )}
          </div>
        </div>

        <TimelineTracksCanvas
          video={props.video}
          project={props.project}
          timeline={timeline}
          player={player}
          zoom={zoom}
          onZoomChange={setZoom}
          picksRange={tool === "range"}
          canMark={canMark}
          marks={props.marks}
          draftRange={props.draftRange}
          savingMark={props.savingMark}
          onPickRange={props.onPickRange}
          onSaveRangeMark={props.onSaveRangeMark}
          onCancelRangeMark={props.onCancelRangeMark}
        />
      </div>
    </section>
  );
}

function ToolbarClock(props: {
  readonly player: VideoPlayer;
  readonly durationMs: number;
  readonly fps: number;
}) {
  const now = useVideoFrame(props.player.frames, (frame) =>
    formatVideoTime((frame * 1_000) / props.fps),
  );
  return (
    <span className="whitespace-nowrap font-mono text-muted-foreground text-xs tabular-nums">
      <span className="text-foreground">{now}</span>
      <span className="mx-1 text-muted-foreground/60">/</span>
      {formatVideoTime(props.durationMs)}
    </span>
  );
}

function PreciseTimecode(props: { readonly player: VideoPlayer; readonly fps: number }) {
  const text = useVideoFrame(props.player.frames, (frame) =>
    formatPreciseTimecode((frame * 1_000) / props.fps),
  );
  return <span className="font-mono text-2xs text-muted-foreground tabular-nums">{text}</span>;
}

function TimelineTracksCanvas(props: {
  readonly video: ThreadVideo | null;
  readonly project: VideoProject | null;
  readonly timeline: CompositionTimeline | null;
  readonly player: VideoPlayer;
  readonly zoom: number;
  readonly onZoomChange: (next: number) => void;
  readonly picksRange: boolean;
  readonly canMark: boolean;
  readonly marks: ReadonlyArray<AttachedVideoMark>;
  readonly draftRange: TimeRange | null;
  readonly savingMark: boolean;
  readonly onPickRange: (range: TimeRange) => void;
  readonly onSaveRangeMark: (note: string) => void;
  readonly onCancelRangeMark: () => void;
}) {
  const { player, timeline, zoom, onZoomChange, picksRange, canMark } = props;
  const gt = useGT();
  const viewportRef = useRef<HTMLDivElement>(null);
  const zoomAnchorRef = useRef<{ anchorShare: number; cursorOffsetX: number; zoom: number } | null>(
    null,
  );
  const gestureScaleRef = useRef(1);
  const [picking, setPicking] = useState<{ readonly fromMs: number; readonly toMs: number } | null>(
    null,
  );
  const [scrubbing, setScrubbing] = useState(false);

  const zoomBy = (factor: number, clientX: number) => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const pending = zoomAnchorRef.current;
    const from = pending?.zoom ?? zoom;
    if (factor === 1 || (factor < 1 ? from <= MIN_ZOOM : from >= MAX_ZOOM)) return;
    const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number((from * factor).toFixed(3))));
    if (next === from) return;
    if (pending) {
      pending.zoom = next;
      onZoomChange(next);
      return;
    }
    const rect = viewport.getBoundingClientRect();
    const cursorOffsetX = Math.min(rect.width, Math.max(0, clientX - rect.left));
    const anchorShare =
      (viewport.scrollLeft + cursorOffsetX) / Math.max(1, viewport.clientWidth * from);
    zoomAnchorRef.current = { anchorShare, cursorOffsetX, zoom: next };
    onZoomChange(next);
  };

  const onWheel = useEffectEvent((event: WheelEvent) => {
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      const delta = Math.max(-25, Math.min(25, event.deltaY));
      zoomBy(Math.exp(-delta / 100), event.clientX);
      return;
    }
    if (event.shiftKey && zoom > MIN_ZOOM && event.deltaY !== 0 && event.deltaX === 0) {
      const viewport = viewportRef.current;
      if (!viewport) return;
      event.preventDefault();
      viewport.scrollLeft += event.deltaY;
    }
  });

  const onGesture = useEffectEvent((event: Event) => {
    event.preventDefault();
    const gesture = event as Event & { scale?: number; clientX?: number };
    const next = gesture.scale;
    if (typeof next !== "number" || !Number.isFinite(next) || next <= 0) return;
    if (event.type === "gesturestart") {
      gestureScaleRef.current = next;
      return;
    }
    const factor = next / gestureScaleRef.current;
    gestureScaleRef.current = next;
    zoomBy(factor, gesture.clientX ?? 0);
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- React wheel listeners are passive and React has no gesture events, so only native listeners can stop a pinch from zooming the page.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const handleWheel = (event: WheelEvent) => onWheel(event);
    const handleGesture = (event: Event) => onGesture(event);
    viewport.addEventListener("wheel", handleWheel, { passive: false });
    viewport.addEventListener("gesturestart", handleGesture, { passive: false });
    viewport.addEventListener("gesturechange", handleGesture, { passive: false });
    return () => {
      viewport.removeEventListener("wheel", handleWheel);
      viewport.removeEventListener("gesturestart", handleGesture);
      viewport.removeEventListener("gesturechange", handleGesture);
    };
  }, []);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- restores scroll anchor after the new zoom width commits.
  useLayoutEffect(() => {
    const anchor = zoomAnchorRef.current;
    const viewport = viewportRef.current;
    if (!anchor || !viewport) return;
    zoomAnchorRef.current = null;
    viewport.scrollLeft = Math.max(
      0,
      anchor.anchorShare * viewport.clientWidth * zoom - anchor.cursorOffsetX,
    );
  }, [zoom]);

  const durationMs = timeline?.durationMs ?? 0;
  const fps = timeline?.fps ?? 30;
  const mediaByKey = new Map(
    (props.project?.media ?? []).map((file) => [file.mediaKey, file] as const),
  );

  const timeAt = (event: PointerEvent<HTMLDivElement>) => {
    if (durationMs <= 0) return 0;
    const bounds = event.currentTarget.getBoundingClientRect();
    const share = Math.min(
      1,
      Math.max(0, (event.clientX - bounds.left) / Math.max(1, bounds.width)),
    );
    return Math.round(share * durationMs);
  };
  const seekTo = (timeMs: number) => player.seek((timeMs * fps) / 1_000);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || durationMs <= 0) return;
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
    if (durationMs <= 0) return;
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

  const rulerDuration = durationMs > 0 ? durationMs : 10_000;
  const tickStepMs = chooseTickStepMs(rulerDuration, zoom);
  const ticks: number[] = [];
  for (let ms = 0; ms <= rulerDuration; ms += tickStepMs) {
    ticks.push(ms);
  }

  const rangeAnchorPercent =
    props.draftRange && durationMs > 0
      ? Math.min(
          85,
          Math.max(
            15,
            ((props.draftRange.startMs + props.draftRange.endMs) / 2 / durationMs) * 100,
          ),
        )
      : 50;

  return (
    <div
      ref={viewportRef}
      className={cn(
        "relative min-h-full min-w-0 flex-1 self-start overscroll-x-contain bg-background",
        zoom > MIN_ZOOM ? "overflow-x-auto" : "overflow-x-hidden",
      )}
    >
      <div
        role="slider"
        tabIndex={0}
        aria-label={gt`Timeline scrubber`}
        aria-valuemin={0}
        aria-valuemax={Math.floor(durationMs / 1_000)}
        aria-valuenow={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
        className={cn(
          "relative min-h-full min-w-full overflow-x-clip touch-none select-none outline-none",
          picksRange ? "cursor-col-resize" : "cursor-pointer",
        )}
        style={{ width: `${zoom * 100}%` }}
      >
        {props.draftRange ? (
          <div
            className="absolute top-2 z-30 -translate-x-1/2"
            style={{ left: `${rangeAnchorPercent}%` }}
          >
            <MarkNoteForm
              key={`${props.draftRange.startMs}-range`}
              saving={props.savingMark}
              onSave={props.onSaveRangeMark}
              onCancel={props.onCancelRangeMark}
            />
          </div>
        ) : null}
        <div className="sticky top-0 z-10 flex h-7 items-end border-b border-border/50 bg-background/95 backdrop-blur-xs">
          {ticks.map((ms) => {
            const left = (ms / rulerDuration) * 100;
            const atEnd = ms === rulerDuration;
            return (
              <div
                key={ms}
                className={cn(
                  "pointer-events-none absolute bottom-0 flex flex-col",
                  atEnd ? "right-0 items-end" : "items-start",
                )}
                style={atEnd ? undefined : { left: `${left}%` }}
              >
                <span
                  className={cn(
                    "pb-1 font-mono text-3xs text-muted-foreground/80 tabular-nums",
                    atEnd ? "pe-1" : "ps-1",
                  )}
                >
                  {formatRulerTick(ms)}
                </span>
                <span className="h-1.5 w-px bg-border" />
              </div>
            );
          })}
        </div>

        <div className="relative flex flex-col py-1">
          <div className="relative h-16 px-0.5">
            {timeline && durationMs > 0 ? (
              timeline.segments.map((segment) => (
                <VideoSegmentClip
                  key={segment.id}
                  segment={segment}
                  durationMs={durationMs}
                  zoom={zoom}
                  words={timeline.words}
                  video={props.video}
                  mediaFile={mediaByKey.get(segment.mediaKey) ?? null}
                />
              ))
            ) : (
              <div className="flex h-full items-center px-3 text-muted-foreground/60 text-xs">
                <T>Clips in your cut will appear on the timeline.</T>
              </div>
            )}
          </div>

          {timeline && timeline.cutaways.length > 0 && durationMs > 0 ? (
            <div className="relative h-7 px-0.5">
              {timeline.cutaways.map((cutaway) => {
                const left = (cutaway.startMs / durationMs) * 100;
                const width = Math.max(0.5, ((cutaway.endMs - cutaway.startMs) / durationMs) * 100);
                const label = cutaway.mediaKey.split("/").at(-1) ?? cutaway.mediaKey;
                return (
                  <SharedTooltipTrigger
                    key={cutaway.id}
                    side="top"
                    label={label}
                    render={
                      <div
                        className="absolute top-1 bottom-1 flex items-center overflow-hidden rounded-xs bg-accent/80 px-2 text-2xs text-foreground/90"
                        style={{ left: `${left}%`, width: `${width}%` }}
                      />
                    }
                  >
                    <span className="truncate" dir="ltr">
                      {label}
                    </span>
                  </SharedTooltipTrigger>
                );
              })}
            </div>
          ) : null}

          {timeline && durationMs > 0 && (
            <>
              <div className="relative h-8">
                {groupCaptionWords(timeline.words).map((phrase) => {
                  const span = Math.max(1, phrase.endMs - phrase.startMs);
                  return (
                    <div
                      key={phrase.startMs}
                      className="absolute inset-y-0.5 rounded-md bg-guest/10"
                      style={{
                        left: `${(phrase.startMs / durationMs) * 100}%`,
                        width: `${(span / durationMs) * 100}%`,
                      }}
                    >
                      {phrase.words.map((word, index) => (
                        <SharedTooltipTrigger
                          key={`${word.startMs}-${word.endMs}-${word.text}`}
                          side="top"
                          label={`${formatVideoTime(word.startMs)} · ${word.text}`}
                          render={
                            <span
                              className="absolute inset-y-1 flex min-w-px items-center justify-center overflow-hidden rounded-full bg-guest/30 text-2xs font-medium whitespace-nowrap hover:bg-guest/50"
                              style={{
                                left: `${((word.startMs - phrase.startMs) / span) * 100}%`,
                                width: `calc(${(Math.max(0, Math.min(word.endMs, phrase.words[index + 1]?.startMs ?? word.endMs) - word.startMs) / span) * 100}% - 1px)`,
                              }}
                            />
                          }
                        >
                          <span className="truncate px-0.5" dir="auto">
                            {word.text}
                          </span>
                        </SharedTooltipTrigger>
                      ))}
                    </div>
                  );
                })}
              </div>
              <div className="relative h-8 bg-muted/20">
                {timeline.slots.map((slot) => {
                  const left = (slot.startMs / durationMs) * 100;
                  const width = Math.max(0.5, ((slot.endMs - slot.startMs) / durationMs) * 100);
                  const label =
                    slot.content.kind === "title"
                      ? slot.content.text
                      : slot.content.kind === "stat_card"
                        ? slot.content.value
                        : slot.content.kind === "points"
                          ? (slot.content.heading ?? slot.content.items[0]?.text ?? "Points")
                          : slot.content.name;
                  return (
                    <SharedTooltipTrigger
                      key={slot.id}
                      side="top"
                      label={label}
                      render={
                        <div
                          className="absolute top-0.5 bottom-0.5 flex items-center overflow-hidden rounded-xs bg-info/25 px-2 text-2xs text-foreground"
                          style={{ left: `${left}%`, width: `${width}%` }}
                        />
                      }
                    >
                      <CodeIcon className="me-1 size-3 shrink-0" />
                      <span className="truncate" dir="auto">
                        {label}
                      </span>
                    </SharedTooltipTrigger>
                  );
                })}
              </div>
              <div className="relative h-7 py-0.5">
                {timeline.color && (
                  <SharedTooltipTrigger
                    side="top"
                    label={timeline.color.mood}
                    render={
                      <div
                        dir="auto"
                        className="h-full truncate rounded bg-warning/20 px-2 text-2xs leading-6"
                      />
                    }
                  >
                    {timeline.color.mood}
                  </SharedTooltipTrigger>
                )}
              </div>
              <div className="relative h-7 bg-muted/20 py-0.5">
                {timeline.music && (
                  <SharedTooltipTrigger
                    side="top"
                    label={timeline.music.mediaKey}
                    render={
                      <div
                        dir="ltr"
                        className="h-full truncate rounded bg-success/20 px-2 text-2xs leading-6"
                      />
                    }
                  >
                    {timeline.music.mediaKey.split("/").at(-1)}
                  </SharedTooltipTrigger>
                )}
              </div>
              <div className="relative h-7">
                {timeline.sfx?.map((cue) => (
                  <SharedTooltipTrigger
                    key={`${cue.sound}-${cue.startMs}-${cue.endMs}`}
                    side="top"
                    label={`${formatVideoTime(cue.startMs)} · ${cue.sound}`}
                    render={
                      <div
                        className="absolute inset-y-0.5 flex min-w-px items-center overflow-hidden rounded bg-success/30 text-2xs font-medium"
                        style={{
                          left: `${(cue.startMs / durationMs) * 100}%`,
                          width: `${((cue.endMs - cue.startMs) / durationMs) * 100}%`,
                        }}
                      />
                    }
                  >
                    <AudioLinesIcon className="mx-1 size-3 shrink-0" />
                    <span className="truncate">{cue.sound}</span>
                  </SharedTooltipTrigger>
                ))}
              </div>
            </>
          )}

          {durationMs > 0
            ? props.marks.map((mark) =>
                mark.shape.kind === "range" ? (
                  <div
                    key={mark.id}
                    className="pointer-events-none absolute inset-y-0 bg-info/20 border-x border-info"
                    style={{
                      left: `${(mark.timeMs / durationMs) * 100}%`,
                      width: `${((mark.shape.endTimeMs - mark.timeMs) / durationMs) * 100}%`,
                    }}
                  />
                ) : (
                  <div
                    key={mark.id}
                    className="pointer-events-none absolute inset-y-0 w-0.5 bg-info/80"
                    style={{ left: `${(mark.timeMs / durationMs) * 100}%` }}
                  />
                ),
              )
            : null}

          {shownRange && durationMs > 0 ? (
            <div
              className="pointer-events-none absolute inset-y-0 bg-info/25 border-x-2 border-info"
              style={{
                left: `${(shownRange.startMs / durationMs) * 100}%`,
                width: `${((shownRange.endMs - shownRange.startMs) / durationMs) * 100}%`,
              }}
            />
          ) : null}
        </div>

        {durationMs > 0 ? (
          <TimelinePlayhead player={player} durationMs={durationMs} fps={fps} />
        ) : null}
      </div>
    </div>
  );
}

function VideoSegmentFilmstrip(props: {
  readonly environmentId: ThreadVideo["target"]["environmentId"];
  readonly cwd: string;
  readonly file: VideoMediaFile;
  readonly sourceStartMs: number;
  readonly sourceEndMs: number;
  readonly tileCount: number;
}) {
  const preview = useMediaPreview(props.environmentId, props.cwd, props.file);
  if (!preview?.filmstrip) return null;
  const strip = preview.filmstrip;
  const aspectRatio = "9 / 16";
  const share = (index: number, count: number) => (count > 1 ? (index / (count - 1)) * 100 : 0);
  const segSpanMs = Math.max(1, props.sourceEndMs - props.sourceStartMs);
  const tiles = Array.from({ length: props.tileCount }, (_, idx) => {
    const sampleMs = props.sourceStartMs + ((idx + 0.5) / props.tileCount) * segSpanMs;
    const frame = Math.max(
      0,
      Math.min(strip.frames - 1, Math.floor(sampleMs / Math.max(1, strip.intervalMs))),
    );
    const col = frame % strip.columns;
    const row = Math.floor(frame / strip.columns);
    return {
      id: `${Math.round(sampleMs)}-${frame}`,
      backgroundPosition: `${share(col, strip.columns)}% ${share(row, strip.rows)}%`,
    };
  });

  return (
    <div className="pointer-events-none absolute inset-0 flex h-full overflow-hidden opacity-65">
      {tiles.map((tile) => (
        <span
          key={tile.id}
          className="h-full shrink-0 bg-no-repeat"
          style={{
            aspectRatio,
            backgroundImage: `url("${strip.url}")`,
            backgroundSize: `${strip.columns * 100}% ${strip.rows * 100}%`,
            backgroundPosition: tile.backgroundPosition,
          }}
        />
      ))}
    </div>
  );
}

function VideoSegmentClip(props: {
  readonly segment: PlacedSegment;
  readonly durationMs: number;
  readonly zoom: number;
  readonly words: ReadonlyArray<VideoWord>;
  readonly video: ThreadVideo | null;
  readonly mediaFile: VideoMediaFile | null;
}) {
  const { segment, durationMs, zoom, mediaFile, video } = props;
  const segDuration = Math.max(1, segment.sourceEndMs - segment.sourceStartMs);
  const shareOfTimeline = segDuration / durationMs;
  const left = (segment.atMs / durationMs) * 100;
  const width = Math.max(0.4, shareOfTimeline * 100);
  const fileName = segment.mediaKey.split("/").at(-1) ?? segment.mediaKey;
  const tileCount = Math.min(48, Math.max(3, Math.ceil(shareOfTimeline * 36 * zoom)));
  const barCount = Math.min(180, Math.max(20, Math.round(shareOfTimeline * 180 * zoom)));
  const bars = computeSpeechBars(
    segment.atMs,
    segment.sourceStartMs,
    segDuration,
    segment.soundEndMs,
    props.words,
    barCount,
  );

  return (
    <div
      className="absolute top-1 bottom-1 overflow-hidden rounded-xs bg-black/90 text-white shadow-xs ring-1 ring-white/10 ring-inset"
      style={{ left: `${left}%`, width: `${width}%` }}
    >
      {video && mediaFile ? (
        <VideoSegmentFilmstrip
          environmentId={video.target.environmentId}
          cwd={video.target.input.cwd}
          file={mediaFile}
          sourceStartMs={segment.sourceStartMs}
          sourceEndMs={segment.sourceEndMs}
          tileCount={tileCount}
        />
      ) : null}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-black/80" />
      <span
        className="relative z-10 block truncate px-1.5 pt-1 font-medium text-3xs text-white/95 drop-shadow-xs"
        dir="ltr"
      >
        {fileName}
      </span>
      <svg
        aria-hidden
        viewBox={`0 0 ${bars.length * 2} 100`}
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 bottom-0.5 z-10 h-3.5 w-full"
      >
        {bars.map((bar, index) => (
          <rect
            key={bar.id}
            x={index * 2 + 0.4}
            y={100 - bar.height}
            width={1.2}
            height={bar.height}
            fill="currentColor"
            opacity={0.8}
          />
        ))}
      </svg>
    </div>
  );
}

function TimelinePlayhead(props: {
  readonly player: VideoPlayer;
  readonly durationMs: number;
  readonly fps: number;
}) {
  const share = useVideoFrame(props.player.frames, (frame) =>
    Math.min(1, Math.max(0, (frame * 1_000) / props.fps / Math.max(1, props.durationMs))),
  );
  return (
    <div
      className="pointer-events-none absolute inset-y-0 z-20 flex -translate-x-1/2 flex-col items-center"
      style={{ left: `${share * 100}%` }}
    >
      <span className="h-2.5 w-2 shrink-0 rounded-b-sm bg-foreground shadow-xs" />
      <span className="w-[1.5px] flex-1 bg-foreground shadow-xs" />
    </div>
  );
}
