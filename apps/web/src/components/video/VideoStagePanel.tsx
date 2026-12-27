import { resolveAssetUrl } from "@t3tools/client-runtime/state/assets";
import {
  type EnvironmentThreadShell,
  threadRuntimeIsActive,
} from "@t3tools/client-runtime/state/models";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { VideoProject } from "@t3tools/contracts/video";
import { ClapperboardIcon, UploadIcon } from "lucide-react";
import { T, useGT } from "gt-react";

import type { DraftId } from "../../composerDraftStore";
import { useQuietThreadShellSelector } from "../../state/entities";
import { useEnvironmentQuery } from "../../state/query";
import { usePreparedConnection } from "../../state/session";
import { videoEnvironment } from "../../state/video";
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
import { HalftoneGlassSquircle } from "../ui/image-generation-loader";
import { useMediaImport } from "./useMediaImport";
import { type ThreadVideo, useThreadVideo } from "./useThreadVideo";
import { VideoStage } from "./VideoStage";

const selectIsThreadActive = (shell: EnvironmentThreadShell | null) =>
  threadRuntimeIsActive(shell?.runtime);

export type VideoStagePanelProps = {
  readonly threadRef: ScopedThreadRef;
  readonly composerDraftTarget: ScopedThreadRef | DraftId;
};

export function VideoStagePanel(props: VideoStagePanelProps) {
  const gt = useGT();
  const video = useThreadVideo(props.threadRef);
  const isCreating = useQuietThreadShellSelector(props.threadRef, selectIsThreadActive);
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
    return project.error === null ? null : <VideoNotice title={project.error} />;
  }
  if (project.data.versions.length === 0) {
    if (isCreating) {
      return <VideoCreatingNotice />;
    }
    return (
      <NoVersionsNotice
        video={video}
        hasFootage={project.data.media.some((file) => file.folder === "main")}
      />
    );
  }
  return (
    <SelectedVersion {...props} video={video} project={project.data} isCreating={isCreating} />
  );
}

function SelectedVersion(
  props: VideoStagePanelProps & {
    readonly video: ThreadVideo;
    readonly project: VideoProject;
    readonly isCreating: boolean;
  },
) {
  const { video, project, isCreating } = props;
  const { environmentId, input } = video.target;
  const latest = project.versions.at(-1)?.version ?? 1;
  const [version, selectVersion] = useShownVideoVersion(props.threadRef, latest);
  const view = useEnvironmentQuery(
    videoEnvironment.version({ environmentId, input: { ...input, version } }),
  );
  const connection = usePreparedConnection(environmentId);
  if (view.data === null && view.error !== null) return <VideoNotice title={view.error} />;
  if (connection._tag === "None") return null;
  const { httpBaseUrl } = connection.value;
  return (
    <VideoStage
      video={video}
      composerDraftTarget={props.composerDraftTarget}
      project={project}
      version={version}
      view={view.data}
      isCreating={isCreating}
      resolveUrl={(relativeUrl) => resolveAssetUrl(httpBaseUrl, relativeUrl) ?? ""}
      onSelectVersion={selectVersion}
    />
  );
}

function VideoCreatingNotice() {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 p-4">
      <div className="[container-type:size] relative flex min-h-0 w-full flex-1 items-center justify-center">
        <div
          role="status"
          className="relative aspect-[9/16] w-[min(100cqw,56.25cqh)] overflow-hidden rounded-xl bg-black"
        >
          <HalftoneGlassSquircle size="full" variant="stage" interactive>
            <div className="flex max-w-56 flex-col items-center gap-1 rounded-xl bg-black/55 px-4 py-2.5 text-center text-white backdrop-blur-sm">
              <span className="font-medium text-sm">
                <T>Creating video…</T>
              </span>
              <span className="text-white/75 text-xs">
                <T>Your first cut will open here as soon as it is ready.</T>
              </span>
            </div>
          </HalftoneGlassSquircle>
        </div>
      </div>
    </div>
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

function NoVersionsNotice(props: { readonly video: ThreadVideo; readonly hasFootage: boolean }) {
  const gt = useGT();
  const { environmentId, input } = props.video.target;
  const media = useMediaImport(environmentId, input.cwd);
  if (props.hasFootage) {
    return (
      <VideoNotice title={gt`No versions yet`}>
        <EmptyDescription>
          <T>Say in the chat what you want. The first cut opens here.</T>
        </EmptyDescription>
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
