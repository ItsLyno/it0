import { useAtomValue } from "@effect/atom-react";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { mediaFileName } from "@t3tools/client-runtime/video-stage";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import {
  VIDEO_MEDIA_FOLDERS,
  type VideoMediaFile,
  type VideoMediaFolder,
} from "@t3tools/contracts/video";
import {
  CheckIcon,
  FolderInputIcon,
  MessageSquarePlusIcon,
  PencilIcon,
  RotateCwIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { T, useGT, useMessages } from "gt-react";
import { useState } from "react";

import { useAtomCommand } from "../../state/use-atom-command";
import { videoEnvironment } from "../../state/video";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Spinner } from "../ui/spinner";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { useMediaPreview } from "./MediaTile";
import { MEDIA_FOLDER_LABELS } from "./mediaFolderLabels";

export function splitMediaFileName(name: string): { readonly stem: string; readonly ext: string } {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return { stem: name, ext: "" };
  return { stem: name.slice(0, dot), ext: name.slice(dot) };
}

export function normalizeRenamedMediaName(currentName: string, draft: string): string | null {
  const trimmed = draft.trim();
  if (trimmed === "" || trimmed.startsWith(".") || /[/\\]/u.test(trimmed)) return null;
  const { ext } = splitMediaFileName(currentName);
  const nextName = ext !== "" && !trimmed.includes(".") ? `${trimmed}${ext}` : trimmed;
  return nextName === currentName ? null : nextName;
}

export function useMediaActions(environmentId: EnvironmentId, cwd: string) {
  const gt = useGT();
  const m = useMessages();
  const moveMedia = useAtomCommand(videoEnvironment.moveMedia, { reportFailure: false });
  const prepareMedia = useAtomCommand(videoEnvironment.prepareMedia, { reportFailure: false });
  const canEdit = useAtomValue(videoEnvironment.moveMedia.permissionAtom(environmentId));
  const move = async (
    mediaKey: string,
    folder: VideoMediaFolder | null,
    name?: string,
    options?: { readonly linked?: boolean | undefined },
  ) => {
    const result = await moveMedia({
      environmentId,
      input: name === undefined ? { cwd, mediaKey, folder } : { cwd, mediaKey, folder, name },
    });
    if (result._tag === "Success") {
      if (folder === null) {
        toastManager.add(
          stackedThreadToast({
            type: "success",
            title: gt`Removed from the project`,
            description: options?.linked
              ? gt`The original file stays where it is.`
              : gt`The file is kept in ${{ folder: ".studio/trash" }}.`,
          }),
        );
      }
      return true;
    }
    if (isAtomCommandInterrupted(result)) return false;
    toastManager.add(
      stackedThreadToast({
        type: "error",
        title: name === undefined ? gt`Could not move the file` : gt`Could not rename the file`,
        description: thrownErrorMessage(squashAtomCommandFailure(result), m) ?? "",
      }),
    );
    return false;
  };
  const rename = async (file: VideoMediaFile, draftName: string) => {
    const currentName = mediaFileName(file);
    const nextName = normalizeRenamedMediaName(currentName, draftName);
    if (nextName === null) return null;
    const ok = await move(file.mediaKey, file.folder, nextName);
    return ok ? `media/${file.folder}/${nextName}` : null;
  };
  return {
    canEdit,
    move,
    rename,
    prepare: (mediaKey: string) => prepareMedia({ environmentId, input: { cwd, mediaKey } }),
  };
}

