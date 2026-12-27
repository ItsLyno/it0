import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import { resolveAttachmentPath } from "../attachmentStore.ts";
import * as ServerConfig from "../config.ts";
import * as Orchestrator from "../orchestration-v2/Orchestrator.ts";
import { threadFolder } from "./threadFolder.ts";
import * as VideoStudio from "./VideoStudio.ts";

/** Clips attached in the chat become the project's footage, from any client. */
export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const { attachmentsDir } = yield* ServerConfig.ServerConfig;
    const orchestrator = yield* Orchestrator.OrchestratorV2;
    const studio = yield* VideoStudio.VideoStudio;
    yield* orchestrator.streamReactorEvents("withTurnItems").pipe(
      Stream.runForEach((event) => {
        if (event.type !== "turn-item.updated" || event.payload.type !== "user_message") {
          return Effect.void;
        }
        const { threadId, attachments } = event.payload;
        if (attachments.length === 0) return Effect.void;
        return Effect.gen(function* () {
          const thread = yield* orchestrator.getThreadShell(threadId);
          if (thread === null) return;
          const root = yield* threadFolder(thread);
          if (root === undefined) return;
          yield* Effect.forEach(attachments, (attachment) => {
            const file = resolveAttachmentPath({ attachmentsDir, attachment });
            return file === null ? Effect.void : studio.adopt(root, { ...attachment, file });
          });
        }).pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning("Attached footage did not join the project.", { cause }),
          ),
        );
      }),
      Effect.forkScoped,
    );
  }),
);
