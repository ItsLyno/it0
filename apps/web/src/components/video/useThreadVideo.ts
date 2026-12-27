import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { videoFolder, type VideoProjectInput } from "@t3tools/contracts/video";

import { useComposerDraftStore } from "../../composerDraftStore";
import { useProject, useThreadShell } from "../../state/entities";

export type ThreadVideo = {
  readonly target: { readonly environmentId: EnvironmentId; readonly input: VideoProjectInput };
  readonly title: string;
};

/** Null until the thread has a folder: one without a project gets its folder with the first message. */
export function useThreadVideo(threadRef: ScopedThreadRef | null): ThreadVideo | null {
  const shell = useThreadShell(threadRef);
  const draft = useComposerDraftStore((state) =>
    threadRef === null ? null : state.getDraftThreadByRef(threadRef),
  );
  const thread = shell ?? draft;
  const project = useProject(
    threadRef && thread
      ? { environmentId: threadRef.environmentId, projectId: thread.projectId }
      : null,
  );
  if (threadRef === null || !thread || !project) return null;
  if (project.isScratch && thread.worktreePath === null) return null;
  const { environmentId, threadId } = threadRef;
  return {
    target: { environmentId, input: { cwd: videoFolder(thread, project), videoId: threadId } },
    title: shell?.title ?? "",
  };
}
