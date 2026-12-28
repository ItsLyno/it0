import { videoLearnRequest } from "@t3tools/client-runtime/video-stage";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useGT } from "gt-react";
import { SwatchBookIcon } from "lucide-react";

import { type ComposerThreadTarget, useComposerDraftStore } from "../../composerDraftStore";
import { useEnvironmentQuery } from "../../state/query";
import { videoEnvironment } from "../../state/video";
import { useVideoStyles } from "../../videoStylesStore";
import { ComposerControl, ComposerControlIcon } from "../chat/ComposerControl";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { useThreadVideo } from "./useThreadVideo";
import { type ReferenceSource, useStyleUrl, VideoStylesDialog } from "./VideoStylesDialog";

export function ComposerVideoStyle(props: {
  readonly threadRef: ScopedThreadRef;
  readonly composerTarget: ComposerThreadTarget;
}) {
  const { environmentId } = props.threadRef;
  const gt = useGT();
  const styles = useVideoStyles(props.threadRef);
  const video = useThreadVideo(props.threadRef);
  const { data } = useEnvironmentQuery(
    styles.chosen === null ? null : videoEnvironment.styles({ environmentId, input: {} }),
  );
  const url = useStyleUrl(environmentId);
  const style = data?.styles.find(({ id }) => id === styles.chosen);
  const poster = url(style?.posterUrl ?? null);
  const learn = (source: ReferenceSource) => {
    useComposerDraftStore.getState().setPrompt(props.composerTarget, videoLearnRequest(source));
    styles.setOpen(false);
  };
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
        {poster ? (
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
          cwd={video?.target.input.cwd ?? null}
          current={styles.chosen}
          onPick={styles.choose}
          onLearn={learn}
          onClose={() => styles.setOpen(false)}
        />
      ) : null}
    </>
  );
}
