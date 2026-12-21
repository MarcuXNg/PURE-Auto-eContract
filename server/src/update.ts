/** Checks GHCR for a newer image tag. Only runs when the user clicks "Kiểm tra bản mới". */

export const IMAGE_REPO = "marcuxng/pure-auto-econtract";

export interface UpdateCheck {
  current: string;
  latest: string | null;
  updateAvailable: boolean;
  error?: string;
}

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

export function compareVersions(a: string, b: string): number {
  const pa = a.match(SEMVER);
  const pb = b.match(SEMVER);
  if (!pa || !pb) return 0;
  for (let i = 1; i <= 3; i++) {
    const d = Number(pa[i]) - Number(pb[i]);
    if (d) return d;
  }
  return 0;
}

export function latestVersion(tags: string[]): string | null {
  const versions = tags.map((t) => t.replace(/^v/, "")).filter((t) => SEMVER.test(t));
  return versions.sort(compareVersions).at(-1) ?? null;
}

export async function checkForUpdate(current: string, fetchImpl: typeof fetch = fetch): Promise<UpdateCheck> {
  try {
    const signal = AbortSignal.timeout(8000);
    const tokenRes = await fetchImpl(`https://ghcr.io/token?scope=repository:${IMAGE_REPO}:pull`, { signal });
    const { token } = (await tokenRes.json()) as { token?: string };
    const tagsRes = await fetchImpl(`https://ghcr.io/v2/${IMAGE_REPO}/tags/list?n=1000`, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
      signal,
    });
    if (!tagsRes.ok) throw new Error(`HTTP ${tagsRes.status}`);
    const { tags = [] } = (await tagsRes.json()) as { tags?: string[] };
    const latest = latestVersion(tags);
    const updateAvailable = !!latest && SEMVER.test(current) && compareVersions(latest, current) > 0;
    return { current, latest, updateAvailable };
  } catch {
    return { current, latest: null, updateAvailable: false, error: "Không kiểm tra được (mất mạng?)" };
  }
}
