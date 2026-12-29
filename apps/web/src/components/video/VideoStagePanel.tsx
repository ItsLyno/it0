import { resolveAssetUrl } from "@t3tools/client-runtime/state/assets";
import {
  type EnvironmentThreadShell,
  resolveThreadWorkingStartedAt,
  threadRuntimeIsActive,
} from "@t3tools/client-runtime/state/models";
import { creatingVideoVersion } from "@t3tools/client-runtime/video-stage";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { VideoProject } from "@t3tools/contracts/video";
import { ClapperboardIcon, SwatchBookIcon, UploadIcon } from "lucide-react";
import { T, useGT } from "gt-react";

import type { DraftId } from "../../composerDraftStore";
import { useQuietThreadShellSelector } from "../../state/entities";
import { useEnvironmentQuery } from "../../state/query";
import { usePreparedConnection } from "../../state/session";
import { videoEnvironment } from "../../state/video";
import { useVideoStyles } from "../../videoStylesStore";
import { useShownVideoVersion } from "../../videoVersionStore";
import { Button } from "../ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "../ui/empty";
import { useMediaImport } from "./useMediaImport";
import { type ThreadVideo, useThreadVideo } from "./useThreadVideo";
import { VideoStage } from "./VideoStage";

const selectIsThreadActive = (shell: EnvironmentThreadShell | null) =>
  threadRuntimeIsActive(shell?.runtime);

const selectActiveRunId = (shell: EnvironmentThreadShell | null) =>
  shell?.runtime?.activeRunId ?? null;

const selectCreatingStartedAt = (shell: EnvironmentThreadShell | null) =>
  shell ? resolveThreadWorkingStartedAt(shell) : null;

const EMPTY_VIDEO_PROJECT: VideoProject = {
  media: [],
  versions: [],
  exports: [],
};

export type VideoStagePanelProps = {
  readonly threadRef: ScopedThreadRef;
  readonly composerDraftTarget: ScopedThreadRef | DraftId;
};

export function VideoStagePanel(props: VideoStagePanelProps) {
  const gt = useGT();
  const video = useThreadVideo(props.threadRef);
  const isCreating = useQuietThreadShellSelector(props.threadRef, selectIsThreadActive);
  const activeRunId = useQuietThreadShellSelector(props.threadRef, selectActiveRunId);
  const creatingStartedAt = useQuietThreadShellSelector(props.threadRef, selectCreatingStartedAt);
  const project = useEnvironmentQuery(video && videoEnvironment.project(video.target));
  if (video === null) {
    return (
      <VideoNotice title={gt`No versions yet`}>
        <EmptyDescription>
          <T>Attach a clip to your message and say what you want. The first cut opens here.</T>
        </EmptyDescription>
      </VideoNotice>
    );
  }
  if (project.data === null) {
    if (project.error !== null) return <VideoNotice title={project.error} />;
    if (!isCreating) return null;
    return (
      <SelectedVersion
        {...props}
        video={video}
        project={EMPTY_VIDEO_PROJECT}
        isCreating={isCreating}
        activeRunId={activeRunId}
        creatingStartedAt={creatingStartedAt}
      />
    );
  }
  if (project.data.versions.length === 0 && !isCreating) {
    return (
      <NoVersionsNotice
        video={video}
        threadRef={props.threadRef}
        hasFootage={project.data.media.some((file) => file.folder === "main")}
      />
    );
  }
  return (
    <SelectedVersion
      {...props}
      video={video}
      project={project.data}
      isCreating={isCreating}
      activeRunId={activeRunId}
      creatingStartedAt={creatingStartedAt}
    />
  );
}

function SelectedVersion(
  props: VideoStagePanelProps & {
    readonly video: ThreadVideo;
    readonly project: VideoProject;
    readonly isCreating: boolean;
    readonly activeRunId: string | null;
    readonly creatingStartedAt: string | null;
  },
) {
  const { video, project, isCreating, activeRunId, creatingStartedAt } = props;
  const { environmentId, input } = video.target;
  const hasSavedVersions = project.versions.length > 0;
  const lastSavedVersion = project.versions.at(-1)?.version ?? 0;
  const creatingVersion = creatingVideoVersion(project.versions, isCreating, activeRunId);
  const latest = creatingVersion ?? Math.max(1, lastSavedVersion);
  const [version, selectVersion] = useShownVideoVersion(
    props.threadRef,
    latest,
    project.versions.map((entry) => entry.version),
  );
  const isShowingCreating = creatingVersion !== null && version === creatingVersion;
  const view = useEnvironmentQuery(
    isShowingCreating || !hasSavedVersions
      ? null
      : videoEnvironment.version({ environmentId, input: { ...input, version } }),
  );
  const connection = usePreparedConnection(environmentId);
  const styles = useVideoStyles(props.threadRef);
  if (!isShowingCreating && hasSavedVersions && view.data === null && view.error !== null) {
    return <VideoNotice title={view.error} />;
  }
  if (connection._tag === "None") return null;
  const { httpBaseUrl } = connection.value;
  return (
    <VideoStage
      video={video}
      composerDraftTarget={props.composerDraftTarget}
      project={project}
      version={version}
      creatingVersion={creatingVersion}
      creatingStartedAt={creatingStartedAt}
      view={isShowingCreating ? null : view.data}
      resolveUrl={(relativeUrl) => resolveAssetUrl(httpBaseUrl, relativeUrl) ?? ""}
      onSelectVersion={selectVersion}
      onOpenStyles={() => styles.setOpen(true)}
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

function NoVersionsNotice(props: {
  readonly video: ThreadVideo;
  readonly threadRef: ScopedThreadRef;
  readonly hasFootage: boolean;
}) {
  const gt = useGT();
  const styles = useVideoStyles(props.threadRef);
  const { environmentId, input } = props.video.target;
  const media = useMediaImport(environmentId, input.cwd);
  if (props.hasFootage) {
    return (
      <VideoNotice title={gt`No versions yet`}>
        <EmptyDescription>
          <T>Say in the chat what you want. The first cut opens here.</T>
        </EmptyDescription>
        <EmptyContent>
          <Button variant="outline" onClick={() => styles.setOpen(true)}>
            <SwatchBookIcon />
            <T>Browse styles</T>
          </Button>
        </EmptyContent>
      </VideoNotice>
    );
  }
  return (
    <VideoNotice title={gt`No footage yet`}>
      <EmptyDescription>
        <T>Add your clips here, or attach them to a message.</T>
      </EmptyDescription>
      <EmptyContent>
        <Button disabled={!media.canImport} onClick={() => media.pick("main")}>
          <UploadIcon />
          {media.uploading ? `${Math.round(media.uploading.progress * 100)}%` : <T>Add clips</T>}
        </Button>
      </EmptyContent>
    </VideoNotice>
  );
}
