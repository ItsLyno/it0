import { settlePromise } from "@t3tools/client-runtime/state/runtime";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ContextMenuItem } from "@t3tools/contracts/ipc";
import {
  VIDEO_MEDIA_FOLDERS,
  VideoMediaFolder,
  type VideoMediaFile,
} from "@t3tools/contracts/video";
import * as Schema from "effect/Schema";
import { ChevronRightIcon, FolderIcon, PlusIcon, TriangleAlertIcon } from "lucide-react";
import { T, useGT, useMessages } from "gt-react";
import { useState, type DragEvent, type ReactNode } from "react";

import { type ComposerThreadTarget, useComposerDraftStore } from "../../composerDraftStore";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { readLocalApi } from "../../localApi";
import { cn } from "../../lib/utils";
import { useSidebarPendingFileDropStore } from "../../sidebarPendingFileDropStore";
import { useEnvironmentQuery } from "../../state/query";
import { videoEnvironment } from "../../state/video";
import { composerMentionFromTreePath } from "../chat/composerMentionDrag";
import { makeWorkspaceFileDropHandlers } from "../chat/workspaceFileDrop";
import { Button } from "../ui/button";
import { CollapsibleSectionHeader } from "../ui/collapsible-section-header";
import { MediaDialog, useMediaActions } from "./MediaDialog";
import { MEDIA_DRAG_TYPE, MediaTile } from "./MediaTile";
import { MEDIA_FOLDER_HINTS, MEDIA_FOLDER_LABELS } from "./mediaFolderLabels";
import { pickFootage, useMediaImport } from "./useMediaImport";
import { type ThreadVideo, useThreadVideo } from "./useThreadVideo";

const MEDIA_EXPANDED_KEY = "t3code:sidebar:media-expanded";
const OPEN_MEDIA_FOLDER_KEY = "t3code:sidebar:media-open-folder";
const OpenMediaFolder = Schema.NullOr(VideoMediaFolder);

export function SidebarMediaFolders(props: {
  readonly threadRef: ScopedThreadRef | null;
  readonly composerTarget: ComposerThreadTarget | null;
}) {
  const video = useThreadVideo(props.threadRef);
  if (props.composerTarget === null) return null;
  if (video === null) return <UnsentMedia composerTarget={props.composerTarget} />;
  const { environmentId, input } = video.target;
  return (
    <MediaLibrary
      key={`${environmentId}:${input.cwd}`}
      video={video}
      composerTarget={props.composerTarget}
    />
  );
}

function UnsentMedia(props: { readonly composerTarget: ComposerThreadTarget }) {
  const attach = (files: File[]) => {
    if (files.length === 0) return;
    useSidebarPendingFileDropStore
      .getState()
      .queuePendingFileDrop({ target: props.composerTarget, files });
  };
  return (
    <MediaSection canDrop onDrop={attach}>
      <CollapsibleSectionHeader>
        <T>Media</T>
      </CollapsibleSectionHeader>
      <button
        type="button"
        onClick={() => pickFootage(attach)}
        className="mt-1 flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-dashed text-muted-foreground text-xs outline-none hover:bg-accent/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <PlusIcon aria-hidden className="size-3.5" />
        <T>Drop clips here</T>
      </button>
    </MediaSection>
  );
}

function MediaSection(props: {
  readonly canDrop: boolean;
  readonly onDrop: (files: File[]) => void;
  readonly children: ReactNode;
}) {
  const { canDrop } = props;
  const [dragActive, setDragActive] = useState(false);
  const drop = makeWorkspaceFileDropHandlers({
    setDragActive: (active) => setDragActive(active && canDrop),
    addFiles: (files) => {
      if (canDrop) props.onDrop(files);
    },
    addFolders: () => {},
  });
  return (
    <section
      onDragEnter={drop.onDragEnter}
      onDragOver={(event) => {
        if (event.defaultPrevented) setDragActive(false);
        else drop.onDragOver(event);
      }}
      onDragLeave={drop.onDragLeave}
      onDrop={(event) => {
        setDragActive(false);
        if (!event.defaultPrevented) drop.onDrop(event);
      }}
      className={cn(
        "flex max-h-[40vh] shrink-0 flex-col border-t px-2 pt-1 pb-2",
        dragActive && "bg-accent ring-1 ring-ring ring-inset",
      )}
    >
      {props.children}
    </section>
  );
}

