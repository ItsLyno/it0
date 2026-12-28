import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { expect, it } from "vite-plus/test";

import { supersededModelKeys } from "./modelOrdering.ts";

const models = (...names: ReadonlyArray<string>) =>
  names.map((name) => ({ instanceId: ProviderInstanceId.make("provider"), slug: name, name }));

const superseded = (...names: ReadonlyArray<string>) =>
  [...supersededModelKeys(models(...names))].map((key) => key.slice("provider:".length));

it("keeps the newest version of each model family", () => {
  expect(
    superseded(
      "Claude Opus 5.6",
      "Claude Opus 5.5",
      "Claude Fable 5",
      "Claude Fable 5.2",
      "Claude Haiku 5.5",
      "GPT-5.10 Codex",
      "GPT-5.9 Codex",
      "GPT-5.9",
    ),
  ).toEqual(["Claude Opus 5.5", "Claude Fable 5", "GPT-5.9 Codex"]);
});

it("leaves names alone when their numbers do not read as one version", () => {
  expect(
    superseded(
      "Qwen 72B",
      "Qwen 7B",
      "o3",
      "o4",
      "Auto",
      "Fusion (Opus 5.5 + SWE-2)",
      "Fusion (Opus 5.4 + SWE-2)",
    ),
  ).toEqual([]);
});

it("compares versions only within one provider and backend", () => {
  const [newer, older] = models("Opus 5.6", "Opus 5.5");
  expect(
    supersededModelKeys([newer!, { ...older!, instanceId: ProviderInstanceId.make("other") }]).size,
  ).toBe(0);
  expect(
    supersededModelKeys([
      { ...newer!, subProvider: "a" },
      { ...older!, subProvider: "b" },
    ]).size,
  ).toBe(0);
});
