import { expect, test } from "vite-plus/test";
import designReference from "./DESIGN_REFERENCE.md?raw";
import reference from "./REFERENCE.md?raw";
import { checkDesign, compileLook } from "../loader.ts";

function example(markdown: string): string {
  const found = /```tsx\n([\s\S]*?)```/.exec(markdown)?.[1];
  expect(found).toBeDefined();
  return found ?? "";
}

test("the example the agent learns looks from passes the look check", () => {
  expect(compileLook(example(reference))).toMatchObject({ ok: true });
});

test("the example the agent learns design systems from passes the design check", () => {
  expect(checkDesign(example(designReference))).toMatchObject({ ok: true });
});
