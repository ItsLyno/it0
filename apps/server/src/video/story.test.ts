import type { VideoSegmentRole, VideoTimelineSpec } from "@t3tools/contracts/video";
import { expect, it } from "@effect/vitest";

import { storyIssues } from "./story.ts";
import type { Shot } from "./timeline.ts";

const mediaKey = "media/main/take.mp4";
const cut = (...roles: ReadonlyArray<VideoSegmentRole | undefined>) => {
  const segments = roles.map((role, index) => ({
    id: `s${index + 1}`,
    mediaKey,
    firstWord: index,
    lastWord: index,
    ...(role && { role }),
  }));
  const shots = roles.map((role, index): Shot => ({
    id: `s${index + 1}`,
    role: role ?? null,
    startMs: index * 2_000,
    endMs: (index + 1) * 2_000,
    text: `word ${index}`,
  }));
  return { spec: { segments } as VideoTimelineSpec, shots };
};

it("a rough cut that opens on its hook and closes on its payoff passes", () => {
  expect(storyIssues("rough", cut("hook", "body", "payoff"))).toEqual([]);
});

it.each<[string, ReadonlyArray<VideoSegmentRole | undefined>, string]>([
  ["has no hook", ["body", "payoff"], "The first segment must be the hook."],
  ["never pays off", ["hook", "body"], "The last segment must be the payoff the hook promised."],
  [
    "jumps back",
    ["hook", "payoff", "body", "payoff"],
    "segment s3: body comes after payoff; keep the order hook, body, payoff.",
  ],
  [
    "leaves a segment without a reason",
    ["hook", undefined, "payoff"],
    "segment s2: say what it does in the story: hook, body or payoff.",
  ],
])("a cut that %s is refused", (_name, roles, issue) => {
  expect(storyIssues("rough", cut(...roles))).toContain(issue);
});

it("a hook that takes too long to land is refused", () => {
  expect(storyIssues("final", cut("hook", "hook", "hook", "hook", "payoff"))).toEqual([
    "The hook ends at 8000 ms; it must land within 6000 ms. Open on a shorter sentence.",
  ]);
});

it("a hook may finish its sentence", () => {
  expect(storyIssues("final", cut("hook", "hook", "hook", "payoff"))).toEqual([]);
});

it("cutaways wait for the final", () => {
  const { spec, shots } = cut("hook", "payoff");
  const dressed = {
    spec: {
      ...spec,
      cutaways: [
        {
          id: "c",
          mediaKey: "media/b-roll/desk.mp4",
          layout: "fullscreen",
          startMs: 0,
          durationMs: 1_000,
        },
      ],
    } as const,
    shots,
  };

  expect(storyIssues("rough", dressed)).toEqual([
    "A rough cut has no cutaways; add them in the final.",
  ]);
  expect(storyIssues("final", dressed)).toEqual([]);
});

it("speech is cut by words, never by time", () => {
  const { shots } = cut("hook", "payoff");
  const timed = { mediaKey, sourceStartMs: 0, sourceEndMs: 2_000 };
  const spec: VideoTimelineSpec = {
    segments: [
      { ...timed, id: "s1", role: "hook" },
      { ...timed, id: "s2", role: "payoff" },
    ],
  };

  expect(storyIssues("rough", { spec, shots: [shots[0]!, { ...shots[1]!, text: "" }] })).toEqual([
    "segment s1: it has speech; cut it with firstWord and lastWord.",
  ]);
});
