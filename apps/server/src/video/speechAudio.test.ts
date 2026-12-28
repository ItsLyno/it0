import { expect, it } from "@effect/vitest";

import {
  analyzeSpeechAudio,
  computeEnergyEnvelope,
  readWavEnergyEnvelope,
  refineWordsToAudio,
} from "./speechAudio.ts";

const SAMPLE_RATE = 16_000;

function makePcm(segments: ReadonlyArray<{ readonly durationMs: number; readonly db: number }>) {
  const totalSamples = segments.reduce(
    (sum, segment) => sum + Math.round((segment.durationMs * SAMPLE_RATE) / 1_000),
    0,
  );
  const pcm = new Float32Array(totalSamples);
  let cursor = 0;
  for (const { durationMs, db } of segments) {
    const count = Math.round((durationMs * SAMPLE_RATE) / 1_000);
    const amp = db <= -90 ? 0 : Math.SQRT2 * 10 ** (db / 20);
    for (let i = 0; i < count; i++) {
      pcm[cursor + i] = amp * Math.sin((2 * Math.PI * 440 * i) / SAMPLE_RATE);
    }
    cursor += count;
  }
  return pcm;
}

function makeStereoWav(
  segments: ReadonlyArray<{ readonly durationMs: number; readonly db: number }>,
  sampleRate = 48_000,
) {
  const totalSamples = segments.reduce(
    (sum, segment) => sum + Math.round((segment.durationMs * sampleRate) / 1_000),
    0,
  );
  const dataSize = totalSamples * 4;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  writeAscii(36, "data");
  view.setUint32(40, dataSize, true);
  let cursor = 0;
  for (const { durationMs, db } of segments) {
    const count = Math.round((durationMs * sampleRate) / 1_000);
    const amp = db <= -90 ? 0 : Math.SQRT2 * 10 ** (db / 20);
    for (let i = 0; i < count; i++) {
      const sample = Math.max(
        -32_768,
        Math.min(32_767, Math.round(amp * Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 32_767)),
      );
      const offset = 44 + (cursor + i) * 4;
      view.setInt16(offset, sample, true);
      view.setInt16(offset + 2, sample, true);
    }
    cursor += count;
  }
  return new Uint8Array(buffer);
}

it("bridges brief clicks inside pauses instead of splitting silence", () => {
  const pcm = makePcm([
    { durationMs: 600, db: -14 },
    { durationMs: 280, db: -44 },
    { durationMs: 20, db: -30 },
    { durationMs: 300, db: -44 },
    { durationMs: 600, db: -14 },
  ]);

  const analysis = analyzeSpeechAudio(computeEnergyEnvelope(pcm, SAMPLE_RATE));

  expect(analysis.pauses).toHaveLength(1);
  expect(analysis.pauses[0]?.startMs).toBeLessThanOrEqual(610);
  expect(analysis.pauses[0]?.endMs).toBeGreaterThanOrEqual(1_190);
});

it("adapts threshold to a quiet room so soft trailing consonants stay in speech", () => {
  const pcm = makePcm([
    { durationMs: 600, db: -18 },
    { durationMs: 300, db: -36 },
    { durationMs: 500, db: -60 },
    { durationMs: 600, db: -18 },
  ]);

  const analysis = analyzeSpeechAudio(computeEnergyEnvelope(pcm, SAMPLE_RATE));

  expect(analysis.silenceDb).toBeLessThan(-36);
  expect(analysis.pauses).toEqual([{ startMs: 900, endMs: 1_400 }]);
});

