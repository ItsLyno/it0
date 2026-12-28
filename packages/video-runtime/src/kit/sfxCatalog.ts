import type { SoundEffect, VideoSfxItem } from "@t3tools/contracts/video";

export type SfxCatalogEntry = VideoSfxItem & { readonly file: string };

export const SFX_CATALOG: ReadonlyArray<SfxCatalogEntry> = [
  {
    id: "air-whoosh",
    title: "Air Whoosh",
    category: "whoosh",
    description:
      "A clean, airy swoosh that moves through mid to high frequencies, ideal for cutting between shots or emphasizing scene changes.",
    durationMs: 757,
    syncMs: 71,
    file: "air-whoosh.mp3",
  },
  {
    id: "quick-air-whoosh",
    title: "Quick Air Whoosh",
    category: "whoosh",
    description:
      "A fast, clean air swoosh with a smooth whooshing motion, ideal for transitions between scenes or quick cutting effects.",
    durationMs: 2064,
    syncMs: 0,
    file: "quick-air-whoosh.mp3",
  },
  {
    id: "fast-cloth-whoosh",
    title: "Fast Cloth Whoosh",
    category: "whoosh",
    description:
      "A quick, bright fabric swish that moves through space with a sharp directional arc.",
    durationMs: 549,
    syncMs: 0,
    file: "fast-cloth-whoosh.mp3",
  },
  {
    id: "swipe-ui-transition",
    title: "Swipe UI Transition",
    category: "whoosh",
    description:
      "A bright, digital swipe sound with a smooth ascending sweep, designed for touch-screen interactions and UI transitions in mobile applications and digital interfaces.",
    durationMs: 880,
    syncMs: 8,
    file: "swipe-ui-transition.mp3",
  },
  {
    id: "whoosh-for-whip-zoom",
    title: "Whoosh For Whip Zoom",
    category: "whoosh",
    description:
      "A sweeping whoosh sound designed for comedic whip crack transitions and fast movement effects.",
    durationMs: 2131,
    syncMs: 0,
    file: "whoosh-for-whip-zoom.mp3",
  },
  {
    id: "big-whoosh-swipe",
    title: "Big Whoosh Swipe",
    category: "whoosh",
    description: "A dramatic, layered whoosh effect designed for movie titles and transitions.",
    durationMs: 2960,
    syncMs: 0,
    file: "big-whoosh-swipe.mp3",
  },
  {
    id: "reverse-whoosh",
    title: "Reverse Whoosh",
    category: "whoosh",
    description:
      "A sweeping white noise reverse transition with bright, airy character and gradual onset, perfect for building tension or bridging sections.",
    durationMs: 2000,
    syncMs: 358,
    file: "reverse-whoosh.mp3",
  },
  {
    id: "sliding-trailer-whoosh",
    title: "Sliding Trailer Whoosh",
    category: "whoosh",
    description:
      "A designed swoosh that rises and falls with a pitch-shifted, stretched quality, moving quickly across the stereo field.",
    durationMs: 1627,
    syncMs: 406,
    file: "sliding-trailer-whoosh.mp3",
  },
  {
    id: "deep-bass-thump",
    title: "Deep Bass Thump",
    category: "impact",
    description:
      "A resonant low-frequency impact with a booming tone and notable decay, suitable for cinematic hits, transitions, and designed impacts on cuts.",
    durationMs: 1578,
    syncMs: 0,
    file: "deep-bass-thump.mp3",
  },
  {
    id: "hit-4",
    title: "Hit 4",
    category: "impact",
    description:
      "A sharp, percussive impact sound suitable for game hits, destruction moments, or cinematic action scenes.",
    durationMs: 497,
    syncMs: 0,
    file: "hit-4.mp3",
  },
  {
    id: "distant-bass-boom",
    title: "Distant Bass Boom",
    category: "impact",
    description: "A deep, warm low-frequency explosion with minimal attack and a long decay tail.",
    durationMs: 3320,
    syncMs: 0,
    file: "distant-bass-boom.mp3",
  },
  {
    id: "muffled-sub-drop",
    title: "Muffled Sub Drop",
    category: "impact",
    description:
      "A deep, boomy sub-bass drop with explosive impact and rich low-end energy that hits hard in the sub frequencies before decaying quickly; perfect for trap and electronic music looking for that signatu…",
    durationMs: 3239,
    syncMs: 0,
    file: "muffled-sub-drop.mp3",
  },
  {
    id: "cinematic-braam",
    title: "Fast Cinematic Braam Hit",
    category: "impact",
    description:
      "A short, punchy cinematic braaam stab with aggressive swelling dynamics and dark, resonant low-end impact, perfect for horror trailers and dramatic transitions where you need immediate visceral punch.",
    durationMs: 2299,
    syncMs: 240,
    file: "cinematic-braam.mp3",
  },
  {
    id: "metallic-riser-hit",
    title: "Metallic Riser Hit",
    category: "impact",
    description:
      "A bright, ethereal riser with alien sci-fi character that sweeps upward with crispy harmonic texture and minimal low-end body.",
    durationMs: 1925,
    syncMs: 666,
    file: "metallic-riser-hit.mp3",
  },
  {
    id: "fast-ascend-riser",
    title: "Fast Ascend Riser",
    category: "riser",
    description:
      "A quick upward-sweeping sound effect with a bright, ascending tone, rising sharply over half a second.",
    durationMs: 453,
    syncMs: 48,
    file: "fast-ascend-riser.mp3",
  },
  {
    id: "cinematic-tension-riser",
    title: "Cinematic Tension Riser",
    category: "riser",
    description:
      "A rising, tension-building cinematic sweep with a dramatic crescendo that swells from low-mid frequencies upward, creating an intense approaching threat or climactic moment perfect for trailers and a…",
    durationMs: 3833,
    syncMs: 378,
    file: "cinematic-tension-riser.mp3",
  },
  {
    id: "airy-shimmer-riser",
    title: "Airy Shimmer Riser",
    category: "riser",
    description:
      "A sweeping air sound design effect with presence in the low-mid frequencies, featuring a whooshing character that builds and transitions smoothly.",
    durationMs: 3060,
    syncMs: 248,
    file: "airy-shimmer-riser.mp3",
  },
  {
    id: "white-noise-sweep",
    title: "White Noise Sweep",
    category: "whoosh",
    description:
      "A sharp, percussive white-noise texture with a bright mid-range punch and rapid glitchy decay, sounds like a filtered noise burst or electronic percussion sweep with minimal sustain, ideal for adding …",
    durationMs: 270,
    syncMs: 0,
    file: "white-noise-sweep.mp3",
  },
  {
    id: "cinematic-sub-drop",
    title: "Cinematic Sub Drop",
    category: "riser",
    description:
      "A punchy, boomy cinematic impact with concentrated low-mid energy that hits hard and cuts through a mix.",
    durationMs: 6000,
    syncMs: 0,
    file: "cinematic-sub-drop.mp3",
  },
  {
    id: "ui-click",
    title: "UI Click",
    category: "click",
    description:
      "A clean, quick click sound suitable for button presses, menu selections, and interface interactions.",
    durationMs: 48,
    syncMs: 0,
    file: "ui-click.mp3",
  },
  {
    id: "mouse-click-crisp",
    title: "Mouse Click Crisp",
    category: "click",
    description: "A single, crisp mouse button click with a bright, percussive character.",
    durationMs: 304,
    syncMs: 0,
    file: "mouse-click-crisp.mp3",
  },
  {
    id: "soft-ui-tap",
    title: "Soft UI Tap",
    category: "click",
    description: "A gentle, tonal tap sound designed for user interface feedback.",
    durationMs: 415,
    syncMs: 0,
    file: "soft-ui-tap.mp3",
  },
  {
    id: "ui-toggle-switch-on",
    title: "UI Toggle Switch On",
    category: "click",
    description:
      "Two quick synthesized clicks with the second pitch higher, designed for toggling UI switches, checkboxes, and settings in apps and games.",
    durationMs: 212,
    syncMs: 0,
    file: "ui-toggle-switch-on.mp3",
  },
  {
    id: "ui-toggle-switch-off",
    title: "UI Toggle Switch Off",
    category: "click",
    description:
      "Two quick synthetic clicks that descend in pitch and soften, creating a precise toggle-off feedback sound for interfaces and games.",
    durationMs: 205,
    syncMs: 0,
    file: "ui-toggle-switch-off.mp3",
  },
  {
    id: "ui-submit-click",
    title: "UI Submit Click",
    category: "click",
    description: "A crisp, tonal feedback sound for confirming a button press or form submission.",
    durationMs: 276,
    syncMs: 0,
    file: "ui-submit-click.mp3",
  },
  {
    id: "modern-ui-hover",
    title: "Modern UI Hover",
    category: "click",
    description:
      "A short, bright piano-derived tone that responds to mouse hovering over interface elements.",
    durationMs: 127,
    syncMs: 0,
    file: "modern-ui-hover.mp3",
  },
  {
    id: "tick-1",
    title: "Tick 1",
    category: "click",
    description:
      "A short, crisp interface click sound suitable for button presses, menu navigation, or UI feedback in games and applications.",
    durationMs: 22,
    syncMs: 5,
    file: "tick-1.mp3",
  },
  {
    id: "short-pop",
    title: "Pop 1",
    category: "pop",
    description:
      "A sharp, percussive pop or click sound, likely made by striking a small object or snapping something rigid.",
    durationMs: 303,
    syncMs: 0,
    file: "short-pop.mp3",
  },
  {
    id: "bubble-pop-ui-tap",
    title: "Bubble Pop UI Tap",
    category: "pop",
    description:
      "A bright, snappy bubble pop sound with a quick attack and decay, ideal for game rewards, puzzle interactions, and UI feedback.",
    durationMs: 309,
    syncMs: 0,
    file: "bubble-pop-ui-tap.mp3",
  },
  {
    id: "clean-mouth-pop",
    title: "Clean Mouth Pop",
    category: "pop",
    description:
      "A quick, percussive popping sound made with the mouth, like a suction-cup release or cheek pop.",
    durationMs: 627,
    syncMs: 0,
    file: "clean-mouth-pop.mp3",
  },
  {
    id: "cartoon-pop-up-appearance",
    title: "Cartoon Pop-Up Appearance",
    category: "pop",
    description:
      "A light, whimsical pop-up sound with a playful whistle-like quality, perfect for revealing a cute character or comedic moment in animation or web media.",
    durationMs: 1485,
    syncMs: 0,
    file: "cartoon-pop-up-appearance.mp3",
  },
  {
    id: "champagne-cork-pop",
    title: "Champagne Cork Pop",
    category: "pop",
    description: "A sharp, bright pop of a champagne cork being pulled from a bottle.",
    durationMs: 667,
    syncMs: 0,
    file: "champagne-cork-pop.mp3",
  },
  {
    id: "plop-2",
    title: "Plop 2",
    category: "pop",
    description:
      "A quick, bright percussive pop or pluck sound with a short attack and minimal sustain.",
    durationMs: 359,
    syncMs: 0,
    file: "plop-2.mp3",
  },
  {
    id: "mechanical-keyboard-click",
    title: "Mechanical Keyboard Click",
    category: "typing",
    description:
      "A single keystroke from a mechanical gaming keyboard with a sharp, percussive click.",
    durationMs: 1280,
    syncMs: 0,
    file: "mechanical-keyboard-click.mp3",
  },
  {
    id: "soft-keyboard-click",
    title: "Soft Keyboard Click",
    category: "typing",
    description: "A crisp, percussive click from a single key press on a mechanical keyboard.",
    durationMs: 385,
    syncMs: 11,
    file: "soft-keyboard-click.mp3",
  },
  {
    id: "typewriter-ding",
    title: "Typewriter Ding",
    category: "typing",
    description: "A sharp, bright metallic ding that marks the end of a typewriter line.",
    durationMs: 1056,
    syncMs: 0,
    file: "typewriter-ding.mp3",
  },
  {
    id: "bright-notification-chime",
    title: "Bright Notification Chime",
    category: "notification",
    description:
      "A clean, punchy synthesizer chime with a quick attack and tonal character, designed for chat or app notifications.",
    durationMs: 689,
    syncMs: 0,
    file: "bright-notification-chime.mp3",
  },
  {
    id: "phone-notification-chime",
    title: "Phone Notification Chime",
    category: "notification",
    description:
      "A bright, tonal synthesized chime made on a KORG M1, designed as a custom phone notification alert.",
    durationMs: 1907,
    syncMs: 0,
    file: "phone-notification-chime.mp3",
  },
  {
    id: "confirm-ui-chime",
    title: "Confirm UI Chime",
    category: "notification",
    description: "A bright, tonal synth chime designed to confirm user actions in casual games.",
    durationMs: 1600,
    syncMs: 0,
    file: "confirm-ui-chime.mp3",
  },
  {
    id: "glass-ding",
    title: "Glass Ding",
    category: "notification",
    description: "A bright, crisp bell-like tone produced by tapping a sherry glass with a knife.",
    durationMs: 550,
    syncMs: 0,
    file: "glass-ding.mp3",
  },
  {
    id: "two-tone-hint-chime",
    title: "Two-Tone Hint Chime",
    category: "notification",
    description:
      "A bright, descending two-note chime that signals a helpful hint or tip in a game or application.",
    durationMs: 265,
    syncMs: 0,
    file: "two-tone-hint-chime.mp3",
  },
  {
    id: "clean-digital-error",
    title: "Clean Digital Error",
    category: "error",
    description:
      "A sharp, stuttering digital noise burst lasting half a second, designed to punctuate cuts and scene changes.",
    durationMs: 470,
    syncMs: 0,
    file: "clean-digital-error.mp3",
  },
  {
    id: "wrong-answer-buzzer",
    title: "Wrong Answer Buzzer Short",
    category: "error",
    description:
      "A sharp, buzzing tone that sounds like a game show buzzer indicating an incorrect answer.",
    durationMs: 279,
    syncMs: 0,
    file: "wrong-answer-buzzer.mp3",
  },
  {
    id: "error-beep",
    title: "Error Beep",
    category: "error",
    description:
      "A short, low-pitched electronic beep with a negative character, ideal for error alerts and failure notifications in UI or game contexts.",
    durationMs: 420,
    syncMs: 0,
    file: "error-beep.mp3",
  },
  {
    id: "digital-glitch-transition",
    title: "Glitchy Digital Transition",
    category: "glitch",
    description: "A sharp, stuttering electronic burst with a bright, glitchy character.",
    durationMs: 344,
    syncMs: 0,
    file: "digital-glitch-transition.mp3",
  },
  {
    id: "vhs-glitch",
    title: "Analog Glitch from VHS",
    category: "glitch",
    description:
      "A sharp, glitchy electrical burst with metallic texture and minimal sustain, crispy high-mid frequencies around 1.8 kHz create that characteristic tape/VHS artifact quality, while extreme crest factor…",
    durationMs: 1206,
    syncMs: 0,
    file: "vhs-glitch.mp3",
  },
  {
    id: "sci-fi-glitch-blip",
    title: "Sci-Fi Glitch Blip",
    category: "glitch",
    description:
      "A short, buzzy electronic impulse with a glitchy character, ideal for sci-fi interface feedback or digital transition accents in games and video.",
    durationMs: 531,
    syncMs: 70,
    file: "sci-fi-glitch-blip.mp3",
  },
  {
    id: "finger-snap",
    title: "Clean Finger Snap",
    category: "accent",
    description:
      "A crisp, articulate finger snap with a bright click character and minimal decay, perfect for adding rhythmic texture and percussive definition to sparse arrangements.",
    durationMs: 318,
    syncMs: 0,
    file: "finger-snap.mp3",
  },
  {
    id: "vinyl-rewind",
    title: "Dark Vinyl Rewind",
    category: "accent",
    description:
      "A dark, gritty reverse rewind effect with vinyl tape character and scratchy texture, perfect for transitions and creative sound design.",
    durationMs: 515,
    syncMs: 0,
    file: "vinyl-rewind.mp3",
  },
  {
    id: "vinyl-scratch",
    title: "Vinyl Scratch",
    category: "accent",
    description:
      "A sharp, percussive record scratch with crispy mid-range texture and quick attack, perfect for adding vinyl turntable character and DJ-style transitions to production.",
    durationMs: 804,
    syncMs: 0,
    file: "vinyl-scratch.mp3",
  },
  {
    id: "sparkle-1",
    title: "Sparkle 1",
    category: "accent",
    description:
      "A shimmering, ethereal theremin-like tone with a ghostly wobble, perfect for magical sparkles, sci-fi UI elements, or supernatural effects in games and video.",
    durationMs: 1304,
    syncMs: 0,
    file: "sparkle-1.mp3",
  },
  {
    id: "bah-dum-tss-sting",
    title: "Bah Dum Tss Sting",
    category: "accent",
    description:
      "The classic comedic drum fill and cymbal crash used to punctuate a joke or punchline.",
    durationMs: 2870,
    syncMs: 102,
    file: "bah-dum-tss-sting.mp3",
  },
  {
    id: "camera-shutter-snap",
    title: "Camera Shutter Snap",
    category: "misc",
    description: "A crisp mechanical camera shutter click with a bright, metallic character.",
    durationMs: 540,
    syncMs: 0,
    file: "camera-shutter-snap.mp3",
  },
  {
    id: "book-page-flip",
    title: "Book Page Flip 3",
    category: "misc",
    description:
      "A crisp, dry sound of pages being turned or flipped through a book, with multiple quick rustling articulations.",
    durationMs: 1215,
    syncMs: 499,
    file: "book-page-flip.mp3",
  },
  {
    id: "paper-rip",
    title: "Paper Rip",
    category: "misc",
    description: "A quick, crisp tearing sound of tissue paper being ripped.",
    durationMs: 430,
    syncMs: 0,
    file: "paper-rip.mp3",
  },
  {
    id: "cash-register-closing",
    title: "Cash Register Closing",
    category: "misc",
    description:
      "A mechanical cash register drawer sliding shut with a series of clicks and mechanical settling sounds.",
    durationMs: 1884,
    syncMs: 866,
    file: "cash-register-closing.mp3",
  },
];

