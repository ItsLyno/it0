import type { VideoWord } from "@t3tools/contracts/video";
import { Html5Audio, Sequence } from "remotion";
import { useLook, useMsToFrame } from "./context.ts";
import { soundDurationMs } from "./media.ts";

export function musicGain(words: readonly VideoWord[], ms: number, durationMs: number) {
  let low = 0;
  let high = words.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (words[mid]!.startMs <= ms) low = mid + 1;
    else high = mid;
  }
  const last = words[low - 1];
  const next = words[low];
  const release = last ? (ms - last.endMs - 180) / 360 : 1;
  const attack = next ? (next.startMs - ms) / 120 : 1;
  const gain = 0.3 + 0.7 * Math.max(0, Math.min(1, attack, release));
  return gain * Math.max(0, Math.min(1, ms / 120, (durationMs - ms) / 400));
}

type Sound = keyof typeof soundDurationMs;
const clips = new Map<Sound, string>();

function effectUrl(sound: Sound) {
  const cached = clips.get(sound);
  if (cached) return cached;
  const rate = 24000;
  const count = (rate * soundDurationMs[sound]) / 1000;
  const bytes = new Uint8Array(44 + count * 2);
  const wav = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode("RIFF    WAVEfmt "));
  wav.setUint32(4, bytes.length - 8, true);
  wav.setUint32(16, 16, true);
  wav.setUint16(20, 1, true);
  wav.setUint16(22, 1, true);
  wav.setUint32(24, rate, true);
  wav.setUint32(28, rate * 2, true);
  wav.setUint16(32, 2, true);
  wav.setUint16(34, 16, true);
  bytes.set(new TextEncoder().encode("data"), 36);
  wav.setUint32(40, count * 2, true);
  let seed = 42;
  let air = 0;
  for (let i = 0; i < count; i++) {
    const t = i / rate;
    const phase = i / count;
    seed = (seed * 16807) % 2147483647;
    const noise = seed / 1073741824 - 1;
    air += (noise - air) * (0.06 + 0.65 * phase);
    const sample =
      sound === "hit"
        ? Math.sin(2 * Math.PI * (58 * t + 3 * (1 - Math.exp(-50 * t)))) * Math.exp(-20 * t)
        : air * Math.sin(Math.PI * phase) ** 3;
    wav.setInt16(44 + i * 2, Math.round(sample * 28000), true);
  }
  const url = "data:audio/wav;base64," + btoa(String.fromCharCode(...bytes));
  clips.set(sound, url);
  return url;
}

export function Soundtrack() {
  const { timeline, media } = useLook();
  const toFrame = useMsToFrame();
  const { music, sfx, words, durationMs, fps } = timeline;
  const track = music && media[music.mediaKey];
  return (
    <>
      {track && music && (
        <Html5Audio
          src={track.url}
          loop
          loopVolumeCurveBehavior="extend"
          volume={(frame) =>
            (music.volume ?? 0.28) * musicGain(words, (frame * 1000) / fps, durationMs)
          }
        />
      )}
      {sfx?.map(({ sound, startMs, endMs }) => (
        <Sequence
          key={`${sound}-${startMs}-${endMs}`}
          from={toFrame(startMs)}
          durationInFrames={Math.max(1, toFrame(endMs) - toFrame(startMs))}
        >
          <Html5Audio src={effectUrl(sound)} volume={0.36} />
        </Sequence>
      ))}
    </>
  );
}
