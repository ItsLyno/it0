import { expect, test } from "vite-plus/test";
import { editorial, speech, withCaptions, words } from "../fixtures.ts";
import { captionView, paginate } from "./captionPages.ts";

const { textPrimary, captionActive, bg } = editorial.palette;

function view(timeMs: number, tokens = editorial) {
  const shown = captionView(speech, timeMs, tokens);
  if (!shown) throw new Error("no caption on screen");
  return shown;
}
const texts = (timeMs: number, tokens = editorial) => view(timeMs, tokens).words.map((w) => w.text);
const colors = (timeMs: number, tokens = editorial) =>
  view(timeMs, tokens).words.map((w) => w.color);

test("pages break after sentence punctuation and after long pauses", () => {
  expect(paginate(speech, { words: 6 }).map((p) => p.map((w) => w.text))).toEqual([
    ["Мы", "потеряли", "трёх", "клиентов."],
    ["А", "потом"],
  ]);
});

test("a page never holds more than the allowed number of words", () => {
  expect(paginate(speech.slice(0, 4), { words: 3 }).map((p) => p.length)).toEqual([3, 1]);
});

test("a page holds only the words that fit on its lines", () => {
  const long = words(
    ["Проверьте,", 0, 400],
    ["сколько", 400, 800],
    ["времени", 800, 1200],
    ["ваш", 1200, 1400],
    ["клиент", 1400, 1800],
    ["ждёт", 1800, 2200],
  );
  const pages = paginate(long, { words: 6, lines: 2, charsPerLine: 20 });
  expect(pages.map((p) => p.map((w) => w.text).join(" "))).toEqual([
    "Проверьте, сколько времени ваш клиент",
    "ждёт",
  ]);
});

test("only the word being spoken is highlighted", () => {
  expect(texts(700)).toEqual(["Мы", "потеряли", "трёх", "клиентов."]);
  expect(colors(700)).toEqual([textPrimary, textPrimary, captionActive, textPrimary]);
});

test("the last word stays highlighted in the gap before the next one", () => {
  expect(colors(610)[1]).toBe(captionActive);
});

test("the page hides during a long pause and the next shows once its first word starts", () => {
  expect(captionView(speech, 2200, editorial)).toBeUndefined();
  expect(texts(2450)).toEqual(["А", "потом"]);
});

test("karaoke dims words not yet spoken and build keeps them invisible in place", () => {
  expect(colors(700, withCaptions({ reveal: "karaoke" }))).toEqual([
    textPrimary,
    textPrimary,
    captionActive,
    `${textPrimary}66`,
  ]);
  expect(colors(700, withCaptions({ reveal: "build" }))).toEqual([
    textPrimary,
    textPrimary,
    captionActive,
    `${textPrimary}00`,
  ]);
  expect(texts(700, withCaptions({ reveal: "build" }))[3]).toBe("клиентов.");
});

test("the word layout shows one word at a time", () => {
  const single = withCaptions({ layout: "word" });
  expect(texts(700, single)).toEqual(["трёх"]);
  expect(texts(610, single)).toEqual(["потеряли"]);
  expect(captionView(speech, 2200, single)).toBeUndefined();
});

test("the style changes the case of the text and the guardrails drop emoji", () => {
  expect(texts(700, withCaptions({ textCase: "upper" }))[1]).toBe("ПОТЕРЯЛИ");
  expect(texts(2450, withCaptions({ textCase: "lower" }))[0]).toBe("а");
  expect(captionView(words(["огонь 🔥", 0, 500]), 100, editorial)?.words[0]?.text).toBe("огонь");
});

test("the word box puts only the spoken word on the accent in the background colour", () => {
  const boxed = view(700, withCaptions({ backing: "wordBox" })).words;
  expect(boxed.map((w) => w.boxed)).toEqual([false, false, true, false]);
  expect(boxed[2]?.color).toBe(bg);
});

test("a new page rises into place", () => {
  const rise = withCaptions({ motion: "rise" });
  expect(view(2400, rise).opacity).toBeLessThan(0.5);
  expect(view(2400, rise).offsetY).toBeGreaterThan(0);
  expect(view(2800, rise)).toMatchObject({ opacity: 1, offsetY: 0, scale: 1 });
});

test("a new page pops in", () => {
  const pop = withCaptions({ motion: "pop", layout: "word" });
  expect(view(620, pop).scale).toBeLessThan(0.9);
  expect(view(850, pop)).toMatchObject({ opacity: 1, scale: 1 });
});