const SFX_ALIASES: Readonly<Record<"hit" | "whoosh", string>> = {
  hit: "deep-bass-thump",
  whoosh: "air-whoosh",
};

const byId = new Map<string, SfxCatalogEntry>(SFX_CATALOG.map((entry) => [entry.id, entry]));

export function resolveSfxEntry(sound: SoundEffect): SfxCatalogEntry {
  const canonical = sound in SFX_ALIASES ? SFX_ALIASES[sound as keyof typeof SFX_ALIASES] : sound;
  const entry = byId.get(canonical);
  if (!entry) throw new Error(`Unknown sound effect: ${sound}`);
  return entry;
}

export function sfxFileName(sound: SoundEffect): string {
  return resolveSfxEntry(sound).file;
}

export const soundDurationMs = Object.fromEntries([
  ...SFX_CATALOG.map((entry) => [entry.id, entry.durationMs] as const),
  ...Object.entries(SFX_ALIASES).map(
    ([alias, target]) => [alias, byId.get(target)!.durationMs] as const,
  ),
]) as Readonly<Record<SoundEffect, number>>;

export const soundSyncMs = Object.fromEntries([
  ...SFX_CATALOG.map((entry) => [entry.id, entry.syncMs] as const),
  ...Object.entries(SFX_ALIASES).map(
    ([alias, target]) => [alias, byId.get(target)!.syncMs] as const,
  ),
]) as Readonly<Record<SoundEffect, number>>;
