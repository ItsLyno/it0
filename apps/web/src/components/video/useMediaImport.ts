import { useAtomValue } from "@effect/atom-react";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { resolveAssetUrl } from "@t3tools/client-runtime/state/assets";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { PRIMARY_LOCAL_ENVIRONMENT_ID } from "@t3tools/contracts/ipc";
import type { VideoMediaFolder } from "@t3tools/contracts/video";
import { useGT, useMessages } from "gt-react";
import { useState } from "react";

import { uploadBytes } from "../../lib/attachmentUploadQueue";
import { isLocalEnvironmentDisabled } from "../../localEnvironment";
import { primaryEnvironmentIdAtom, readHostEnvironmentId } from "../../state/primaryEnvironment";
import { readPreparedConnection, usePreparedConnection } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { videoEnvironment } from "../../state/video";
import { folderDropTarget, resolveLocalFilePath } from "../chat/folderDrop";
import { stackedThreadToast, toastManager } from "../ui/toast";

const FOOTAGE_TYPES = "video/*,audio/*,image/png,image/jpeg,image/webp";

export function useMediaImport(environmentId: EnvironmentId, cwd: string) {
  const gt = useGT();
  const m = useMessages();
  const connection = usePreparedConnection(environmentId);
  const primaryEnvironmentId = useAtomValue(primaryEnvironmentIdAtom);
  const importMedia = useAtomCommand(videoEnvironment.importMedia, { reportFailure: false });
  const allowed = useAtomValue(videoEnvironment.importMedia.permissionAtom(environmentId));
  const [uploading, setUploading] = useState<{
    folder: VideoMediaFolder;
    progress: number;
  } | null>(null);
  const canImport = allowed && uploading === null;

  const report = (name: string, error: unknown) =>
    toastManager.add(
      stackedThreadToast({
        type: "error",
        title: gt`Could not import ${name}`,
        description: thrownErrorMessage(error, m) ?? "",
      }),
    );

  const localSourcePath = (file: File): string | null => {
    const target = folderDropTarget({
      trustSavedLoopback: false,
      localEnvironmentDisabled: isLocalEnvironmentDisabled(),
      environmentId,
      primaryEnvironmentId,
      hostEnvironmentId: readHostEnvironmentId(),
      connection: readPreparedConnection(environmentId),
      isDesktopRenderer: window.desktopBridge !== undefined,
      primaryRunsInWsl:
        window.desktopBridge
          ?.getLocalEnvironmentBootstraps()
          .some(
            (bootstrap) =>
              bootstrap.id === PRIMARY_LOCAL_ENVIRONMENT_ID &&
              typeof bootstrap.runningDistro === "string",
          ) === true,
    });
    return target === "local"
      ? resolveLocalFilePath(file, window.desktopBridge?.getPathForFile)
      : null;
  };

  const addFile = async (folder: VideoMediaFolder, file: File): Promise<string | null> => {
    if (connection._tag === "None") return null;
    const sourcePath = localSourcePath(file);
    const result = await importMedia({
      environmentId,
      input: {
        cwd,
        folder,
        name: file.name,
        sizeBytes: file.size,
        ...(sourcePath !== null ? { sourcePath } : {}),
      },
    });
    if (result._tag === "Failure") {
      if (!isAtomCommandInterrupted(result)) report(file.name, squashAtomCommandFailure(result));
      return null;
    }
    if (result.value.uploadUrl === null) {
      return result.value.fileName ?? file.name;
    }
    const url = resolveAssetUrl(connection.value.httpBaseUrl, result.value.uploadUrl);
    if (url === null) return null;
    return uploadBytes({
      url,
      file,
      mimeType: file.type || "application/octet-stream",
      signal: new AbortController().signal,
      onProgress: (progress) => setUploading({ folder, progress }),
      onTransportFailure: () => {},
    }).then(
      () => file.name,
      (error: unknown) => {
        report(file.name, error);
        return null;
      },
    );
  };
  const addFiles = async (folder: VideoMediaFolder, files: ReadonlyArray<File>) => {
    const added: Array<string> = [];
    if (!canImport) return added;
    for (const file of files) {
      setUploading({ folder, progress: 0 });
      const importedName = await addFile(folder, file);
      if (importedName !== null) added.push(importedName);
    }
    setUploading(null);
    return added;
  };
  return {
    uploading,
    canImport,
    addFiles,
    pick: (folder: VideoMediaFolder) => pickFootage((files) => void addFiles(folder, files)),
  };
}

export function pickFootage(onPick: (files: File[]) => void, accept = FOOTAGE_TYPES) {
  const input = document.createElement("input");
  input.type = "file";
  input.multiple = true;
  input.accept = accept;
  input.addEventListener("change", () => onPick([...(input.files ?? [])]));
  input.click();
}
