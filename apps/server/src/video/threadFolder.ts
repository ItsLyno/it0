import type { OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import * as ProjectStore from "../orchestration-v2/ProjectStore.ts";

/** The folder a thread works in: its worktree, or its project's folder. */
export const threadFolder = Effect.fn("video.threadFolder")(function* (
  thread: Pick<OrchestrationV2ThreadShell, "worktreePath" | "projectId">,
) {
  if (thread.worktreePath !== null) return thread.worktreePath;
  const projects = yield* ProjectStore.ProjectStoreV2;
  const project = yield* projects.get(thread.projectId).pipe(Effect.orElseSucceed(Option.none));
  return Option.getOrUndefined(project)?.workspaceRoot;
});
