import { useEffect, useRef, useState } from "react";
import { useDitherBackdropEnabled } from "~/ditherBackdropStore";
import { observeResize } from "~/lib/observeResize";

const CELL_PX = 3;
const DOT_RADIUS_PX = 1.15;
const SCENE_SRC = "/chat/dither-scene.jpg?v=4";

const BAYER_8 = Uint8Array.from(
  [
    0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60,
    28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47,
    7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21,
  ],
  (value) => Math.round(((value + 0.5) / 64) * 255),
);

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

export function ditherScenePixels(
  source: Uint8ClampedArray,
  cols: number,
  rows: number,
  isDark: boolean,
): Uint8ClampedArray<ArrayBuffer> {
  const pixels = new Uint8ClampedArray(new ArrayBuffer(cols * rows * 4));
  if (cols <= 0 || rows <= 0) return pixels;

  for (let row = 0; row < rows; row += 1) {
    const v = (row + 0.5) / rows;
    const bottomFade = 1 - smoothstep(0.56, 0.92, v);
    if (bottomFade <= 0) continue;

    const bayerRow = (row & 7) * 8;
    for (let col = 0; col < cols; col += 1) {
      const index = row * cols + col;
      const offset = index * 4;
      if (source[offset + 3] === 0) continue;

      const sr = source[offset]!;
      const sg = source[offset + 1]!;
      const sb = source[offset + 2]!;
      const lum = (0.2126 * sr + 0.7152 * sg + 0.0722 * sb) / 255;

      const tone = isDark ? smoothstep(0.06, 0.88, lum) : smoothstep(0.1, 0.9, 1 - lum * 0.85);
      const density = Math.round(255 * 0.88 * tone * bottomFade);
      const threshold = BAYER_8[bayerRow + (col & 7)]!;
      if (density <= threshold) continue;

      const saturationBoost = 1.15;
      const gray = lum * 255;
      const lift = isDark ? 0.9 : 0.85;
      const r = clampByte((gray + (sr - gray) * saturationBoost) * lift);
      const g = clampByte((gray + (sg - gray) * saturationBoost) * lift);
      const b = clampByte((gray + (sb - gray) * saturationBoost) * lift);
      const alpha = clampByte(255 * (0.48 + 0.52 * bottomFade) * (0.58 + 0.42 * tone));

      pixels[offset] = r;
      pixels[offset + 1] = g;
      pixels[offset + 2] = b;
      pixels[offset + 3] = alpha;
    }
  }

  return pixels;
}

function loadSceneImage(src: string): Promise<HTMLImageElement | null> {
  const image = new Image();
  image.decoding = "async";
  image.src = src;
  return image.decode().then(
    () => image,
    () => null,
  );
}

function sampleSceneCover(
  image: HTMLImageElement,
  cols: number,
  rows: number,
): Uint8ClampedArray | null {
  const offscreen = document.createElement("canvas");
  offscreen.width = cols;
  offscreen.height = rows;
  const ctx = offscreen.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  const imageAspect = image.naturalWidth / Math.max(1, image.naturalHeight);
  const targetAspect = cols / Math.max(1, rows);
  let drawWidth = cols;
  let drawHeight = rows;
  let offsetX = 0;
  let offsetY = 0;

  if (targetAspect > imageAspect) {
    drawHeight = cols / imageAspect;
    offsetY = (rows - drawHeight) * 0.35;
  } else {
    drawWidth = rows * imageAspect;
    offsetX = (cols - drawWidth) / 2;
  }

  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, offsetX, offsetY, drawWidth, drawHeight);
  const data = ctx.getImageData(0, 0, cols, rows).data;
  offscreen.width = 0;
  offscreen.height = 0;
  return data;
}

function readIsDark(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.classList.contains("dark");
}

export function VanillaDitherBackdrop() {
  const enabled = useDitherBackdropEnabled();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<HTMLImageElement | null>(null);
  const [isDark, setIsDark] = useState(readIsDark);
  const [ready, setReady] = useState(false);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to root dark class mutations
  useEffect(() => {
    const sync = () => setIsDark(readIsDark());
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, []);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- decodes scene image and draws static color Bayer dither canvas on resize and theme changes
  useEffect(() => {
    if (!enabled) return;
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    let cancelled = false;

    const paint = () => {
      const image = sceneRef.current;
      if (!image || cancelled) return;
      const rect = container.getBoundingClientRect();
      const cols = Math.ceil(rect.width / CELL_PX);
      const rows = Math.ceil(rect.height / CELL_PX);
      if (cols <= 0 || rows <= 0) return;

      const sampled = sampleSceneCover(image, cols, rows);
      if (!sampled) return;

      canvas.width = cols;
      canvas.height = rows;
      canvas.style.width = `${cols * CELL_PX}px`;
      canvas.style.height = `${rows * CELL_PX}px`;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const pixels = ditherScenePixels(sampled, cols, rows, isDark);
      ctx.putImageData(new ImageData(pixels, cols, rows), 0, 0);
      setReady(true);
    };

    if (sceneRef.current) {
      paint();
    } else {
      void loadSceneImage(SCENE_SRC).then((image) => {
        if (cancelled || !image) return;
        sceneRef.current = image;
        paint();
      });
    }

    const stopResize = observeResize(container, paint);
    return () => {
      cancelled = true;
      stopResize();
    };
  }, [enabled, isDark]);

  if (!enabled) return null;

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      data-vanilla-dither-backdrop=""
      data-ready={ready ? "true" : "false"}
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden opacity-0 transition-opacity duration-500 ease-out select-none data-[ready=true]:opacity-100 contrast-more:hidden forced-colors:hidden motion-reduce:transition-none"
    >
      <img
        src={SCENE_SRC}
        alt=""
        className="absolute inset-0 size-full object-cover object-[center_35%] opacity-14 brightness-75 dark:opacity-18 dark:brightness-70"
        style={{
          maskImage: "linear-gradient(to bottom, #000 0%, #000 44%, transparent 84%)",
        }}
      />
      <canvas
        ref={canvasRef}
        className="absolute top-0 left-0 opacity-62 dark:opacity-66 [image-rendering:pixelated]"
        style={{
          position: "absolute",
          pointerEvents: "none",
          maskImage: `radial-gradient(circle at center, #000 ${DOT_RADIUS_PX}px, transparent ${DOT_RADIUS_PX + 0.35}px)`,
          maskSize: `${CELL_PX}px ${CELL_PX}px`,
          maskRepeat: "repeat",
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            "linear-gradient(to top, var(--background) 0%, color-mix(in srgb, var(--background) 82%, transparent) 28%, color-mix(in srgb, var(--background) 18%, transparent) 100%)",
        }}
      />
    </div>
  );
}
