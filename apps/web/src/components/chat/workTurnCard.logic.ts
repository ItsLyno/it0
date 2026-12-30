import {
  toolGroupAction,
  workEntryDisplayIndicatesToolFailure,
  workEntryIsMcpToolCall,
  type WorkLogPresentationEntry,
} from "@t3tools/client-runtime/work-log/presentation";

export type WorkEntryBadgeTone =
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

export interface WorkEntryBadge {
  readonly label: string;
  readonly tone: WorkEntryBadgeTone;
}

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

export function classifyWorkEntryBadge(entry: WorkLogPresentationEntry): WorkEntryBadge {
  const failed = workEntryDisplayIndicatesToolFailure(entry);

  if (entry.itemType === "error") {
    return { label: "ERR", tone: "error" };
  }
  if (entry.itemType === "reasoning") {
    return { label: "THINK", tone: failed ? "error" : "think" };
  }
  if (workEntryIsMcpToolCall(entry)) {
    return { label: "MCP", tone: failed ? "error" : "mcp" };
  }

  const action = toolGroupAction(entry);
  switch (action) {
    case "read":
    case "file-search":
    case "code-search":
      return { label: "LOOK", tone: failed ? "error" : "look" };
    case "edit":
      return { label: "EDIT", tone: failed ? "error" : "edit" };
    case "command":
      return { label: "RUN", tone: failed ? "error" : "run" };
    case "search":
    case "browser":
    case "device":
      return { label: "WEB", tone: failed ? "error" : "web" };
    case "link-pr":
    case "unlink-pr":
    case "list-prs":
    case "watch-pr":
    case "unwatch-pr":
      return { label: "GIT", tone: failed ? "error" : "git" };
    case "thread-create":
      return { label: "AGENT", tone: failed ? "error" : "agent" };
    default:
      return { label: "TOOL", tone: failed ? "error" : "tool" };
  }
}

export const WORK_ENTRY_BADGE_PILL_CLASSES: Record<WorkEntryBadgeTone, string> = {
  look: "bg-sky-500/15 text-sky-600 dark:text-sky-300",
  edit: "bg-rose-500/15 text-rose-600 dark:text-rose-400",
  run: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  mcp: "bg-violet-500/15 text-violet-600 dark:text-violet-300",
  web: "bg-teal-500/15 text-teal-700 dark:text-teal-300",
  git: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  agent: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300",
  think: "bg-muted text-muted-foreground",
  tool: "bg-muted text-muted-foreground",
  error: "bg-destructive/15 text-destructive",
};

export const WORK_ENTRY_SEGMENT_CLASSES: Record<WorkEntryBadgeTone, string> = {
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
