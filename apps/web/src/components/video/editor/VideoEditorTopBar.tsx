import { useAtomValue } from "@effect/atom-react";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { VideoProject } from "@t3tools/contracts/video";
import {
  ChevronDownIcon,
  DownloadIcon,
  RectangleHorizontalIcon,
  RectangleVerticalIcon,
  XIcon,
} from "lucide-react";
import { T, useGT, useMessages } from "gt-react";
import { useEffect, useEffectEvent } from "react";

import { useOwnerWindow } from "~/lib/ownerWindow";
import { isMacPlatform } from "~/lib/utils";
import { useAtomCommand } from "~/state/use-atom-command";
import { videoEnvironment } from "~/state/video";
import { AppTopBarRightPortal } from "../../AppTopBarSlot";
import { useFileDownload } from "../../files/useFileDownload";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "../../ui/menu";
import { Spinner } from "../../ui/spinner";
import { stackedThreadToast, toastManager } from "../../ui/toast";
import { Toggle, ToggleGroup } from "../../ui/toggle-group";
import { SAFE_ZONE_PLATFORMS, type SafeZonePlatform } from "../SafeZones";
import type { ThreadVideo } from "../useThreadVideo";

const MAX_INLINE_VERSIONS = 4;

export function VideoEditorTopBar(props: {
  readonly video: ThreadVideo | null;
  readonly project: VideoProject | null;
  readonly version: number;
  readonly creatingVersion: number | null;
  readonly isHorizontal: boolean;
  readonly safeZone: SafeZonePlatform | null;
  readonly onSafeZone: (platform: SafeZonePlatform | null) => void;
  readonly onSelectVersion: (version: number) => void;
}) {
  const gt = useGT();
  const versions = props.project?.versions ?? [];
  const tabs = [
    ...versions.map(({ version, summary }) => ({ version, title: summary, creating: false })),
    ...(props.creatingVersion === null
      ? []
      : [{ version: props.creatingVersion, title: gt`Creating next version`, creating: true }]),
  ];
  const recent = tabs.slice(-MAX_INLINE_VERSIONS);
  const older = tabs.slice(0, -MAX_INLINE_VERSIONS);
  const shown = versions.find(({ version }) => version === props.version);
  const isShowingCreating = props.creatingVersion === props.version;
  const aspectLabel = props.isHorizontal ? "16:9" : "9:16";
  const safeZonePlatform = SAFE_ZONE_PLATFORMS.find(({ id }) => id === props.safeZone);

  return (
    <AppTopBarRightPortal>
      {tabs.length > 0 ? (
        <div className="hidden items-center gap-1.5 sm:flex">
          {older.length > 0 ? (
            <Menu>
              <MenuTrigger render={<Button size="compact" variant="ghost-muted" />}>
                <T>Older</T>
              </MenuTrigger>
              <MenuPopup align="end">
                <MenuRadioGroup value={props.version} onValueChange={props.onSelectVersion}>
                  {older.toReversed().map(({ version }) => (
                    <MenuRadioItem key={version} value={version}>
                      v{version}
                    </MenuRadioItem>
                  ))}
                </MenuRadioGroup>
              </MenuPopup>
            </Menu>
          ) : null}
          <ToggleGroup
            aria-label={gt`Version`}
            value={[String(props.version)]}
            onValueChange={([value]) => {
              if (value !== undefined) props.onSelectVersion(Number(value));
            }}
          >
            {recent.map(({ version, title, creating }) => (
              <Toggle key={version} value={String(version)} title={title}>
                {creating ? <Spinner size="xs" aria-hidden /> : null}v{version}
              </Toggle>
            ))}
          </ToggleGroup>
          {shown?.stage === "rough" ? (
            <Badge variant="secondary">
              <T>Rough cut</T>
            </Badge>
          ) : null}
        </div>
      ) : null}

      {props.isHorizontal ? (
        <span className="hidden h-7 items-center gap-1.5 px-2 text-muted-foreground text-xs tabular-nums sm:inline-flex">
          <RectangleHorizontalIcon className="size-3.5" />
          {aspectLabel}
        </span>
      ) : (
        <div className="hidden sm:block">
          <Menu>
            <MenuTrigger render={<Button size="compact" variant="ghost-muted" />}>
              <RectangleVerticalIcon />
              <span className="tabular-nums">{aspectLabel}</span>
              {safeZonePlatform ? (
                <span className="hidden text-muted-foreground lg:inline">
                  · {safeZonePlatform.name}
                </span>
              ) : null}
              <ChevronDownIcon />
            </MenuTrigger>
            <MenuPopup align="end">
              <MenuRadioGroup
                value={props.safeZone ?? "off"}
                onValueChange={(value: SafeZonePlatform | "off") =>
                  props.onSafeZone(value === "off" ? null : value)
                }
              >
                <MenuRadioItem value="off">
                  <T>Safe zone off</T>
                </MenuRadioItem>
                {SAFE_ZONE_PLATFORMS.map(({ id, name }) => (
                  <MenuRadioItem key={id} value={id}>
                    {name}
                  </MenuRadioItem>
                ))}
              </MenuRadioGroup>
            </MenuPopup>
          </Menu>
        </div>
      )}

      {props.video && props.project && versions.length > 0 ? (
        <TopBarExportButton
          video={props.video}
          project={props.project}
          version={props.version}
          disabled={isShowingCreating}
        />
      ) : (
        <Button size="sm" disabled>
          <T>Export</T>
          <span className="hidden opacity-65 text-xs sm:inline">
            {isMacPlatform(navigator.platform) ? "⌘E" : "Ctrl+E"}
          </span>
        </Button>
      )}
    </AppTopBarRightPortal>
  );
}

