import { useAtomValue } from "@effect/atom-react";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { resolveAssetUrl } from "@t3tools/client-runtime/state/assets";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { VideoMediaFolder } from "@t3tools/contracts/video";
import { useGT, useMessages } from "gt-react";
import { useState } from "react";

import { uploadBytes } from "../../lib/attachmentUploadQueue";
import { usePreparedConnection } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { videoEnvironment } from "../../state/video";
import { stackedThreadToast, toastManager } from "../ui/toast";

const FOOTAGE_TYPES = "video/*,audio/*,image/png,image/jpeg,image/webp";

export function useMediaImport(environmentId: EnvironmentId, cwd: string) {
  const gt = useGT();
  const m = useMessages();
  const connection = usePreparedConnection(environmentId);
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
  const addFile = async (folder: VideoMediaFolder, file: File) => {
    if (connection._tag === "None") return false;
    const result = await importMedia({
      environmentId,
      input: { cwd, folder, name: file.name, sizeBytes: file.size },
    });
    if (result._tag === "Failure") {
      if (!isAtomCommandInterrupted(result)) report(file.name, squashAtomCommandFailure(result));
      return false;
    }
    const url = resolveAssetUrl(connection.value.httpBaseUrl, result.value.uploadUrl);
    if (url === null) return false;
    return uploadBytes({
      url,
      file,
      mimeType: file.type || "application/octet-stream",
      signal: new AbortController().signal,
      onProgress: (progress) => setUploading({ folder, progress }),
      onTransportFailure: () => {},
    }).then(
      () => true,
      (error: unknown) => {
        report(file.name, error);
        return false;
      },
    );
  };
  const addFiles = async (folder: VideoMediaFolder, files: ReadonlyArray<File>) => {
    const added: Array<string> = [];
    if (!canImport) return added;
    for (const file of files) {
      setUploading({ folder, progress: 0 });
      if (await addFile(folder, file)) added.push(file.name);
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
