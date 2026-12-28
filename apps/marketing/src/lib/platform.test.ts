import { expect, it } from "vite-plus/test";

import { detectDesktopPlatform, primaryAssetForPlatform } from "./platform";

it.each([
  {
    name: "macOS",
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.6 Safari/605.1.15",
    maxTouchPoints: 0,
    expected: { os: "mac", label: "macOS" },
    asset: "arm64.dmg",
  },
  {
    name: "Windows",
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36",
    maxTouchPoints: 0,
    expected: { os: "win", label: "Windows" },
    asset: "x64.exe",
  },
  {
    name: "Linux x86_64",
    userAgent: "Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0",
    maxTouchPoints: 0,
    expected: { os: "linux", label: "Linux", arch: "x64" },
    asset: "x86_64.AppImage",
  },
  {
    name: "Linux arm64",
    userAgent: "Mozilla/5.0 (X11; Linux aarch64; rv:128.0) Gecko/20100101 Firefox/128.0",
    maxTouchPoints: 0,
    expected: { os: "linux", label: "Linux", arch: "arm64" },
    asset: "arm64.AppImage",
  },
])(
  "$name resolves platform and primary asset",
  ({ userAgent, maxTouchPoints, expected, asset }) => {
    const platform = detectDesktopPlatform(userAgent, maxTouchPoints);
    expect(platform).toEqual(expected);
    expect(platform && primaryAssetForPlatform(platform)).toBe(asset);
  },
);

it("returns null for mobile user agents", () => {
  expect(
    detectDesktopPlatform(
      "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Mobile Safari/537.36",
      5,
    ),
  ).toBeNull();
  expect(
    detectDesktopPlatform(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 Safari/605.1.15",
      5,
    ),
  ).toBeNull();
});
