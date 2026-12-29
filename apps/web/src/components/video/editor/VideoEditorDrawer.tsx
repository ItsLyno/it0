import { resolveAssetUrl } from "@t3tools/client-runtime/state/assets";
import { settlePromise } from "@t3tools/client-runtime/state/runtime";
import {
  formatVideoTime,
  groupCaptionWords,
  mediaFileName,
  posterBackground,
} from "@t3tools/client-runtime/video-stage";
import type { ContextMenuItem } from "@t3tools/contracts/ipc";
import {
  VIDEO_MEDIA_FOLDERS,
  type CompositionTimeline,
  type VideoMediaFile,
  type VideoMediaFolder,
  type VideoProject,
} from "@t3tools/contracts/video";
import {
  CheckIcon,
  ClapperboardIcon,
  MoreHorizontalIcon,
  MusicIcon,
  PlusIcon,
  SearchIcon,
  SwatchBookIcon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react";
import { T, useGT, useMessages } from "gt-react";
import { useState, type MouseEvent } from "react";

import { type ComposerThreadTarget, useComposerDraftStore } from "~/composerDraftStore";
import { readLocalApi } from "~/localApi";
import { cn } from "~/lib/utils";
import { useEnvironmentQuery } from "~/state/query";
import { usePreparedConnection } from "~/state/session";
import { videoEnvironment } from "~/state/video";
import {
  COMPOSER_MENTION_DRAG_TYPE,
  composerMentionFromTreePath,
} from "../../chat/composerMentionDrag";
import { makeWorkspaceFileDropHandlers } from "../../chat/workspaceFileDrop";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Spinner } from "../../ui/spinner";
import { VideoDitherOverlay, VideoElapsedClock } from "../VideoDitherOverlay";
import { MediaDialog, useMediaActions } from "../MediaDialog";
import { MEDIA_DRAG_TYPE, useMediaPreview } from "../MediaTile";
import { MarksRail, type RailMark } from "../MarksRail";
import { MEDIA_FOLDER_LABELS } from "../mediaFolderLabels";
import { useMediaImport } from "../useMediaImport";
import type { ThreadVideo } from "../useThreadVideo";
import { useVideoFrame, type VideoPlayer } from "../videoPlayer";
import type { VideoEditorTab } from "./VideoEditorRail";

type FolderFilter = VideoMediaFolder | "all";

