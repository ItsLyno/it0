import type { VideoStage, VideoTimelineSpec } from "@t3tools/contracts/video";

import type { Shot } from "./timeline.ts";

const HOOK_LANDS_WITHIN_MS = 6_000;
const ORDER = ["hook", "body", "payoff"] as const;

type Cut = { readonly spec: VideoTimelineSpec; readonly shots: ReadonlyArray<Shot> };

/** What keeps a cut from reading as a story to someone who has not seen the footage. */
export function storyIssues(stage: VideoStage, { spec, shots }: Cut): ReadonlyArray<string> {
  const issues: Array<string> = [];
  for (const [index, { id, role }] of shots.entries()) {
    const segment = spec.segments[index];
    if (segment && "sourceStartMs" in segment && shots[index]?.text) {
      issues.push(`segment ${id}: it has speech; cut it with firstWord and lastWord.`);
    }
    if (role === null) {
      issues.push(`segment ${id}: say what it does in the story: hook, body or payoff.`);
      continue;
    }
    const previous = shots[index - 1]?.role ?? null;
    if (previous !== null && ORDER.indexOf(role) < ORDER.indexOf(previous)) {
      issues.push(
        `segment ${id}: ${role} comes after ${previous}; keep the order hook, body, payoff.`,
      );
    }
  }
  if (shots[0]?.role !== "hook") issues.push("The first segment must be the hook.");
  if (shots.at(-1)?.role !== "payoff") {
    issues.push("The last segment must be the payoff the hook promised.");
  }
  const landsMs = shots.findLast(({ role }) => role === "hook")?.endMs ?? 0;
  if (landsMs > HOOK_LANDS_WITHIN_MS) {
    issues.push(
      `The hook ends at ${landsMs} ms; it must land within ${HOOK_LANDS_WITHIN_MS} ms. Open on a shorter sentence.`,
    );
  }
  if (stage === "rough" && (spec.cutaways ?? []).length > 0) {
    issues.push("A rough cut has no cutaways; add them in the final.");
  }
  return issues;
}

export function hookLine(shots: ReadonlyArray<Shot>): string {
  return shots
    .filter(({ role }) => role === "hook")
    .map(({ text }) => text)
    .join(" ")
    .trim();
}
