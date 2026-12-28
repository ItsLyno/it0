import { describe, expect, it } from "vite-plus/test";

import {
  moveThreadDetailsBlock,
  resolveThreadDetailsOrder,
  resolveThreadDetailsVisibility,
  setThreadDetailsItem,
  THREAD_DETAILS_ITEMS,
} from "./threadDetailsItems";

describe("thread details items", () => {
  it("resolves Usage, Context and Machine load as visible by default and respects overrides", () => {
    const defaults = resolveThreadDetailsVisibility({
      threadDetailsItems: {},
      threadDetailsUsageEnabled: false,
    });
    expect(defaults).toEqual({
      usage: true,
      context: true,
      machineLoad: true,
    });

    const overridden = resolveThreadDetailsVisibility({
      threadDetailsItems: { usage: false, retired: false },
      threadDetailsUsageEnabled: false,
    });
    expect(overridden).toEqual({
      usage: false,
      context: true,
      machineLoad: true,
    });
  });

  it("toggles an item and drops overrides that match the default", () => {
    const settings = { threadDetailsItems: {}, threadDetailsUsageEnabled: false };
    const usage = THREAD_DETAILS_ITEMS.find((item) => item.id === "usage")!;
    const hidden = setThreadDetailsItem(settings, usage, false);
    expect(hidden).toEqual({ usage: false });
    const restored = setThreadDetailsItem({ ...settings, threadDetailsItems: hidden }, usage, true);
    expect(restored).toEqual({});
  });

  it("orders blocks from the saved list, keeping unknown ids out and missing ones near their default neighbor", () => {
    expect(
      resolveThreadDetailsOrder({
        threadDetailsOrder: ["machineLoad", "retired", "usage", "machineLoad"],
      }),
    ).toEqual(["machineLoad", "usage", "context"]);
  });

  it("saves an order equal to the default as empty", () => {
    const order = resolveThreadDetailsOrder({ threadDetailsOrder: [] });
    const moved = moveThreadDetailsBlock(order, "machineLoad", "usage");
    expect(moved).toEqual(["machineLoad", "usage", "context"]);
    expect(
      moveThreadDetailsBlock(
        resolveThreadDetailsOrder({ threadDetailsOrder: moved }),
        "machineLoad",
        "context",
      ),
    ).toEqual([]);
  });
});
