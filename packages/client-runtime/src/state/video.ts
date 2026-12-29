import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { WS_METHODS } from "@t3tools/contracts/rpc";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";

import type { EnvironmentRegistry } from "../connection/registry.ts";
import {
  createEnvironmentRpcCommand,
  createEnvironmentRpcQueryAtomFamily,
  createEnvironmentRpcSubscriptionAtomFamily,
} from "./runtime.ts";

const SIGNED_MEDIA_STALE_MS = 45 * 60_000;

export function createVideoEnvironmentAtoms<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  const project = createEnvironmentRpcSubscriptionAtomFamily(runtime, {
    label: "environment-data:video:project",
    tag: WS_METHODS.videoSubscribe,
  });
  const versionRevision = Atom.family((key: string) => {
    const [environmentId, cwd, videoId, version] = JSON.parse(key) as [
      EnvironmentId,
      string,
      string,
      number,
    ];
    const projectAtom = project({ environmentId, input: { cwd, videoId } });
    return Atom.make((get) => {
      const current = AsyncResult.value(get(projectAtom));
      if (Option.isNone(current)) return undefined;
      const meta = current.value.versions.find((entry) => entry.version === version);
      return meta === undefined ? undefined : `${meta.createdAt}:${meta.lookSha}:${meta.designSha}`;
    });
  });

  return {
    project,
    version: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:video:version",
      tag: WS_METHODS.videoReadVersion,
      staleTimeMs: SIGNED_MEDIA_STALE_MS,
      refreshIntervalMs: SIGNED_MEDIA_STALE_MS,
      refreshTrigger: ({ environmentId, input }) =>
        versionRevision(JSON.stringify([environmentId, input.cwd, input.videoId, input.version])),
    }),
    media: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:video:media",
      tag: WS_METHODS.videoReadMedia,
      staleTimeMs: SIGNED_MEDIA_STALE_MS,
      refreshIntervalMs: SIGNED_MEDIA_STALE_MS,
    }),
    prepareMedia: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:video:prepare-media",
      tag: WS_METHODS.videoPrepareMedia,
    }),
    moveMedia: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:video:move-media",
      tag: WS_METHODS.videoMoveMedia,
    }),
    importMedia: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:video:import",
      tag: WS_METHODS.videoImport,
    }),
    addMark: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:video:add-mark",
      tag: WS_METHODS.videoAddMark,
    }),
    exportVersion: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:video:export",
      tag: WS_METHODS.videoExport,
    }),
    styles: createEnvironmentRpcSubscriptionAtomFamily(runtime, {
      label: "environment-data:video:styles",
      tag: WS_METHODS.videoSubscribeStyles,
    }),
    learnStyle: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:video:learn-style",
      tag: WS_METHODS.videoLearnStyle,
    }),
    dismissLearningStyle: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:video:dismiss-learning-style",
      tag: WS_METHODS.videoDismissLearningStyle,
    }),
    removeStyle: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:video:remove-style",
      tag: WS_METHODS.videoRemoveStyle,
    }),
    cancelExport: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:video:cancel-export",
      tag: WS_METHODS.videoCancelExport,
    }),
  };
}
