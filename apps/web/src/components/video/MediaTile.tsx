import { resolveAssetUrl } from "@t3tools/client-runtime/state/assets";
import {
  formatVideoTime,
  mediaFileName,
  posterBackground,
} from "@t3tools/client-runtime/video-stage";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { VideoMediaFile } from "@t3tools/contracts/video";
import { MusicIcon, TriangleAlertIcon } from "lucide-react";
import { useGT } from "gt-react";

import { useEnvironmentQuery } from "../../state/query";
import { usePreparedConnection } from "../../state/session";
import { videoEnvironment } from "../../state/video";
import {
  COMPOSER_MENTION_DRAG_TYPE,
  composerMentionFromTreePath,
} from "../chat/composerMentionDrag";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Spinner } from "../ui/spinner";

export const MEDIA_DRAG_TYPE = "application/x-t3code-video-media";

export function useMediaPreview(environmentId: EnvironmentId, cwd: string, file: VideoMediaFile) {
  const { data } = useEnvironmentQuery(
    file.probe === null
      ? null
      : videoEnvironment.media({ environmentId, input: { cwd, mediaKey: file.mediaKey } }),
  );
  const connection = usePreparedConnection(environmentId);
  if (data === null || connection._tag === "None") return null;
  const urlOf = (relativeUrl: string) =>
    resolveAssetUrl(connection.value.httpBaseUrl, relativeUrl) ?? "";
  return {
    kind: data.kind,
    url: urlOf(data.relativeUrl),
    filmstrip: data.filmstrip && { ...data.filmstrip, url: urlOf(data.filmstrip.relativeUrl) },
  };
}

export function MediaTile(props: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly file: VideoMediaFile;
  readonly onOpen: () => void;
}) {
  const { environmentId, cwd, file } = props;
  const gt = useGT();
  const preview = useMediaPreview(environmentId, cwd, file);
  const name = mediaFileName(file);
  const status =
    file.status === "ready"
      ? null
      : file.status === "failed"
        ? file.problem
        : file.probe === null
          ? gt`Preparing…`
          : gt`Transcribing speech…`;
  return (
    <li className="min-w-0">
      <SharedTooltipTrigger
        side="top"
        label={status === null ? name : `${name} · ${status}`}
        render={
          <button
            type="button"
            aria-label={status === null ? name : `${name}, ${status}`}
            onClick={props.onOpen}
            draggable
            onDragStart={({ dataTransfer }) => {
              dataTransfer.setData(MEDIA_DRAG_TYPE, file.mediaKey);
              dataTransfer.setData(
                COMPOSER_MENTION_DRAG_TYPE,
                composerMentionFromTreePath(file.mediaKey) ?? "",
              );
            }}
            className="group/tile block w-full min-w-0 rounded-md text-start outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          />
        }
      >
        <span className="relative block aspect-square overflow-hidden rounded-md bg-accent">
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
              <MusicIcon className="size-4" />
            </span>
          ) : null}
          {file.status === "ready" ? null : (
            <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-white">
              {file.status === "failed" ? (
                <TriangleAlertIcon className="size-4 text-warning" />
              ) : (
                <Spinner size="md" />
              )}
            </span>
          )}
          {file.probe && file.probe.durationMs > 0 ? (
            <span className="absolute end-1 bottom-1 rounded bg-black/65 px-1 text-2xs text-white tabular-nums">
              {formatVideoTime(file.probe.durationMs)}
            </span>
          ) : null}
        </span>
        <span
          className="mt-1 block truncate text-2xs text-muted-foreground group-hover/tile:text-foreground"
          dir="auto"
        >
          {name}
        </span>
      </SharedTooltipTrigger>
    </li>
  );
}
