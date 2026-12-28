import type { VideoPause, VideoWord } from "@t3tools/contracts/video";

export const ENERGY_FRAME_MS = 10;
export const PAUSE_DETECT_MIN_MS = 250;
export const SPEECH_AUDIO_VERSION = 2;

const SILENCE_FLOOR_DB = -100;
const ACTIVE_FLOOR_DB = -80;
const MIN_SILENCE_THRESHOLD_DB = -48;
const MAX_SILENCE_THRESHOLD_DB = -26;
const NOISE_FLOOR_HEADROOM_DB = 8;
const SOFT_CONSONANT_HEADROOM_DB = 4;
const SOFT_CONSONANT_GUARD_FRAMES = 6;
const SPEECH_DROP_DB = 24;
const SPEECH_HYSTERESIS_DB = 4;
const CLICK_BRIDGE_MAX_FRAMES = 3;
const CLICK_BRIDGE_MAX_ABOVE_SPEECH_DB = 6;
const ADJACENT_GAP_MAX_MS = 200;
const BOUNDARY_SEARCH_WINDOW_MS = 80;
const MIN_WORD_LEFT_MS = 60;
const MIN_WORD_RIGHT_MS = 20;
const MIN_CLIPPED_WORD_MS = 40;
const SHORT_ONSET_RECOVER_MS = 60;
const SHORT_ONSET_MAX_OVERLAP_MS = 160;
const VALLEY_EXPAND_TOLERANCE_DB = 2;
const ACTIVE_DIP_MIN_DROP_DB = 6;

export type SpeechAudioAnalysis = {
  readonly pauses: ReadonlyArray<VideoPause>;
  readonly silenceDb: number;
  readonly speechDb: number;
};

export function computeEnergyEnvelope(samples: Float32Array, sampleRate: number): Float32Array {
  const samplesPerFrame = Math.max(1, Math.floor((sampleRate * ENERGY_FRAME_MS) / 1_000));
  const frameCount = Math.floor(samples.length / samplesPerFrame);
  const envelope = new Float32Array(frameCount);
  for (let frame = 0; frame < frameCount; frame++) {
    const start = frame * samplesPerFrame;
    let sum = 0;
    for (let i = 0; i < samplesPerFrame; i++) {
      const value = samples[start + i] ?? 0;
      sum += value * value;
    }
    const rms = Math.sqrt(sum / samplesPerFrame);
    envelope[frame] = rms > 1e-5 ? 20 * Math.log10(rms) : SILENCE_FLOOR_DB;
  }
  return envelope;
}

export function readWavEnergyEnvelope(bytes: Uint8Array): Float32Array | null {
  if (bytes.byteLength < 44) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (offset: number) =>
    String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3),
    );
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;

  let sampleRate = 0;
  let channels = 0;
  let bitsPerSample = 0;
  let audioFormat = 0;
  let dataStart = -1;
  let dataSize = 0;

  let offset = 12;
  while (offset + 8 <= bytes.byteLength) {
    const id = tag(offset);
    const size = view.getUint32(offset + 4, true);
    if (id === "fmt " && offset + 24 <= bytes.byteLength) {
      audioFormat = view.getUint16(offset + 8, true);
      channels = view.getUint16(offset + 10, true);
      sampleRate = view.getUint32(offset + 12, true);
      bitsPerSample = view.getUint16(offset + 22, true);
    } else if (id === "data") {
      dataStart = offset + 8;
      dataSize = Math.min(size, bytes.byteLength - dataStart);
      break;
    }
    offset += 8 + size + (size % 2);
  }

  if (
    audioFormat !== 1 ||
    bitsPerSample !== 16 ||
    channels <= 0 ||
    sampleRate <= 0 ||
    dataStart < 0
  ) {
    return null;
  }

  const bytesPerSampleFrame = channels * 2;
  const totalSamples = Math.floor(dataSize / bytesPerSampleFrame);
  const samplesPerFrame = Math.max(1, Math.floor((sampleRate * ENERGY_FRAME_MS) / 1_000));
  const frameCount = Math.floor(totalSamples / samplesPerFrame);
  const envelope = new Float32Array(frameCount);

  for (let frame = 0; frame < frameCount; frame++) {
    const baseSample = frame * samplesPerFrame;
    let sum = 0;
    for (let i = 0; i < samplesPerFrame; i++) {
      const sampleOffset = dataStart + (baseSample + i) * bytesPerSampleFrame;
      let mono = 0;
      for (let channel = 0; channel < channels; channel++) {
        mono += view.getInt16(sampleOffset + channel * 2, true) / 32_768;
      }
      mono /= channels;
      sum += mono * mono;
    }
    const rms = Math.sqrt(sum / samplesPerFrame);
    envelope[frame] = rms > 1e-5 ? 20 * Math.log10(rms) : SILENCE_FLOOR_DB;
  }
  return envelope;
}