it("clips words stretched over pauses so following groans and leading dead air are excluded", () => {
  const pcm = makePcm([
    { durationMs: 400, db: -46 },
    { durationMs: 600, db: -14 },
    { durationMs: 460, db: -46 },
    { durationMs: 540, db: -16 },
    { durationMs: 400, db: -46 },
    { durationMs: 500, db: -14 },
  ]);
  const envelope = computeEnergyEnvelope(pcm, SAMPLE_RATE);
  const analysis = analyzeSpeechAudio(envelope);

  const refined = refineWordsToAudio(
    [
      { text: "работает.", startMs: 200, endMs: 1_560 },
      { text: "Опять", startMs: 2_100, endMs: 2_900 },
    ],
    analysis,
    envelope,
  );

  expect(refined[0]).toEqual({ text: "работает.", startMs: 400, endMs: 1_000 });
  expect(refined[1]).toEqual({ text: "Опять", startMs: 2_400, endMs: 2_900 });
});

it("snaps adjacent words to a true silence valley and avoids chopping stop consonants", () => {
  const pcm = makePcm([
    { durationMs: 500, db: -45 },
    { durationMs: 440, db: -14 },
    { durationMs: 60, db: -44 },
    { durationMs: 500, db: -12 },
    { durationMs: 400, db: -45 },
  ]);
  const envelope = computeEnergyEnvelope(pcm, SAMPLE_RATE);
  const analysis = analyzeSpeechAudio(envelope);

  const refined = refineWordsToAudio(
    [
      { text: "больше.", startMs: 500, endMs: 1_040 },
      { text: "Потому", startMs: 1_040, endMs: 1_500 },
    ],
    analysis,
    envelope,
  );

  expect(refined[0]?.endMs).toBeLessThanOrEqual(960);
  expect(refined[1]?.startMs).toBeGreaterThanOrEqual(990);
});

it("extends an active vowel past an early ASR boundary instead of cutting backward into a stop", () => {
  const pcm = makePcm([
    { durationMs: 400, db: -46 },
    { durationMs: 420, db: -14 },
    { durationMs: 60, db: -28 },
    { durationMs: 160, db: -14 },
    { durationMs: 30, db: -28 },
    { durationMs: 200, db: -12 },
    { durationMs: 400, db: -46 },
  ]);
  const envelope = computeEnergyEnvelope(pcm, SAMPLE_RATE);
  const analysis = analyzeSpeechAudio(envelope);

  const refined = refineWordsToAudio(
    [
      { text: "прилетают.", startMs: 400, endMs: 1_000 },
      { text: "А", startMs: 1_000, endMs: 1_120 },
    ],
    analysis,
    envelope,
  );

  expect(refined[0]?.endMs).toBeGreaterThanOrEqual(1_030);
  expect(refined[0]?.endMs).toBeLessThanOrEqual(1_070);
});

it("reads 16-bit stereo WAV bytes into a 10ms RMS dB envelope", () => {
  const wav = makeStereoWav([
    { durationMs: 400, db: -12 },
    { durationMs: 400, db: -48 },
    { durationMs: 400, db: -12 },
  ]);

  const envelope = readWavEnergyEnvelope(wav);
  expect(envelope).not.toBeNull();
  const analysis = analyzeSpeechAudio(envelope!);

  expect(analysis.pauses).toEqual([{ startMs: 400, endMs: 800 }]);
});

it("preserves quiet onset consonants and never collapses a short word to zero duration", () => {
  const pcm = makePcm([
    { durationMs: 500, db: -14 },
    { durationMs: 450, db: -44 },
    { durationMs: 50, db: -36 },
    { durationMs: 500, db: -14 },
  ]);
  const envelope = computeEnergyEnvelope(pcm, SAMPLE_RATE);
  const analysis = analyzeSpeechAudio(envelope);

  expect(analysis.pauses[0]?.endMs).toBeLessThanOrEqual(960);

  const refined = refineWordsToAudio(
    [
      { text: "относиться", startMs: 0, endMs: 500 },
      { text: "в", startMs: 950, endMs: 1_000 },
      { text: "пределах", startMs: 1_000, endMs: 1_500 },
    ],
    analysis,
    envelope,
  );

  expect(refined[1]!.endMs - refined[1]!.startMs).toBeGreaterThanOrEqual(40);
});
