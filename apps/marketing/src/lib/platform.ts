export type DesktopPlatform =
  | { readonly os: "mac"; readonly label: "macOS" }
  | { readonly os: "win"; readonly label: "Windows" }
  | { readonly os: "linux"; readonly label: "Linux"; readonly arch: "x64" | "arm64" };

export function detectDesktopPlatform(
  userAgent: string,
  maxTouchPoints: number,
): DesktopPlatform | null {
  if (/Android/i.test(userAgent)) return null;
  if (/iPhone|iPad|iPod/i.test(userAgent)) return null;
  if (/Win/i.test(userAgent)) return { os: "win", label: "Windows" };
  if (/Mac/i.test(userAgent)) {
    return maxTouchPoints > 1 ? null : { os: "mac", label: "macOS" };
  }
  if (/Linux/i.test(userAgent)) {
    const arch = /aarch64|arm64/i.test(userAgent) ? "arm64" : "x64";
    return { os: "linux", label: "Linux", arch };
  }
  return null;
}

export function primaryAssetForPlatform(platform: DesktopPlatform): string {
  if (platform.os === "mac") return "arm64.dmg";
  if (platform.os === "win") return "x64.exe";
  return platform.arch === "arm64" ? "arm64.AppImage" : "x86_64.AppImage";
}