export function VideoEditorDrawer(props: {
  readonly activeTab: VideoEditorTab;
  readonly video: ThreadVideo | null;
  readonly project: VideoProject | null;
  readonly timeline: CompositionTimeline | null;
  readonly player: VideoPlayer;
  readonly composerTarget: ComposerThreadTarget;
  readonly marks: ReadonlyArray<RailMark>;
  readonly chosenStyle: string | null;
  readonly onPickStyle: (style: string | null) => void;
  readonly onSelectMark: (mark: RailMark) => void;
  readonly onRemoveMark: (mark: RailMark) => void;
  readonly onClearMarks: () => void;
  readonly onOpenStyles: () => void;
  readonly onSeekMs: (ms: number) => void;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  return (
    <aside className="relative flex min-h-0 w-full flex-1 flex-col border-r border-border/70 bg-sidebar sm:bg-sidebar/55">
      <div className="absolute top-2.5 end-2.5 z-10 sm:hidden">
        <Button
          size="icon-xs"
          variant="ghost-muted"
          aria-label={gt`Close panel`}
          onClick={props.onClose}
        >
          <XIcon />
        </Button>
      </div>
      {props.activeTab === "library" ? (
        <LibraryDrawerPane
          video={props.video}
          project={props.project}
          timeline={props.timeline}
          composerTarget={props.composerTarget}
        />
      ) : props.activeTab === "captions" ? (
        <CaptionsDrawerPane
          timeline={props.timeline}
          player={props.player}
          onSeekMs={props.onSeekMs}
        />
      ) : props.activeTab === "scenes" ? (
        <ScenesDrawerPane timeline={props.timeline} onSeekMs={props.onSeekMs} />
      ) : props.activeTab === "styles" ? (
        <StylesDrawerPane
          video={props.video}
          chosenStyle={props.chosenStyle}
          onPickStyle={props.onPickStyle}
          onOpenStyles={props.onOpenStyles}
        />
      ) : (
        <div className="flex-1 overflow-y-auto p-3">
          <MarksRail
            marks={props.marks}
            onSelect={props.onSelectMark}
            onRemove={props.onRemoveMark}
            onClear={props.onClearMarks}
          />
        </div>
      )}
    </aside>
  );
}

function LibraryDrawerPane(props: {
  readonly video: ThreadVideo | null;
  readonly project: VideoProject | null;
  readonly timeline: CompositionTimeline | null;
  readonly composerTarget: ComposerThreadTarget;
}) {
  if (props.video === null) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex shrink-0 items-center justify-between px-3.5 pt-3 pb-2">
          <h2 className="font-semibold text-foreground text-sm">
            <T>Library</T>
          </h2>
        </div>
        <div className="px-3 pb-3">
          <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border/80 px-4 py-8 text-center">
            <ClapperboardIcon className="size-5 text-muted-foreground" />
            <p className="text-muted-foreground text-xs">
              <T>Send a message or attach footage to start your media library.</T>
            </p>
          </div>
        </div>
      </div>
    );
  }
  return (
    <LibraryDrawerContent
      video={props.video}
      project={props.project}
      timeline={props.timeline}
      composerTarget={props.composerTarget}
    />
  );
}

