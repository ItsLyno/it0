import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { ScopedThreadRef } from "@t3tools/contracts/environment";
import * as Schema from "effect/Schema";
import { create } from "zustand";

import { getLocalStorageItem, setLocalStorageItem } from "./hooks/useLocalStorage";

const OPEN_TABS_STORAGE_KEY = "t3code:open-thread-tabs";

const OpenTabsSchema = Schema.Array(ScopedThreadRef);

function readInitialTabs(): ReadonlyArray<ScopedThreadRef> {
  if (typeof window === "undefined") return [];
  return getLocalStorageItem(OPEN_TABS_STORAGE_KEY, OpenTabsSchema) ?? [];
}

function persistTabs(tabs: ReadonlyArray<ScopedThreadRef>) {
  if (typeof window === "undefined") return;
  setLocalStorageItem(OPEN_TABS_STORAGE_KEY, tabs, OpenTabsSchema);
}

interface OpenTabsState {
  readonly tabs: ReadonlyArray<ScopedThreadRef>;
}

export const useOpenTabsStore = create<OpenTabsState>()(() => ({
  tabs: readInitialTabs(),
}));

function setTabs(nextTabs: ReadonlyArray<ScopedThreadRef>) {
  useOpenTabsStore.setState({ tabs: nextTabs });
  persistTabs(nextTabs);
}

export function openThreadTab(ref: ScopedThreadRef) {
  const { tabs } = useOpenTabsStore.getState();
  const key = scopedThreadKey(ref);
  if (tabs.some((tab) => scopedThreadKey(tab) === key)) return;
  setTabs([...tabs, ref]);
}

export function closeOpenTab(
  ref: ScopedThreadRef,
  activeRef: ScopedThreadRef | null,
): { readonly navigateTo: ScopedThreadRef | null | undefined } {
  const { tabs } = useOpenTabsStore.getState();
  const key = scopedThreadKey(ref);
  const index = tabs.findIndex((tab) => scopedThreadKey(tab) === key);
  if (index === -1) return { navigateTo: undefined };

  const nextTabs = [...tabs.slice(0, index), ...tabs.slice(index + 1)];
  setTabs(nextTabs);

  if (activeRef === null || scopedThreadKey(activeRef) !== key) {
    return { navigateTo: undefined };
  }

  const nextActive = nextTabs[index] ?? nextTabs[index - 1] ?? null;
  return { navigateTo: nextActive };
}

export function closeOtherOpenTabs(keepRef: ScopedThreadRef) {
  const { tabs } = useOpenTabsStore.getState();
  const keepKey = scopedThreadKey(keepRef);
  const kept = tabs.find((tab) => scopedThreadKey(tab) === keepKey);
  setTabs(kept ? [kept] : [keepRef]);
}

export function pruneOpenTabs(validKeys: ReadonlySet<string>) {
  const { tabs } = useOpenTabsStore.getState();
  const nextTabs = tabs.filter((tab) => validKeys.has(scopedThreadKey(tab)));
  if (nextTabs.length === tabs.length) return;
  setTabs(nextTabs);
}
