import { useAtomValue } from "@effect/atom-react";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { resolveAssetUrl } from "@t3tools/client-runtime/state/assets";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { VideoProject } from "@t3tools/contracts/video";
import { ClapperboardIcon } from "lucide-react";
import { T, useGT, useMessages } from "gt-react";
import { useState } from "react";

import type { DraftId } from "../../composerDraftStore";
import { useEnvironmentQuery } from "../../state/query";
import { usePreparedConnection } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import { videoEnvironment } from "../../state/video";
import { Button } from "../ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "../ui/empty";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { VideoStage } from "./VideoStage";

export type VideoStagePanelProps = {
  readonly threadRef: ScopedThreadRef;
  readonly cwd: string;
  readonly composerDraftTarget: ScopedThreadRef | DraftId;
};

export function VideoStagePanel(props: VideoStagePanelProps) {
  const { environmentId } = props.threadRef;
  const project = useEnvironmentQuery(
    videoEnvironment.project({ environmentId, input: { cwd: props.cwd } }),
  );
  if (project.data === null) {
    return project.error === null ? null : <VideoNotice title={project.error} />;
  }
  if (!project.data.isVideoProject) return <SetupNotice {...props} />;
  if (project.data.versions.length === 0) {
    return <NoVersionsNotice hasFootage={project.data.media.some((f) => f.folder === "main")} />;
  }
  return <SelectedVersion {...props} project={project.data} />;
}

function SelectedVersion(props: VideoStagePanelProps & { readonly project: VideoProject }) {
  const { threadRef, cwd, project } = props;
  const { environmentId } = threadRef;
  const latest = project.versions.at(-1)?.version ?? 1;
  const [picked, setPicked] = useState<{ version: number; latest: number } | null>(null);
  const version = picked?.latest === latest ? picked.version : latest;
  const view = useEnvironmentQuery(
    videoEnvironment.version({ environmentId, input: { cwd, version } }),
  );
  const connection = usePreparedConnection(environmentId);
  if (view.data === null && view.error !== null) return <VideoNotice title={view.error} />;
  if (connection._tag === "None") return null;
  const { httpBaseUrl } = connection.value;
  return (
    <VideoStage
      environmentId={environmentId}
      cwd={cwd}
      composerDraftTarget={props.composerDraftTarget}
      project={project}
      version={version}
      view={view.data}
      resolveUrl={(relativeUrl) => resolveAssetUrl(httpBaseUrl, relativeUrl) ?? ""}
      onSelectVersion={(next) => setPicked({ version: next, latest })}
    />
  );
}

function VideoNotice(props: { readonly title: string; readonly children?: React.ReactNode }) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <ClapperboardIcon />
        </EmptyMedia>
        <EmptyTitle>{props.title}</EmptyTitle>
      </EmptyHeader>
      {props.children}
    </Empty>
  );
}

function NoVersionsNotice(props: { readonly hasFootage: boolean }) {
  const gt = useGT();
  return (
    <VideoNotice title={gt`No versions yet`}>
      <EmptyDescription>
        {props.hasFootage ? (
          <T>Ask for a reel in the chat. The first cut opens here.</T>
        ) : (
          <T>Put your footage in media/main, then ask for a reel in the chat.</T>
        )}
      </EmptyDescription>
    </VideoNotice>
  );
}

function SetupNotice(props: VideoStagePanelProps) {
  const gt = useGT();
  const m = useMessages();
  const { environmentId } = props.threadRef;
  const setup = useAtomCommand(videoEnvironment.setup, { reportFailure: false });
  const canSetup = useAtomValue(videoEnvironment.setup.permissionAtom(environmentId));
  const [busy, setBusy] = useState(false);
  const onSetup = async () => {
    setBusy(true);
    const result = await setup({ environmentId, input: { cwd: props.cwd } });
    setBusy(false);
    if (result._tag === "Success" || isAtomCommandInterrupted(result)) return;
    toastManager.add(
      stackedThreadToast({
        type: "error",
        title: gt`Could not set up the video project`,
        description: thrownErrorMessage(squashAtomCommandFailure(result), m) ?? "",
      }),
    );
  };
  return (
    <VideoNotice title={gt`Make videos in this project`}>
      <EmptyDescription>
        <T>
          This adds a media folder for footage, cutaways and references. Agents then cut, restyle
          and export vertical videos from it.
        </T>
      </EmptyDescription>
      <EmptyContent>
        <Button disabled={busy || !canSetup} onClick={() => void onSetup()}>
          <T>Set up video project</T>
        </Button>
      </EmptyContent>
    </VideoNotice>
  );
}
