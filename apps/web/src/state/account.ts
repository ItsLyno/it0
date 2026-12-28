import { createAccountEnvironmentAtoms } from "@t3tools/client-runtime/state/account";

import { connectionAtomRuntime } from "../connection/runtime";

export const accountEnvironment = createAccountEnvironmentAtoms(connectionAtomRuntime);
