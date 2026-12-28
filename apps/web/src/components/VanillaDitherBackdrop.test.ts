import { describe, expect, it } from "vite-plus/test";
import { ditherScenePixels } from "./VanillaDitherBackdrop";

function createWarmSkyRgba(cols: number, rows: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(cols * rows * 4);
  for (let row = 0; row < rows; row += 1) {
    const isUpper = row < rows / 2;
    for (let col = 0; col < cols; col += 1) {
      const offset = (row * cols + col) * 4;
      data[offset] = isUpper ? 230 : 12;
      data[offset + 1] = isUpper ? 195 : 10;
      data[offset + 2] = isUpper ? 135 : 8;
      data[offset + 3] = 255;
    }
  }
  return data;
}

describe("ditherScenePixels", () => {
  it("preserves warm color hues in bright regions and fades out toward the bottom edge", () => {
    const cols = 64;
    const rows = 64;
    const source = createWarmSkyRgba(cols, rows);
    const pixels = ditherScenePixels(source, cols, rows, true);

    let warmDots = 0;
    let bottomDots = 0;
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const offset = (row * cols + col) * 4;
        const alpha = pixels[offset + 3]!;
        if (alpha === 0) continue;
        if (row < rows / 2 && pixels[offset]! > pixels[offset + 2]!) {
          warmDots += 1;
        }
        if (row >= Math.ceil(rows * 0.94)) {
          bottomDots += 1;
        }
      }
    }

    expect(warmDots).toBeGreaterThan(0);
    expect(bottomDots).toBe(0);
  });

  it("renders visible color dither dots in light mode too", () => {
    const cols = 64;
    const rows = 64;
    const source = createWarmSkyRgba(cols, rows);
    const pixels = ditherScenePixels(source, cols, rows, false);

    let litDots = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3]! > 0) litDots += 1;
    }

    expect(litDots).toBeGreaterThan(0);
  });
});
