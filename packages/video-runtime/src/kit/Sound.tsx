import type { VideoWord } from "@t3tools/contracts/video";
import { Html5Audio, Sequence } from "remotion";
import { useLook, useMsToFrame } from "./context.ts";
import { sfxClipKey } from "./media.ts";

const DEFAULT_SFX_VOLUME = 0.36;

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
      {sfx?.map(({ sound, startMs, endMs, volume }) => {
        const clip = media[sfxClipKey(sound)];
        if (!clip) return null;
        return (
          <Sequence
            key={`${sound}-${startMs}-${endMs}`}
            from={toFrame(startMs)}
            durationInFrames={Math.max(1, toFrame(endMs) - toFrame(startMs))}
          >
            <Html5Audio src={clip.url} volume={volume ?? DEFAULT_SFX_VOLUME} />
          </Sequence>
        );
      })}
    </>
  );
}
