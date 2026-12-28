import { useAtomValue } from "@effect/atom-react";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { VideoProject } from "@t3tools/contracts/video";
import { DownloadIcon, ScanIcon, SwatchBookIcon, XIcon } from "lucide-react";
import { T, useGT, useMessages, Var } from "gt-react";

import { useAtomCommand } from "~/state/use-atom-command";
import { videoEnvironment } from "~/state/video";
import { useFileDownload } from "../files/useFileDownload";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "../ui/menu";
import { Spinner } from "../ui/spinner";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { SAFE_ZONE_PLATFORMS, type SafeZonePlatform } from "./SafeZones";
import type { ThreadVideo } from "./useThreadVideo";

const SEGMENTED_VERSIONS = 4;

export function VideoStageHeader(props: {
  readonly video: ThreadVideo;
  readonly project: VideoProject;
  readonly version: number;
  readonly creatingVersion: number | null;
  readonly safeZone: SafeZonePlatform | null;
  readonly onSafeZone: (platform: SafeZonePlatform | null) => void;
  readonly onSelectVersion: (version: number) => void;
  readonly onOpenStyles: () => void;
}) {
  const gt = useGT();
  const { versions } = props.project;
  const tabs = [
    ...versions.map(({ version, summary }) => ({ version, title: summary, creating: false })),
    ...(props.creatingVersion === null
      ? []
      : [{ version: props.creatingVersion, title: gt`Creating next version`, creating: true }]),
  ];
  const recent = tabs.slice(-SEGMENTED_VERSIONS);
  const older = tabs.slice(0, -SEGMENTED_VERSIONS);
  const shown = versions.find(({ version }) => version === props.version);
  const isShowingCreating = props.creatingVersion === props.version;
  const platform = SAFE_ZONE_PLATFORMS.find(({ id }) => id === props.safeZone);
  return (
    <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
      {older.length > 0 ? (
        <Menu>
          <MenuTrigger render={<Button size="compact" variant="ghost-muted" />}>
            <T>Older</T>
          </MenuTrigger>
          <MenuPopup align="start">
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
      <div className="ms-auto flex items-center gap-2">
        <Button size="compact" variant="ghost-muted" onClick={props.onOpenStyles}>
          <SwatchBookIcon />
          <T>Styles</T>
        </Button>
        <Menu>
          <MenuTrigger render={<Button size="compact" variant="ghost-muted" />}>
            <ScanIcon />
            {platform ? platform.name : <T>Safe zone</T>}
          </MenuTrigger>
          <MenuPopup align="end">
            <MenuRadioGroup
              value={props.safeZone ?? "off"}
              onValueChange={(value: SafeZonePlatform | "off") =>
                props.onSafeZone(value === "off" ? null : value)
              }
            >
              <MenuRadioItem value="off">
                <T>Off</T>
              </MenuRadioItem>
              {SAFE_ZONE_PLATFORMS.map(({ id, name }) => (
                <MenuRadioItem key={id} value={id}>
                  {name}
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
          </MenuPopup>
        </Menu>
        <ExportControl {...props} disabled={isShowingCreating} />
      </div>
    </div>
  );
}

function ExportControl(props: {
  readonly video: ThreadVideo;
  readonly project: VideoProject;
  readonly version: number;
  readonly disabled: boolean;
}) {
  const { video, version } = props;
  const { environmentId } = video.target;
  const gt = useGT();
  const m = useMessages();
  const input = { environmentId, input: { ...video.target.input, version } };
  const exportVersion = useAtomCommand(videoEnvironment.exportVersion, { reportFailure: false });
  const cancelExport = useAtomCommand(videoEnvironment.cancelExport);
  const canExport = useAtomValue(videoEnvironment.exportVersion.permissionAtom(environmentId));
  const download = useFileDownload(environmentId);
  const state = props.project.exports.find((entry) => entry.version === version);

  const onExport = async () => {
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

  if (state?.status === "running") {
    const percent = Math.round(state.progress * 100);
    return (
      <div className="flex items-center gap-2 text-muted-foreground text-xs">
        <progress
          className="h-1.5 w-20 overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-success"
          max={100}
          value={percent}
          aria-label={gt`Export progress`}
        />
        <span className="tabular-nums">{percent}%</span>
        <Button
          size="icon-xs"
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
    <div className="flex items-center gap-2">
      {state?.status === "done" ? (
        <Button
          size="compact"
          variant="ghost-muted"
          disabled={download === null}
          onClick={() => void download?.(video.target.input.cwd, state.path)}
        >
          <DownloadIcon />
          <T>Download</T>
        </Button>
      ) : null}
      <Button
        size="compact"
        disabled={props.disabled || !canExport}
        onClick={() => void onExport()}
      >
        {state?.status === "done" ? (
          <T>Export again</T>
        ) : (
          <T>
            Export <Var>MP4</Var>
          </T>
        )}
      </Button>
    </div>
  );
}
