import { resolveAssetUrl } from "@t3tools/client-runtime/state/assets";
import {
  formatVideoTime,
  mediaFileName,
  posterBackground,
} from "@t3tools/client-runtime/video-stage";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { VideoMediaFile } from "@t3tools/contracts/video";
import { MoreHorizontalIcon, MusicIcon, TriangleAlertIcon } from "lucide-react";
import { useGT } from "gt-react";
import { useRef, useState, type MouseEvent } from "react";

import { cn } from "../../lib/utils";
import { useEnvironmentQuery } from "../../state/query";
import { usePreparedConnection } from "../../state/session";
import { videoEnvironment } from "../../state/video";
import {
  COMPOSER_MENTION_DRAG_TYPE,
  composerMentionFromTreePath,
} from "../chat/composerMentionDrag";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Spinner } from "../ui/spinner";
import { splitMediaFileName } from "./MediaDialog";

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

function MediaTileRenameInput(props: {
  readonly initialStem: string;
  readonly ariaLabel: string;
  readonly onCommit: (draftName: string) => void;
  readonly onCancel: () => void;
}) {
  const [value, setValue] = useState(props.initialStem);
  const settledRef = useRef(false);
  const commit = () => {
    if (settledRef.current) return;
    settledRef.current = true;
    props.onCommit(value);
  };
  const cancel = () => {
    if (settledRef.current) return;
    settledRef.current = true;
    props.onCancel();
  };
  return (
    <input
      type="text"
      autoFocus
      value={value}
      aria-label={props.ariaLabel}
      onFocus={(event) => event.currentTarget.select()}
      onClick={(event) => event.stopPropagation()}
      onChange={(event) => setValue(event.target.value)}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Enter") {
          event.preventDefault();
          commit();
        } else if (event.key === "Escape") {
          event.preventDefault();
          cancel();
        }
      }}
      onBlur={commit}
      className="mt-1 block w-full rounded bg-background px-1 py-0.5 text-2xs text-foreground outline-none ring-1 ring-ring"
    />
  );
}

export function MediaTile(props: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly file: VideoMediaFile;
  readonly dragging?: boolean;
  readonly renaming?: boolean;
  readonly onOpen: () => void;
  readonly onContextMenu?: (
    event: MouseEvent,
    position: { readonly x: number; readonly y: number },
  ) => void;
  readonly onDragStart?: (file: VideoMediaFile) => void;
  readonly onDragEnd?: () => void;
  readonly onCommitRename?: (draftName: string) => void;
  readonly onCancelRename?: () => void;
}) {
  const { environmentId, cwd, file, dragging = false, renaming = false } = props;
  const gt = useGT();
  const preview = useMediaPreview(environmentId, cwd, file);
  const name = mediaFileName(file);
  const { stem } = splitMediaFileName(name);
  const status =
    file.status === "ready"
      ? null
      : file.status === "failed"
        ? file.problem
        : file.probe === null
          ? gt`Preparing…`
          : gt`Transcribing speech…`;
  return (
    <li className="group/tile relative min-w-0">
      <SharedTooltipTrigger
        side="top"
        disabled={renaming}
        label={status === null ? name : `${name} · ${status}`}
        render={
          <div
            role="button"
            tabIndex={0}
            aria-label={status === null ? name : `${name}, ${status}`}
            onClick={() => {
              if (!renaming) props.onOpen();
            }}
            onKeyDown={(event) => {
              if (renaming) return;
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                props.onOpen();
              }
            }}
            onContextMenu={(event) => {
              if (!props.onContextMenu) return;
              event.preventDefault();
              event.stopPropagation();
              props.onContextMenu(event, { x: event.clientX, y: event.clientY });
            }}
            draggable={!renaming}
            onDragStart={(event) => {
              if (renaming) {
                event.preventDefault();
                return;
              }
              event.dataTransfer.effectAllowed = "copyMove";
              event.dataTransfer.setData(MEDIA_DRAG_TYPE, file.mediaKey);
              event.dataTransfer.setData(
                COMPOSER_MENTION_DRAG_TYPE,
                composerMentionFromTreePath(file.mediaKey) ?? "",
              );
              event.dataTransfer.setData("text/plain", file.mediaKey);
              props.onDragStart?.(file);
            }}
            onDragEnd={() => props.onDragEnd?.()}
            className={cn(
              "block w-full min-w-0 select-none rounded-md text-start outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
              !renaming && "cursor-grab active:cursor-grabbing",
              dragging && "opacity-50",
            )}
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
        {renaming ? (
          <MediaTileRenameInput
            initialStem={stem}
            ariaLabel={gt`Rename ${{ name }}`}
            onCommit={(draft) => props.onCommitRename?.(draft)}
            onCancel={() => props.onCancelRename?.()}
          />
        ) : (
          <span
            className="mt-1 block truncate text-2xs text-muted-foreground group-hover/tile:text-foreground"
            dir="auto"
          >
            {name}
          </span>
        )}
      </SharedTooltipTrigger>
      {props.onContextMenu && !renaming ? (
        <button
          type="button"
          aria-label={gt`More actions for ${{ name }}`}
          onClick={(event) => {
            event.stopPropagation();
            const rect = event.currentTarget.getBoundingClientRect();
            props.onContextMenu?.(event, { x: rect.left, y: rect.bottom });
          }}
          className="absolute top-1 end-1 flex size-5 items-center justify-center rounded text-white opacity-0 transition-opacity hover:text-white/85 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset group-focus-within/tile:opacity-100 group-hover/tile:opacity-100 pointer-coarse:opacity-100"
        >
          <MoreHorizontalIcon aria-hidden className="size-3.5 drop-shadow-md" />
        </button>
      ) : null}
    </li>
  );
}
