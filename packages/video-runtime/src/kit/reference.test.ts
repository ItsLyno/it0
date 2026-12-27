import { expect, test } from "vite-plus/test";
import designReference from "./DESIGN_REFERENCE.md?raw";
import reference from "./REFERENCE.md?raw";
import { checkDesign, compileLook } from "../loader.ts";

function example(markdown: string): string {
  const found = /```tsx\n([\s\S]*?)```/.exec(markdown)?.[1];
  expect(found).toBeDefined();
  return found ?? "";
}

test("the examples the agent learns looks from pass the look check", () => {
  const examples = [...reference.matchAll(/```tsx\n([\s\S]*?)```/g)].map(([, code = ""]) => code);

  expect(examples).toHaveLength(2);
  for (const code of examples) expect(compileLook(code)).toMatchObject({ ok: true });
});

test("the example the agent learns design systems from passes the design check", () => {
  expect(checkDesign(example(designReference))).toMatchObject({ ok: true });
});