function TopBarExportButton(props: {
  readonly video: ThreadVideo;
  readonly project: VideoProject;
  readonly version: number;
  readonly disabled: boolean;
}) {
  const { video, version, disabled } = props;
  const { environmentId } = video.target;
  const gt = useGT();
  const m = useMessages();
  const ownerWindow = useOwnerWindow();
  const input = { environmentId, input: { ...video.target.input, version } };
  const exportVersion = useAtomCommand(videoEnvironment.exportVersion, { reportFailure: false });
  const cancelExport = useAtomCommand(videoEnvironment.cancelExport);
  const canExport = useAtomValue(videoEnvironment.exportVersion.permissionAtom(environmentId));
  const download = useFileDownload(environmentId);
  const state = props.project.exports.find((entry) => entry.version === version);
  const isRunning = state?.status === "running";
  const canTrigger = !disabled && canExport && !isRunning;

  const triggerExport = async () => {
    const result = await exportVersion({
      environmentId,
      input: { ...input.input, title: video.title },
    });
    if (isAtomCommandInterrupted(result)) return;
    toastManager.add(
      stackedThreadToast(
        result._tag === "Success"
          ? {
              type: "success",
              title: gt`Exported v${version}`,
            }
          : {
              type: "error",
              title: gt`Could not export v${version}`,
              description: thrownErrorMessage(squashAtomCommandFailure(result), m) ?? "",
            },
      ),
    );
  };

  const onTriggerExportShortcut = useEffectEvent(() => {
    void triggerExport();
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- binds Cmd/Ctrl+E keyboard shortcut to export the active video version
  useEffect(() => {
    if (!canTrigger) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      if (event.code !== "KeyE") return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable]")) return;
      event.preventDefault();
      onTriggerExportShortcut();
    };
    ownerWindow.addEventListener("keydown", onKeyDown);
    return () => ownerWindow.removeEventListener("keydown", onKeyDown);
  }, [canTrigger, ownerWindow]);

  if (isRunning) {
    const percent = Math.round(state.progress * 100);
    return (
      <div className="flex items-center gap-2 rounded-md border border-border/70 bg-accent/50 px-2.5 h-7 text-muted-foreground text-xs">
        <progress
          className="h-1.5 w-16 overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-success"
          max={100}
          value={percent}
          aria-label={gt`Export progress`}
        />
        <span className="tabular-nums">{percent}%</span>
        <Button
          size="icon-micro"
          variant="ghost-muted"
          aria-label={gt`Cancel export`}
          onClick={() => void cancelExport(input)}
        >
          <XIcon />
        </Button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1.5">
      {state?.status === "done" ? (
        <Button
          size="compact"
          variant="outline"
          disabled={download === null}
          onClick={() => void download?.(video.target.input.cwd, state.path)}
        >
          <DownloadIcon />
          <T>Download</T>
        </Button>
      ) : null}
      <Button size="sm" disabled={!canTrigger} onClick={() => void triggerExport()}>
        <T>Export</T>
        <span className="hidden opacity-65 text-xs sm:inline">
          {isMacPlatform(navigator.platform) ? "⌘E" : "Ctrl+E"}
        </span>
      </Button>
    </div>
  );
}
