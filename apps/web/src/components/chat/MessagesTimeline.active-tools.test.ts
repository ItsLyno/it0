import { RunId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";
import { deriveMessagesTimelineRows, liveWorkEntryLabel } from "./MessagesTimeline.logic";

describe("long active tool groups", () => {
  it.each([false, true])(
    "preserves chronological order and the latest activity, expanded=%s",
    (expanded) => {
      const runId = RunId.make("long-active-run");
      const createdAt = "2026-10-12T00:00:00Z";
      const timelineEntries = Array.from({ length: 1_000 }, (_, index) => ({
        id: `work-entry-${index}`,
        kind: "work" as const,
        createdAt,
        entry: {
          id: `work-${index}`,
          createdAt,
          runId,
          label: `Tool ${index}`,
          tone: index % 2 === 0 ? ("thinking" as const) : ("tool" as const),
          itemType: index % 2 === 0 ? ("reasoning" as const) : ("dynamic_tool" as const),
          ...(index % 2 === 0
            ? { detail: `Thought ${index}` }
            : { toolData: { server: "notes", tool: "search" } }),
          toolLifecycleStatus: index === 999 ? ("inProgress" as const) : ("completed" as const),
        },
      }));
      const rows = deriveMessagesTimelineRows({
        timelineEntries,
        isWorking: true,
        runningRunId: runId,
        activeTurnStartedAt: createdAt,
        turnDiffSummaries: [],
        supportsConversationRollback: false,
        expandedWorkGroupIds: new Set(expanded ? ["work-group:work-entry-1"] : []),
      });
      const live = rows.find((row) => row.kind === "work-live");
      expect(live?.entry.id).toBe("work-999");
      expect(live && liveWorkEntryLabel(live.entry, undefined, live.active)).toContain("999");
      expect(live?.groupedEntries.map(({ id }) => id)).toEqual(
        timelineEntries.filter((_, index) => index % 2 === 1).map(({ entry }) => entry.id),
      );
      expect(live?.groupId).toBe("work-group:work-entry-1");
      const details = rows.filter((row) => row.kind === "work");
      expect(details).toHaveLength(expanded ? 1 : 0);
      if (expanded) {
        expect(details[0]?.groupedEntries).toEqual(live?.groupedEntries);
      }
    },
  );
});

it("keeps routine commands out of the chat and shows the ones that failed", () => {
  const runId = RunId.make("active-run");
  const createdAt = "2026-10-12T00:00:00Z";
  const workRowsFor = (toolLifecycleStatus: "inProgress" | "completed" | "failed") =>
    deriveMessagesTimelineRows({
      timelineEntries: [
        {
          id: "command",
          kind: "work",
          createdAt,
          entry: {
            id: "command",
            createdAt,
            runId,
            label: "Command",
            tone: toolLifecycleStatus === "failed" ? "error" : "tool",
            itemType: "command_execution",
            command: "pwd",
            toolLifecycleStatus,
          },
        },
      ],
      isWorking: true,
      runningRunId: runId,
      activeTurnStartedAt: createdAt,
      turnDiffSummaries: [],
      supportsConversationRollback: false,
    }).filter((row) => row.kind === "work" || row.kind === "work-live");

  expect(workRowsFor("inProgress")).toEqual([]);
  expect(workRowsFor("completed")).toEqual([]);
  expect(workRowsFor("failed")).toHaveLength(1);
});
