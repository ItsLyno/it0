import { WS_METHODS } from "@t3tools/contracts/rpc";
import type * as Atom from "effect/reactivity/Atom";

import type { EnvironmentRegistry } from "../connection/registry.ts";
import {
  createEnvironmentRpcCommand,
  createEnvironmentRpcQueryAtomFamily,
  createEnvironmentRpcSubscriptionAtomFamily,
} from "./runtime.ts";

// Under the hour a signed media URL lives.
const SIGNED_MEDIA_STALE_MS = 45 * 60_000;

export function createVideoEnvironmentAtoms<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  return {
    project: createEnvironmentRpcSubscriptionAtomFamily(runtime, {
      label: "environment-data:video:project",
      tag: WS_METHODS.videoSubscribe,
    }),
    version: createEnvironmentRpcQueryAtomFamily(runtime, {
      label: "environment-data:video:version",
      tag: WS_METHODS.videoReadVersion,
      staleTimeMs: SIGNED_MEDIA_STALE_MS,
      refreshIntervalMs: SIGNED_MEDIA_STALE_MS,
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
