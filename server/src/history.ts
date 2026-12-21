import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { HISTORY_RETENTION_MONTHS, toSearchKey, type HistoryEntry, type HistoryInput } from "@pure/shared";

interface Row {
  id: number;
  created_at: string;
  file_name: string;
  partner_name: string;
  document_name: string;
  cccd_last4: string;
  edited_fields: string;
}

/**
 * Contract history. Stores ONLY the last 4 digits of the CCCD, never the full number, never the PDF.
 * A row is written only when the user clicks "Đã tạo xong".
 */
export class HistoryStore {
  private db: Database.Database;

  constructor(file: string) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    this.db = new Database(file);
    this.db.pragma("journal_mode = WAL");
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        created_at TEXT NOT NULL,
        file_name TEXT NOT NULL,
        partner_name TEXT NOT NULL,
        partner_search TEXT NOT NULL,
        document_name TEXT NOT NULL,
        cccd_last4 TEXT NOT NULL CHECK (length(cccd_last4) = 4),
        edited_fields TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS history_created ON history(created_at);
    `);
    this.prune();
  }

  /** Delete rows older than the retention window (12 months). */
  prune(now = new Date()): number {
    const cutoff = new Date(now);
    cutoff.setMonth(cutoff.getMonth() - HISTORY_RETENTION_MONTHS);
    return this.db.prepare("DELETE FROM history WHERE created_at < ?").run(cutoff.toISOString()).changes;
  }

  add(input: HistoryInput, now = new Date()): HistoryEntry {
    const createdAt = now.toISOString();
    const info = this.db
      .prepare(
        `INSERT INTO history (created_at, file_name, partner_name, partner_search, document_name, cccd_last4, edited_fields)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        createdAt,
        input.fileName,
        input.partnerName,
        toSearchKey(input.partnerName),
        input.documentName,
        input.cccdLast4,
        JSON.stringify(input.editedFields),
      );
    this.prune(now);
    return { ...input, id: Number(info.lastInsertRowid), createdAt };
  }

  list(query = "", limit = 200): HistoryEntry[] {
    const q = toSearchKey(query);
    const rows = this.db
      .prepare(
        `SELECT * FROM history WHERE partner_search LIKE ? ESCAPE '\\' ORDER BY created_at DESC, id DESC LIMIT ?`,
      )
      .all(`%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`, Math.min(Math.max(limit, 1), 500)) as Row[];
    return rows.map((r) => ({
      id: r.id,
      createdAt: r.created_at,
      fileName: r.file_name,
      partnerName: r.partner_name,
      documentName: r.document_name,
      cccdLast4: r.cccd_last4,
      editedFields: JSON.parse(r.edited_fields) as string[],
    }));
  }

  close() {
    this.db.close();
  }
}