function MediaLibrary(props: {
  readonly video: ThreadVideo;
  readonly composerTarget: ComposerThreadTarget;
}) {
  const { target } = props.video;
  const { environmentId, input } = target;
  const { data, error } = useEnvironmentQuery(videoEnvironment.project(target));
  const gt = useGT();
  const m = useMessages();
  const [expanded, setExpanded] = useLocalStorage(MEDIA_EXPANDED_KEY, true, Schema.Boolean);
  const [openFolder, setOpenFolder] = useLocalStorage(OPEN_MEDIA_FOLDER_KEY, null, OpenMediaFolder);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const [draggingFile, setDraggingFile] = useState<VideoMediaFile | null>(null);
  const [dragOverFolder, setDragOverFolder] = useState<VideoMediaFolder | null>(null);
  const { uploading, canImport, addFiles, pick } = useMediaImport(environmentId, input.cwd);
  const { canEdit, move, rename } = useMediaActions(environmentId, input.cwd);
  const media = data?.media ?? [];
  const openFile = media.find(({ mediaKey }) => mediaKey === openKey);

  const openTileContextMenu = (
    file: VideoMediaFile,
    position: { readonly x: number; readonly y: number },
  ) => {
    const api = readLocalApi();
    if (!api) return;
    const moveTargets = VIDEO_MEDIA_FOLDERS.filter((folder) => folder !== file.folder);
    const items: ContextMenuItem[] = [
      { id: "rename", label: gt`Rename`, disabled: !canEdit },
      {
        id: "move",
        label: gt`Move to`,
        disabled: !canEdit,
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
        disabled: !canEdit,
      },
    ];
    void settlePromise(async () => {
      const clicked = await api.contextMenu.show(items, position, "mouse");
      if (clicked === null) return;
      if (clicked === "rename") {
        setRenamingKey(file.mediaKey);
        return;
      }
      if (clicked === "mention") {
        mentionMedia(props.composerTarget, file);
        return;
      }
      if (clicked === "remove") {
        void move(file.mediaKey, null, undefined, { linked: file.linked });
        return;
      }
      if (clicked.startsWith("move:")) {
        const destination = clicked.slice("move:".length) as VideoMediaFolder;
        void move(file.mediaKey, destination);
      }
    });
  };

  return (
    <MediaSection canDrop={canImport} onDrop={(files) => void addFiles("main", files)}>
      <div className="flex shrink-0 items-center pe-0.5">
        <CollapsibleSectionHeader
          expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          accessory={
            uploading !== null && !expanded ? (
              <UploadProgress value={uploading.progress} />
            ) : media.length > 0 ? (
              <span className="tabular-nums">{media.length}</span>
            ) : undefined
          }
        >
          <T>Media</T>
        </CollapsibleSectionHeader>
        <Button
          size="icon-xs"
          variant="ghost-muted"
          disabled={!canImport}
          aria-label={gt`Add footage`}
          onClick={() => pick("main")}
        >
          <PlusIcon />
        </Button>
      </div>
      {error === null ? null : (
        <p role="alert" className="px-2 py-1 text-destructive text-xs">
          {error}
        </p>
      )}
      {expanded ? (
        <ul className="min-h-0 overflow-y-auto">
          {VIDEO_MEDIA_FOLDERS.map((folder) => {
            const files = media.filter((file) => file.folder === folder);
            const isOpen = openFolder === folder;
            return (
              <MediaFolder
                key={folder}
                folder={folder}
                files={files}
                progress={uploading?.folder === folder ? uploading.progress : null}
                expanded={isOpen}
                canImport={canImport}
                canMove={canEdit}
                draggingFile={draggingFile}
                mediaDragOver={dragOverFolder === folder}
                onMediaDragOver={(over) =>
                  setDragOverFolder((current) =>
                    over ? folder : current === folder ? null : current,
                  )
                }
                onToggle={() => setOpenFolder(isOpen ? null : folder)}
                onPick={() => pick(folder)}
                onAddFiles={(added) => void addFiles(folder, added)}
                onMoveHere={(mediaKey) => {
                  setDraggingFile(null);
                  setDragOverFolder(null);
                  void move(mediaKey, folder);
                }}
              >
                {files.map((file) => (
                  <MediaTile
                    key={file.mediaKey}
                    environmentId={environmentId}
                    cwd={input.cwd}
                    file={file}
                    dragging={draggingFile?.mediaKey === file.mediaKey}
                    renaming={renamingKey === file.mediaKey}
                    onOpen={() => setOpenKey(file.mediaKey)}
                    onContextMenu={(_event, position) => openTileContextMenu(file, position)}
                    onDragStart={(dragged) => setDraggingFile(dragged)}
                    onDragEnd={() => {
                      setDraggingFile(null);
                      setDragOverFolder(null);
                    }}
                    onCommitRename={(draftName) => {
                      setRenamingKey(null);
                      void rename(file, draftName);
                    }}
                    onCancelRename={() => setRenamingKey(null)}
                  />
                ))}
              </MediaFolder>
            );
          })}
        </ul>
      ) : null}
      {openFile ? (
        <MediaDialog
          environmentId={environmentId}
          cwd={input.cwd}
          file={openFile}
          onClose={() => setOpenKey(null)}
          onRenamed={(nextKey) => setOpenKey(nextKey)}
          onAddToMessage={() => mentionMedia(props.composerTarget, openFile)}
        />
      ) : null}
    </MediaSection>
  );
}