function LibraryDrawerContent(props: {
  readonly video: ThreadVideo;
  readonly project: VideoProject | null;
  readonly timeline: CompositionTimeline | null;
  readonly composerTarget: ComposerThreadTarget;
}) {
  const gt = useGT();
  const m = useMessages();
  const [search, setSearch] = useState("");
  const [folderFilter, setFolderFilter] = useState<FolderFilter>("all");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const { environmentId, input } = props.video.target;
  const { cwd } = input;
  const mediaImport = useMediaImport(environmentId, cwd);
  const mediaActions = useMediaActions(environmentId, cwd);

  const media = props.project?.media ?? [];
  const usedKeys = new Set<string>([
    ...(props.timeline?.segments.map((s) => s.mediaKey) ?? []),
    ...(props.timeline?.cutaways.map((c) => c.mediaKey) ?? []),
  ]);

  const query = search.trim().toLowerCase();
  const filtered = media.filter((file) => {
    if (folderFilter !== "all" && file.folder !== folderFilter) return false;
    if (query.length > 0 && !mediaFileName(file).toLowerCase().includes(query)) return false;
    return true;
  });

  const openFile = media.find(({ mediaKey }) => mediaKey === openKey) ?? null;

  const drop = makeWorkspaceFileDropHandlers({
    setDragActive: (active) => setDragActive(active && mediaImport.canImport),
    addFiles: (files) => {
      if (!mediaImport.canImport) return;
      const targetFolder: VideoMediaFolder = folderFilter === "all" ? "main" : folderFilter;
      void mediaImport.addFiles(targetFolder, files);
    },
    addFolders: () => {},
  });

  const openTileContextMenu = (
    file: VideoMediaFile,
    position: { readonly x: number; readonly y: number },
  ) => {
    const api = readLocalApi();
    if (!api) return;
    const moveTargets = VIDEO_MEDIA_FOLDERS.filter((folder) => folder !== file.folder);
    const items: ContextMenuItem[] = [
      {
        id: "move",
        label: gt`Move to`,
        disabled: !mediaActions.canEdit,
        children: moveTargets.map((folder) => ({
          id: `move:${folder}`,
          label: m(MEDIA_FOLDER_LABELS[folder]),
        })),
      },
      { id: "mention", label: gt`Add to message`, separatorBefore: true },
      {
        id: "remove",
        label: gt`Remove`,
        destructive: true,
        separatorBefore: true,
        disabled: !mediaActions.canEdit,
      },
    ];
    void settlePromise(async () => {
      const clicked = await api.contextMenu.show(items, position, "mouse");
      if (clicked === "mention") {
        const mention = composerMentionFromTreePath(file.mediaKey);
        if (mention) {
          const store = useComposerDraftStore.getState();
          const current = store.getComposerDraft(props.composerTarget)?.prompt ?? "";
          const sep = current.length > 0 && !/\s$/u.test(current) ? " " : "";
          store.setPrompt(props.composerTarget, `${current}${sep}${mention} `);
        }
      } else if (clicked === "remove") {
        void mediaActions.move(file.mediaKey, null, undefined, { linked: file.linked });
      } else if (clicked?.startsWith("move:")) {
        const folder = clicked.slice(5) as VideoMediaFolder;
        void mediaActions.move(file.mediaKey, folder);
      }
    });
  };

  return (
    <div
      className={cn(
        "flex min-h-0 flex-1 flex-col",
        dragActive && "bg-accent/50 ring-2 ring-ring ring-inset",
      )}
      onDragEnter={drop.onDragEnter}
      onDragOver={drop.onDragOver}
      onDragLeave={drop.onDragLeave}
      onDrop={(event) => {
        setDragActive(false);
        if (!event.defaultPrevented) drop.onDrop(event);
      }}
    >
      <div className="flex shrink-0 items-center justify-between px-3.5 pt-3 pb-2">
        <h2 className="font-semibold text-foreground text-sm">
          <T>Library</T>
        </h2>
        <span className="text-muted-foreground text-xs tabular-nums">{media.length}</span>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 px-3 pb-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <SearchIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          <Input
            size="sm"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={gt`Search project media...`}
          />
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={!mediaImport.canImport}
          onClick={() => mediaImport.pick(folderFilter === "all" ? "main" : folderFilter)}
        >
          <PlusIcon />
          {mediaImport.uploading ? (
            `${Math.round(mediaImport.uploading.progress * 100)}%`
          ) : (
            <T>Add</T>
          )}
        </Button>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1 px-3 pb-2.5">
        {(["all", ...VIDEO_MEDIA_FOLDERS] as const).map((folder) => {
          const active = folderFilter === folder;
          return (
            <button
              key={folder}
              type="button"
              onClick={() => setFolderFilter(folder)}
              className={cn(
                "shrink-0 rounded-md px-2 py-0.5 text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                active
                  ? "bg-accent font-medium text-foreground"
                  : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
              )}
            >
              {folder === "all" ? <T>All</T> : m(MEDIA_FOLDER_LABELS[folder])}
            </button>
          );
        })}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border/80 px-4 py-8 text-center">
            <ClapperboardIcon className="size-5 text-muted-foreground" />
            <p className="text-muted-foreground text-xs">
              {media.length === 0 ? (
                <T>Drop clips here or click Add to import project media.</T>
              ) : (
                <T>No matching clips.</T>
              )}
            </p>
          </div>
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-2.5">
            {filtered.map((file) =>
              environmentId && cwd ? (
                <EditorMediaCard
                  key={file.mediaKey}
                  environmentId={environmentId}
                  cwd={cwd}
                  file={file}
                  added={usedKeys.has(file.mediaKey)}
                  onOpen={() => setOpenKey(file.mediaKey)}
                  onContextMenu={(_, pos) => openTileContextMenu(file, pos)}
                />
              ) : null,
            )}
          </ul>
        )}
      </div>

      {openFile ? (
        <MediaDialog
          environmentId={environmentId}
          cwd={cwd}
          file={openFile}
          onAddToMessage={() => {
            const mention = composerMentionFromTreePath(openFile.mediaKey);
            if (!mention) return;
            const store = useComposerDraftStore.getState();
            const current = store.getComposerDraft(props.composerTarget)?.prompt ?? "";
            const sep = current.length > 0 && !/\s$/u.test(current) ? " " : "";
            store.setPrompt(props.composerTarget, `${current}${sep}${mention} `);
          }}
          onClose={() => setOpenKey(null)}
        />
      ) : null}
    </div>
  );
}

