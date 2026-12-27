import { useAtomValue } from "@effect/atom-react";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { resolveAssetUrl } from "@t3tools/client-runtime/state/assets";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { formatVideoTime } from "@t3tools/client-runtime/video-stage";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import {
  VIDEO_MEDIA_FOLDERS,
  type VideoMediaFile,
  type VideoMediaFolder,
} from "@t3tools/contracts/video";
import { ChevronRightIcon, FolderIcon, UploadIcon } from "lucide-react";
import { T, useGT, useMessages } from "gt-react";
import { useRef, useState, type ChangeEvent } from "react";

import { useComposerDraftStore } from "../../composerDraftStore";
import { uploadBytes } from "../../lib/attachmentUploadQueue";
import { cn } from "../../lib/utils";
import { useProject, useThreadShell } from "../../state/entities";
import { useEnvironmentQuery } from "../../state/query";
import { usePreparedConnection } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { videoEnvironment } from "../../state/video";
import { makeWorkspaceFileDropHandlers } from "../chat/workspaceFileDrop";
import { Button } from "../ui/button";
import { CollapsibleSectionHeader } from "../ui/collapsible-section-header";
import { stackedThreadToast, toastManager } from "../ui/toast";

/** The open thread's footage, listed only while its folder is a video project. */
export function SidebarMediaFolders(props: { readonly threadRef: ScopedThreadRef | null }) {
  const { threadRef } = props;
  const shell = useThreadShell(threadRef);
  const draft = useComposerDraftStore((state) =>
    threadRef === null ? null : state.getDraftThreadByRef(threadRef),
  );
  const thread = shell ?? draft;
  const project = useProject(
    threadRef && thread
      ? { environmentId: threadRef.environmentId, projectId: thread.projectId }
      : null,
  );
  const cwd = thread?.worktreePath ?? project?.workspaceRoot ?? null;
  if (threadRef === null || cwd === null) return null;
  return <MediaFolders key={cwd} environmentId={threadRef.environmentId} cwd={cwd} />;
}