export function analyzeSpeechAudio(envelope: Float32Array): SpeechAudioAnalysis {
  const frameCount = envelope.length;
  if (frameCount === 0) {
    return { pauses: [], silenceDb: -35, speechDb: -31 };
  }

  const stride = Math.max(1, Math.floor(frameCount / 40_000));
  const active: Array<number> = [];
  for (let i = 0; i < frameCount; i += stride) {
    const db = envelope[i] ?? SILENCE_FLOOR_DB;
    if (db > ACTIVE_FLOOR_DB) active.push(db);
  }
  active.sort((a, b) => a - b);

  const p10 = active[Math.floor(active.length * 0.1)] ?? -55;
  const p85 = active[Math.floor(active.length * 0.85)] ?? -16;
  const silenceDb = Math.max(
    MIN_SILENCE_THRESHOLD_DB,
    Math.min(
      MAX_SILENCE_THRESHOLD_DB,
      Math.max(p10 + NOISE_FLOOR_HEADROOM_DB, p85 - SPEECH_DROP_DB),
    ),
  );
  const speechDb = silenceDb + SPEECH_HYSTERESIS_DB;

  const isQuiet = new Uint8Array(frameCount);
  for (let f = 0; f < frameCount; f++) {
    isQuiet[f] = (envelope[f] ?? SILENCE_FLOOR_DB) <= silenceDb ? 1 : 0;
  }

  for (let f = 1; f < frameCount - CLICK_BRIDGE_MAX_FRAMES; f++) {
    if (isQuiet[f - 1] === 1 && isQuiet[f] === 0) {
      let end = f;
      while (
        end < frameCount &&
        end - f <= CLICK_BRIDGE_MAX_FRAMES &&
        isQuiet[end] === 0 &&
        (envelope[end] ?? SILENCE_FLOOR_DB) < speechDb + CLICK_BRIDGE_MAX_ABOVE_SPEECH_DB
      ) {
        end++;
      }
      if (end < frameCount && isQuiet[end] === 1) {
        for (let k = f; k < end; k++) isQuiet[k] = 1;
      }
    }
  }

  const softGuardDb = Math.min(silenceDb, p10 + SOFT_CONSONANT_HEADROOM_DB);
  const pauses: Array<VideoPause> = [];
  let runStart = -1;
  for (let f = 0; f <= frameCount; f++) {
    if (f < frameCount && isQuiet[f] === 1) {
      if (runStart < 0) runStart = f;
    } else if (runStart >= 0) {
      let trimmedStart = runStart;
      const startLimit = Math.min(f, runStart + SOFT_CONSONANT_GUARD_FRAMES);
      while (
        trimmedStart < startLimit &&
        (envelope[trimmedStart] ?? SILENCE_FLOOR_DB) > softGuardDb
      ) {
        trimmedStart++;
      }
      let trimmedEnd = f;
      const endLimit = Math.max(trimmedStart, f - SOFT_CONSONANT_GUARD_FRAMES);
      while (
        trimmedEnd > endLimit &&
        (envelope[trimmedEnd - 1] ?? SILENCE_FLOOR_DB) > softGuardDb
      ) {
        trimmedEnd--;
      }
      const startMs = trimmedStart * ENERGY_FRAME_MS;
      const endMs = trimmedEnd * ENERGY_FRAME_MS;
      if (endMs - startMs >= PAUSE_DETECT_MIN_MS) {
        pauses.push({ startMs, endMs });
      }
      runStart = -1;
    }
  }

  return { pauses, silenceDb, speechDb };
}

