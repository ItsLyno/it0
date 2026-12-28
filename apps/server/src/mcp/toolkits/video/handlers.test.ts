import { expect, it } from "@effect/vitest";

import { formatTranscript } from "./handlers.ts";

it("marks real acoustic pauses between complete sentences and keeps mid-sentence pauses inside the sentence", () => {
  const formatted = formatTranscript(
    [
      { text: "Если", startMs: 100, endMs: 400 },
      { text: "допустим", startMs: 400, endMs: 900 },
      { text: "небольшую", startMs: 1_350, endMs: 1_800 },
      { text: "ошибку.", startMs: 1_800, endMs: 2_300 },
      { text: "Никто", startMs: 2_300, endMs: 2_600 },
      { text: "не", startMs: 2_600, endMs: 2_750 },
      { text: "пострадает.", startMs: 2_750, endMs: 3_200 },
      { text: "Золотая", startMs: 3_950, endMs: 4_400 },
      { text: "середина.", startMs: 4_400, endMs: 4_900 },
    ],
    [
      { startMs: 900, endMs: 1_350 },
      { startMs: 3_200, endMs: 3_950 },
    ],
  );

  expect(formatted).toBe(
    [
      "100-2300 | 0:Если 1:допустим 2:небольшую 3:ошибку.",
      "2300-3200 | 4:Никто 5:не 6:пострадает.",
      "[pause 750ms]",
      "3950-4900 | 7:Золотая 8:середина.",
    ].join("\n"),
  );
});