export function MediaDialog(props: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly file: VideoMediaFile;
  readonly onClose: () => void;
  readonly onRenamed?: (nextMediaKey: string) => void;
  readonly onAddToMessage: () => void;
}) {
  const { environmentId, cwd, file, onClose, onRenamed } = props;
  const m = useMessages();
  const gt = useGT();
  const preview = useMediaPreview(environmentId, cwd, file);
  const { canEdit, move, rename, prepare } = useMediaActions(environmentId, cwd);
  const name = mediaFileName(file);
  const { stem, ext } = splitMediaFileName(name);
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState(stem);
  const moveAndClose = (folder: VideoMediaFolder | null) => {
    onClose();
    void move(file.mediaKey, folder, undefined, { linked: file.linked });
  };
  const startRename = () => {
    setDraftName(stem);
    setRenaming(true);
  };
  const commitRename = async () => {
    setRenaming(false);
    const nextKey = await rename(file, draftName);
    if (nextKey !== null) onRenamed?.(nextKey);
  };
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogPopup className="max-w-3xl">
        <DialogHeader>
          {renaming ? (
            <form
              className="flex items-center gap-1.5 pe-8"
              onSubmit={(event) => {
                event.preventDefault();
                void commitRename();
              }}
            >
              <Input
                size="sm"
                autoFocus
                value={draftName}
                aria-label={gt`File name`}
                onFocus={(event) => event.currentTarget.select()}
                onChange={(event) => setDraftName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.stopPropagation();
                    setRenaming(false);
                  }
                }}
              />
              {ext ? <span className="shrink-0 text-muted-foreground text-xs">{ext}</span> : null}
              <Button size="icon-xs" variant="ghost" type="submit" aria-label={gt`Save name`}>
                <CheckIcon />
              </Button>
              <Button
                size="icon-xs"
                variant="ghost-muted"
                type="button"
                aria-label={gt`Cancel rename`}
                onClick={() => setRenaming(false)}
              >
                <XIcon />
              </Button>
            </form>
          ) : (
            <div className="flex items-center gap-1.5 pe-8">
              <DialogTitle dir="auto">{name}</DialogTitle>
              <Button
                size="icon-xs"
                variant="ghost-muted"
                disabled={!canEdit}
                aria-label={gt`Rename ${{ name }}`}
                onClick={startRename}
              >
                <PencilIcon />
              </Button>
            </div>
          )}
          <DialogDescription>{m(MEDIA_FOLDER_LABELS[file.folder])}</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="flex h-[min(60vh,32rem)] items-center justify-center overflow-hidden rounded-lg bg-black text-white">
            {preview === null ? (
              file.status === "failed" ? null : (
                <Spinner size="lg" />
              )
            ) : preview.kind === "video" ? (
              <video
                src={preview.url}
                controls
                autoPlay
                playsInline
                aria-label={name}
                className="size-full object-contain"
              />
            ) : preview.kind === "audio" ? (
              <audio src={preview.url} controls aria-label={name} />
            ) : (
              <img src={preview.url} alt={name} className="size-full object-contain" />
            )}
          </div>
          {file.status === "failed" ? (
            <div className="mt-3 flex items-center gap-3 text-sm">
              <p role="alert" className="min-w-0 flex-1 text-muted-foreground">
                {file.problem}
              </p>
              <Button
                size="sm"
                variant="outline"
                disabled={!canEdit}
                onClick={() => void prepare(file.mediaKey)}
              >
                <RotateCwIcon />
                <T>Try again</T>
              </Button>
            </div>
          ) : null}
        </DialogPanel>
        <DialogFooter>
          <Button
            variant="ghost-muted"
            disabled={!canEdit}
            onClick={() => moveAndClose(null)}
            aria-label={gt`Remove ${{ name }} from the project`}
          >
            <Trash2Icon />
            <T>Remove</T>
          </Button>
          <Menu>
            <MenuTrigger render={<Button variant="outline" disabled={!canEdit} />}>
              <FolderInputIcon />
              <T>Move to</T>
            </MenuTrigger>
            <MenuPopup align="end">
              {VIDEO_MEDIA_FOLDERS.filter((folder) => folder !== file.folder).map((folder) => (
                <MenuItem key={folder} onClick={() => moveAndClose(folder)}>
                  {m(MEDIA_FOLDER_LABELS[folder])}
                </MenuItem>
              ))}
            </MenuPopup>
          </Menu>
          <Button
            onClick={() => {
              props.onAddToMessage();
              onClose();
            }}
          >
            <MessageSquarePlusIcon />
            <T>Add to message</T>
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
