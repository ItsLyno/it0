import {
  phoneWheelNavigation,
  type createPhoneInteraction,
} from "@t3tools/client-runtime/device/phone-interaction";

export function bindPhoneTrackpad(
  canvas: Pick<
    HTMLCanvasElement,
    "addEventListener" | "removeEventListener" | "getBoundingClientRect"
  >,
  interaction: Pick<ReturnType<typeof createPhoneInteraction>, "navigate" | "endWheel">,
) {
  let gesturing = false;
  let orbitActive = false;
  let orbitTimer: ReturnType<typeof setTimeout> | null = null;
  const endOrbit = () => {
    if (orbitTimer) clearTimeout(orbitTimer);
    orbitTimer = null;
    if (!orbitActive) return;
    orbitActive = false;
    interaction.endWheel();
  };
  const consume = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  const wheel = (event: WheelEvent) => {
    consume(event);
    if (gesturing) return;
    if (event.ctrlKey) {
      endOrbit();
      return;
    }
    if ("momentum" in event && event.momentum === true) {
      endOrbit();
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const navigation = phoneWheelNavigation({
      width: rect.width,
      height: rect.height,
      deltaX: event.deltaX,
      deltaY: event.deltaY,
      deltaMode: event.deltaMode,
      ctrlKey: event.ctrlKey,
    });
    if (navigation && interaction.navigate(navigation)) {
      orbitActive = true;
      if (orbitTimer) clearTimeout(orbitTimer);
      orbitTimer = setTimeout(endOrbit, 1200);
    }
  };
  const start = (event: Event) => {
    consume(event);
    endOrbit();
    gesturing = true;
  };
  const end = (event: Event) => {
    consume(event);
    gesturing = false;
  };
  canvas.addEventListener("wheel", wheel, { passive: false });
  canvas.addEventListener("gesturestart", start, { passive: false });
  canvas.addEventListener("gesturechange", consume, { passive: false });
  canvas.addEventListener("gestureend", end, { passive: false });
  return {
    endOrbit,
    cancel() {
      endOrbit();
      gesturing = false;
    },
    dispose() {
      canvas.removeEventListener("wheel", wheel);
      canvas.removeEventListener("gesturestart", start);
      canvas.removeEventListener("gesturechange", consume);
      canvas.removeEventListener("gestureend", end);
      endOrbit();
    },
  };
}