function MediaFolders(props: { readonly environmentId: EnvironmentId; readonly cwd: string }) {
  const { environmentId, cwd } = props;
  const { data } = useEnvironmentQuery(videoEnvironment.project({ environmentId, input: { cwd } }));
  const [expanded, setExpanded] = useState(true);
  const [openFolder, setOpenFolder] = useState<VideoMediaFolder | null>("main");
  const { uploading, addFiles } = useMediaImport(environmentId, cwd);
  const canImport = useAtomValue(videoEnvironment.importMedia.permissionAtom(environmentId));
  if (!data?.isVideoProject) return null;
  return (
    <section className="flex max-h-72 shrink-0 flex-col border-t px-2 pt-1 pb-2">
      <CollapsibleSectionHeader expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <T>Media</T>
      </CollapsibleSectionHeader>
      {expanded ? (
        <ul className="min-h-0 overflow-y-auto">
          {VIDEO_MEDIA_FOLDERS.map((folder) => (
            <MediaFolder
              key={folder}
              folder={folder}
              files={data.media.filter((file) => file.folder === folder)}
              progress={uploading?.folder === folder ? uploading.progress : null}
              expanded={openFolder === folder}
              canImport={canImport && uploading === null}
              onToggle={() => setOpenFolder(openFolder === folder ? null : folder)}
              onAddFiles={(files) => {
                setOpenFolder(folder);
                void addFiles(folder, files);
              }}
            />
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function MediaFolder(props: {
  readonly folder: VideoMediaFolder;
  readonly files: ReadonlyArray<VideoMediaFile>;
  readonly progress: number | null;
  readonly expanded: boolean;
  readonly canImport: boolean;
  readonly onToggle: () => void;
  readonly onAddFiles: (files: ReadonlyArray<File>) => void;
}) {
  const { folder, files, progress, expanded, canImport } = props;
  const gt = useGT();
  const picker = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const dropHandlers = makeWorkspaceFileDropHandlers({
    setDragActive: (active) => setDragActive(active && canImport),
    addFiles: (dropped) => {
      if (canImport) props.onAddFiles(dropped);
    },
    addFolders: () => {},
  });
  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    props.onAddFiles([...(event.target.files ?? [])]);
    event.target.value = "";
  };
  return (
    <li
      {...dropHandlers}
      className={cn("rounded-md", dragActive && "bg-accent ring-1 ring-ring ring-inset")}
    >
      <div className="group relative flex items-center">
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
          <span className="min-w-0 flex-1 truncate" dir="ltr">
            {folder}
          </span>
          <span className="text-muted-foreground text-xs tabular-nums group-focus-within:invisible group-hover:invisible">
            {progress === null ? files.length : `${Math.round(progress * 100)}%`}
          </span>
        </button>
        <div className="absolute end-0.5 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
          <Button
            size="icon-xs"
            variant="ghost-muted"
            disabled={!canImport}
            aria-label={gt`Add files to ${folder}`}
            onClick={() => picker.current?.click()}
          >
            <UploadIcon />
          </Button>
        </div>
        <input
          ref={picker}
          type="file"
          multiple
          hidden
          accept="video/*,audio/*,image/png,image/jpeg,image/webp"
          onChange={onPick}
        />
      </div>
      {expanded ? (
        <ul className="ps-7 pb-1">
          {files.map((file) => (
            <li
              key={file.mediaKey}
              className="flex h-6 items-center gap-2 pe-2 text-muted-foreground text-xs"
            >
              <span className="min-w-0 flex-1 truncate" dir="auto">
                {file.mediaKey.slice(`media/${folder}/`.length)}
              </span>
              {file.probe && file.probe.durationMs > 0 ? (
                <span className="tabular-nums">{formatVideoTime(file.probe.durationMs)}</span>
              ) : null}
            </li>
          ))}
          {files.length === 0 ? (
            <li className="py-0.5 text-muted-foreground text-xs">
              <T>Drop files here</T>
            </li>
          ) : null}
        </ul>
      ) : null}
    </li>
  );
}

function useMediaImport(environmentId: EnvironmentId, cwd: string) {
  const gt = useGT();
  const m = useMessages();
  const connection = usePreparedConnection(environmentId);
  const importMedia = useAtomCommand(videoEnvironment.importMedia, { reportFailure: false });
  const [uploading, setUploading] = useState<{
    folder: VideoMediaFolder;
    progress: number;
  } | null>(null);

  const report = (name: string, error: unknown) =>
    toastManager.add(
      stackedThreadToast({
        type: "error",
        title: gt`Could not import ${name}`,
        description: thrownErrorMessage(error, m) ?? "",
      }),
    );
  const addFile = async (folder: VideoMediaFolder, file: File) => {
    if (connection._tag === "None") return;
    const result = await importMedia({
      environmentId,
      input: { cwd, folder, name: file.name, sizeBytes: file.size },
    });
    if (result._tag === "Failure") {
      if (!isAtomCommandInterrupted(result)) report(file.name, squashAtomCommandFailure(result));
      return;
    }
    const url = resolveAssetUrl(connection.value.httpBaseUrl, result.value.uploadUrl);
    if (url === null) return;
    await uploadBytes({
      url,
      file,
      mimeType: file.type || "application/octet-stream",
      signal: new AbortController().signal,
      onProgress: (progress) => setUploading({ folder, progress }),
      onTransportFailure: () => {},
    }).catch((error: unknown) => report(file.name, error));
  };
  return {
    uploading,
    addFiles: async (folder: VideoMediaFolder, files: ReadonlyArray<File>) => {
      for (const file of files) {
        setUploading({ folder, progress: 0 });
        await addFile(folder, file);
      }
      setUploading(null);
    },
  };
}