function MediaFolder(props: {
  readonly folder: VideoMediaFolder;
  readonly files: ReadonlyArray<VideoMediaFile>;
  readonly progress: number | null;
  readonly expanded: boolean;
  readonly canImport: boolean;
  readonly canMove: boolean;
  readonly draggingFile: VideoMediaFile | null;
  readonly mediaDragOver: boolean;
  readonly onMediaDragOver: (over: boolean) => void;
  readonly onToggle: () => void;
  readonly onPick: () => void;
  readonly onAddFiles: (files: ReadonlyArray<File>) => void;
  readonly onMoveHere: (mediaKey: string) => void;
  readonly children: ReactNode;
}) {
  const {
    folder,
    files,
    progress,
    expanded,
    canImport,
    canMove,
    draggingFile,
    mediaDragOver,
    onMediaDragOver,
  } = props;
  const gt = useGT();
  const m = useMessages();
  const label = m(MEDIA_FOLDER_LABELS[folder]);
  const [fileDragActive, setFileDragActive] = useState(false);
  const fileDrop = makeWorkspaceFileDropHandlers({
    setDragActive: (active) => setFileDragActive(active && canImport),
    addFiles: (dropped) => {
      if (canImport) props.onAddFiles(dropped);
    },
    addFolders: () => {},
  });
  const takesMedia = (event: DragEvent) =>
    canMove &&
    (draggingFile !== null
      ? draggingFile.folder !== folder
      : event.dataTransfer.types.includes(MEDIA_DRAG_TYPE));
  const highlighted = fileDragActive || (mediaDragOver && draggingFile?.folder !== folder);
  return (
    <li
      onDragEnter={(event) => {
        if (!takesMedia(event)) return fileDrop.onDragEnter(event);
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        onMediaDragOver(true);
      }}
      onDragOver={(event) => {
        if (!takesMedia(event)) return fileDrop.onDragOver(event);
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        onMediaDragOver(true);
      }}
      onDragLeave={(event) => {
        if (!takesMedia(event)) return fileDrop.onDragLeave(event);
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          onMediaDragOver(false);
        }
      }}
      onDrop={(event) => {
        if (!takesMedia(event)) return fileDrop.onDrop(event);
        event.preventDefault();
        onMediaDragOver(false);
        const mediaKey =
          event.dataTransfer.getData(MEDIA_DRAG_TYPE) || draggingFile?.mediaKey || "";
        if (mediaKey !== "" && !files.some((file) => file.mediaKey === mediaKey)) {
          props.onMoveHere(mediaKey);
        }
      }}
      className={cn("rounded-md", highlighted && "bg-accent ring-1 ring-ring ring-inset")}
    >
      <div className="group/media-folder relative flex items-center">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={props.onToggle}
          className="flex h-7 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-start text-sm outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <ChevronRightIcon
            aria-hidden
            className={cn("size-3 shrink-0 text-muted-foreground", expanded && "rotate-90")}
          />
          <FolderIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate">{label}</span>
          {files.some((file) => file.status === "failed") ? (
            <TriangleAlertIcon
              role="img"
              aria-label={gt`Some files could not be processed`}
              className="size-3 shrink-0 text-warning"
            />
          ) : null}
          <span
            className={cn(
              "text-muted-foreground text-xs tabular-nums",
              progress === null &&
                "group-focus-within/media-folder:invisible group-hover/media-folder:invisible pointer-coarse:invisible",
            )}
          >
            {progress === null ? files.length || "" : <UploadProgress value={progress} />}
          </span>
        </button>
        {progress === null ? (
          <div className="absolute end-0.5 opacity-0 group-focus-within/media-folder:opacity-100 group-hover/media-folder:opacity-100 pointer-coarse:opacity-100">
            <Button
              size="icon-xs"
              variant="ghost-muted"
              disabled={!canImport}
              aria-label={gt`Add files to ${{ folder: label }}`}
              onClick={props.onPick}
            >
              <PlusIcon />
            </Button>
          </div>
        ) : null}
      </div>
      {!expanded ? null : files.length === 0 ? (
        <p className="ps-7 pe-2 pb-1.5 text-muted-foreground text-xs">
          {m(MEDIA_FOLDER_HINTS[folder])}
        </p>
      ) : (
        <ul className="grid grid-cols-3 gap-x-1.5 gap-y-2 ps-7 pe-2 pt-1 pb-2">{props.children}</ul>
      )}
    </li>
  );
}

function UploadProgress(props: { readonly value: number }) {
  return <span className="tabular-nums">{Math.round(props.value * 100)}%</span>;
}

function mentionMedia(target: ComposerThreadTarget, file: VideoMediaFile) {
  const mention = composerMentionFromTreePath(file.mediaKey);
  if (mention === null) return;
  const store = useComposerDraftStore.getState();
  const prompt = store.getComposerDraft(target)?.prompt ?? "";
  const separator = prompt === "" || /\s$/u.test(prompt) ? "" : " ";
  store.setPrompt(target, `${prompt}${separator}${mention} `);
}
