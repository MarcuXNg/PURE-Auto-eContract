import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PDFDocument, degrees } from "pdf-lib";
import { buildApp, type App } from "./app.js";
import { checkForUpdate, latestVersion } from "./update.js";

let dir: string;
let ctx: App;

async function makePdf(pages = 2): Promise<Buffer> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([595, 842]);
  return Buffer.from(await doc.save());
}

function multipart(name: string, content: Buffer) {
  const boundary = "----pure" + Math.random().toString(16).slice(2);
  const head = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: application/pdf\r\n\r\n`;
  const payload = Buffer.concat([Buffer.from(head), content, Buffer.from(`\r\n--${boundary}--\r\n`)]);
  return { payload, headers: { "content-type": `multipart/form-data; boundary=${boundary}` } };
}

function readAllLogs(): string {
  const logDir = path.join(dir, "logs");
  return fs
    .readdirSync(logDir)
    .map((f) => fs.readFileSync(path.join(logDir, f), "utf8"))
    .join("\n");
}

const flush = () => new Promise((r) => setTimeout(r, 50));

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "pure-test-"));
  ctx = await buildApp({ dataDir: dir, webDir: null, version: "test", host: "127.0.0.1", port: 0 });
});

afterEach(async () => {
  await ctx.app.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("api", () => {
  it("health returns version", async () => {
    const res = await ctx.app.inject({ url: "/health" });
    expect(res.json()).toEqual({ ok: true, version: "test" });
  });

  it("extract reads page count; a PDF without text gets a notice and empty fields", async () => {
    const res = await ctx.app.inject({ method: "POST", url: "/api/extract", ...multipart("a.pdf", await makePdf(3)) });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.pageCount).toBe(3);
    expect(body.mock).toBe(false);
    expect(body.notice).toMatch(/scan/);
    expect(body.signatures.koc).toMatchObject({ page: 3, found: false });
  });

  it("extract returns the CCCD as a string with its leading zero", async () => {
    const pdf = fs.readFileSync(path.resolve(import.meta.dirname, "../../test/fixtures/hop-dong-mau-GIA.pdf"));
    const res = await ctx.app.inject({ method: "POST", url: "/api/extract", ...multipart("a.pdf", pdf) });
    expect(res.json().fields.cccd.value).toBe("001234567890");
  });

  it("extract rejects a non-PDF file", async () => {
    const res = await ctx.app.inject({
      method: "POST",
      url: "/api/extract",
      ...multipart("a.pdf", Buffer.from("hello")),
    });
    expect(res.statusCode).toBe(422);
    expect(res.json().error).toBe("NOT_PDF");
  });

  it("history stores only last 4 digits and searches without diacritics", async () => {
    const entry = {
      fileName: "a.pdf",
      partnerName: "MÁ HỒNG ANH",
      documentName: "PURE - HDDV - HONGANH - AXE T11",
      cccdLast4: "7890",
      editedFields: ["email"],
    };
    expect((await ctx.app.inject({ method: "POST", url: "/api/history", payload: entry })).statusCode).toBe(200);
    const bad = await ctx.app.inject({
      method: "POST",
      url: "/api/history",
      payload: { ...entry, cccdLast4: "001234567890" },
    });
    expect(bad.statusCode).toBe(400);
    const list = (await ctx.app.inject({ url: "/api/history?q=hong%20anh" })).json();
    expect(list).toHaveLength(1);
    expect(list[0].cccdLast4).toBe("7890");
  });

  it("history prunes rows older than 12 months", () => {
    const entry = { fileName: "a", partnerName: "A B", documentName: "x", cccdLast4: "1234", editedFields: [] };
    const old = new Date();
    old.setMonth(old.getMonth() - 13);
    ctx.history.add(entry, old);
    ctx.history.add(entry);
    expect(ctx.history.list()).toHaveLength(1);
  });

  it("settings default to autoUpdate off and persist in the format the scripts read", async () => {
    expect((await ctx.app.inject({ url: "/api/settings" })).json().autoUpdate).toBe(false);
    await ctx.app.inject({ method: "PUT", url: "/api/settings", payload: { autoUpdate: true } });
    expect(fs.readFileSync(path.join(dir, "settings.json"), "utf8")).toContain('"autoUpdate": true');
  });

  it("never logs a full CCCD, email or partner name", async () => {
    await ctx.app.inject({ method: "POST", url: "/api/extract", ...multipart("a.pdf", await makePdf()) });
    await ctx.app.inject({
      method: "POST",
      url: "/api/history",
      payload: {
        fileName: "a.pdf",
        partnerName: "MÁ HỒNG ANH",
        documentName: "PURE - HDDV - HONGANH - AXE T11",
        cccdLast4: "7890",
        editedFields: [],
      },
    });
    await ctx.app.inject({ url: "/api/history?q=M%C3%81%20H%E1%BB%92NG" });
    await flush();
    const logs = readAllLogs();
    expect(logs.length).toBeGreaterThan(0);
    expect(logs).not.toMatch(/(?<!\d)\d{12}(?!\d)/);
    expect(logs).not.toContain("example@gmail.com");
    expect(logs).not.toContain("HỒNG");
  });

  it("rejects a rebound Host header and cross-site writes", async () => {
    const evil = await ctx.app.inject({ url: "/api/history", headers: { host: "attacker.example:3000" } });
    expect(evil.statusCode).toBe(403);
    const ok = await ctx.app.inject({ url: "/api/history", headers: { host: "localhost:3000" } });
    expect(ok.statusCode).toBe(200);
    const csrf = await ctx.app.inject({
      method: "DELETE",
      url: "/api/logs",
      headers: { host: "localhost:3000", origin: "https://attacker.example" },
    });
    expect(csrf.statusCode).toBe(403);
  });

  it("reports rotated pages with width and height swapped", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([595, 842]).setRotation(degrees(90));
    const res = await ctx.app.inject({
      method: "POST",
      url: "/api/extract",
      ...multipart("r.pdf", Buffer.from(await doc.save())),
    });
    expect(res.json().pages[0]).toEqual({ width: 842, height: 595 });
  });

  it("deleting logs keeps history, and logging continues afterwards", async () => {
    ctx.history.add({ fileName: "a", partnerName: "A B", documentName: "x", cccdLast4: "1234", editedFields: [] });
    await ctx.app.inject({ url: "/health" });
    ctx.app.log.info({ event: "x" });
    await flush();
    expect(ctx.logs.stats().files).toBe(1);
    const res = (await ctx.app.inject({ method: "DELETE", url: "/api/logs" })).json();
    expect(res.deleted).toBe(1);
    expect(ctx.history.list()).toHaveLength(1);
    ctx.app.log.info({ event: "after" });
    await flush();
    expect(ctx.logs.stats().files).toBe(1);
  });

  it("prunes log files older than 30 days and exports a zip", async () => {
    fs.writeFileSync(path.join(dir, "logs", "app-2000-01-01.log"), "{}\n");
    expect(ctx.logs.prune()).toBe(1);
    ctx.app.log.info({ event: "x" });
    await flush();
    const res = await ctx.app.inject({ url: "/api/logs/export" });
    expect(res.headers["content-type"]).toBe("application/zip");
    expect(res.rawPayload.subarray(0, 2).toString()).toBe("PK");
  });
});

describe("update check", () => {
  const fakeFetch = (tags: string[]) =>
    (async (url: string | URL | Request) =>
      String(url).includes("/token")
        ? new Response(JSON.stringify({ token: "t" }))
        : new Response(JSON.stringify({ tags }))) as typeof fetch;

  it("picks the highest semver tag", () => {
    expect(latestVersion(["latest", "0.1.0", "0.10.0", "0.2.3", "sha-abc"])).toBe("0.10.0");
  });

  it("reports a newer version", async () => {
    expect(await checkForUpdate("0.1.0", fakeFetch(["0.1.0", "0.2.0", "latest"]))).toMatchObject({
      latest: "0.2.0",
      updateAvailable: true,
    });
    expect((await checkForUpdate("0.2.0", fakeFetch(["0.1.0", "0.2.0"]))).updateAvailable).toBe(false);
  });

  it("handles prerelease and non-semver current versions", async () => {
    expect((await checkForUpdate("0.2.0-rc.1", fakeFetch(["0.2.0"]))).updateAvailable).toBe(true);
    expect((await checkForUpdate("0.3.0-rc.1", fakeFetch(["0.2.0"]))).updateAvailable).toBe(false);
    const dev = await checkForUpdate("dev", fakeFetch(["0.2.0"]));
    expect(dev.updateAvailable).toBe(false);
    expect(dev.error).toMatch(/Không so sánh được/);
  });

  it("fails softly when offline", async () => {
    const offline = (async () => {
      throw new Error("offline");
    }) as typeof fetch;
    expect(await checkForUpdate("0.1.0", offline)).toMatchObject({ updateAvailable: false, latest: null });
  });
});

describe("one-click update mailbox", () => {
  const mb = () => path.join(dir, ".updater");
  const write = (name: string, content: string) => {
    fs.mkdirSync(mb(), { recursive: true });
    fs.writeFileSync(path.join(mb(), name), content);
  };
  const nowS = () => Math.floor(Date.now() / 1000);
  const status = async () => (await ctx.app.inject({ method: "GET", url: "/api/update/status", headers: { host: "localhost:3000" } })).json();
  const apply = (origin?: string) =>
    ctx.app.inject({
      method: "POST",
      url: "/api/update/apply",
      headers: { host: "localhost:3000", ...(origin ? { origin } : {}) },
    });

  it("helper not running → not available, apply refused with 503", async () => {
    expect(await status()).toMatchObject({ available: false, state: "idle" });
    const r = await apply("http://localhost:3000");
    expect(r.statusCode).toBe(503);
    expect(fs.existsSync(path.join(mb(), "request"))).toBe(false);
  });

  it("stale heartbeat counts as not running", async () => {
    write("alive", String(nowS() - 60));
    expect((await status()).available).toBe(false);
  });

  it("apply drops a request file with a fresh id; a second apply is refused while queued", async () => {
    write("alive", String(nowS()));
    expect((await status()).available).toBe(true);
    const r = await apply("http://localhost:3000");
    expect(r.statusCode).toBe(200);
    const { id } = r.json();
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(fs.readFileSync(path.join(mb(), "request"), "utf8")).toBe(id);
    expect(await status()).toMatchObject({ state: "queued", id });
    expect((await apply("http://localhost:3000")).statusCode).toBe(409);
  });

  it("a page on another site cannot trigger an update", async () => {
    write("alive", String(nowS()));
    expect((await apply("https://evil.example")).statusCode).toBe(403);
    expect(fs.existsSync(path.join(mb(), "request"))).toBe(false);
  });

  it("reports the helper's progress; busy counts as available even without heartbeat", async () => {
    write("alive", String(nowS() - 120));
    write("status.json", JSON.stringify({ state: "restarting", message: "Đang khởi động lại app…", from: "0.4.0", to: "0.5.0", id: "abc", at: nowS() }));
    expect(await status()).toMatchObject({ available: true, state: "restarting", from: "0.4.0", to: "0.5.0", id: "abc" });
    expect((await apply("http://localhost:3000")).statusCode).toBe(409);
  });

  it("finished results are passed through; garbage status file reads as idle", async () => {
    write("alive", String(nowS()));
    write("status.json", JSON.stringify({ state: "rolled-back", message: "Bản mới không chạy được", from: "0.4.0", to: "0.5.0", id: "x", at: nowS() }));
    expect(await status()).toMatchObject({ state: "rolled-back", message: "Bản mới không chạy được" });
    write("status.json", "{half");
    expect(await status()).toMatchObject({ state: "idle", available: true });
  });
});
