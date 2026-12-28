import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useGT } from "gt-react";
import { SwatchBookIcon } from "lucide-react";

import { useEnvironmentQuery } from "../../state/query";
import { videoEnvironment } from "../../state/video";
import { useVideoStyles } from "../../videoStylesStore";
import { ComposerControl, ComposerControlIcon } from "../chat/ComposerControl";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Spinner } from "../ui/spinner";
import { useThreadVideo } from "./useThreadVideo";
import { useStyleUrl, VideoStylesDialog } from "./VideoStylesDialog";

export function ComposerVideoStyle(props: {
  readonly threadRef: ScopedThreadRef;
  readonly projectId?: ProjectId | undefined;
  readonly isServerThread?: boolean | undefined;
}) {
  const { environmentId, threadId } = props.threadRef;
  const gt = useGT();
  const styles = useVideoStyles(props.threadRef);
  const video = useThreadVideo(props.threadRef);
  const { data } = useEnvironmentQuery(videoEnvironment.styles({ environmentId, input: {} }));
  const url = useStyleUrl(environmentId);
  const style = data?.styles.find(({ id }) => id === styles.chosen);
  const isLearning = data?.learning.some(({ status }) => status === "learning") ?? false;
  const poster = url(style?.posterUrl ?? null);
  return (
    <>
      <SharedTooltipTrigger
        render={
          <ComposerControl
            size="xs"
            aria-label={style ? gt`Video style: ${{ name: style.name }}` : gt`Video style`}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => styles.setOpen(true)}
          />
        }
        label={gt`Video style`}
      >
        {isLearning ? (
          <Spinner size="xs" />
        ) : poster ? (
          <img src={poster} alt="" className="size-4 rounded-sm object-cover" />
        ) : (
          <ComposerControlIcon icon={SwatchBookIcon} size="xs" />
        )}
        <span data-composer-control-label className="max-w-36 truncate" dir="auto">
          {style?.name ?? gt`Style`}
        </span>
      </SharedTooltipTrigger>
      {styles.isOpen ? (
        <VideoStylesDialog
          environmentId={environmentId}
          threadId={props.isServerThread ? threadId : undefined}
          projectId={props.projectId}
          cwd={video?.target.input.cwd ?? null}
          current={styles.chosen}
          onPick={styles.choose}
          onClose={() => styles.setOpen(false)}
        />
      ) : null}
    </>
  );
}
