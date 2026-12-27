import type { OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import { videoFolder } from "@t3tools/contracts/video";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import * as ProjectStore from "../orchestration-v2/ProjectStore.ts";

export const threadFolder = Effect.fn("video.threadFolder")(function* (
  thread: Pick<OrchestrationV2ThreadShell, "worktreePath" | "projectId">,
) {
  const projects = yield* ProjectStore.ProjectStoreV2;
  const project = yield* projects.get(thread.projectId).pipe(Effect.orElseSucceed(Option.none));
  return Option.getOrUndefined(Option.map(project, (found) => videoFolder(thread, found)));
});
