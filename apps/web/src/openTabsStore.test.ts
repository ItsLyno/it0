import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import {
  closeOtherOpenTabs,
  closeOpenTab,
  openThreadTab,
  pruneOpenTabs,
  useOpenTabsStore,
} from "./openTabsStore";

const envA = EnvironmentId.make("env-a");
const tab1: ScopedThreadRef = { environmentId: envA, threadId: ThreadId.make("thread-1") };
const tab2: ScopedThreadRef = { environmentId: envA, threadId: ThreadId.make("thread-2") };
const tab3: ScopedThreadRef = { environmentId: envA, threadId: ThreadId.make("thread-3") };

describe("openTabsStore", () => {
  beforeEach(() => {
    useOpenTabsStore.setState({ tabs: [] });
  });

  it("opens a thread tab once and preserves order", () => {
    openThreadTab(tab1);
    openThreadTab(tab2);
    openThreadTab(tab1);

    expect(useOpenTabsStore.getState().tabs).toEqual([tab1, tab2]);
  });

  it("returns the right neighbor when closing the active tab, or left neighbor for the last tab", () => {
    openThreadTab(tab1);
    openThreadTab(tab2);
    openThreadTab(tab3);

    expect(closeOpenTab(tab2, tab2)).toEqual({ navigateTo: tab3 });
    expect(useOpenTabsStore.getState().tabs).toEqual([tab1, tab3]);

    expect(closeOpenTab(tab3, tab3)).toEqual({ navigateTo: tab1 });
    expect(useOpenTabsStore.getState().tabs).toEqual([tab1]);

    expect(closeOpenTab(tab1, tab1)).toEqual({ navigateTo: null });
    expect(useOpenTabsStore.getState().tabs).toEqual([]);
  });

  it("does not request navigation when closing an inactive tab", () => {
    openThreadTab(tab1);
    openThreadTab(tab2);

    expect(closeOpenTab(tab1, tab2)).toEqual({ navigateTo: undefined });
    expect(useOpenTabsStore.getState().tabs).toEqual([tab2]);
  });

  it("closes all other tabs except the kept tab", () => {
    openThreadTab(tab1);
    openThreadTab(tab2);
    openThreadTab(tab3);

    closeOtherOpenTabs(tab2);

    expect(useOpenTabsStore.getState().tabs).toEqual([tab2]);
  });

  it("prunes tabs that no longer exist in valid keys", () => {
    openThreadTab(tab1);
    openThreadTab(tab2);

    pruneOpenTabs(new Set([`${envA}:${tab2.threadId}`]));

    expect(useOpenTabsStore.getState().tabs).toEqual([tab2]);
  });
});
