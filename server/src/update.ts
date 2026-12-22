import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { updaterFileSchema, type UpdateStatus } from "@pure/shared";

/** Checks GHCR for a newer image tag. Only runs when the user clicks "Kiểm tra bản mới". */

export const IMAGE_REPO = "marcuxng/pure-auto-econtract";

export interface UpdateCheck {
  current: string;
  latest: string | null;
  updateAvailable: boolean;
  error?: string;
}

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;
/** Also accepts a prerelease suffix (0.2.0-rc.1) for the CURRENT version. */
const SEMVER_PRE = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

/** Compare semver strings; a prerelease sorts before its release (0.2.0-rc.1 < 0.2.0). Non-semver → NaN. */
export function compareVersions(a: string, b: string): number {
  const pa = a.match(SEMVER_PRE);
  const pb = b.match(SEMVER_PRE);
  if (!pa || !pb) return Number.NaN;
  for (let i = 1; i <= 3; i++) {
    const d = Number(pa[i]) - Number(pb[i]);
    if (d) return d;
  }
  if (pa[4] && !pb[4]) return -1;
  if (!pa[4] && pb[4]) return 1;
  return (pa[4] ?? "").localeCompare(pb[4] ?? "", undefined, { numeric: true });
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
    if (!SEMVER_PRE.test(current)) {
      return { current, latest, updateAvailable: false, error: `Không so sánh được phiên bản hiện tại (${current})` };
    }
    const updateAvailable = !!latest && compareVersions(latest, current) > 0;
    return { current, latest, updateAvailable };
  } catch {
    return { current, latest: null, updateAvailable: false, error: "Không kiểm tra được (mất mạng?)" };
  }
}

// ---------- One-click update: mailbox shared with the update helper (updater/run.sh) ----------


/** The helper writes `alive` every 2 s while idle. */
const ALIVE_SECONDS = 15;
/** While updating it does not touch `alive`; trust a busy status this long. */
const BUSY_SECONDS = 10 * 60;

export class UpdateBusyError extends Error {}
export class UpdaterOfflineError extends Error {}

export class UpdaterMailbox {
  constructor(
    private readonly dir: string,
    private readonly now: () => number = () => Date.now(),
  ) {}

  private read(name: string): string | null {
    try {
      return fs.readFileSync(path.join(this.dir, name), "utf8");
    } catch {
      return null;
    }
  }

  status(): UpdateStatus {
    const nowS = this.now() / 1000;
    const alive = Number(this.read("alive") ?? 0);
    let file = updaterFileSchema.parse({ state: "idle" });
    try {
      const parsed = updaterFileSchema.safeParse(JSON.parse(this.read("status.json") ?? "null"));
      if (parsed.success) file = parsed.data;
    } catch {
      /* missing or half-written: idle */
    }
    const busy = (file.state === "pulling" || file.state === "restarting") && nowS - file.at < BUSY_SECONDS;
    const queued = this.read("request");
    const base = { message: file.message, from: file.from, to: file.to, id: file.id };
    const available = nowS - alive <= ALIVE_SECONDS || busy;
    if (queued !== null && !busy) return { available, state: "queued", ...base, id: queued.trim() };
    return { available, state: file.state, ...base };
  }

  /** Ask the helper to update. Returns the request id. */
  request(): string {
    const s = this.status();
    if (!s.available) throw new UpdaterOfflineError();
    if (s.state === "queued" || s.state === "pulling" || s.state === "restarting") throw new UpdateBusyError();
    const id = randomUUID();
    const tmp = path.join(this.dir, ".request.tmp");
    fs.writeFileSync(tmp, id, { mode: 0o666 });
    fs.renameSync(tmp, path.join(this.dir, "request"));
    return id;
  }
}
