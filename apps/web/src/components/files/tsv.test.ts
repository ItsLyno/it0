import { describe, expect, it } from "vite-plus/test";

import { toTsv } from "./tsv";

const cell = (input: string, isFormula = false) => ({ input, isFormula });

describe("toTsv", () => {
  it("quotes separators and stops pasted text from running as a formula", () => {
    expect(
      toTsv([
        [cell("a\tb"), cell('say "hi"'), cell("=HYPERLINK(1)")],
        [cell("-5", true), cell("@cmd"), cell("")],
      ]),
    ).toBe('"a\tb"\t"say ""hi"""\t\'=HYPERLINK(1)\r\n-5\t\'@cmd\t');
  });
});