function EditorMediaCard(props: {
  readonly environmentId: ThreadVideo["target"]["environmentId"];
  readonly cwd: string;
  readonly file: VideoMediaFile;
  readonly added: boolean;
  readonly onOpen: () => void;
  readonly onContextMenu: (
    event: MouseEvent,
    position: { readonly x: number; readonly y: number },
  ) => void;
}) {
  const { environmentId, cwd, file, added } = props;
  const gt = useGT();
  const preview = useMediaPreview(environmentId, cwd, file);
  const name = mediaFileName(file);

  return (
    <li className="group/card relative min-w-0">
      <div
        role="button"
        tabIndex={0}
        onClick={props.onOpen}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            props.onOpen();
          }
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          event.stopPropagation();
          props.onContextMenu(event, { x: event.clientX, y: event.clientY });
        }}
        draggable
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = "copyMove";
          event.dataTransfer.setData(MEDIA_DRAG_TYPE, file.mediaKey);
          event.dataTransfer.setData(
            COMPOSER_MENTION_DRAG_TYPE,
            composerMentionFromTreePath(file.mediaKey) ?? "",
          );
          event.dataTransfer.setData("text/plain", file.mediaKey);
        }}
        className="block w-full cursor-pointer select-none rounded-lg text-start outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <span className="relative block aspect-[4/5] overflow-hidden rounded-lg border border-border/50 bg-black/85">
          {preview?.filmstrip ? (
            <span
              className="absolute inset-x-0 top-1/2 block aspect-[9/16] -translate-y-1/2 bg-no-repeat"
              style={{
                backgroundImage: `url("${preview.filmstrip.url}")`,
                ...posterBackground(preview.filmstrip),
              }}
            />
          ) : preview?.kind === "image" ? (
            <img src={preview.url} alt="" className="size-full object-cover" draggable={false} />
          ) : preview?.kind === "audio" ? (
            <span className="flex size-full items-center justify-center text-muted-foreground">
              <MusicIcon className="size-5" />
            </span>
          ) : null}

          {file.status !== "ready" ? (
            <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-white">
              {file.status === "failed" ? (
                <TriangleAlertIcon className="size-4 text-warning" />
              ) : (
                <Spinner size="md" />
              )}
            </span>
          ) : null}

          {file.probe && file.probe.durationMs > 0 ? (
            <span className="absolute start-1.5 bottom-1.5 rounded bg-black/75 px-1.5 py-0.5 font-mono text-3xs text-white tabular-nums backdrop-blur-xs">
              {formatVideoTime(file.probe.durationMs)}
            </span>
          ) : null}

          {added ? (
            <span className="absolute end-1.5 bottom-1.5 rounded bg-black/75 px-1.5 py-0.5 text-3xs font-medium text-white/95 backdrop-blur-xs">
              <T>Added</T>
            </span>
          ) : null}
        </span>
        <span
          className="mt-1.5 block truncate text-xs text-muted-foreground group-hover/card:text-foreground"
          dir="ltr"
        >
          {name}
        </span>
      </div>

      <button
        type="button"
        aria-label={gt`More actions for ${{ name }}`}
        onClick={(event) => {
          event.stopPropagation();
          const rect = event.currentTarget.getBoundingClientRect();
          props.onContextMenu(event, { x: rect.left, y: rect.bottom });
        }}
        className="absolute top-1.5 end-1.5 flex size-6 items-center justify-center rounded-md bg-black/60 text-white opacity-0 transition-opacity hover:bg-black/80 focus-visible:opacity-100 group-hover/card:opacity-100"
      >
        <MoreHorizontalIcon className="size-3.5" />
      </button>
    </li>
  );
}

