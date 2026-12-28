import { toServerClock } from "@t3tools/client-runtime/clock";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { type PointerEvent, useEffect, useRef, useState } from "react";

import { observeResize } from "~/lib/observeResize";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { cn } from "~/lib/utils";

const CELL_CSS_PX = 4;
export const VIDEO_DITHER_REVEAL_MS = 760;

const VERTEX_SHADER = `
attribute vec2 a_position;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `
precision highp float;

uniform vec2 u_resolution;
uniform float u_time;
uniform float u_cellPx;
uniform float u_reveal;
uniform vec2 u_pointer;

const float TAU = 6.28318530718;

float bayer2(vec2 p) {
  vec2 c = mod(floor(p), 2.0);
  return mod(c.x * 2.0 + c.y * 3.0, 4.0) / 4.0;
}

float bayer8(vec2 p) {
  return bayer2(p)
    + 0.25 * bayer2(floor(p * 0.5))
    + 0.0625 * bayer2(floor(p * 0.25))
    + (0.5 / 64.0);
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution.xy;
  vec2 aspect = u_resolution.x > u_resolution.y
    ? vec2(u_resolution.x / u_resolution.y, 1.0)
    : vec2(1.0, u_resolution.y / u_resolution.x);
  vec2 p = (uv - 0.5) * 2.0 * aspect;

  vec2 boxHalf = aspect;
  float cornerRadius = 0.12;
  vec2 q = abs(p) - boxHalf + cornerRadius;
  float d = min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - cornerRadius;

  float px = 2.0 / min(u_resolution.x, u_resolution.y);
  float shapeMask = 1.0 - smoothstep(-px * 1.25, px * 1.25, d);

  vec2 pn = p / boxHalf;
  vec2 gradD = normalize(sign(pn) * pow(abs(pn) + 0.0001, vec2(3.0)));

  float edgeDist = max(-d, 0.0);
  float vignette = smoothstep(0.0, 0.095, edgeDist) * shapeMask;
  float bevelZone = 1.0 - smoothstep(0.0, 0.30, edgeDist);
  float bevelPull = pow(bevelZone, 2.1) * 0.42;

  float tau = TAU * fract(u_time / 5.0);
  float orbitAngle = tau + 0.73;

  vec2 pSample = p - u_pointer * 0.14;
  vec2 pRefract = pSample + gradD * bevelPull;

  float kx = 1.95;
  float ky = 0.42 + 1.62 * cos(orbitAngle);

  vec2 orbitPos = vec2(cos(orbitAngle - 0.35), sin(orbitAngle + 0.45)) * 0.55;
  float distOrbit = length(pRefract - orbitPos);
  float liquidWarp = 0.28 * sin(pRefract.x * 2.1 - pRefract.y * 1.6 + tau)
                   + 0.22 * exp(-distOrbit * distOrbit * 2.2);

  float basePhi = kx * pRefract.x + ky * pRefract.y + liquidWarp - 3.0 * tau + 0.72;

  float disp = 0.055 + 0.46 * pow(bevelZone, 1.5);
  float radialDisp = dot(gradD, vec2(0.35, 0.65)) * 0.16 * bevelZone;

  float phiR = basePhi + disp + radialDisp;
  float phiG = basePhi;
  float phiB = basePhi - disp - radialDisp;

  vec3 wave = 0.5 + 0.5 * cos(vec3(phiR, phiG, phiB));
  vec3 lum = pow(wave, vec3(2.35));
  vec3 spec = pow(wave, vec3(7.5)) * 0.20;
  vec3 energy = clamp(lum * 0.86 + spec, 0.0, 1.15);

  vec2 cellCoord = gl_FragCoord.xy / max(u_cellPx, 1.0);
  vec2 cellId = floor(cellCoord);
  vec2 cellLocal = fract(cellCoord) - 0.5;
  float threshold = bayer8(cellId);

  float energyPeak = max(energy.r, max(energy.g, energy.b));
  float revealEased = u_reveal * u_reveal * (3.0 - 2.0 * u_reveal);
  float revealCut = revealEased * 1.28;

  vec3 ditheredChannels = smoothstep(
    vec3(threshold - 0.11),
    vec3(threshold + 0.11),
    clamp(energy * 1.12 + 0.05, 0.0, 1.0) - revealCut
  );
  float ditherMask = smoothstep(
    threshold - 0.10,
    threshold + 0.10,
    clamp(energyPeak * 1.14 + 0.04, 0.0, 1.0) - revealCut
  );

  float dotRadius = mix(0.28, 0.43, clamp(energyPeak, 0.0, 1.0));
  float dotAa = max(1.0 / max(u_cellPx, 1.0), 0.06);
  float dotShape = 1.0 - smoothstep(dotRadius - dotAa, dotRadius + dotAa, length(cellLocal));

  float backdropFade = 1.0 - smoothstep(0.0, 0.7, revealEased);
  float gridDot = dotShape * 0.075 * backdropFade;

  vec3 litDots = dotShape * mix(vec3(ditherMask), ditheredChannels, 0.55) * (0.28 + energy * 0.92);
  vec3 interDotGlow = energy * 0.18 * (1.0 - smoothstep(0.0, 0.85, revealEased));
  vec3 glassFloor = vec3(0.016, 0.017, 0.021) * smoothstep(0.0, 0.22, edgeDist) * backdropFade;
  vec3 color = (litDots + vec3(gridDot) + interDotGlow + glassFloor) * vignette;

  color *= vec3(0.97, 0.98, 1.02);
  color = clamp(color, 0.0, 1.0);

  float alpha = clamp(
    max(backdropFade, max(ditherMask * dotShape, energyPeak * 0.65 * (1.0 - revealEased))),
    0.0,
    1.0
  ) * (1.0 - smoothstep(0.82, 1.0, revealEased));

  gl_FragColor = vec4(color * alpha, alpha);
}
`;

export function bayer8Threshold(col: number, row: number): number {
  const bayer2 = (x: number, y: number) => {
    const cx = ((Math.floor(x) % 2) + 2) % 2;
    const cy = ((Math.floor(y) % 2) + 2) % 2;
    return ((cx * 2 + cy * 3) % 4) / 4;
  };
  return (
    bayer2(col, row) +
    0.25 * bayer2(Math.floor(col * 0.5), Math.floor(row * 0.5)) +
    0.0625 * bayer2(Math.floor(col * 0.25), Math.floor(row * 0.25)) +
    0.5 / 64
  );
}

export function ditherRevealMask(
  energy: number,
  col: number,
  row: number,
  revealProgress: number,
): number {
  const clampedReveal = Math.min(1, Math.max(0, revealProgress));
  if (clampedReveal >= 1) return 0;
  const eased = clampedReveal * clampedReveal * (3 - 2 * clampedReveal);
  const density = Math.min(1, Math.max(0, energy * 1.14 + 0.04)) - eased * 1.28;
  const threshold = bayer8Threshold(col, row);
  const edge0 = threshold - 0.1;
  const edge1 = threshold + 0.1;
  const t = Math.min(1, Math.max(0, (density - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function formatElapsedClock(elapsedMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1_000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function VideoElapsedClock(props: {
  readonly startedAt: string;
  readonly environmentId: EnvironmentId;
  readonly className?: string;
}) {
  const view = useOwnerWindow();
  const [now, setNow] = useState(() => Date.now());
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- ticks once per second while video generation is active
  useEffect(() => {
    const id = view.setInterval(() => setNow(Date.now()), 1_000);
    return () => view.clearInterval(id);
  }, [view]);
  const startedAtMs = Date.parse(props.startedAt);
  if (!Number.isFinite(startedAtMs)) return null;
  const elapsedMs = Math.max(0, toServerClock(props.environmentId, now) - startedAtMs);
  return (
    <span className={cn("tabular-nums", props.className)}>{formatElapsedClock(elapsedMs)}</span>
  );
}

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function mountVideoDitherCanvas(
  canvas: HTMLCanvasElement,
  revealingRef: { current: boolean },
  onRevealCompleteRef: { current: (() => void) | undefined },
  wakeLoopRef: { current: (() => void) | null },
  pointerTargetRef: { current: { x: number; y: number } },
  pointerCurrentRef: { current: { x: number; y: number } },
): () => void {
  const ownerDocument = canvas.ownerDocument;
  const view = ownerDocument.defaultView ?? window;

  const gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
    preserveDrawingBuffer: false,
  });
  if (!gl) {
    if (revealingRef.current) onRevealCompleteRef.current?.();
    return () => {};
  }

  const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return () => {};
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return () => {};
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return () => {};
  }

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW,
  );

  const posLoc = gl.getAttribLocation(program, "a_position");
  const resLoc = gl.getUniformLocation(program, "u_resolution");
  const timeLoc = gl.getUniformLocation(program, "u_time");
  const cellPxLoc = gl.getUniformLocation(program, "u_cellPx");
  const revealLoc = gl.getUniformLocation(program, "u_reveal");
  const pointerLoc = gl.getUniformLocation(program, "u_pointer");

  let currentDpr = Math.min(view.devicePixelRatio || 1, 2);
  const syncSize = () => {
    currentDpr = Math.min(view.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width * currentDpr));
    const height = Math.max(1, Math.round(rect.height * currentDpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
  };

  syncSize();
  const stopResize = observeResize(canvas, syncSize);

  const reducedMotionQuery = view.matchMedia("(prefers-reduced-motion: reduce)");
  let elapsed = 0;
  let lastTimestamp: number | null = null;
  let revealStartedAt: number | null = null;
  let revealDone = false;
  let rafId = 0;
  let cancelled = false;

  const renderFrame = (now: number) => {
    if (lastTimestamp === null) lastTimestamp = now;
    const dt = Math.min((now - lastTimestamp) / 1000, 0.1);
    lastTimestamp = now;

    if (!reducedMotionQuery.matches) {
      elapsed = (elapsed + dt) % 5.0;
      if (elapsed < 0) elapsed += 5.0;
    }

    if (revealingRef.current && revealStartedAt === null) {
      revealStartedAt = now;
    } else if (!revealingRef.current) {
      revealStartedAt = null;
      revealDone = false;
    }

    const revealDuration = reducedMotionQuery.matches ? 220 : VIDEO_DITHER_REVEAL_MS;
    const revealProgress =
      revealStartedAt === null ? 0 : Math.min(1, (now - revealStartedAt) / revealDuration);

    pointerCurrentRef.current.x +=
      (pointerTargetRef.current.x - pointerCurrentRef.current.x) * 0.08;
    pointerCurrentRef.current.y +=
      (pointerTargetRef.current.y - pointerCurrentRef.current.y) * 0.08;

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    gl.uniform2f(resLoc, canvas.width, canvas.height);
    gl.uniform1f(timeLoc, elapsed);
    gl.uniform1f(cellPxLoc, CELL_CSS_PX * currentDpr);
    gl.uniform1f(revealLoc, revealProgress);
    gl.uniform2f(pointerLoc, pointerCurrentRef.current.x, pointerCurrentRef.current.y);

    gl.drawArrays(gl.TRIANGLES, 0, 6);

    if (revealProgress >= 1 && !revealDone) {
      revealDone = true;
      onRevealCompleteRef.current?.();
    }
  };

  const drawFrame = (now: number) => {
    rafId = 0;
    if (cancelled) return;
    renderFrame(now);
    if (ownerDocument.hidden || revealDone) return;
    if (!reducedMotionQuery.matches || revealingRef.current) {
      rafId = view.requestAnimationFrame(drawFrame);
    }
  };

  const schedule = () => {
    if (rafId !== 0 || cancelled || ownerDocument.hidden || revealDone) return;
    lastTimestamp = null;
    rafId = view.requestAnimationFrame(drawFrame);
  };

  wakeLoopRef.current = schedule;

  const onVisibilityChange = () => {
    if (ownerDocument.hidden) {
      if (rafId !== 0) {
        view.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      lastTimestamp = null;
    } else {
      schedule();
    }
  };

  ownerDocument.addEventListener("visibilitychange", onVisibilityChange);
  drawFrame(view.performance.now());

  return () => {
    cancelled = true;
    wakeLoopRef.current = null;
    ownerDocument.removeEventListener("visibilitychange", onVisibilityChange);
    if (rafId !== 0) view.cancelAnimationFrame(rafId);
    stopResize();
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
  };
}

export function VideoDitherOverlay(props: {
  readonly revealing: boolean;
  readonly onRevealComplete?: () => void;
  readonly className?: string;
  readonly children?: React.ReactNode;
}) {
  const { revealing, onRevealComplete, className, children } = props;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const revealingRef = useRef(revealing);
  const onRevealCompleteRef = useRef(onRevealComplete);
  const wakeLoopRef = useRef<(() => void) | null>(null);
  const pointerTargetRef = useRef({ x: 0, y: 0 });
  const pointerCurrentRef = useRef({ x: 0, y: 0 });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- syncs reveal state and callback into the active WebGL loop
  useEffect(() => {
    revealingRef.current = revealing;
    onRevealCompleteRef.current = onRevealComplete;
    if (revealing) wakeLoopRef.current?.();
  }, [revealing, onRevealComplete]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- manages WebGL context, resize observer, and reveal dissolve loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    return mountVideoDitherCanvas(
      canvas,
      revealingRef,
      onRevealCompleteRef,
      wakeLoopRef,
      pointerTargetRef,
      pointerCurrentRef,
    );
  }, []);

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const nx = ((event.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
    const ny = -(((event.clientY - rect.top) / Math.max(rect.height, 1)) * 2 - 1);
    pointerTargetRef.current = { x: nx, y: ny };
  };

  const handlePointerLeave = () => {
    pointerTargetRef.current = { x: 0, y: 0 };
  };

  return (
    <div
      data-video-dither-overlay=""
      data-revealing={revealing ? "true" : "false"}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={cn(
        "absolute inset-0 overflow-hidden select-none",
        revealing ? "pointer-events-none" : "pointer-events-auto",
        className,
      )}
    >
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0 bg-black motion-safe:transition-opacity motion-safe:duration-500 motion-safe:ease-(--ease-smooth-out)",
          revealing ? "opacity-0" : "opacity-100",
        )}
      />
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className={cn(
          "pointer-events-none block size-full motion-safe:transition-[filter,transform,opacity] motion-safe:duration-700 motion-safe:ease-(--ease-smooth-out)",
          revealing ? "scale-105 opacity-0 blur-md" : "scale-100 opacity-100 blur-none",
        )}
      />
      {children ? (
        <div
          className={cn(
            "pointer-events-none absolute inset-0 flex items-end justify-center p-4 motion-safe:transition-[opacity,transform,filter] motion-safe:duration-300 motion-safe:ease-out",
            revealing ? "translate-y-2 opacity-0 blur-xs" : "translate-y-0 opacity-100 blur-none",
          )}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}
