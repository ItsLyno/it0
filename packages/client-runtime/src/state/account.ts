import { WS_METHODS } from "@t3tools/contracts/rpc";
import type * as Atom from "effect/reactivity/Atom";

import type { EnvironmentRegistry } from "../connection/registry.ts";
import {
  createEnvironmentRpcCommand,
  createEnvironmentRpcSubscriptionAtomFamily,
} from "./runtime.ts";

export function createAccountEnvironmentAtoms<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  return {
    state: createEnvironmentRpcSubscriptionAtomFamily(runtime, {
      label: "environment-data:account:state",
      tag: WS_METHODS.accountSubscribe,
    }),
    startSignIn: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:account:start-sign-in",
      tag: WS_METHODS.accountStartSignIn,
    }),
    cancelSignIn: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:account:cancel-sign-in",
      tag: WS_METHODS.accountCancelSignIn,
    }),
    signOut: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:account:sign-out",
      tag: WS_METHODS.accountSignOut,
    }),
  };
}
