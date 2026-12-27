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
import { personClipKey } from "@t3tools/video-runtime/media";
import type { ShownVersion } from "@t3tools/video-runtime/protocol";
import {
  CircleDotIcon,
  MousePointerClickIcon,
  MoveHorizontalIcon,
  PauseIcon,
  PlayIcon,
  SquareDashedIcon,
} from "lucide-react";
import { T, useGT, useMessages } from "gt-react";
import { useState, type KeyboardEvent, type ReactNode } from "react";

import { type DraftId, useComposerDraftStore, useComposerThreadDraft } from "~/composerDraftStore";
import { randomUUID } from "~/lib/utils";
import { useAtomCommand } from "~/state/use-atom-command";
import { videoEnvironment } from "~/state/video";
import { Button } from "../ui/button";
import { HalftoneGlassSquircle } from "../ui/image-generation-loader";
import { Kbd } from "../ui/kbd";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { stackedThreadToast, toastManager } from "../ui/toast";
import {
  FilmstripScrubber,
  type StripImages,
  type TimeRange,
  VideoClock,
} from "./FilmstripScrubber";
import { type DraftMark, MarkNoteForm, MarksOverlay, type VideoTool } from "./MarksOverlay";
import { MarksRail, type RailMark } from "./MarksRail";
import { SafeZoneOverlay, type SafeZonePlatform } from "./SafeZones";
import type { ThreadVideo } from "./useThreadVideo";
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
  readonly view: VideoVersionView | null;
  readonly isCreating: boolean;
  readonly resolveUrl: (relativeUrl: string) => string;
  readonly onSelectVersion: (version: number) => void;
}) {
  const { video, version, view, isCreating, resolveUrl, composerDraftTarget } = props;
  const { environmentId } = video.target;
  const gt = useGT();
  const m = useMessages();
  const shown = view && shownVersion(view, resolveUrl);
  const player = useVideoPlayer(shown);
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
    else if (event.key === "Escape" && draft) setDraft(null);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  const draftRange =
    draft?.shape.kind === "range" ? { startMs: draft.timeMs, endMs: draft.shape.endTimeMs } : null;
  return (
    <div
      className="@container flex min-h-0 flex-1 flex-col outline-none"
      tabIndex={-1}
      onKeyDown={onKeyDown}
    >
      <VideoStageHeader
        video={video}
        project={props.project}
        version={version}
        safeZone={safeZone}
        onSafeZone={setSafeZone}
        onSelectVersion={(next) => {
          setDraft(null);
          props.onSelectVersion(next);
        }}
      />
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 @2xl:flex-row @2xl:overflow-hidden">
        <div className="flex min-h-96 min-w-0 flex-1 flex-col gap-3 @2xl:min-h-0">
          <div className="flex min-h-0 flex-1 gap-2">
            <StageTools tool={tool} disabled={!canMark} onTool={setTool} />
            <div className="[container-type:size] relative flex min-w-0 flex-1 items-center justify-center">
              <div className="relative aspect-[9/16] w-[min(100cqw,56.25cqh)] overflow-hidden rounded-xl bg-black">
                <iframe
                  ref={player.iframe}
                  title={gt`Video preview`}
                  sandbox="allow-scripts"
                  allow="autoplay"
                  src={resolveUrl("/api/video/preview.html")}
                  className="pointer-events-none absolute inset-0 size-full border-0"
                />
                {safeZone ? <SafeZoneOverlay platform={safeZone} /> : null}
                {view ? (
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
                {player.error ? (
                  <p
                    role="alert"
                    className="absolute inset-x-0 bottom-0 bg-black/80 p-3 text-white text-xs"
                  >
                    {player.error}
                  </p>
                ) : isCreating ? (
                  <div role="status" className="absolute inset-0">
                    <HalftoneGlassSquircle size="full" variant="stage" interactive>
                      <span className="rounded-full bg-black/55 px-3 py-1 font-medium text-white text-xs backdrop-blur-sm">
                        <T>Creating new cut…</T>
                      </span>
                    </HalftoneGlassSquircle>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
          {draft ? (
            <div className="flex justify-center">
              <MarkNoteForm
                key={`${draft.timeMs}-${draft.shape.kind}`}
                saving={saving}
                onSave={(note) => void saveMark(note)}
                onCancel={() => setDraft(null)}
              />
            </div>
          ) : null}
          {view ? (
            <div className="flex items-center gap-2.5">
              <Button
                size="icon"
                variant="secondary"
                aria-label={player.playing ? gt`Pause` : gt`Play`}
                disabled={!player.ready}
                onClick={player.toggle}
              >
                {player.playing ? <PauseIcon /> : <PlayIcon />}
              </Button>
              <div className="min-w-0 flex-1">
                <FilmstripScrubber
                  player={player}
                  timeline={view.timeline}
                  images={stripImages(view, resolveUrl)}
                  marks={versionMarks}
                  draftRange={draftRange}
                  picksRange={tool === "range"}
                  canMark={canMark && player.ready}
                  onPickRange={pickRange}
                />
              </div>
              <div className="flex flex-col items-end gap-0.5">
                <VideoClock player={player} timeline={view.timeline} />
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
          ) : null}
        </div>
        <div className="shrink-0 @2xl:w-56 @2xl:overflow-y-auto">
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

function shownVersion(
  view: VideoVersionView,
  resolveUrl: (relativeUrl: string) => string,
): ShownVersion {
  return {
    source: view.look,
    design: view.design,
    timeline: view.timeline,
    media: Object.fromEntries([
      ...Object.entries(view.media).map(([key, { kind, relativeUrl }]) => [
        key,
        { kind: kind === "image" ? kind : "video", url: resolveUrl(relativeUrl) },
      ]),
      ...Object.entries(view.people ?? {}).map(([id, { relativeUrl, startsAtMs }]) => [
        personClipKey({ id }),
        { kind: "video", url: resolveUrl(relativeUrl), startsAtMs },
      ]),
    ]),
  };
}

function stripImages(
  view: VideoVersionView,
  resolveUrl: (relativeUrl: string) => string,
): StripImages {
  return Object.fromEntries(
    Object.entries(view.media).map(([key, { filmstrip }]) => [
      key,
      filmstrip && { strip: filmstrip, url: resolveUrl(filmstrip.relativeUrl) },
    ]),
  );
}
