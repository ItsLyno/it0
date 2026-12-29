import { useAtomValue } from "@effect/atom-react";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { resolveAssetUrl } from "@t3tools/client-runtime/state/assets";
import {
  type EnvironmentThreadShell,
  resolveThreadWorkingStartedAt,
  threadRuntimeIsActive,
} from "@t3tools/client-runtime/state/models";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  parseVideoMarkUrl,
  videoMarkTitle,
  videoMarkUrl,
} from "@t3tools/client-runtime/video-marks";
import { creatingVideoVersion } from "@t3tools/client-runtime/video-stage";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { VideoMark, VideoProject } from "@t3tools/contracts/video";
import { textDirection } from "@t3tools/shared/textDirection";
import { shownVersion } from "@t3tools/video-runtime/protocol";
import { useNavigate } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import {
  ClapperboardIcon,
  HistoryIcon,
  MessageSquareIcon,
  PlusIcon,
  SwatchBookIcon,
  UploadIcon,
} from "lucide-react";
import { T, useGT, useMessages } from "gt-react";
import { useEffect, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

import { type DraftId, useComposerDraftStore, useComposerThreadDraft } from "~/composerDraftStore";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { cn, randomUUID } from "~/lib/utils";
import { useQuietThreadShellSelector, useVisibleThreadShells } from "~/state/entities";
import { useEnvironmentQuery } from "~/state/query";
import { usePreparedConnection } from "~/state/session";
import { useAtomCommand } from "~/state/use-atom-command";
import { videoEnvironment } from "~/state/video";
import { buildThreadRouteParams } from "~/threadRoutes";
import { useVideoStyles } from "~/videoStylesStore";
import { useShownVideoVersion } from "~/videoVersionStore";
import { Button } from "../../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../../ui/menu";
import { SharedTooltipTrigger } from "../../ui/shared-tooltip";
import { Spinner } from "../../ui/spinner";
import { stackedThreadToast, toastManager } from "../../ui/toast";
import type { TimeRange } from "../FilmstripScrubber";
import {
  type DraftMark,
  MarkNoteForm,
  markPopoverStyle,
  MarksOverlay,
  type VideoTool,
} from "../MarksOverlay";
import type { RailMark } from "../MarksRail";
import { SafeZoneOverlay, type SafeZonePlatform } from "../SafeZones";
import { useMediaImport } from "../useMediaImport";
import { useThreadVideo } from "../useThreadVideo";
import { VideoDitherOverlay, VideoElapsedClock } from "../VideoDitherOverlay";
import { useVideoPlayer } from "../videoPlayer";
import { VideoEditorDrawer } from "./VideoEditorDrawer";
import { VideoEditorRail, type VideoEditorTab } from "./VideoEditorRail";
import { VideoEditorTimeline } from "./VideoEditorTimeline";
import { VideoEditorTopBar } from "./VideoEditorTopBar";

const TOOL_KEYS: Readonly<Record<string, VideoTool>> = {
  KeyA: "auto",
  KeyP: "point",
  KeyR: "box",
  KeyT: "range",
};

const DRAWER_WIDTH_KEY = "t3code:video-editor:drawer-width";
const CHAT_WIDTH_KEY = "t3code:video-editor:chat-width";
const TIMELINE_HEIGHT_KEY = "t3code:video-editor:timeline-height";
const DEFAULT_DRAWER_WIDTH = 268;
const DEFAULT_CHAT_WIDTH = 440;
const DEFAULT_TIMELINE_HEIGHT = 320;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

const EMPTY_VIDEO_PROJECT: VideoProject = {
  media: [],
  versions: [],
  exports: [],
};

const selectIsThreadActive = (shell: EnvironmentThreadShell | null) =>
  threadRuntimeIsActive(shell?.runtime);

const selectActiveRunId = (shell: EnvironmentThreadShell | null) =>
  shell?.runtime?.activeRunId ?? null;

const selectCreatingStartedAt = (shell: EnvironmentThreadShell | null) =>
  shell ? resolveThreadWorkingStartedAt(shell) : null;

export function VideoEditorShell(props: {
  readonly threadRef: ScopedThreadRef;
  readonly threadTitle: string;
  readonly composerDraftTarget: ScopedThreadRef | DraftId;
  readonly onNewThread: () => void;
  readonly chatColumn: ReactNode;
}) {
  const gt = useGT();
  const m = useMessages();
  const ownerWindow = useOwnerWindow();
  const video = useThreadVideo(props.threadRef);
  const isCreating = useQuietThreadShellSelector(props.threadRef, selectIsThreadActive);
  const activeRunId = useQuietThreadShellSelector(props.threadRef, selectActiveRunId);
  const creatingStartedAt = useQuietThreadShellSelector(props.threadRef, selectCreatingStartedAt);
  const projectQuery = useEnvironmentQuery(video && videoEnvironment.project(video.target));
  const project = projectQuery.data ?? (video ? EMPTY_VIDEO_PROJECT : null);

  const versions = project?.versions ?? [];
  const hasSavedVersions = versions.length > 0;
  const lastSavedVersion = versions.at(-1)?.version ?? 0;
  const creatingVersion = creatingVideoVersion(versions, isCreating, activeRunId);
  const latest = creatingVersion ?? Math.max(1, lastSavedVersion);
  const [version, selectVersion] = useShownVideoVersion(
    props.threadRef,
    latest,
    versions.map((entry) => entry.version),
  );
  const isShowingCreating = creatingVersion !== null && version === creatingVersion;

  const viewQuery = useEnvironmentQuery(
    video && !isShowingCreating && hasSavedVersions
      ? videoEnvironment.version({
          environmentId: video.target.environmentId,
          input: { ...video.target.input, version },
        })
      : null,
  );
  const view = isShowingCreating ? null : viewQuery.data;
  const connection = usePreparedConnection(props.threadRef.environmentId);
  const httpBaseUrl = connection._tag === "Some" ? connection.value.httpBaseUrl : null;
  const resolveUrl = (relativeUrl: string) =>
    httpBaseUrl ? (resolveAssetUrl(httpBaseUrl, relativeUrl) ?? "") : "";

  const shown = view && httpBaseUrl ? shownVersion(view, resolveUrl) : null;
  const isHorizontal = view !== null && view.timeline.width > view.timeline.height;
  const player = useVideoPlayer(shown);
  const styles = useVideoStyles(props.threadRef);

  const [activeTab, setActiveTab] = useState<VideoEditorTab | null>("library");
  const [mobilePane, setMobilePane] = useState<"editor" | "chat">("editor");
  const [drawerWidth, setDrawerWidth] = useLocalStorage(
    DRAWER_WIDTH_KEY,
    DEFAULT_DRAWER_WIDTH,
    Schema.Finite,
  );
  const [chatWidth, setChatWidth] = useLocalStorage(
    CHAT_WIDTH_KEY,
    DEFAULT_CHAT_WIDTH,
    Schema.Finite,
  );
  const [timelineHeight, setTimelineHeight] = useLocalStorage(
    TIMELINE_HEIGHT_KEY,
    DEFAULT_TIMELINE_HEIGHT,
    Schema.Finite,
  );
  const [tool, setTool] = useState<VideoTool>("auto");
  const [safeZone, setSafeZone] = useState<SafeZonePlatform | null>(null);
  const [draft, setDraft] = useState<DraftMark | null>(null);
  const [saving, setSaving] = useState(false);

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
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- waits for the preview iframe to paint the first frame before starting the dither reveal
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

  const addMark = useAtomCommand(videoEnvironment.addMark, { reportFailure: false });
  const canMarkPermission = useAtomValue(
    videoEnvironment.addMark.permissionAtom(props.threadRef.environmentId),
  );
  const canMark = canMarkPermission && !saving && video !== null && view !== null && player.ready;

  const marks = useAttachedMarks(props.composerDraftTarget);
  const versionMarks = marks
    .map((mark, index) => ({ ...mark, number: index + 1 }))
    .filter((mark) => mark.version === version);

  const saveMark = async (note: string) => {
    if (draft === null || video === null) return;
    setSaving(true);
    const result = await addMark({
      environmentId: video.target.environmentId,
      input: { ...video.target.input, mark: markFrom(draft, version, note) },
    });
    if (result._tag === "Success") {
      const { mark, snapshotPath, snapshotUrl } = result.value;
      const file = await downloadSnapshot(resolveUrl(snapshotUrl), `${mark.id}.png`);
      attachMark(props.composerDraftTarget, mark, snapshotPath, file);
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
    store.removePreviewAnnotation(props.composerDraftTarget, mark.id);
    store.removeImage(props.composerDraftTarget, mark.id);
  };

  const pickRange = ({ startMs, endMs }: TimeRange) =>
    setDraft({ timeMs: startMs, shape: { kind: "range", endTimeMs: endMs } });

  const seekMs = (ms: number) => {
    const fps = view?.timeline.fps ?? 30;
    player.pause();
    player.seek((ms * fps) / 1_000);
  };

  const onEditorKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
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

  const preparingMedia = project?.media.find((file) => file.status === "preparing") ?? null;
  const draftRange =
    draft?.shape.kind === "range" ? { startMs: draft.timeMs, endMs: draft.shape.endTimeMs } : null;

  const hasFootage = project?.media.some((file) => file.folder === "main") ?? false;

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden bg-background">
      <VideoEditorTopBar
        video={video}
        project={project}
        version={version}
        creatingVersion={creatingVersion}
        isHorizontal={isHorizontal}
        safeZone={safeZone}
        onSafeZone={setSafeZone}
        onSelectVersion={(next) => {
          player.pause();
          if (next !== version) player.seek(0);
          setDraft(null);
          selectVersion(next);
        }}
      />

      <div className="flex shrink-0 items-center justify-center gap-1 border-b border-border/70 bg-sidebar px-3 py-1.5 md:hidden">
        <Button
          size="compact"
          variant={mobilePane === "editor" ? "secondary" : "ghost-muted"}
          onClick={() => setMobilePane("editor")}
        >
          <ClapperboardIcon />
          <T>Editor</T>
        </Button>
        <Button
          size="compact"
          variant={mobilePane === "chat" ? "secondary" : "ghost-muted"}
          onClick={() => setMobilePane("chat")}
        >
          <MessageSquareIcon />
          <T>Chat</T>
        </Button>
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div
          tabIndex={-1}
          onKeyDown={onEditorKeyDown}
          className={cn(
            "min-h-0 min-w-0 flex-1 flex-col overflow-hidden outline-none",
            mobilePane === "editor" ? "flex" : "hidden md:flex",
          )}
        >
          <div className="relative flex min-h-0 flex-1 overflow-hidden">
            <VideoEditorRail
              activeTab={activeTab}
              marksCount={marks.length}
              onSelectTab={(tab) => setActiveTab((current) => (current === tab ? null : tab))}
            />

            {activeTab !== null ? (
              <>
                <div
                  className="absolute inset-y-0 start-12 end-0 z-30 flex min-h-0 shadow-xl sm:static sm:z-auto sm:shrink-0 sm:shadow-none"
                  style={{ width: undefined }}
                >
                  <div
                    className="flex min-h-0 w-full sm:w-(--editor-drawer-width)"
                    style={
                      {
                        "--editor-drawer-width": `${clamp(drawerWidth, 200, 440)}px`,
                      } as React.CSSProperties
                    }
                  >
                    <VideoEditorDrawer
                      activeTab={activeTab}
                      video={video}
                      project={project}
                      timeline={view?.timeline ?? null}
                      player={player}
                      composerTarget={props.composerDraftTarget}
                      marks={marks}
                      chosenStyle={styles.chosen}
                      onPickStyle={(style) => styles.choose(style)}
                      onSelectMark={(mark) => {
                        if (mark.version !== version) selectVersion(mark.version);
                        seekMs(mark.timeMs);
                      }}
                      onRemoveMark={removeMark}
                      onClearMarks={() => marks.forEach(removeMark)}
                      onOpenStyles={() => styles.setOpen(true)}
                      onSeekMs={seekMs}
                      onClose={() => setActiveTab(null)}
                    />
                  </div>
                </div>
                <EditorResizeHandle
                  orientation="vertical"
                  ariaLabel={gt`Resize library panel`}
                  className="hidden sm:block"
                  onDrag={(delta) => setDrawerWidth((current) => clamp(current + delta, 200, 440))}
                  onReset={() => setDrawerWidth(DEFAULT_DRAWER_WIDTH)}
                />
              </>
            ) : null}

            <div className="relative flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center overflow-hidden bg-black p-4">
              {isCreating || preparingMedia ? (
                <div className="pointer-events-none absolute top-3 left-1/2 z-20 flex max-w-[90%] -translate-x-1/2 items-center gap-2 rounded-full border border-white/15 bg-black/85 px-3.5 py-1.5 text-white text-xs shadow-lg backdrop-blur-md">
                  <Spinner size="xs" aria-hidden />
                  <span className="truncate font-medium">
                    {isCreating ? (
                      <T>Creating new cut…</T>
                    ) : preparingMedia?.probe === null ? (
                      <T>Preparing footage…</T>
                    ) : (
                      <T>Reading your words</T>
                    )}
                  </span>
                  {isCreating && creatingStartedAt ? (
                    <VideoElapsedClock
                      startedAt={creatingStartedAt}
                      environmentId={props.threadRef.environmentId}
                      className="text-white/65"
                    />
                  ) : null}
                </div>
              ) : null}

              {hasSavedVersions || showDitherOverlay ? (
                <div className="[container-type:size] relative flex min-h-0 w-full flex-1 items-center justify-center">
                  <div
                    className={
                      isHorizontal
                        ? "relative aspect-video w-[min(100cqw,177.77cqh)]"
                        : "relative aspect-[9/16] w-[min(100cqw,56.25cqh)]"
                    }
                  >
                    <div className="relative size-full overflow-hidden rounded-xl border border-white/10 bg-black shadow-2xl">
                      {httpBaseUrl ? (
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
                      ) : null}
                      {safeZone && !isHorizontal ? <SafeZoneOverlay platform={safeZone} /> : null}
                      {view && !showDitherOverlay ? (
                        <MarksOverlay
                          player={player}
                          fps={view.timeline.fps}
                          tool={tool}
                          canMark={canMark}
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
                          />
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
              ) : (
                <div className="flex max-w-xs flex-col items-center gap-3 text-center text-white/85">
                  <span className="flex size-11 items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-white/70">
                    <ClapperboardIcon className="size-5" />
                  </span>
                  <div className="flex flex-col gap-1">
                    <p className="font-medium text-sm text-white">
                      {hasFootage ? <T>Ready to edit</T> : <T>No footage yet</T>}
                    </p>
                    <p className="text-white/60 text-xs leading-relaxed">
                      {hasFootage ? (
                        <T>Tell the editor on the right what to cut. Your preview opens here.</T>
                      ) : (
                        <T>Add clips to the library or drop them into the chat to start editing.</T>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {hasFootage ? (
                      <Button size="sm" variant="outline" onClick={() => styles.setOpen(true)}>
                        <SwatchBookIcon />
                        <T>Browse styles</T>
                      </Button>
                    ) : video ? (
                      <EmptyCanvasImportButton
                        environmentId={video.target.environmentId}
                        cwd={video.target.input.cwd}
                      />
                    ) : null}
                  </div>
                </div>
              )}
            </div>
          </div>

          <EditorResizeHandle
            orientation="horizontal"
            ariaLabel={gt`Resize timeline`}
            onDrag={(delta) => setTimelineHeight((current) => clamp(current - delta, 168, 460))}
            onReset={() => setTimelineHeight(DEFAULT_TIMELINE_HEIGHT)}
          />

          <VideoEditorTimeline
            video={video}
            project={project}
            timeline={view?.timeline ?? null}
            player={player}
            tool={tool}
            canMark={canMark}
            marks={versionMarks}
            draftRange={draftRange}
            savingMark={saving}
            heightPx={clamp(timelineHeight, 168, 460)}
            onTool={setTool}
            onPickRange={pickRange}
            onSaveRangeMark={(note) => void saveMark(note)}
            onCancelRangeMark={() => setDraft(null)}
          />
        </div>

        <EditorResizeHandle
          orientation="vertical"
          ariaLabel={gt`Resize chat panel`}
          className="hidden md:block"
          onDrag={(delta) => setChatWidth((current) => clamp(current - delta, 320, 720))}
          onReset={() => setChatWidth(DEFAULT_CHAT_WIDTH)}
        />

        <aside
          className={cn(
            "min-h-0 shrink-0 flex-col border-l border-border/70 bg-background md:w-(--editor-chat-width)",
            mobilePane === "chat" ? "flex w-full" : "hidden md:flex",
          )}
          style={
            {
              "--editor-chat-width": `${clamp(chatWidth, 320, 720)}px`,
            } as React.CSSProperties
          }
        >
          <EditorChatHeader
            activeThreadRef={props.threadRef}
            threadTitle={props.threadTitle}
            onNewThread={props.onNewThread}
          />
          <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            {props.chatColumn}
          </div>
        </aside>
      </div>
    </div>
  );
}

function EditorResizeHandle(props: {
  readonly orientation: "horizontal" | "vertical";
  readonly ariaLabel: string;
  readonly className?: string;
  readonly onDrag: (deltaPx: number) => void;
  readonly onReset: () => void;
}) {
  const [dragging, setDragging] = useState(false);
  const [lastPos, setLastPos] = useState(0);
  const isVertical = props.orientation === "vertical";

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
    setLastPos(isVertical ? event.clientX : event.clientY);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const pos = isVertical ? event.clientX : event.clientY;
    const delta = pos - lastPos;
    if (delta === 0) return;
    setLastPos(pos);
    props.onDrag(delta);
  };

  const onPointerUp = () => {
    setDragging(false);
  };

  return (
    <div
      role="separator"
      aria-orientation={props.orientation}
      aria-label={props.ariaLabel}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={props.onReset}
      className={cn(
        "relative z-20 shrink-0 select-none transition-colors",
        isVertical
          ? "-mx-0.5 w-1.5 cursor-col-resize hover:bg-ring/50"
          : "-my-0.5 h-1.5 cursor-row-resize hover:bg-ring/50",
        dragging && "bg-ring/70",
        props.className,
      )}
    />
  );
}

function EmptyCanvasImportButton(props: {
  readonly environmentId: ScopedThreadRef["environmentId"];
  readonly cwd: string;
}) {
  const mediaImport = useMediaImport(props.environmentId, props.cwd);
  return (
    <Button size="sm" disabled={!mediaImport.canImport} onClick={() => mediaImport.pick("main")}>
      <UploadIcon />
      {mediaImport.uploading ? (
        `${Math.round(mediaImport.uploading.progress * 100)}%`
      ) : (
        <T>Add clips</T>
      )}
    </Button>
  );
}

function EditorChatHeader(props: {
  readonly activeThreadRef: ScopedThreadRef;
  readonly threadTitle: string;
  readonly onNewThread: () => void;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const threads = useVisibleThreadShells();
  const recentThreads = threads.slice(0, 15);
  const title = props.threadTitle.trim() || gt`Chat`;

  return (
    <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border/70 bg-sidebar/60 px-3">
      <span
        className="min-w-0 truncate rounded-md bg-accent/60 px-2 py-1 font-medium text-foreground text-xs"
        dir={textDirection(title)}
      >
        {title}
      </span>
      <div className="flex shrink-0 items-center gap-1">
        <Menu>
          <MenuTrigger
            render={<Button size="icon-xs" variant="ghost-muted" aria-label={gt`Thread history`} />}
          >
            <HistoryIcon />
          </MenuTrigger>
          <MenuPopup align="end">
            {recentThreads.length === 0 ? (
              <MenuItem disabled>
                <T>No recent threads</T>
              </MenuItem>
            ) : (
              recentThreads.map((thread) => {
                const isCurrent =
                  thread.environmentId === props.activeThreadRef.environmentId &&
                  thread.id === props.activeThreadRef.threadId;
                const title = thread.title.trim() || gt`Untitled`;
                return (
                  <MenuItem
                    key={`${thread.environmentId}:${thread.id}`}
                    disabled={isCurrent}
                    onClick={() => {
                      void navigate({
                        to: "/$environmentId/$threadId",
                        params: buildThreadRouteParams({
                          environmentId: thread.environmentId,
                          threadId: thread.id,
                        }),
                      });
                    }}
                  >
                    <span className="max-w-56 truncate" dir={textDirection(title)}>
                      {title}
                    </span>
                  </MenuItem>
                );
              })
            )}
          </MenuPopup>
        </Menu>

        <SharedTooltipTrigger
          label={gt`New chat`}
          side="bottom"
          render={
            <Button
              size="icon-xs"
              variant="ghost-muted"
              aria-label={gt`New chat`}
              onClick={props.onNewThread}
            />
          }
        >
          <PlusIcon />
        </SharedTooltipTrigger>
      </div>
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
