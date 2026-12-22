import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import Fastify, { type FastifyInstance } from "fastify";
import multipart from "@fastify/multipart";
import fastifyStatic from "@fastify/static";
import pino from "pino";
import { MAX_UPLOAD_BYTES, historyInputSchema, settingsSchema } from "@pure/shared";
import type { AppConfig } from "./config.js";
import { ExtractError, extractContract } from "./extract.js";
import { HistoryStore } from "./history.js";
import { LogStore, localDate } from "./logs.js";
import { SettingsStore } from "./settings.js";
import { UpdateBusyError, UpdaterMailbox, UpdaterOfflineError, checkForUpdate } from "./update.js";

const LOCAL_NAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function isLocalHost(host: string | undefined): boolean {
  if (!host) return false;
  const name = host.startsWith("[") ? host.slice(0, host.indexOf("]") + 1) : host.split(":")[0]!;
  return LOCAL_NAMES.has(name.toLowerCase());
}

export function isLocalOrigin(origin: string): boolean {
  try {
    return isLocalHost(new URL(origin).host);
  } catch {
    return false;
  }
}

export interface App {
  app: FastifyInstance;
  logs: LogStore;
  history: HistoryStore;
  settings: SettingsStore;
}

export async function buildApp(
  config: AppConfig,
  opts: { logToStdout?: boolean; fetchImpl?: typeof fetch } = {},
): Promise<App> {
  const logs = new LogStore(path.join(config.dataDir, "logs"));
  const history = new HistoryStore(path.join(config.dataDir, "history.db"));
  const settings = new SettingsStore(path.join(config.dataDir, "settings.json"));

  const streams: pino.StreamEntry[] = [{ stream: logs.stream }];
  if (opts.logToStdout) streams.push({ stream: process.stdout });
  // Request logging is disabled on purpose: URLs (e.g. history search) may contain partner names.
  const logger = pino(
    { level: "info", base: { v: config.version }, timestamp: pino.stdTimeFunctions.isoTime },
    pino.multistream(streams),
  );

  const app = Fastify({
    loggerInstance: logger,
    disableRequestLogging: true,
    bodyLimit: 1024 * 1024,
  }) as unknown as FastifyInstance;
  await app.register(multipart, { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } });

  app.setErrorHandler((err: Error & { statusCode?: number; code?: string }, _req, reply) => {
    const status = err.statusCode && err.statusCode < 500 ? err.statusCode : 500;
    app.log.error({ event: "error", code: err.code ?? "UNKNOWN", status });
    reply.status(status).send({ error: err.code ?? "UNKNOWN", message: status === 500 ? "Lỗi không xác định" : err.message });
  });

  // DNS-rebinding guard: only accept requests addressed to this machine by name/IP,
  // and reject cross-site writes. Binding to 127.0.0.1 alone does not stop a rebound domain.
  app.addHook("onRequest", async (req, reply) => {
    if (!isLocalHost(req.headers.host)) {
      return reply.status(403).send({ error: "FORBIDDEN_HOST", message: "Chỉ mở app bằng http://localhost:3000" });
    }
    const origin = req.headers.origin;
    if (req.method !== "GET" && req.method !== "HEAD" && origin && !isLocalOrigin(origin)) {
      return reply.status(403).send({ error: "FORBIDDEN_ORIGIN", message: "Yêu cầu không hợp lệ" });
    }
  });

  app.get("/health", async () => ({ ok: true, version: config.version }));

  app.post("/api/extract", async (req, reply) => {
    const session = randomUUID().slice(0, 8);
    const started = Date.now();
    const file = await req.file();
    if (!file) return reply.status(400).send({ error: "NO_FILE", message: "Chưa chọn file" });
    let buf: Buffer;
    try {
      // The PDF only ever lives in memory; it is never written to disk.
      buf = await file.toBuffer();
    } catch {
      return reply.status(413).send({ error: "TOO_LARGE", message: "File lớn hơn 20MB" });
    }
    try {
      const result = await extractContract(file.filename, buf);
      app.log.info({
        event: "extract",
        session,
        file: file.filename,
        pages: result.pageCount,
        ocr: result.ocr,
        mock: result.mock,
        signaturesFound: [result.signatures.koc.found, result.signatures.company.found].filter(Boolean).length,
        ms: Date.now() - started,
      });
      return result;
    } catch (e) {
      if (e instanceof ExtractError) {
        app.log.warn({ event: "extract", session, file: file.filename, error: e.code, ms: Date.now() - started });
        return reply.status(422).send({ error: e.code, message: e.message });
      }
      throw e;
    }
  });

  app.get<{ Querystring: { q?: string; limit?: string } }>("/api/history", async (req) =>
    history.list(req.query.q ?? "", Number(req.query.limit ?? 200) || 200),
  );

  app.post("/api/history", async (req, reply) => {
    const parsed = historyInputSchema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: "INVALID", message: "Dữ liệu không hợp lệ" });
    const entry = history.add(parsed.data);
    app.log.info({ event: "contract_done", id: entry.id, edited: parsed.data.editedFields });
    return entry;
  });

  app.get("/api/settings", async () => ({ ...settings.read(), version: config.version }));

  app.put("/api/settings", async (req, reply) => {
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: "INVALID", message: "Dữ liệu không hợp lệ" });
    const saved = settings.write(parsed.data);
    app.log.info({ event: "settings", autoUpdate: saved.autoUpdate });
    return { ...saved, version: config.version };
  });

  app.get("/api/update/check", async () => {
    const result = await checkForUpdate(config.version, opts.fetchImpl);
    app.log.info({ event: "update_check", latest: result.latest, available: result.updateAvailable, error: !!result.error });
    return result;
  });

  const mailbox = new UpdaterMailbox(path.join(config.dataDir, ".updater"));

  app.get("/api/update/status", async () => mailbox.status());

  // Covered by the Host/Origin guard above: a page on another site cannot trigger this.
  app.post("/api/update/apply", async (_req, reply) => {
    try {
      const id = mailbox.request();
      app.log.info({ event: "update_apply", id });
      return { id };
    } catch (e) {
      if (e instanceof UpdateBusyError) {
        return reply.status(409).send({ error: "BUSY", message: "Đang cập nhật – chờ một chút." });
      }
      if (!(e instanceof UpdaterOfflineError)) throw e;
      app.log.warn({ event: "update_apply", error: "UPDATER_OFFLINE" });
      return reply
        .status(503)
        .send({ error: "UPDATER_OFFLINE", message: "Trợ lý cập nhật chưa chạy – dùng lối tắt “Cập nhật” trên Desktop." });
    }
  });

  app.get("/api/logs/stats", async () => logs.stats());

  app.get("/api/logs/export", async (_req, reply) => {
    const zip = logs.exportZip(7);
    reply
      .header("content-type", "application/zip")
      .header("content-disposition", `attachment; filename="pure-econtract-log-${localDate()}.zip"`);
    return Buffer.from(zip);
  });

  app.delete("/api/logs", async () => {
    const deleted = logs.clear();
    app.log.info({ event: "logs_cleared", files: deleted });
    return { deleted, stats: logs.stats() };
  });

  if (config.webDir && fs.existsSync(config.webDir)) {
    await app.register(fastifyStatic, { root: config.webDir });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith("/api/")) return reply.status(404).send({ error: "NOT_FOUND" });
      return reply.sendFile("index.html");
    });
  }

  app.addHook("onClose", async () => history.close());
  return { app, logs, history, settings };
}
