import { describe, expect, it } from "vite-plus/test";

import { bayer8Threshold, ditherRevealMask } from "./VideoDitherOverlay";

describe("VideoDitherOverlay Bayer dither and reveal", () => {
  it("produces 64 distinct ordered thresholds across an 8x8 tile", () => {
    const seen = new Set<number>();
    for (let row = 0; row < 8; row += 1) {
      for (let col = 0; col < 8; col += 1) {
        const value = bayer8Threshold(col, row);
        expect(value).toBeGreaterThan(0);
        expect(value).toBeLessThan(1);
        seen.add(Math.round(value * 128));
      }
    }
    expect(seen.size).toBe(64);
  });

  it("dissolves dither coverage monotonically to zero as revealProgress reaches 1", () => {
    const sumMask = (revealProgress: number) => {
      let total = 0;
      for (let row = 0; row < 8; row += 1) {
        for (let col = 0; col < 8; col += 1) {
          total += ditherRevealMask(0.65, col, row, revealProgress);
        }
      }
      return total;
    };

    const atStart = sumMask(0);
    const atMid = sumMask(0.5);
    const atEnd = sumMask(1);

    expect(atStart).toBeGreaterThan(atMid);
    expect(atMid).toBeGreaterThan(0);
    expect(atEnd).toBe(0);
  });
});
