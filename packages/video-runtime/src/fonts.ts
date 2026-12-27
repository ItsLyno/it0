import { continueRender, delayRender } from "remotion";
import onest from "../fonts/Onest-Variable.ttf";
import playfair from "../fonts/PlayfairDisplay-Variable.ttf";
import unbounded from "../fonts/Unbounded-Variable.ttf";

const FONTS = [
  { family: "Onest", url: onest },
  { family: "Playfair Display", url: playfair },
  { family: "Unbounded", url: unbounded },
];

export function loadLookFonts(): Promise<void> {
  return Promise.all(
    FONTS.map(async ({ family, url }) => {
      const face = new FontFace(family, `url(${url})`, { weight: "100 900" });
      document.fonts.add(await face.load());
    }),
  ).then(() => undefined);
}

export function holdRenderUntilFontsLoad() {
  const handle = delayRender("loading look fonts");
  loadLookFonts().then(
    () => continueRender(handle),
    (error: unknown) => {
      throw error;
    },
  );
}
