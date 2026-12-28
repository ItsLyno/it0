const CELL_PX = 3;
const SCENE_SRC = "/dither-scene.jpg";

const BRAND_MARK_PATH =
  "M298 261H417Q423 261 423 267V377Q423 383 417 383H298Q292 383 292 377V267Q292 261 298 261ZM298 424H417Q423 424 423 430V645C423 675 440 693 470 693H519V468H441V356H519V261H649V350H1115C1192 350 1243 402 1243 478V672C1243 748 1185 805 1108 805H425C348 805 292 748 292 672V430Q292 424 298 424ZM649 468V645C649 675 665 693 695 693H758V468ZM928 468C898 468 881 486 881 516V645C881 675 898 691 928 691H1070C1100 691 1117 675 1117 645V516C1117 486 1100 468 1070 468Z";

const BAYER_8 = Uint8Array.from(
  [
    0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60,
    28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47,
    7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21,
  ],
  (value) => Math.round(((value + 0.5) / 64) * 255),
);

interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function parseHexColor(input: string, fallback: Rgb): Rgb {
  const cleaned = input.trim().replace(/^#/, "");
  if (cleaned.length !== 6) return fallback;
  const num = Number.parseInt(cleaned, 16);
  if (Number.isNaN(num)) return fallback;
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function readThemePalette() {
  const style = getComputedStyle(document.documentElement);
  const isDark = document.documentElement.dataset.theme !== "light";
  const brand = parseHexColor(style.getPropertyValue("--brand"), { r: 226, g: 207, b: 162 });
  const dots = parseHexColor(style.getPropertyValue("--dots"), { r: 122, g: 108, b: 76 });
  const dotsHi = parseHexColor(style.getPropertyValue("--dots-hi"), { r: 196, g: 175, b: 126 });
  return { isDark, brand, dots, dotsHi };
}

function hash2d(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2d(ix, iy, seed);
  const b = hash2d(ix + 1, iy, seed);
  const c = hash2d(ix, iy + 1, seed);
  const d = hash2d(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, seed: number): number {
  let sum = 0;
  let amp = 0.54;
  let freq = 1;
  for (let i = 0; i < 4; i += 1) {
    sum += amp * valueNoise(x * freq, y * freq, seed + i * 17);
    freq *= 2.02;
    amp *= 0.48;
  }
  return sum;
}

let cachedScenePromise: Promise<HTMLImageElement | null> | null = null;

function loadSceneImage(): Promise<HTMLImageElement | null> {
  if (!cachedScenePromise) {
    cachedScenePromise = new Promise((resolve) => {
      const img = new Image();
      img.decoding = "async";
      img.src = SCENE_SRC;
      img.decode().then(
        () => resolve(img),
        () => resolve(null),
      );
    });
  }
  return cachedScenePromise;
}

function sampleImageCover(
  image: HTMLImageElement,
  cols: number,
  rows: number,
  verticalAnchor: number,
): Uint8ClampedArray | null {
  const offscreen = document.createElement("canvas");
  offscreen.width = cols;
  offscreen.height = rows;
  const ctx = offscreen.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  const imgAspect = image.naturalWidth / Math.max(1, image.naturalHeight);
  const targetAspect = cols / Math.max(1, rows);
  let drawWidth = cols;
  let drawHeight = rows;
  let offsetX = 0;
  let offsetY = 0;

  if (targetAspect > imgAspect) {
    drawHeight = cols / imgAspect;
    offsetY = (rows - drawHeight) * verticalAnchor;
  } else {
    drawWidth = rows * imgAspect;
    offsetX = (cols - drawWidth) / 2;
  }

  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, offsetX, offsetY, drawWidth, drawHeight);
  const data = ctx.getImageData(0, 0, cols, rows).data;
  offscreen.width = 0;
  offscreen.height = 0;
  return data;
}

function sizeCanvasToContainer(canvas: HTMLCanvasElement, cellPx: number) {
  const rect = canvas.getBoundingClientRect();
  const cols = Math.ceil(rect.width / cellPx);
  const rows = Math.ceil(rect.height / cellPx);
  if (cols <= 0 || rows <= 0) return null;
  canvas.width = cols;
  canvas.height = rows;
  return { cols, rows };
}

function paintHeroScene(canvas: HTMLCanvasElement, image: HTMLImageElement | null) {
  const dims = sizeCanvasToContainer(canvas, CELL_PX);
  if (!dims) return;
  const { cols, rows } = dims;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const { isDark, dots, dotsHi } = readThemePalette();
  const sampled = image ? sampleImageCover(image, cols, rows, 0.34) : null;
  const pixels = new Uint8ClampedArray(cols * rows * 4);

  for (let row = 0; row < rows; row += 1) {
    const v = (row + 0.5) / rows;
    const bottomFade = 1 - smoothstep(0.58, 0.98, v);
    if (bottomFade <= 0) continue;
    const bayerRow = (row & 7) * 8;

    for (let col = 0; col < cols; col += 1) {
      const u = (col + 0.5) / cols;
      const offset = (row * cols + col) * 4;
      let lum = 0;
      if (sampled) {
        const sr = sampled[offset] ?? 0;
        const sg = sampled[offset + 1] ?? 0;
        const sb = sampled[offset + 2] ?? 0;
        lum = (0.2126 * sr + 0.7152 * sg + 0.0722 * sb) / 255;
      }

      const cloud = fbm(u * 4.2, v * 3.1, 11);
      const tone = smoothstep(0.08, 0.86, lum * 0.85 + cloud * 0.32);
      const density = Math.round(255 * (isDark ? 0.8 : 0.66) * tone * bottomFade);
      const threshold = BAYER_8[bayerRow + (col & 7)] ?? 128;
      if (density <= threshold) continue;

      const highlight = smoothstep(0.42, 0.9, lum);
      const r = clampByte(dots.r * (1 - highlight) + dotsHi.r * highlight);
      const g = clampByte(dots.g * (1 - highlight) + dotsHi.g * highlight);
      const b = clampByte(dots.b * (1 - highlight) + dotsHi.b * highlight);
      const alpha = clampByte(255 * (isDark ? 0.82 : 0.72) * (0.42 + 0.58 * bottomFade));

      pixels[offset] = r;
      pixels[offset + 1] = g;
      pixels[offset + 2] = b;
      pixels[offset + 3] = alpha;
    }
  }

  ctx.putImageData(new ImageData(pixels, cols, rows), 0, 0);
}

function paintDotField(canvas: HTMLCanvasElement) {
  const dims = sizeCanvasToContainer(canvas, CELL_PX);
  if (!dims) return;
  const { cols, rows } = dims;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const { isDark, brand, dots } = readThemePalette();
  const seed = Number.parseInt(canvas.dataset.seed ?? "7", 10) || 7;
  const mode = canvas.dataset.dotField ?? "stage";
  const pixels = new Uint8ClampedArray(cols * rows * 4);

  for (let row = 0; row < rows; row += 1) {
    const v = (row + 0.5) / rows;
    const bayerRow = (row & 7) * 8;
    for (let col = 0; col < cols; col += 1) {
      const u = (col + 0.5) / cols;
      const n = fbm(u * 4.4, v * 3.4, seed);
      const edgeWeight =
        mode === "card"
          ? smoothstep(0.18, 0.76, Math.hypot((u - 0.5) * 1.15, (v - 0.5) * 1.45))
          : 0.45 + 0.55 * smoothstep(0.15, 0.85, Math.abs(u - 0.5) * 1.4 + Math.abs(v - 0.5));
      const energy = smoothstep(0.28, 0.76, n * 0.78 + edgeWeight * 0.42);
      const density = Math.round(255 * (isDark ? 0.72 : 0.62) * energy);
      const threshold = BAYER_8[bayerRow + (col & 7)] ?? 128;
      if (density <= threshold) continue;

      const mix = smoothstep(0.42, 0.88, n);
      const offset = (row * cols + col) * 4;
      pixels[offset] = clampByte(dots.r * (1 - mix) + brand.r * mix);
      pixels[offset + 1] = clampByte(dots.g * (1 - mix) + brand.g * mix);
      pixels[offset + 2] = clampByte(dots.b * (1 - mix) + brand.b * mix);
      pixels[offset + 3] = clampByte(255 * (isDark ? 0.66 : 0.58) * (0.45 + 0.55 * energy));
    }
  }

  ctx.putImageData(new ImageData(pixels, cols, rows), 0, 0);
}

function paintFooterMonument(canvas: HTMLCanvasElement, image: HTMLImageElement | null) {
  const dims = sizeCanvasToContainer(canvas, CELL_PX);
  if (!dims) return;
  const { cols, rows } = dims;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const { isDark, dots, dotsHi } = readThemePalette();
  const markCanvas = document.createElement("canvas");
  markCanvas.width = cols;
  markCanvas.height = rows;
  const markCtx = markCanvas.getContext("2d", { willReadFrequently: true });
  if (!markCtx) return;

  const markAspect = 951 / 544;
  const targetWidth = cols * 0.92;
  const targetHeight = Math.min(rows * 0.86, targetWidth / markAspect);
  const drawWidth = targetHeight * markAspect;
  const scale = drawWidth / 951;
  const offsetX = (cols - drawWidth) / 2;
  const offsetY = rows * 0.1;

  markCtx.save();
  markCtx.translate(offsetX, offsetY);
  markCtx.scale(scale, scale);
  markCtx.translate(-292, -261);
  markCtx.fillStyle = "#ffffff";
  const markPath = new Path2D(BRAND_MARK_PATH);
  // oxlint-disable-next-line unicorn/no-array-fill-with-reference-type -- Canvas2D fill(), not Array.prototype.fill().
  markCtx.fill(markPath, "evenodd");
  markCtx.restore();

  const markData = markCtx.getImageData(0, 0, cols, rows).data;
  markCanvas.width = 0;
  markCanvas.height = 0;

  const sceneData = image ? sampleImageCover(image, cols, rows, 0.22) : null;
  const pixels = new Uint8ClampedArray(cols * rows * 4);

  for (let row = 0; row < rows; row += 1) {
    const v = (row + 0.5) / rows;
    const bayerRow = (row & 7) * 8;
    const topFade = smoothstep(0.0, 0.16, v);
    const horizonReveal = smoothstep(0.32, 0.82, v);

    for (let col = 0; col < cols; col += 1) {
      const u = (col + 0.5) / cols;
      const offset = (row * cols + col) * 4;
      const threshold = BAYER_8[bayerRow + (col & 7)] ?? 128;

      let sceneLum = 0;
      if (sceneData) {
        const sr = sceneData[offset] ?? 0;
        const sg = sceneData[offset + 1] ?? 0;
        const sb = sceneData[offset + 2] ?? 0;
        sceneLum = (0.2126 * sr + 0.7152 * sg + 0.0722 * sb) / 255;
      }

      const sceneStrength = smoothstep(0.14, 0.88, sceneLum) * horizonReveal;
      const markAlpha = (markData[offset + 3] ?? 0) / 255;
      const grain = fbm(u * 5.2, v * 3.4, 29);

      if (sceneStrength > 0.24) {
        const sceneDensity = Math.round(255 * sceneStrength * (isDark ? 0.92 : 0.72));
        if (sceneDensity > threshold) {
          const shade = isDark
            ? clampByte(115 + sceneLum * 125)
            : clampByte(70 + (1 - sceneLum) * 90);
          pixels[offset] = shade;
          pixels[offset + 1] = clampByte(shade * 0.97);
          pixels[offset + 2] = clampByte(shade * 1.02);
          pixels[offset + 3] = clampByte(255 * (isDark ? 0.85 : 0.65));
          continue;
        }
      }

      if (markAlpha > 0.15) {
        const verticalGradient = smoothstep(0.04, 0.86, v);
        const markDensity = Math.round(
          212 * markAlpha * topFade * (0.28 + 0.58 * verticalGradient + 0.14 * grain),
        );
        if (markDensity > threshold) {
          const hi = smoothstep(0.35, 0.92, verticalGradient);
          pixels[offset] = clampByte(dots.r * (1 - hi) + dotsHi.r * hi);
          pixels[offset + 1] = clampByte(dots.g * (1 - hi) + dotsHi.g * hi);
          pixels[offset + 2] = clampByte(dots.b * (1 - hi) + dotsHi.b * hi);
          pixels[offset + 3] = clampByte(255 * (isDark ? 0.92 : 0.82));
        }
      }
    }
  }

  ctx.putImageData(new ImageData(pixels, cols, rows), 0, 0);
}

export function initDitherCanvases() {
  const heroCanvas = document.querySelector<HTMLCanvasElement>("[data-hero-dither]");
  const fieldCanvases = Array.from(
    document.querySelectorAll<HTMLCanvasElement>("[data-dot-field]"),
  );
  const footerCanvas = document.querySelector<HTMLCanvasElement>("[data-footer-monument]");

  let sceneImage: HTMLImageElement | null = null;
  let scheduled = false;

  const paintAll = () => {
    scheduled = false;
    if (heroCanvas) paintHeroScene(heroCanvas, sceneImage);
    for (const canvas of fieldCanvases) paintDotField(canvas);
    if (footerCanvas) paintFooterMonument(footerCanvas, sceneImage);
  };

  const schedulePaint = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(paintAll);
  };

  schedulePaint();

  void loadSceneImage().then((image) => {
    if (!image) return;
    sceneImage = image;
    schedulePaint();
  });

  const resizeObserver = new ResizeObserver(schedulePaint);
  if (heroCanvas) resizeObserver.observe(heroCanvas);
  for (const canvas of fieldCanvases) resizeObserver.observe(canvas);
  if (footerCanvas) resizeObserver.observe(footerCanvas);

  const themeObserver = new MutationObserver(schedulePaint);
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
}