export function refineWordsToAudio(
  rawWords: ReadonlyArray<VideoWord>,
  analysis: SpeechAudioAnalysis,
  envelope: Float32Array,
): Array<VideoWord> {
  const words = rawWords.map((word, index) =>
    clipWordToPauses(word, analysis.pauses, rawWords[index - 1]?.endMs ?? 0),
  );
  if (envelope.length === 0) return words;

  const smoothDb = (ms: number) => {
    const center = Math.max(0, Math.min(envelope.length - 1, Math.round(ms / ENERGY_FRAME_MS)));
    const left = envelope[Math.max(0, center - 1)] ?? SILENCE_FLOOR_DB;
    const mid = envelope[center] ?? SILENCE_FLOOR_DB;
    const right = envelope[Math.min(envelope.length - 1, center + 1)] ?? SILENCE_FLOOR_DB;
    return (left + mid + right) / 3;
  };

  for (let i = 0; i < words.length - 1; i++) {
    const current = words[i];
    const next = words[i + 1];
    if (!current || !next) continue;
    if (next.startMs - current.endMs >= ADJACENT_GAP_MAX_MS) continue;

    const mid = Math.round((current.endMs + next.startMs) / 2);
    const lo = Math.max(current.startMs + MIN_WORD_LEFT_MS, mid - BOUNDARY_SEARCH_WINDOW_MS);
    const hi = Math.min(next.endMs - MIN_WORD_RIGHT_MS, mid + BOUNDARY_SEARCH_WINDOW_MS);
    if (hi <= lo) continue;

    let bestSilentMs: number | null = null;
    let bestSilentDb = Number.POSITIVE_INFINITY;
    for (let ms = lo; ms <= hi; ms += ENERGY_FRAME_MS) {
      const db = smoothDb(ms);
      if (db <= analysis.silenceDb && db < bestSilentDb) {
        bestSilentDb = db;
        bestSilentMs = ms;
      }
    }

    if (bestSilentMs !== null) {
      const frameDb = (ms: number) => {
        const frame = Math.max(0, Math.min(envelope.length - 1, Math.floor(ms / ENERGY_FRAME_MS)));
        return envelope[frame] ?? SILENCE_FLOOR_DB;
      };
      let valleyStart = bestSilentMs;
      while (
        valleyStart - ENERGY_FRAME_MS >= current.startMs + MIN_WORD_LEFT_MS &&
        frameDb(valleyStart - ENERGY_FRAME_MS) <= analysis.silenceDb + VALLEY_EXPAND_TOLERANCE_DB
      ) {
        valleyStart -= ENERGY_FRAME_MS;
      }
      let valleyEnd = bestSilentMs + ENERGY_FRAME_MS;
      while (
        valleyEnd < next.endMs - MIN_WORD_RIGHT_MS &&
        frameDb(valleyEnd) <= analysis.silenceDb + VALLEY_EXPAND_TOLERANCE_DB
      ) {
        valleyEnd += ENERGY_FRAME_MS;
      }
      words[i] = { ...current, endMs: Math.max(current.startMs, valleyStart) };
      words[i + 1] = {
        ...next,
        startMs: Math.min(next.endMs, Math.max(valleyStart, valleyEnd)),
      };
      continue;
    }

    const atMid = smoothDb(mid);
    if (atMid > analysis.speechDb) {
      let bestDipMs = mid;
      let bestDipDb = atMid;
      for (let ms = mid; ms <= hi; ms += ENERGY_FRAME_MS) {
        const db = smoothDb(ms);
        if (db < bestDipDb) {
          bestDipDb = db;
          bestDipMs = ms;
        }
      }
      if (atMid - bestDipDb >= ACTIVE_DIP_MIN_DROP_DB) {
        words[i] = { ...current, endMs: bestDipMs };
        words[i + 1] = { ...next, startMs: bestDipMs };
      }
    }
  }

  return words;
}

function clipWordToPauses(
  word: VideoWord,
  pauses: ReadonlyArray<VideoPause>,
  previousEndMs: number,
): VideoWord {
  let { startMs, endMs } = word;
  if (endMs - startMs < MIN_CLIPPED_WORD_MS) {
    const endingPause = pauses.find((pause) => Math.abs(pause.endMs - startMs) <= 60);
    if (endingPause) {
      startMs = Math.max(previousEndMs, endingPause.startMs, endMs - SHORT_ONSET_RECOVER_MS);
    }
  }
  for (const pause of pauses) {
    if (pause.startMs > endMs) break;
    if (pause.endMs <= startMs) continue;
    if (startMs >= pause.startMs && startMs < pause.endMs) {
      if (endMs - pause.endMs >= MIN_CLIPPED_WORD_MS) {
        startMs = pause.endMs;
      } else if (pause.endMs - startMs <= SHORT_ONSET_MAX_OVERLAP_MS) {
        startMs = Math.min(startMs, Math.max(pause.startMs, pause.endMs - SHORT_ONSET_RECOVER_MS));
        endMs = Math.max(endMs, startMs + MIN_CLIPPED_WORD_MS);
      } else {
        startMs = pause.endMs;
      }
    } else if (startMs < pause.startMs && endMs > pause.startMs) {
      if (pause.startMs - startMs >= MIN_CLIPPED_WORD_MS) {
        endMs = pause.startMs;
      } else if (pause.endMs < endMs) {
        startMs = pause.endMs;
      }
    }
  }
  return { text: word.text, startMs, endMs: Math.max(startMs, endMs) };
}
