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
import { FolderInputIcon, MessageSquarePlusIcon, RotateCwIcon, Trash2Icon } from "lucide-react";
import { T, useGT, useMessages } from "gt-react";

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
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Spinner } from "../ui/spinner";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { useMediaPreview } from "./MediaTile";
import { MEDIA_FOLDER_LABELS } from "./mediaFolderLabels";

export function useMediaActions(environmentId: EnvironmentId, cwd: string) {
  const gt = useGT();
  const m = useMessages();
  const moveMedia = useAtomCommand(videoEnvironment.moveMedia, { reportFailure: false });
  const prepareMedia = useAtomCommand(videoEnvironment.prepareMedia, { reportFailure: false });
  const canEdit = useAtomValue(videoEnvironment.moveMedia.permissionAtom(environmentId));
  const move = async (mediaKey: string, folder: VideoMediaFolder | null) => {
    const result = await moveMedia({ environmentId, input: { cwd, mediaKey, folder } });
    if (result._tag === "Success") {
      if (folder === null) {
        toastManager.add(
          stackedThreadToast({
            type: "success",
            title: gt`Removed from the project`,
            description: gt`The file is kept in ${{ folder: ".studio/trash" }}.`,
          }),
        );
      }
      return;
    }
    if (isAtomCommandInterrupted(result)) return;
    toastManager.add(
      stackedThreadToast({
        type: "error",
        title: gt`Could not move the file`,
        description: thrownErrorMessage(squashAtomCommandFailure(result), m) ?? "",
      }),
    );
  };
  return {
    canEdit,
    move,
    prepare: (mediaKey: string) => prepareMedia({ environmentId, input: { cwd, mediaKey } }),
  };
}

export function MediaDialog(props: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly file: VideoMediaFile;
  readonly onClose: () => void;
  readonly onAddToMessage: () => void;
}) {
  const { environmentId, cwd, file, onClose } = props;
  const m = useMessages();
  const gt = useGT();
  const preview = useMediaPreview(environmentId, cwd, file);
  const { canEdit, move, prepare } = useMediaActions(environmentId, cwd);
  const name = mediaFileName(file);
  const moveAndClose = (folder: VideoMediaFolder | null) => {
    onClose();
    void move(file.mediaKey, folder);
  };
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogPopup className="max-w-3xl">
        <DialogHeader>
          <DialogTitle dir="auto">{name}</DialogTitle>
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
