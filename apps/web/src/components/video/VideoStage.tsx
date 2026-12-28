import { useAtomValue } from "@effect/atom-react";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  parseVideoMarkUrl,
  videoMarkTitle,
  videoMarkUrl,
} from "@t3tools/client-runtime/video-marks";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { VideoMark, VideoProject, VideoVersionView } from "@t3tools/contracts/video";
import { shownVersion } from "@t3tools/video-runtime/protocol";
import {
  CircleDotIcon,
  MousePointerClickIcon,
  MoveHorizontalIcon,
  PauseIcon,
  PlayIcon,
  SquareDashedIcon,
  Volume1Icon,
  Volume2Icon,
  VolumeXIcon,
} from "lucide-react";
import { T, useGT, useMessages } from "gt-react";
import { useEffect, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

import { type DraftId, useComposerDraftStore, useComposerThreadDraft } from "~/composerDraftStore";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { cn, randomUUID } from "~/lib/utils";
import { useAtomCommand } from "~/state/use-atom-command";
import { videoEnvironment } from "~/state/video";
import { Button } from "../ui/button";
import { Kbd } from "../ui/kbd";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { FilmstripScrubber, type TimeRange, VideoClock } from "./FilmstripScrubber";
import {
  type DraftMark,
  MarkNoteForm,
  markPopoverStyle,
  MarksOverlay,
  type VideoTool,
} from "./MarksOverlay";
import { MarksRail, type RailMark } from "./MarksRail";
import { SafeZoneOverlay, type SafeZonePlatform } from "./SafeZones";
import type { ThreadVideo } from "./useThreadVideo";
import { VideoDitherOverlay, VideoElapsedClock } from "./VideoDitherOverlay";
import { useVideoPlayer } from "./videoPlayer";
import { VideoStageHeader } from "./VideoStageHeader";

const RATES = [1, 1.5, 2];
const TOOL_KEYS: Readonly<Record<string, VideoTool>> = {
  KeyA: "auto",
  KeyP: "point",
  KeyR: "box",
  KeyT: "range",
};

export function VideoStage(props: {
  readonly video: ThreadVideo;
  readonly composerDraftTarget: ScopedThreadRef | DraftId;
  readonly project: VideoProject;
  readonly version: number;
  readonly creatingVersion: number | null;
  readonly creatingStartedAt: string | null;
  readonly view: VideoVersionView | null;
  readonly resolveUrl: (relativeUrl: string) => string;
  readonly onSelectVersion: (version: number) => void;
  readonly onOpenStyles: () => void;
}) {
  const {
    video,
    version,
    creatingVersion,
    creatingStartedAt,
    view,
    resolveUrl,
    composerDraftTarget,
  } = props;
  const hasSavedVersions = props.project.versions.length > 0;
  const isShowingCreating = creatingVersion !== null && version === creatingVersion;
  const { environmentId } = video.target;
  const ownerWindow = useOwnerWindow();
  const gt = useGT();
  const m = useMessages();
  const shown = view && shownVersion(view, resolveUrl);
  const isHorizontal = view !== null && view.timeline.width > view.timeline.height;
  const player = useVideoPlayer(shown);
  const [overlay, setOverlay] = useState<{
    readonly wasCreating: boolean;
    readonly phase: "hidden" | "creating" | "settling" | "revealing";
  }>(() => ({
    wasCreating: isShowingCreating,
    phase: isShowingCreating ? "creating" : "hidden",
  }));

  if (overlay.wasCreating !== isShowingCreating) {
    if (isShowingCreating) {
      setOverlay({ wasCreating: true, phase: "creating" });
    } else if (creatingVersion === null) {
      setOverlay({ wasCreating: false, phase: "settling" });
    } else {
      setOverlay({ wasCreating: false, phase: "hidden" });
    }
  } else if (overlay.phase === "settling" && player.error !== null) {
    setOverlay({ wasCreating: overlay.wasCreating, phase: "hidden" });
  }

  const canStartReveal = overlay.phase === "settling" && view !== null && player.ready;
  const waitingForPlayer = overlay.phase === "settling" && view !== null && !player.ready;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- waits for the player iframe to paint the first frame before starting the dither reveal
  useEffect(() => {
    if (!canStartReveal && !waitingForPlayer) return;
    const delayMs = canStartReveal ? 220 : 2_200;
    const timer = ownerWindow.setTimeout(() => {
      setOverlay((current) =>
        current.phase === "settling" ? { ...current, phase: "revealing" } : current,
      );
    }, delayMs);
    return () => ownerWindow.clearTimeout(timer);
  }, [canStartReveal, waitingForPlayer, ownerWindow]);

  const showDitherOverlay = overlay.phase !== "hidden";
  const isRevealingVideo = overlay.phase === "revealing";
  const isHoldingVideo = overlay.phase === "creating" || overlay.phase === "settling";
  const [tool, setTool] = useState<VideoTool>("auto");
  const [safeZone, setSafeZone] = useState<SafeZonePlatform | null>(null);
  const [draft, setDraft] = useState<DraftMark | null>(null);
  const [saving, setSaving] = useState(false);
  const addMark = useAtomCommand(videoEnvironment.addMark, { reportFailure: false });
  const canMark = useAtomValue(videoEnvironment.addMark.permissionAtom(environmentId)) && !saving;
  const marks = useAttachedMarks(composerDraftTarget);
  const versionMarks = marks
    .map((mark, index) => ({ ...mark, number: index + 1 }))
    .filter((mark) => mark.version === version);

  const saveMark = async (note: string) => {
    if (draft === null) return;
    setSaving(true);
    const result = await addMark({
      environmentId,
      input: { ...video.target.input, mark: markFrom(draft, version, note) },
    });
    if (result._tag === "Success") {
      const { mark, snapshotPath, snapshotUrl } = result.value;
      const file = await downloadSnapshot(resolveUrl(snapshotUrl), `${mark.id}.png`);
      attachMark(composerDraftTarget, mark, snapshotPath, file);
      setDraft(null);
    } else if (!isAtomCommandInterrupted(result)) {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: gt`Could not add the mark`,
          description: thrownErrorMessage(squashAtomCommandFailure(result), m) ?? "",
        }),
      );
    }
    setSaving(false);
  };
  const removeMark = (mark: Pick<RailMark, "id">) => {
    const store = useComposerDraftStore.getState();
    store.removePreviewAnnotation(composerDraftTarget, mark.id);
    store.removeImage(composerDraftTarget, mark.id);
  };
  const pickRange = ({ startMs, endMs }: TimeRange) =>
    setDraft({ timeMs: startMs, shape: { kind: "range", endTimeMs: endMs } });

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target as HTMLElement;
    if (target.closest("input, textarea, [contenteditable]")) return;
    const nextTool = TOOL_KEYS[event.code];
    if (nextTool) setTool(nextTool);
    else if (event.code === "Space" && !target.closest("button")) player.toggle();
    else if (event.code === "KeyM") player.toggleMute();
    else if (event.key === "Escape" && draft) setDraft(null);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  const draftRange =
    draft?.shape.kind === "range" ? { startMs: draft.timeMs, endMs: draft.shape.endTimeMs } : null;
  const rangeAnchorPercent =
    draftRange && view
      ? Math.min(
          82,
          Math.max(
            18,
            ((draftRange.startMs + draftRange.endMs) / 2 / Math.max(1, view.timeline.durationMs)) *
              100,
          ),
        )
      : 50;
  const effectiveVolume = player.muted ? 0 : player.volume;
  return (
    <div
      className="@container flex min-h-0 flex-1 flex-col outline-none"
      tabIndex={-1}
      onKeyDown={onKeyDown}
    >
      {hasSavedVersions ? (
        <div className="motion-safe:transition-opacity motion-safe:duration-500 motion-safe:ease-out motion-safe:starting:opacity-0">
          <VideoStageHeader
            video={video}
            project={props.project}
            version={version}
            creatingVersion={creatingVersion}
            safeZone={safeZone}
            onSafeZone={setSafeZone}
            onOpenStyles={props.onOpenStyles}
            onSelectVersion={(next) => {
              player.pause();
              setDraft(null);
              props.onSelectVersion(next);
            }}
          />
        </div>
      ) : null}
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 @xl:flex-row @xl:overflow-hidden">
        <div className="flex min-h-96 min-w-0 flex-1 flex-col gap-3 @xl:min-h-0">
          <div className="flex min-h-0 flex-1 gap-2">
            {hasSavedVersions ? (
              <div className="self-center motion-safe:transition-opacity motion-safe:duration-500 motion-safe:ease-out motion-safe:starting:opacity-0">
                <StageTools
                  tool={tool}
                  disabled={!canMark || isShowingCreating || showDitherOverlay}
                  onTool={setTool}
                />
              </div>
            ) : null}
            <div className="flex min-w-0 flex-1 flex-col items-center justify-center gap-3">
              <div className="[container-type:size] relative flex min-h-0 w-full flex-1 items-center justify-center">
                <div
                  className={
                    isHorizontal
                      ? "relative aspect-video w-[min(100cqw,177.77cqh)]"
                      : "relative aspect-[9/16] w-[min(100cqw,56.25cqh)]"
                  }
                >
                  <div className="relative size-full overflow-hidden rounded-2xl border border-border/50 bg-black">
                    <iframe
                      ref={player.iframe}
                      title={gt`Video preview`}
                      sandbox="allow-scripts"
                      allow="autoplay"
                      src={resolveUrl("/api/video/preview.html")}
                      className={cn(
                        "pointer-events-none absolute inset-0 size-full border-0 motion-safe:transition-[transform,filter] motion-safe:duration-700 motion-safe:ease-(--ease-smooth-out)",
                        isHoldingVideo
                          ? "scale-105 brightness-75 blur-xl"
                          : "scale-100 brightness-100 blur-none",
                      )}
                    />
                    {safeZone && !isHorizontal ? <SafeZoneOverlay platform={safeZone} /> : null}
                    {view && !showDitherOverlay ? (
                      <MarksOverlay
                        player={player}
                        fps={view.timeline.fps}
                        tool={tool}
                        canMark={canMark && player.ready}
                        marks={versionMarks}
                        draft={draft}
                        onDraft={setDraft}
                      />
                    ) : null}
                    {showDitherOverlay ? (
                      <div role="status" className="absolute inset-0">
                        <VideoDitherOverlay
                          revealing={isRevealingVideo}
                          onRevealComplete={() =>
                            setOverlay((current) =>
                              current.phase === "revealing"
                                ? { ...current, phase: "hidden" }
                                : current,
                            )
                          }
                        >
                          {hasSavedVersions ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-black/55 px-3 py-1 font-medium text-white text-xs backdrop-blur-sm">
                              <T>Creating new cut…</T>
                              {creatingStartedAt ? (
                                <VideoElapsedClock
                                  startedAt={creatingStartedAt}
                                  environmentId={environmentId}
                                  className="text-white/75"
                                />
                              ) : null}
                            </span>
                          ) : null}
                        </VideoDitherOverlay>
                      </div>
                    ) : player.error ? (
                      <p
                        role="alert"
                        className="absolute inset-x-0 bottom-0 bg-black/80 p-3 text-white text-xs"
                      >
                        {player.error}
                      </p>
                    ) : null}
                  </div>
                  {draft && draft.shape.kind !== "range" ? (
                    <div className="absolute z-30" style={markPopoverStyle(draft.shape)}>
                      <MarkNoteForm
                        key={`${draft.timeMs}-${draft.shape.kind}`}
                        saving={saving}
                        onSave={(note) => void saveMark(note)}
                        onCancel={() => setDraft(null)}
                      />
                    </div>
                  ) : null}
                </div>
              </div>
              {!hasSavedVersions && showDitherOverlay ? (
                <div
                  className={cn(
                    "flex max-w-xs flex-col items-center gap-1 pb-1 text-center motion-safe:transition-[opacity,transform] motion-safe:duration-300 motion-safe:ease-out",
                    isRevealingVideo ? "translate-y-1 opacity-0" : "translate-y-0 opacity-100",
                  )}
                >
                  <div className="flex items-center gap-1.5 font-medium text-foreground text-sm">
                    <T>Creating video…</T>
                    {creatingStartedAt ? (
                      <VideoElapsedClock
                        startedAt={creatingStartedAt}
                        environmentId={environmentId}
                        className="text-muted-foreground"
                      />
                    ) : null}
                  </div>
                  <p className="text-muted-foreground text-xs">
                    <T>Your first cut will open here as soon as it is ready.</T>
                  </p>
                </div>
              ) : null}
            </div>
          </div>
          {view ? (
            <div className="relative flex flex-col gap-1.5 border-border/50 border-t pt-2 motion-safe:transition-opacity motion-safe:duration-500 motion-safe:ease-out motion-safe:starting:opacity-0">
              {draftRange ? (
                <div
                  className="absolute bottom-[calc(100%+10px)] z-30 -translate-x-1/2"
                  style={{ left: `${rangeAnchorPercent}%` }}
                >
                  <MarkNoteForm
                    key={`${draftRange.startMs}-range`}
                    saving={saving}
                    onSave={(note) => void saveMark(note)}
                    onCancel={() => setDraft(null)}
                  />
                </div>
              ) : null}
              <FilmstripScrubber
                player={player}
                timeline={view.timeline}
                marks={versionMarks}
                draftRange={draftRange}
                picksRange={tool === "range"}
                canMark={canMark && player.ready}
                onPickRange={pickRange}
              />
              <div className="flex items-center gap-2">
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={player.playing ? gt`Pause` : gt`Play`}
                  disabled={!player.ready}
                  onClick={player.toggle}
                >
                  {player.playing ? <PauseIcon /> : <PlayIcon />}
                </Button>
                <VideoClock player={player} timeline={view.timeline} />
                <div className="ms-auto flex items-center gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="icon-xs"
                      variant="ghost-muted"
                      aria-label={effectiveVolume === 0 ? gt`Unmute` : gt`Mute`}
                      disabled={!player.ready}
                      onClick={player.toggleMute}
                    >
                      {effectiveVolume === 0 ? (
                        <VolumeXIcon />
                      ) : effectiveVolume < 0.5 ? (
                        <Volume1Icon />
                      ) : (
                        <Volume2Icon />
                      )}
                    </Button>
                    <VolumeSlider
                      value={effectiveVolume}
                      disabled={!player.ready}
                      label={gt`Volume`}
                      onChange={player.setVolume}
                    />
                  </div>
                  <Button
                    size="compact"
                    variant="ghost-muted"
                    aria-label={gt`Playback speed`}
                    onClick={() =>
                      player.setRate(RATES[(RATES.indexOf(player.rate) + 1) % RATES.length] ?? 1)
                    }
                  >
                    {player.rate}×
                  </Button>
                </div>
              </div>
            </div>
          ) : null}
        </div>
        {hasSavedVersions ? (
          <div className="shrink-0 motion-safe:transition-opacity motion-safe:duration-500 motion-safe:ease-out motion-safe:starting:opacity-0 @xl:w-60 @xl:overflow-y-auto @xl:border-border/50 @xl:border-s @xl:ps-3">
            <MarksRail
              marks={marks}
              onSelect={(mark) => {
                if (mark.version !== version) props.onSelectVersion(mark.version);
                player.pause();
                player.seek((mark.timeMs * (view?.timeline.fps ?? 30)) / 1_000);
              }}
              onRemove={removeMark}
              onClear={() => marks.forEach(removeMark)}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}

function VolumeSlider(props: {
  readonly value: number;
  readonly disabled: boolean;
  readonly label: string;
  readonly onChange: (value: number) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const volumeAt = (event: PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return Math.min(1, Math.max(0, (event.clientX - bounds.left) / Math.max(1, bounds.width)));
  };
  const percent = Math.round(props.value * 100);
  return (
    <div
      role="slider"
      tabIndex={props.disabled ? -1 : 0}
      aria-label={props.label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      aria-valuetext={`${percent}%`}
      aria-disabled={props.disabled}
      className="group/vol relative flex h-5 w-16 cursor-pointer touch-none items-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-disabled:pointer-events-none aria-disabled:opacity-50"
      onPointerDown={(event) => {
        if (props.disabled || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        setDragging(true);
        props.onChange(volumeAt(event));
      }}
      onPointerMove={(event) => {
        if (dragging) props.onChange(volumeAt(event));
      }}
      onPointerUp={() => setDragging(false)}
      onPointerCancel={() => setDragging(false)}
      onKeyDown={(event) => {
        if (props.disabled) return;
        if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
          props.onChange(props.value - 0.1);
        } else if (event.key === "ArrowRight" || event.key === "ArrowUp") {
          props.onChange(props.value + 0.1);
        } else {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <div className="relative h-1 w-full rounded-full bg-muted">
        <span
          className="pointer-events-none absolute inset-y-0 left-0 rounded-full bg-foreground/80"
          style={{ width: `${percent}%` }}
        />
        <span
          className="pointer-events-none absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground shadow-xs transition-transform group-hover/vol:scale-110"
          style={{ left: `${percent}%` }}
        />
      </div>
    </div>
  );
}

function StageTools(props: {
  readonly tool: VideoTool;
  readonly disabled: boolean;
  readonly onTool: (tool: VideoTool) => void;
}) {
  const gt = useGT();
  const tools: ReadonlyArray<{ id: VideoTool; key: string; label: string; icon: ReactNode }> = [
    { id: "auto", key: "A", label: gt`Click or drag to mark`, icon: <MousePointerClickIcon /> },
    { id: "point", key: "P", label: gt`Mark a point`, icon: <CircleDotIcon /> },
    { id: "box", key: "R", label: gt`Mark an area`, icon: <SquareDashedIcon /> },
    {
      id: "range",
      key: "T",
      label: gt`Mark a stretch of time on the filmstrip`,
      icon: <MoveHorizontalIcon />,
    },
  ];
  return (
    <div
      role="toolbar"
      aria-orientation="vertical"
      aria-label={gt`Marking tools`}
      className="flex flex-col gap-1 self-center rounded-xl border bg-card p-1"
    >
      {tools.map(({ id, key, label, icon }) => (
        <SharedTooltipTrigger
          key={id}
          side="right"
          label={
            <>
              {label} <Kbd>{key}</Kbd>
            </>
          }
          render={
            <Button
              size="icon"
              variant={props.tool === id ? "secondary" : "ghost-muted"}
              aria-label={label}
              aria-pressed={props.tool === id}
              disabled={props.disabled}
              onClick={() => props.onTool(id)}
            />
          }
        >
          {icon}
        </SharedTooltipTrigger>
      ))}
    </div>
  );
}

function useAttachedMarks(target: ScopedThreadRef | DraftId): ReadonlyArray<RailMark> {
  const { previewAnnotations, images } = useComposerThreadDraft(target);
  return previewAnnotations.flatMap((annotation) => {
    const mark = parseVideoMarkUrl(annotation.pageUrl);
    if (mark === null) return [];
    const snapshotUrl = images.find((image) => image.id === annotation.id)?.previewUrl ?? null;
    return [{ ...mark, note: annotation.comment, snapshotUrl }];
  });
}

function attachMark(
  target: ScopedThreadRef | DraftId,
  mark: VideoMark,
  snapshotPath: string,
  file: File | null,
) {
  const store = useComposerDraftStore.getState();
  store.addPreviewAnnotation(target, {
    id: mark.id,
    pageUrl: videoMarkUrl(mark, snapshotPath),
    pageTitle: videoMarkTitle(mark),
    comment: mark.note,
    elements: [],
    regions: [],
    strokes: [],
    styleChanges: [],
    screenshot: file && {
      dataUrl: "",
      width: 540,
      height: 960,
      cropRect: { x: 0, y: 0, width: 540, height: 960 },
    },
    createdAt: new Date().toISOString(),
  });
  if (file) {
    store.addImage(target, {
      type: "image",
      id: mark.id,
      name: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      previewUrl: URL.createObjectURL(file),
      file,
    });
  }
}

async function downloadSnapshot(url: string, name: string): Promise<File | null> {
  const response = await fetch(url).catch(() => null);
  if (!response?.ok) return null;
  return new File([await response.blob()], name, { type: "image/png" });
}

function markFrom({ timeMs, shape }: DraftMark, version: number, note: string): VideoMark {
  const base = { id: randomUUID(), version, timeMs, note, spokenWord: null };
  switch (shape.kind) {
    case "point":
      return { ...base, ...shape };
    case "range":
      return { ...base, ...shape };
    case "box": {
      const { x, y, w, h } = shape;
      return { ...base, kind: "box", box: { x, y, w, h } };
    }
  }
}
