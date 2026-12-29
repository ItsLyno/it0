export const REPO = "ItsLyno/it0";
export const RELEASES_URL = `https://github.com/${REPO}/releases`;

const LATEST_API_URL = `https://api.github.com/repos/${REPO}/releases/latest`;
const LIST_API_URL = `https://api.github.com/repos/${REPO}/releases?per_page=10`;

export interface ReleaseAsset {
  readonly name: string;
  readonly browser_download_url: string;
}

export interface Release {
  readonly tag_name: string;
  readonly html_url: string;
  readonly published_at: string;
  readonly draft?: boolean;
  readonly assets: readonly ReleaseAsset[];
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`GitHub API responded ${response.status}`);
  return response.json() as Promise<T>;
}

async function fetchNewestPublishedRelease(): Promise<Release> {
  const list = await fetchJson<Release[]>(LIST_API_URL);
  const published = Array.isArray(list) ? list.find((item) => !item.draft) : undefined;
  if (!published) throw new Error("No published release found");
  return published;
}

export async function fetchLatestRelease(): Promise<Release> {
  const response = await fetch(LATEST_API_URL);
  if (response.status === 404) {
    return fetchNewestPublishedRelease();
  }
  if (!response.ok) {
    throw new Error(`GitHub API responded ${response.status}`);
  }
  return (await response.json()) as Release;
}

export function matchReleaseAsset(assets: readonly ReleaseAsset[], suffix: string): string | null {
  const normalized = suffix.toLowerCase();
  const match = assets.find((asset) => {
    const name = asset.name.toLowerCase();
    return (
      name.endsWith(`-${normalized}`) ||
      name.endsWith(`_${normalized}`) ||
      name.endsWith(normalized)
    );
  });
  return match?.browser_download_url ?? null;
}
