import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { fetchLatestRelease, matchReleaseAsset, RELEASES_URL } from "./releases";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("RELEASES_URL", () => {
  it("points to ItsLyno/it0 GitHub releases", () => {
    expect(RELEASES_URL).toBe("https://github.com/ItsLyno/it0/releases");
  });
});

describe("fetchLatestRelease", () => {
  it("returns the latest release from ItsLyno/it0", async () => {
    const release = {
      tag_name: "v0.1.0",
      html_url: "https://github.com/ItsLyno/it0/releases/tag/v0.1.0",
      published_at: "2026-12-28T12:00:00Z",
      assets: [
        { name: "it0base-0.1.0-arm64.dmg", browser_download_url: "https://example.com/arm64.dmg" },
      ],
    };
    const fetchMock = vi.fn(async () => Response.json(release));
    vi.stubGlobal("sessionStorage", { getItem: () => null, setItem: () => {} });
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchLatestRelease()).resolves.toEqual(release);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.github.com/repos/ItsLyno/it0/releases/latest",
    );
  });

  it("falls back to the newest non-draft release when /releases/latest returns 404", async () => {
    const prerelease = {
      tag_name: "v0.0.2-nightly.20261228.1",
      html_url: "https://github.com/ItsLyno/it0/releases/tag/v0.0.2-nightly.20261228.1",
      published_at: "2026-12-28T12:00:00Z",
      draft: false,
      assets: [
        { name: "it0base-0.0.2-arm64.dmg", browser_download_url: "https://example.com/arm64.dmg" },
      ],
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("", { status: 404 }))
      .mockResolvedValueOnce(
        Response.json([{ ...prerelease, draft: true, tag_name: "v0.0.3-draft" }, prerelease]),
      );
    vi.stubGlobal("sessionStorage", { getItem: () => null, setItem: () => {} });
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchLatestRelease()).resolves.toEqual(prerelease);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "https://api.github.com/repos/ItsLyno/it0/releases?per_page=10",
    );
  });

  it("rejects on GitHub API rate-limit errors", async () => {
    vi.stubGlobal("sessionStorage", { getItem: () => null });
    vi.stubGlobal("fetch", async () =>
      Response.json({ message: "API rate limit exceeded" }, { status: 403 }),
    );

    await expect(fetchLatestRelease()).rejects.toThrow("403");
  });
});

describe("matchReleaseAsset", () => {
  const assets = [
    { name: "it0base-0.1.0-arm64.dmg", browser_download_url: "https://example.com/mac-arm64.dmg" },
    { name: "it0base-0.1.0-x64.dmg", browser_download_url: "https://example.com/mac-x64.dmg" },
    { name: "it0base-0.1.0-x64.exe", browser_download_url: "https://example.com/win-x64.exe" },
    {
      name: "it0base-0.1.0-x86_64.AppImage",
      browser_download_url: "https://example.com/linux-x86_64.AppImage",
    },
    {
      name: "it0base-0.1.0-amd64.deb",
      browser_download_url: "https://example.com/linux-amd64.deb",
    },
  ];

  it("matches exact platform suffixes regardless of app filename prefix", () => {
    expect(matchReleaseAsset(assets, "arm64.dmg")).toBe("https://example.com/mac-arm64.dmg");
    expect(matchReleaseAsset(assets, "x64.exe")).toBe("https://example.com/win-x64.exe");
    expect(matchReleaseAsset(assets, "x86_64.AppImage")).toBe(
      "https://example.com/linux-x86_64.AppImage",
    );
  });

  it("returns null when no asset matches", () => {
    expect(matchReleaseAsset(assets, "arm64.AppImage")).toBeNull();
  });
});
