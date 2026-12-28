const FORMULA_STARTS = new Set(["=", "+", "-", "@", "\t", "\r", "\n"]);

function tsvField({ input, isFormula }: { input: string; isFormula: boolean }) {
  const text = !isFormula && FORMULA_STARTS.has(input.charAt(0)) ? `'${input}` : input;
  return /[\t\n\r"]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toTsv(rows: readonly (readonly { input: string; isFormula: boolean }[])[]) {
  return rows.map((row) => row.map(tsvField).join("\t")).join("\r\n");
}
