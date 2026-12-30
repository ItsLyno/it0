import { describe, expect, it } from "vite-plus/test";
import type { WorkLogPresentationEntry } from "@t3tools/client-runtime/work-log/presentation";
import {
  classifyWorkEntryBadge,
  formatElapsedActionTime,
  workEntryAllowsExpand,
} from "./workTurnCard.logic";

function makeEntry(overrides: Partial<WorkLogPresentationEntry> = {}): WorkLogPresentationEntry {
  return {
    id: "entry-1",
    createdAt: "2026-01-01T10:00:02.000Z",
    label: "Read file",
    tone: "tool",
    ...overrides,
  };
}

describe("formatElapsedActionTime", () => {
  it("formats seconds and minutes from group start", () => {
    expect(formatElapsedActionTime("2026-01-01T10:00:02.000Z", "2026-01-01T10:00:00.000Z")).toBe(
      "0:02",
    );
    expect(formatElapsedActionTime("2026-01-01T10:00:48.000Z", "2026-01-01T10:00:00.000Z")).toBe(
      "0:48",
    );
    expect(formatElapsedActionTime("2026-01-01T10:03:25.000Z", "2026-01-01T10:00:00.000Z")).toBe(
      "3:25",
    );
  });

  it("formats hour-long durations and clamps negative deltas to 0:00", () => {
    expect(formatElapsedActionTime("2026-01-01T11:02:05.000Z", "2026-01-01T10:00:00.000Z")).toBe(
      "1:02:05",
    );
    expect(formatElapsedActionTime("2026-01-01T09:59:55.000Z", "2026-01-01T10:00:00.000Z")).toBe(
      "0:00",
    );
  });
});

describe("workEntryAllowsExpand", () => {
  it("disables expanding successful or running MCP tool calls", () => {
    const mcpCompleted = makeEntry({
      itemType: "dynamic_tool",
      toolTitle: "mcp__linear__list_issues",
      toolLifecycleStatus: "completed",
      toolSource: { key: "mcp:linear", name: "Linear", kind: "integration" },
    });
    const mcpRunning = makeEntry({
      itemType: "dynamic_tool",
      toolTitle: "mcp__github__get_issue",
      toolLifecycleStatus: "inProgress",
      toolData: { server: "github", tool: "get_issue" },
    });
    expect(workEntryAllowsExpand(mcpCompleted)).toBe(false);
    expect(workEntryAllowsExpand(mcpRunning)).toBe(false);
  });

  it("allows expanding failed MCP tool calls so the error can be inspected", () => {
    const mcpFailed = makeEntry({
      itemType: "dynamic_tool",
      toolTitle: "mcp__linear__list_issues",
      toolLifecycleStatus: "failed",
      toolSource: { key: "mcp:linear", name: "Linear", kind: "integration" },
    });
    expect(workEntryAllowsExpand(mcpFailed)).toBe(true);
  });

  it("allows expanding non-MCP tool calls", () => {
    const fileEdit = makeEntry({
      itemType: "file_change",
      changedFiles: ["src/index.ts"],
      toolLifecycleStatus: "completed",
    });
    const command = makeEntry({
      itemType: "command_execution",
      command: "pnpm test",
      toolLifecycleStatus: "completed",
    });
    expect(workEntryAllowsExpand(fileEdit)).toBe(true);
    expect(workEntryAllowsExpand(command)).toBe(true);
  });
});

describe("classifyWorkEntryBadge", () => {
  it("maps read and search entries to LOOK", () => {
    const readEntry = makeEntry({
      itemType: "dynamic_tool",
      requestKind: "file-read",
    });
    const searchEntry = makeEntry({
      itemType: "file_search",
    });
    expect(classifyWorkEntryBadge(readEntry)).toEqual({ label: "LOOK", tone: "look" });
    expect(classifyWorkEntryBadge(searchEntry)).toEqual({ label: "LOOK", tone: "look" });
  });

  it("maps file changes to EDIT and commands to RUN", () => {
    expect(
      classifyWorkEntryBadge(makeEntry({ itemType: "file_change", changedFiles: ["a.ts"] })),
    ).toEqual({ label: "EDIT", tone: "edit" });
    expect(
      classifyWorkEntryBadge(makeEntry({ itemType: "command_execution", command: "ls" })),
    ).toEqual({ label: "RUN", tone: "run" });
  });

  it("maps MCP tool calls to MCP and marks failed calls with error tone", () => {
    const mcpEntry = makeEntry({
      itemType: "dynamic_tool",
      toolTitle: "mcp__slack__post_message",
      toolSource: { key: "mcp:slack", name: "Slack", kind: "integration" },
      toolLifecycleStatus: "completed",
    });
    expect(classifyWorkEntryBadge(mcpEntry)).toEqual({ label: "MCP", tone: "mcp" });

    const failedMcpEntry = makeEntry({
      ...mcpEntry,
      toolLifecycleStatus: "failed",
    });
    expect(classifyWorkEntryBadge(failedMcpEntry)).toEqual({ label: "MCP", tone: "error" });
  });

  it("maps reasoning to THINK", () => {
    expect(classifyWorkEntryBadge(makeEntry({ itemType: "reasoning", tone: "thinking" }))).toEqual({
      label: "THINK",
      tone: "think",
    });
  });
});
