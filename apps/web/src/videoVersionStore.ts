import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { create } from "zustand";

type Pick = { readonly version: number; readonly latest: number };

const useStore = create<{ readonly picks: Readonly<Record<string, Pick>> }>()(() => ({
  picks: {},
}));

/** The version a thread shows: the user's pick, until a newer version arrives. */
export function useShownVideoVersion(threadRef: ScopedThreadRef, latest: number) {
  const key = scopedThreadKey(threadRef);
  const pick = useStore(({ picks }) => picks[key]);
  const select = (version: number) =>
    useStore.setState(({ picks }) => ({ picks: { ...picks, [key]: { version, latest } } }));
  return [pick?.latest === latest ? pick.version : latest, select] as const;
}
