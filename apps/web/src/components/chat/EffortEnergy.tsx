import { useEffect, useRef } from "react";

import { cn } from "~/lib/utils";

const ROWS = 5;
const WAVE_DELAY_MS = 90;
const AFTERGLOW_MS = 900;
const PEAK_FRAME_MS = 40;
const FRONT_WIDTH = 0.22;

const clamp = (value: number) => Math.min(1, Math.max(0, value));

function hash(column: number, row: number) {
  const value = Math.sin(column * 127.1 + row * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function waveDuration(fraction: number) {
  return 450 + fraction * 750;
}

function drawEnergy(
  context: CanvasRenderingContext2D,
  input: {
    width: number;
    height: number;
    scale: number;
    energy: string;
    surface: string;
    fraction: number;
    peak: boolean;
    waveProgress: number;
    waveMs: number;
    elapsed: number;
    now: number;
  },
) {
  const { width, height, scale, fraction, peak, waveProgress, waveMs, elapsed, now } = input;
  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.clearRect(0, 0, width, height);
  const cell = height / ROWS;
  const gap = cell * 0.2;
  const end = Math.max(cell, width * fraction);
  const columns = Math.ceil(end / cell);
  const seconds = now / 1000;
  for (let row = 0; row < ROWS; row += 1) {
    const rowSeed = hash(row, 91);
    const waves = 2 + Math.floor(rowSeed * 3);
    const speed = 0.7 + hash(row, 17) * 0.9;
    for (let column = 0; column < columns; column += 1) {
      const seed = hash(column, row);
      const x = column * cell;
      const y = row * cell;
      const along = clamp((x + cell / 2) / end);
      const distance = 1 - along;
      const behindFront = waveProgress * (1 + FRONT_WIDTH) - distance + (seed - 0.5) * 0.08;
      if (behindFront < 0) continue;
      const charge = peak ? 1 : 1 - clamp((elapsed - distance * waveMs) / AFTERGLOW_MS);
      if (charge <= 0) continue;
      const front = waveProgress < 1 ? clamp(1 - behindFront / FRONT_WIDTH) : 0;
      const travel = distance * waves - seconds * speed + rowSeed * 7;
      const pulse = (1 - (travel - Math.floor(travel))) ** 5;
      const presence = charge * (0.45 + 0.55 * along);
      const light = Math.max(front * (0.7 + 0.3 * seed), pulse * (0.35 + 0.5 * along), 0.12);

      context.globalAlpha = 0.9 * charge;
      context.fillStyle = input.surface;
      context.fillRect(x, y, cell, cell);
      context.globalAlpha = presence * (0.4 + 0.6 * seed);
      context.fillStyle = input.energy;
      context.fillRect(x + gap / 2, y + gap / 2, cell - gap, cell - gap);
      context.globalAlpha = charge * light;
      context.fillStyle = "white";
      context.fillRect(x + gap / 2, y + gap / 2, cell - gap, cell - gap);
    }
  }
  context.globalAlpha = 1;
}

export function EffortEnergy(props: { fraction: number; raised: boolean }) {
  const { fraction, raised } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const peak = fraction === 1;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- paints a canvas on animation frames, which React cannot render
  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    const view = canvas?.ownerDocument.defaultView;
    if (!canvas || !context || !view || (!raised && !peak)) return;
    const still = view.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still && !peak) return;
    const { clientWidth: width, clientHeight: height } = canvas;
    const scale = view.devicePixelRatio;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const style = view.getComputedStyle(canvas);
    const energy = style.color;
    const surface = style.borderTopColor;
    const waveMs = waveDuration(fraction);
    let startedAt: number | undefined;
    let paintedAt = 0;
    let frame = 0;
    const paint = (now: number) => {
      startedAt ??= now;
      const elapsed = now - startedAt - WAVE_DELAY_MS;
      const waveProgress = raised && !still ? clamp(elapsed / waveMs) : 1;
      const settled = waveProgress === 1;
      if (!settled || !peak || now - paintedAt >= PEAK_FRAME_MS) {
        paintedAt = now;
        drawEnergy(context, {
          width,
          height,
          scale,
          energy,
          surface,
          fraction,
          peak,
          waveProgress,
          waveMs,
          elapsed,
          now,
        });
      }
      if (!still && (peak || elapsed < waveMs + AFTERGLOW_MS)) {
        frame = view.requestAnimationFrame(paint);
      }
    };
    frame = view.requestAnimationFrame(paint);
    return () => view.cancelAnimationFrame(frame);
  }, [fraction, peak, raised]);

  return (
    <canvas
      ref={canvasRef}
      data-effort-energy
      className={cn(
        "absolute inset-0 size-full border-background text-primary transition-opacity duration-300",
        raised || peak ? "opacity-100" : "opacity-0",
      )}
    />
  );
}
