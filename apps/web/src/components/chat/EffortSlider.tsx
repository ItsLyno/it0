import { Slider } from "@base-ui/react/slider";

import { type CSSProperties, useState } from "react";

import { cn } from "~/lib/utils";
import { EffortEnergy } from "./EffortEnergy";

const TEXTURE_WIDTH = 396;
const FRAME_HEIGHT = 24;
const FRAME_COUNT = 36;
const TEXTURE_HEIGHT = FRAME_HEIGHT * FRAME_COUNT;
const LEVEL_DRIFT = 36;
const BAYER_4X4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function steamAt(x: number, y: number, phase: number) {
  return (
    (Math.sin(x * 0.11 + Math.sin(y * 0.33 + phase) * 1.6 - phase) +
      Math.sin(x * 0.047 - y * 0.29 + 1.3 - phase) +
      Math.sin(x * 0.19 + y * 0.21 + 4.1 + phase)) /
    3
  );
}

let textureUrl: string | undefined;

function effortTextureUrl() {
  if (textureUrl !== undefined) return textureUrl;
  const canvas = document.createElement("canvas");
  canvas.width = TEXTURE_WIDTH;
  canvas.height = TEXTURE_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) return (textureUrl = "");
  const image = context.createImageData(TEXTURE_WIDTH, TEXTURE_HEIGHT);
  for (let row = 0; row < TEXTURE_HEIGHT; row += 1) {
    const y = row % FRAME_HEIGHT;
    const phase = (Math.floor(row / FRAME_HEIGHT) / FRAME_COUNT) * 2 * Math.PI;
    for (let x = 0; x < TEXTURE_WIDTH; x += 1) {
      const progress = Math.min(1, x / (TEXTURE_WIDTH - LEVEL_DRIFT));
      const density =
        0.12 + 0.7 * progress ** 1.2 + (0.08 + 0.28 * progress) * steamAt(x, y, phase);
      const threshold = (BAYER_4X4[(y % 4) * 4 + (x % 4)]! + 0.5) / 16;
      if (density > threshold) image.data[(row * TEXTURE_WIDTH + x) * 4 + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  textureUrl = canvas.toDataURL();
  return textureUrl;
}

function sparksFor(strength: number) {
  const count = Math.round(5 + strength * 19);
  return Array.from({ length: count }, (_, index) => {
    const angle = Math.PI * (1.02 + (0.96 * index) / (count - 1));
    const distance = 14 + ((index * 7) % 13) + strength * 10;
    return {
      x: `${Math.round(Math.cos(angle) * distance * 1.9)}px`,
      y: `${Math.round(Math.sin(angle) * distance)}px`,
      delay: `${110 + ((index * 5) % 7) * 22}ms`,
      bright: index % 3 === 0,
    };
  });
}

function RaiseBurst(props: { fraction: number }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -inset-x-3 -top-9 -bottom-3 overflow-hidden motion-reduce:hidden"
    >
      <div className="absolute inset-x-6 top-9 bottom-3">
        <div
          className="absolute top-1/2 size-0"
          style={{ insetInlineStart: `${props.fraction * 100}%` }}
        >
          {sparksFor(props.fraction).map((spark) => (
            <span
              key={`${spark.x}:${spark.y}`}
              className={cn(
                "absolute size-0.75 animate-effort-spark",
                spark.bright ? "bg-foreground" : "bg-primary",
              )}
              style={
                {
                  "--spark-x": spark.x,
                  "--spark-y": spark.y,
                  animationDelay: spark.delay,
                } as CSSProperties
              }
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export function EffortSlider(props: {
  label: string;
  steps: ReadonlyArray<string>;
  index: number;
  valueText: string;
  disabled?: boolean;
  onPick: (index: number) => void;
}) {
  const [raise, setRaise] = useState({ count: 0, index: -1 });
  const last = props.steps.length - 1;
  const fraction = props.index / last;
  const justRaised = raise.count > 0 && raise.index === props.index;
  const mask = `url("${effortTextureUrl()}")`;
  return (
    <Slider.Root
      min={0}
      max={last}
      step={1}
      largeStep={1}
      value={props.index}
      disabled={props.disabled}
      onValueChange={(next) => {
        setRaise((previous) =>
          next > props.index
            ? { count: previous.count + 1, index: next }
            : { ...previous, index: -1 },
        );
        props.onPick(next);
      }}
      className="relative h-7 rounded-xs border border-border/70 bg-background/60 data-disabled:opacity-64"
      data-effort-slider
      data-raised={justRaised || undefined}
      data-peak={fraction === 1 || undefined}
    >
      <div
        aria-hidden="true"
        className="absolute inset-0.5 overflow-hidden rounded bg-linear-to-r from-foreground/10 to-foreground/30 transition-[clip-path] duration-300 ease-out motion-reduce:transition-none"
        style={{
          clipPath: `inset(0 calc((100% - var(--spacing) * 5) * ${1 - fraction}) 0 0 round 0.25rem)`,
        }}
      >
        <div
          className="absolute top-0 left-0 transition-[translate] duration-1000 ease-out motion-reduce:transition-none"
          style={{
            translate: `${Math.round((fraction - 1) * LEVEL_DRIFT)}px`,
          }}
        >
          <div
            className="animate-effort-steam bg-linear-to-r from-foreground/55 to-foreground motion-reduce:animate-none"
            style={{ width: TEXTURE_WIDTH, height: TEXTURE_HEIGHT, maskImage: mask }}
          />
        </div>
        <EffortEnergy fraction={fraction} raised={justRaised} />
      </div>
      {justRaised ? <RaiseBurst key={raise.count} fraction={fraction} /> : null}
      <Slider.Control className="absolute inset-x-3 inset-y-0 cursor-pointer before:absolute before:-inset-x-3 before:inset-y-0 data-disabled:cursor-not-allowed">
        <Slider.Track className="relative size-full">
          {props.steps.map((step, index) => (
            <span
              key={step}
              aria-hidden="true"
              className={cn(
                "absolute top-1/2 h-1.5 w-0.5 -translate-1/2 rounded-full",
                index < props.index ? "bg-background/70" : "bg-foreground/25",
              )}
              style={{ insetInlineStart: `${(index / last) * 100}%` }}
            />
          ))}
          <Slider.Thumb
            aria-label={props.label}
            getAriaValueText={() => props.valueText}
            className="group/thumb h-6 w-5 transition-[inset-inline-start,scale] duration-300 ease-out data-dragging:scale-95 motion-reduce:transition-none"
          >
            <span
              key={raise.count}
              aria-hidden="true"
              className={cn(
                "relative flex size-full items-center justify-center rounded border-2 border-foreground bg-foreground group-has-focus-visible/thumb:border-ring",
                justRaised && "animate-effort-pop motion-reduce:animate-none",
              )}
              style={{ "--pop-scale": 1.15 + fraction * 0.25 } as CSSProperties}
            >
              <span className="absolute inset-0 rounded-[inherit] bg-background/20" />
              <span className="relative h-2 w-0.5 rounded-full bg-background/60" />
            </span>
          </Slider.Thumb>
        </Slider.Track>
      </Slider.Control>
    </Slider.Root>
  );
}
