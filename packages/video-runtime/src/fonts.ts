import { continueRender, delayRender } from "remotion";
import onest from "../fonts/Onest-Variable.ttf";
import playfair from "../fonts/PlayfairDisplay-Variable.ttf";
import unbounded from "../fonts/Unbounded-Variable.ttf";
import caveat from "../fonts/Caveat.woff2";
import delaGothicOne from "../fonts/DelaGothicOne.woff2";
import golosText from "../fonts/GolosText.woff2";
import literata from "../fonts/Literata.woff2";
import literataItalic from "../fonts/LiterataItalic.woff2";
import neucha from "../fonts/Neucha.woff2";
import pTMono from "../fonts/PTMono.woff2";
import prata from "../fonts/Prata.woff2";
import robotoCondensed from "../fonts/RobotoCondensed.woff2";
import rubik from "../fonts/Rubik.woff2";
import sofiaSansExtraCondensed from "../fonts/SofiaSansExtraCondensed.woff2";
import tikTokSans from "../fonts/TikTokSans.woff2";

const FONTS: ReadonlyArray<{ family: string; url: string; style?: string }> = [
  { family: "Onest", url: onest },
  { family: "Playfair Display", url: playfair },
  { family: "Unbounded", url: unbounded },
  { family: "Caveat", url: caveat },
  { family: "Dela Gothic One", url: delaGothicOne },
  { family: "Golos Text", url: golosText },
  { family: "Literata", url: literata },
  { family: "Literata", url: literataItalic, style: "italic" },
  { family: "Neucha", url: neucha },
  { family: "PT Mono", url: pTMono },
  { family: "Prata", url: prata },
  { family: "Roboto Condensed", url: robotoCondensed },
  { family: "Rubik", url: rubik },
  { family: "Sofia Sans Extra Condensed", url: sofiaSansExtraCondensed },
  { family: "TikTok Sans", url: tikTokSans },
];

export function loadLookFonts(): Promise<void> {
  return Promise.all(
    FONTS.map(async ({ family, url, style = "normal" }) => {
      const face = new FontFace(family, `url(${url})`, { weight: "100 900", style });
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