function CaptionsDrawerPane(props: {
  readonly timeline: CompositionTimeline | null;
  readonly player: VideoPlayer;
  readonly onSeekMs: (ms: number) => void;
}) {
  const fps = props.timeline?.fps ?? 30;
  const nowMs = useVideoFrame(props.player.frames, (frame) => Math.round((frame * 1_000) / fps));
  const phrases = props.timeline ? groupCaptionWords(props.timeline.words) : [];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between px-3.5 pt-3 pb-2">
        <h2 className="font-semibold text-foreground text-sm">
          <T>Captions</T>
        </h2>
        <span className="text-muted-foreground text-xs tabular-nums">{phrases.length}</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-3">
        {phrases.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border/80 p-3 text-muted-foreground text-xs">
            <T>Spoken words from your current cut will appear here.</T>
          </p>
        ) : (
          <ol className="flex flex-col gap-1">
            {phrases.map((phrase) => {
              const active = nowMs >= phrase.startMs && nowMs <= phrase.endMs;
              return (
                <li key={`${phrase.startMs}-${phrase.endMs}`}>
                  <button
                    type="button"
                    onClick={() => props.onSeekMs(phrase.startMs)}
                    className={cn(
                      "flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-start text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                      active
                        ? "bg-accent text-foreground"
                        : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
                    )}
                  >
                    <span className="shrink-0 font-mono text-3xs text-muted-foreground tabular-nums pt-0.5">
                      {formatVideoTime(phrase.startMs)}
                    </span>
                    <span className="leading-snug" dir="auto">
                      {phrase.text}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}

function ScenesDrawerPane(props: {
  readonly timeline: CompositionTimeline | null;
  readonly onSeekMs: (ms: number) => void;
}) {
  const gt = useGT();
  const items = props.timeline
    ? [
        ...props.timeline.slots.map((slot) => ({
          id: `slot:${slot.id}`,
          startMs: slot.startMs,
          endMs: slot.endMs,
          kind: slot.content.kind,
          label:
            slot.content.kind === "title"
              ? slot.content.text
              : slot.content.kind === "stat_card"
                ? `${slot.content.value}: ${slot.content.label}`
                : slot.content.kind === "points"
                  ? (slot.content.heading ?? slot.content.items.map((i) => i.text).join(" · "))
                  : slot.content.name,
        })),
        ...props.timeline.cutaways.map((cutaway) => ({
          id: `cut:${cutaway.id}`,
          startMs: cutaway.startMs,
          endMs: cutaway.endMs,
          kind: "cutaway" as const,
          label: cutaway.mediaKey.split("/").at(-1) ?? cutaway.mediaKey,
        })),
      ].toSorted((a, b) => a.startMs - b.startMs)
    : [];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between px-3.5 pt-3 pb-2">
        <h2 className="font-semibold text-foreground text-sm">
          <T>Scenes & overlays</T>
        </h2>
        <span className="text-muted-foreground text-xs tabular-nums">{items.length}</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-3">
        {items.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border/80 p-3 text-muted-foreground text-xs">
            <T>Titles, stat cards, cutaways and motion scenes in the current cut appear here.</T>
          </p>
        ) : (
          <ol className="flex flex-col gap-1.5">
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => props.onSeekMs(item.startMs)}
                  className="flex w-full flex-col gap-1 rounded-lg border border-border/50 bg-background/40 px-2.5 py-2 text-start transition-colors hover:bg-accent/60 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="secondary">
                      {item.kind === "cutaway"
                        ? gt`Cutaway`
                        : item.kind === "title"
                          ? gt`Title`
                          : item.kind === "stat_card"
                            ? gt`Stat`
                            : item.kind === "points"
                              ? gt`Points`
                              : gt`Scene`}
                    </Badge>
                    <span className="font-mono text-3xs text-muted-foreground tabular-nums">
                      {formatVideoTime(item.startMs)} – {formatVideoTime(item.endMs)}
                    </span>
                  </div>
                  <span className="truncate text-foreground text-xs" dir="auto">
                    {item.label}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

function StylesDrawerPane(props: {
  readonly video: ThreadVideo | null;
  readonly chosenStyle: string | null;
  readonly onPickStyle: (style: string | null) => void;
  readonly onOpenStyles: () => void;
}) {
  const environmentId = props.video?.target.environmentId ?? null;
  const stylesQuery = useEnvironmentQuery(
    environmentId ? videoEnvironment.styles({ environmentId, input: {} }) : null,
  );
  const connection = usePreparedConnection(environmentId);
  const styles = stylesQuery.data?.styles ?? [];
  const learning = (stylesQuery.data?.learning ?? []).filter((job) => job.status === "learning");
  const httpBaseUrl = connection._tag === "Some" ? connection.value.httpBaseUrl : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between px-3.5 pt-3 pb-2">
        <h2 className="font-semibold text-foreground text-sm">
          <T>Styles</T>
        </h2>
        <Button size="compact" variant="outline" onClick={props.onOpenStyles}>
          <SwatchBookIcon />
          <T>Browse</T>
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {styles.length === 0 && learning.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border/80 px-4 py-8 text-center">
            <SwatchBookIcon className="size-5 text-muted-foreground" />
            <p className="text-muted-foreground text-xs">
              <T>Choose a visual look for your video.</T>
            </p>
            <Button size="sm" variant="outline" onClick={props.onOpenStyles}>
              <T>Browse styles</T>
            </Button>
          </div>
        ) : (
          <ul className="grid grid-cols-2 gap-2">
            {environmentId
              ? learning.map((job) => (
                  <li key={job.id}>
                    <div className="block w-full text-start">
                      <span
                        role="status"
                        className="relative block aspect-[3/4] overflow-hidden rounded-lg border border-border/60 bg-black"
                      >
                        <VideoDitherOverlay revealing={false}>
                          <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 font-medium text-white text-2xs backdrop-blur-sm">
                            <span className="truncate">
                              <T>Creating…</T>
                            </span>
                            <VideoElapsedClock
                              startedAt={job.startedAt}
                              environmentId={environmentId}
                              className="shrink-0 text-white/75"
                            />
                          </span>
                        </VideoDitherOverlay>
                      </span>
                      <span
                        dir="auto"
                        className="mt-1 block animate-pulse truncate text-muted-foreground text-xs"
                      >
                        {job.label}
                      </span>
                    </div>
                  </li>
                ))
              : null}
            {styles.slice(0, 12).map((style) => {
              const posterUrl =
                style.posterUrl && httpBaseUrl
                  ? resolveAssetUrl(httpBaseUrl, style.posterUrl)
                  : null;
              const selected = props.chosenStyle === style.id;
              return (
                <li key={style.id}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={() => props.onPickStyle(selected ? null : style.id)}
                    className="group/style block w-full text-start outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset rounded-lg"
                  >
                    <span
                      className={cn(
                        "relative block aspect-[3/4] overflow-hidden rounded-lg border bg-black/80",
                        selected ? "border-info ring-2 ring-info ring-inset" : "border-border/60",
                      )}
                    >
                      {posterUrl ? (
                        <img
                          src={posterUrl}
                          alt=""
                          className="size-full object-cover transition-transform group-hover/style:scale-105"
                          draggable={false}
                        />
                      ) : null}
                      {selected ? (
                        <span className="absolute top-1.5 end-1.5 flex size-5 items-center justify-center rounded-full bg-info text-white shadow-xs">
                          <CheckIcon className="size-3" />
                        </span>
                      ) : null}
                    </span>
                    <span
                      className={cn(
                        "mt-1 block truncate text-xs",
                        selected
                          ? "font-medium text-foreground"
                          : "text-muted-foreground group-hover/style:text-foreground",
                      )}
                    >
                      {style.name}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
