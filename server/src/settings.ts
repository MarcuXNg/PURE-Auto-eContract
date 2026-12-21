import fs from "node:fs";
import path from "node:path";
import { settingsSchema, type Settings } from "@pure/shared";

const DEFAULTS: Settings = { autoUpdate: false };

/**
 * data/settings.json – shared with the launcher scripts on the Mac.
 * The scripts read `"autoUpdate": true` from this file, so keep JSON.stringify(…, null, 2) formatting.
 */
export class SettingsStore {
  constructor(readonly file: string) {}

  read(): Settings {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, "utf8"));
      const parsed = settingsSchema.safeParse({ ...DEFAULTS, ...raw });
      return parsed.success ? parsed.data : DEFAULTS;
    } catch {
      return DEFAULTS;
    }
  }

  write(next: Settings): Settings {
    let existing: Record<string, unknown> = {};
    try {
      existing = JSON.parse(fs.readFileSync(this.file, "utf8"));
    } catch {
      /* first write */
    }
    const merged = { ...existing, ...next };
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(merged, null, 2) + "\n");
    return this.read();
  }
}
