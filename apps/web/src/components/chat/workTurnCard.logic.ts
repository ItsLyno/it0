import {
  toolGroupAction,
  workEntryDisplayIndicatesToolFailure,
  workEntryIsMcpToolCall,
  type WorkLogPresentationEntry,
} from "@t3tools/client-runtime/work-log/presentation";

export type WorkEntrySegmentTone =
  | "look"
  | "edit"
  | "run"
  | "mcp"
  | "web"
  | "git"
  | "agent"
  | "think"
  | "tool"
  | "error";

export function workEntryAllowsExpand(entry: WorkLogPresentationEntry): boolean {
  if (!workEntryIsMcpToolCall(entry)) return true;
  return workEntryDisplayIndicatesToolFailure(entry);
}

export function formatElapsedActionTime(entryCreatedAt: string, groupStartedAt: string): string {
  const entryMs = Date.parse(entryCreatedAt);
  const startMs = Date.parse(groupStartedAt);
  if (!Number.isFinite(entryMs) || !Number.isFinite(startMs)) return "0:00";
  const totalSeconds = Math.max(0, Math.floor((entryMs - startMs) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const ss = String(seconds).padStart(2, "0");
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${ss}`;
  }
  return `${minutes}:${ss}`;
}

export function classifyWorkEntryTone(entry: WorkLogPresentationEntry): WorkEntrySegmentTone {
  if (entry.itemType === "error" || workEntryDisplayIndicatesToolFailure(entry)) {
    return "error";
  }
  if (entry.itemType === "reasoning") {
    return "think";
  }
  if (workEntryIsMcpToolCall(entry)) {
    return "mcp";
  }

  const action = toolGroupAction(entry);
  switch (action) {
    case "read":
    case "file-search":
    case "code-search":
      return "look";
    case "edit":
      return "edit";
    case "command":
      return "run";
    case "search":
    case "browser":
    case "device":
      return "web";
    case "link-pr":
    case "unlink-pr":
    case "list-prs":
    case "watch-pr":
    case "unwatch-pr":
      return "git";
    case "thread-create":
      return "agent";
    default:
      return "tool";
  }
}

export const WORK_ENTRY_SEGMENT_CLASSES: Record<WorkEntrySegmentTone, string> = {
  look: "bg-sky-400",
  edit: "bg-rose-400",
  run: "bg-amber-400",
  mcp: "bg-violet-400",
  web: "bg-teal-400",
  git: "bg-emerald-400",
  agent: "bg-indigo-400",
  think: "bg-muted-foreground/45",
  tool: "bg-muted-foreground/55",
  error: "bg-destructive",
};
