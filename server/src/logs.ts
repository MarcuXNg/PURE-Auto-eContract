import fs from "node:fs";
import path from "node:path";
import { Writable } from "node:stream";
import { zipSync } from "fflate";
import { LOG_RETENTION_DAYS, type LogStats } from "@pure/shared";

const FILE_RE = /^app-(\d{4}-\d{2}-\d{2})\.log$/;

/** Local calendar date YYYY-MM-DD (container TZ is set to Asia/Ho_Chi_Minh). */
export function localDate(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function daysAgo(n: number, now = new Date()): string {
  const d = new Date(now);
  d.setDate(d.getDate() - n);
  return localDate(d);
}

/**
 * Writes log lines to data/logs/app-YYYY-MM-DD.log, one file per day.
 * Never put CCCD, email or full partner names into log lines.
 */
export class LogStore {
  private current: { date: string; stream: fs.WriteStream } | null = null;
  readonly stream: Writable;

  constructor(
    readonly dir: string,
    readonly retentionDays = LOG_RETENTION_DAYS,
  ) {
    fs.mkdirSync(dir, { recursive: true });
    this.prune();
    this.stream = new Writable({
      write: (chunk, _enc, cb) => {
        const date = localDate();
        if (!this.current || this.current.date !== date) {
          this.current?.stream.end();
          this.current = { date, stream: fs.createWriteStream(path.join(dir, `app-${date}.log`), { flags: "a" }) };
          this.prune();
        }
        this.current.stream.write(chunk, (e) => cb(e ?? null));
      },
    });
  }

  private files(): { name: string; date: string; full: string }[] {
    if (!fs.existsSync(this.dir)) return [];
    return fs
      .readdirSync(this.dir)
      .map((name) => ({ name, m: name.match(FILE_RE) }))
      .filter((f): f is { name: string; m: RegExpMatchArray } => !!f.m)
      .map((f) => ({ name: f.name, date: f.m[1]!, full: path.join(this.dir, f.name) }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  /** Delete files older than the retention window. */
  prune(now = new Date()): number {
    const cutoff = daysAgo(this.retentionDays, now);
    let removed = 0;
    for (const f of this.files()) {
      if (f.date < cutoff) {
        fs.rmSync(f.full, { force: true });
        removed++;
      }
    }
    return removed;
  }

  stats(): LogStats {
    const files = this.files();
    const bytes = files.reduce((sum, f) => sum + fs.statSync(f.full).size, 0);
    return { files: files.length, bytes, oldest: files[0]?.date ?? null, retentionDays: this.retentionDays };
  }

  /** Zip of the last `days` days of logs. */
  exportZip(days = 7): Uint8Array {
    const cutoff = daysAgo(days - 1);
    const entries: Record<string, Uint8Array> = {};
    for (const f of this.files()) if (f.date >= cutoff) entries[f.name] = fs.readFileSync(f.full);
    return zipSync(entries);
  }

  /** Delete every log file. History is stored elsewhere and is not touched. */
  clear(): number {
    this.current?.stream.end();
    this.current = null;
    const files = this.files();
    for (const f of files) fs.rmSync(f.full, { force: true });
    return files.length;
  }
}
