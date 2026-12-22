// End-to-end UI check + README screenshots.
// Needs the app running at BASE_URL (default http://127.0.0.1:3000).
// Usage: node test/e2e/ui-flow.mjs [--screenshots]
import assert from "node:assert/strict";
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const SHOTS = process.argv.includes("--screenshots");
const PDF = "test/fixtures/hop-dong-mau-GIA.pdf";

const browser = await chromium.launch();
const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1360, height: 900 }, deviceScaleFactor: 2, locale: "vi-VN" });
await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
const page = await ctx.newPage();
const shot = async (name, top = false) => {
  if (!SHOTS) return;
  if (top) await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `docs/images/${name}.png` });
};
const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
const step = (s) => console.log("✓", s);

await page.goto(BASE);
await page.getByText("Kéo thả 1 hoặc nhiều file PDF hợp đồng vào đây").waitFor();
await shot("1-upload");
step("upload screen");

// Upload a fake contract
await page.locator('input[type="file"]').setInputFiles(PDF);
await page.getByText("Thông tin copy sang MobiFone").waitFor();
await page.waitForTimeout(800); // let pdf.js paint
await shot("2a-result");
step("result screen loads");

// Real extraction from the fake contract: no fake-data banner, CCCD found in the KOC section.
assert.equal(await page.getByText("BẢN THỬ GIAO DIỆN").count(), 0);
assert.equal(await page.getByRole("button", { name: "Xem lại bản cuối" }).isDisabled(), false);
step("real extraction, CCCD found");

// Copy the contract name and the CCCD (must keep the leading zero, full 12 digits)
await page.locator(".field").filter({ hasText: "Tên hợp đồng" }).locator(".field-body > .copy").first().click();
assert.equal(await clipboard(), "PURE - HDDV - HONGANH - AXE T11");
await page.locator(".field").filter({ hasText: "CCCD" }).getByRole("button", { name: /Copy/ }).click();
assert.equal(await clipboard(), "001234567890");
const sub = (label) => page.locator(".subfields label").filter({ hasText: label }).getByRole("button");
await sub("Tên không dấu").click();
assert.equal(await clipboard(), "HONGANH");
await sub("Nhãn hàng").click();
assert.equal(await clipboard(), "AXE");
await sub("Tháng").click();
assert.equal(await clipboard(), "T11");
step("copy buttons copy exact values (CCCD keeps leading zero, sub-parts of the name)");

// Click source link -> highlight appears
await page.locator(".field").filter({ hasText: "Email" }).locator(".source-link").click();
await page.locator(".highlight").waitFor();
await page.waitForTimeout(500);
await shot("2b-result-source-highlight");
step("source highlight");

// Errors block: bad email + short CCCD
await page.locator('input[type="email"]').fill("levanc@gmail");
await page.getByRole("button", { name: "Hiện / sửa" }).click();
await page.locator(".cccd input").fill("01234567");
await page.getByText("Email sai định dạng").waitFor();
await page.getByText("CCCD phải đủ 12 số (đang có 8)").waitFor();
assert.equal(await page.getByRole("button", { name: "Xem lại bản cuối" }).isDisabled(), true);
await page.waitForTimeout(300);
await shot("2c-result-errors");
step("errors block the review step");

// Fix: correct email, full CCCD
await page.locator('input[type="email"]').fill("levanc@gmail.com");
await page.locator(".cccd input").fill("001234567899");
// Brand edit updates document name live
await page.getByPlaceholder("VD: AXE").fill("dove");
await page.locator(".computed").filter({ hasText: "PURE - HDDV - HONGANH - DOVE T11" }).waitFor();
step("document name updates live");

// Go to the signature page, then drag the company signature box down a bit
await page.locator(".sig-row button").first().click();
// Remember where the app placed both boxes, to put them back after the editing tests (screenshots show the real placement)
const GEO = ["X", "Y", "Rộng", "Cao"];
const auto = {};
for (const w of ["KOC", "Công ty"]) {
  auto[w] = {};
  for (const n of GEO) auto[w][n] = await page.getByLabel(`${n} ô ký ${w}`).inputValue();
}
const box = page.locator(".sigbox").nth(1);
const bb = await box.boundingBox();
await page.mouse.move(bb.x + 20, bb.y + 10);
await page.mouse.down();
await page.mouse.move(bb.x + 20, bb.y + 40, { steps: 5 });
await page.mouse.up();
await page.getByText("bạn đã kéo lại vị trí").waitFor();
step("signature box drag");

// Choose another page for the KOC box with the page selector, then move it back
await page.getByLabel("Trang đặt ô ký KOC").selectOption("1");
await page.getByText("Trang 1 / 2").waitFor();
assert.equal(await page.locator(".sigbox").count(), 1);
await page.getByLabel("Trang đặt ô ký KOC").selectOption("2");
await page.getByText("Trang 2 / 2").waitFor();
assert.equal(await page.locator(".sigbox").count(), 2);
step("page selector moves a signature box between pages");

// Typed position and size; values outside the page are clamped
const geo = (name, which) => page.getByLabel(`${name} ô ký ${which}`);
await geo("Rộng", "Công ty").fill("150");
await geo("Rộng", "Công ty").press("Enter");
await geo("X", "Công ty").fill("5000");
await geo("X", "Công ty").press("Enter");
assert.equal(await geo("X", "Công ty").inputValue(), String(595 - 150));
await geo("X", "Công ty").fill("60");
await geo("X", "Công ty").press("Enter");
await geo("Cao", "Công ty").press("ArrowUp");
await page.getByText("bạn đã đổi kích thước").first().waitFor();
step("typed X / Y / width / height, clamped to the page");

// Resize with the corner handle
const kocBox = page.locator(".sigbox").first();
const wBefore = Number(await geo("Rộng", "KOC").inputValue());
const handle = await kocBox.locator(".resize").boundingBox();
await page.mouse.move(handle.x + 5, handle.y + 5);
await page.mouse.down();
await page.mouse.move(handle.x - 40, handle.y + 20, { steps: 5 });
await page.mouse.up();
assert.ok(Number(await geo("Rộng", "KOC").inputValue()) < wBefore);
step("resize handle changes the box size");

// Put both boxes back where the app found them
for (const w of ["KOC", "Công ty"]) {
  for (const n of ["Rộng", "Cao", "X", "Y"]) {
    await geo(n, w).fill(auto[w][n]);
    await geo(n, w).press("Enter");
  }
  for (const n of GEO) assert.equal(await geo(n, w).inputValue(), auto[w][n]);
}
step("boxes can be typed back to the found position");

// The signer follows the name printed under the box: KOC box over the company column → company's name; back → KOC
await geo("X", "KOC").fill(auto["Công ty"]["X"]);
await geo("X", "KOC").press("Enter");
assert.equal(await page.getByLabel("Người ký ô KOC", { exact: true }).inputValue(), "NGUYỄN VĂN MẪU");
await geo("X", "KOC").fill(auto["KOC"]["X"]);
await geo("X", "KOC").press("Enter");
assert.equal(await page.getByLabel("Người ký ô KOC", { exact: true }).inputValue(), "MÁ HỒNG ANH");
step("signer follows the name printed under the box");

// Signers come from the names read in the PDF; both boxes default to a digital signature, switchable
assert.equal(await page.getByLabel("Người ký ô KOC", { exact: true }).inputValue(), "MÁ HỒNG ANH");
assert.equal(await page.getByLabel("Người ký ô Công ty", { exact: true }).inputValue(), "NGUYỄN VĂN MẪU");
const kindRadio = (which, name) => page.getByRole("radiogroup", { name: `Loại chữ ký ô ${which}` }).getByRole("radio", { name });
for (const w of ["KOC", "Công ty"]) assert.equal(await kindRadio(w, "Chữ ký số (con dấu + chữ ký)").getAttribute("aria-checked"), "true");
await kindRadio("KOC", "Chữ ký ảnh").click();
assert.equal(await kindRadio("KOC", "Chữ ký ảnh").getAttribute("aria-checked"), "true");
await page.locator(".sigbox").first().getByText("Chữ ký ảnh", { exact: true }).waitFor();
await kindRadio("KOC", "Chữ ký số (con dấu + chữ ký)").click();
await page.getByLabel("Người ký ô Công ty", { exact: true }).selectOption("__other__");
await page.getByLabel("Tên người ký ô Công ty").fill("Trần Văn Kế Toán");
await page.getByLabel("Người ký ô Công ty", { exact: true }).selectOption("NGUYỄN VĂN MẪU");
step("signer picker lists extracted names, typed name possible; signature kind toggles");

// Parties panel: signer 1 / signer 2 with copyable name and email, read from the PDF
const parties = page.locator(".parties").first();
await parties.getByText("Người ký 2 – Công ty (Bên A)").waitFor();
await parties.getByText("CÔNG TY TNHH PURE MẪU").waitFor();
await parties.locator(".party").nth(1).locator(".party-item").filter({ hasText: "Người đại diện ký" }).getByRole("button").click();
assert.equal(await clipboard(), "NGUYỄN VĂN MẪU");
step("parties panel: signer 1 / signer 2 name and email copyable");

// Step pipeline: info and boxes done → "Xem lại" is the current step
assert.equal(await page.locator(".step-done").count(), 4);
assert.match(await page.locator('.step[aria-current="step"]').innerText(), /Xem lại/);
await page.waitForTimeout(500);
await shot("2e-signature-edit", true);
step("step pipeline shows the current step");

await page.getByRole("button", { name: "Xem lại bản cuối" }).click();
await page.getByText("Thông tin cuối cùng").waitFor();
await page.waitForTimeout(800);
await shot("3-review", true);
assert.equal(await page.getByRole("button", { name: "Đã tạo xong" }).isDisabled(), true);
await page.getByText("Tôi đã soát thông tin và vị trí ký").click();
await page.getByText("cũ: example@gmail.com").waitFor();
await page.getByText("cũ: 0012••••7890 (12 số)").waitFor();
step("review shows old -> new and requires the tick");

// Back keeps edits
await page.getByRole("button", { name: "Quay lại sửa" }).click();
assert.equal(await page.locator('input[type="email"]').inputValue(), "levanc@gmail.com");
await page.getByRole("button", { name: "Xem lại bản cuối" }).click();
await page.getByText("Tôi đã soát thông tin và vị trí ký").click();
step("back to edit keeps changes");

// Final PDF: all pages, named after the document, boxes drawn on the right page
const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Tạo PDF cuối cùng" }).click()]);
assert.equal(dl.suggestedFilename(), "PURE - HDDV - HONGANH - DOVE T11.pdf");
const finalPath = await dl.path();
const { PDFDocument } = await import("pdf-lib");
const finalDoc = await PDFDocument.load((await import("node:fs")).readFileSync(finalPath));
assert.equal(finalDoc.getPageCount(), 2);
if (process.env.KEEP_FINAL_PDF) (await import("node:fs")).copyFileSync(finalPath, process.env.KEEP_FINAL_PDF);
await page.getByText("~/Downloads/PURE - HDDV - HONGANH - DOVE T11.pdf").waitFor();
await page.getByText("Tìm file ở đâu?").click();
if (SHOTS) {
  const tag = await page.addStyleTag({ content: "footer{display:none!important}" });
  await page.locator(".final-pdf").screenshot({ path: "docs/images/3b-saved-hint.png" });
  await tag.evaluate((el) => el.remove());
}
step("final PDF keeps all pages and is named after the document");

// Copy all: fixed format for pasting into other tools
await page.locator(".actions").getByRole("button", { name: /Copy tất cả/ }).click();
const all = await clipboard();
assert.match(all, /^- Tên tài liệu: PURE - HDDV - HONGANH - DOVE T11$/m);
assert.match(all, /^ {3}\+ CMT\/CCCD\/Số hộ chiếu: 001234567899$/m);
assert.match(all, /^ {3}\+ Loại ký: EKYC$/m);
assert.match(all, /^ {3}\+ Mã số thuế: \(không có trong hợp đồng\)$/m); // this PDF has no KOC tax code → not invented
assert.match(all, /^- Người ký 2 \(Công ty – Bên A\):$/m);
assert.match(all, /^ {3}\+ Họ tên: NGUYỄN VĂN MẪU$/m);
assert.match(all, /^ {3}\+ Loại chữ ký: Chữ ký số \(con dấu \+ chữ ký\)$/m);
assert.match(all, /^- Thông tin chữ ký ảnh:\n {3}\+ \(không có ô nào\)$/m);
assert.match(all, /^- Thông tin chữ ký số \(con dấu \+ chữ ký\):\n {3}1\. MÁ HỒNG ANH \(KOC – Bên B\)$/m);
assert.match(all, /^ {3}2\. NGUYỄN VĂN MẪU \(Công ty – Bên A\)$/m);
const json = JSON.parse(all.slice(all.indexOf("{")));
assert.equal(json.ben_cong_tac_vien.cccd.so, "001234567899"); // the corrected CCCD, as a string
assert.equal(json.econtract.ten_tai_lieu, "PURE - HDDV - HONGANH - DOVE T11");
assert.equal(json.thu_lao.tong_gia_tri, null); // not in this PDF → null, never invented
step("copy all uses the 'Tên tài liệu / Người ký' format and ends with the contract JSON");
assert.match(all, /^ {3}\+ Ô “Con dấu\/Chữ ký”: x=\d+, y=\d+, rộng=\d+, cao=\d+$/m);
assert.match(all, /^ {3}\+ Ô “Thông tin chữ ký số”: /m);
assert.deepEqual(json.econtract.o_ky[0].vung.map((v) => v.ten), ["Con dấu/Chữ ký", "Thông tin chữ ký số"]);
assert.deepEqual(json.econtract.o_ky[1].vung.map((v) => v.ten), ["Con dấu/Chữ ký", "Thông tin chữ ký số"]);
assert.match(all, /^- Ngày hợp đồng: 05\/11\/2026$/m); // "Ngày 05 tháng 11 năm 2026" in this PDF
assert.match(all, /^ {3}\+ Ngày sinh: \(không có trong hợp đồng\)$/m);

// Delete the company box, check it is gone everywhere, then put it back
await page.getByRole("button", { name: "Quay lại sửa" }).click();
const sigRows = page.locator(".sig-row");
await page.getByRole("button", { name: "Xóa ô ký Công ty" }).click();
await sigRows.first().getByRole("button", { name: "Xem", exact: true }).click();
await page.waitForTimeout(300);
assert.equal(await page.locator(".page .sigbox").count(), 1);
await page.locator(".actions").getByRole("button", { name: /Copy tất cả/ }).click();
const noCompany = await clipboard();
assert.match(noCompany, /^ {3}\+ Ô ký: \(đã xóa – không đặt ô ký\)$/m);
assert.equal(JSON.parse(noCompany.slice(noCompany.indexOf("{"))).econtract.o_ky.length, 1);
await page.getByRole("button", { name: "Xóa ô ký KOC" }).click();
await page.getByText("Đã xóa cả 2 ô ký").first().waitFor();
assert.ok(await page.locator(".actions").getByRole("button", { name: /Copy tất cả/ }).isDisabled());
await page.getByRole("button", { name: "Thêm lại ô ký KOC" }).click();
await page.getByRole("button", { name: "Thêm lại ô ký Công ty" }).click();
await sigRows.first().getByRole("button", { name: "Xem", exact: true }).click();
await page.waitForTimeout(300);
assert.equal(await page.locator(".page .sigbox").count(), 2);
await page.getByRole("button", { name: "Xem lại bản cuối" }).click();
await page.getByText("Tôi đã soát thông tin và vị trí ký").click();
step("a signature box can be deleted and added back; at least one box is required");

// Screenshot of the two signature boxes goes to the clipboard as an image
await page.getByRole("button", { name: "Copy ảnh vùng 2 ô ký" }).click();
await page.getByRole("button", { name: "Đã copy ảnh" }).waitFor();
const types = await page.evaluate(async () => (await navigator.clipboard.read())[0].types);
assert.ok(types.includes("image/png"));
if (SHOTS) {
  const b64 = await page.evaluate(async () => {
    const blob = await (await navigator.clipboard.read())[0].getType("image/png");
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = "";
    for (const c of buf) s += String.fromCharCode(c);
    return btoa(s);
  });
  (await import("node:fs")).writeFileSync("docs/images/6-signature-area.png", Buffer.from(b64, "base64"));
}
step("signature area image copied to clipboard");

await page.getByRole("button", { name: "Đã tạo xong" }).click();
await page.getByText("Đã lưu vào lịch sử").waitFor();
step("done saves history");

await page.getByRole("button", { name: "Lịch sử" }).click();
await page.getByText("PURE - HDDV - HONGANH - DOVE T11").first().waitFor();
await page.getByPlaceholder("Tìm theo tên đối tác…").fill("hong anh");
await page.waitForTimeout(400);
assert.ok((await page.locator("tbody tr").count()) >= 1);
assert.equal(await page.locator("tbody").getByText(/\d{12}/).count(), 0);
await shot("4-history");
step("history search, no full CCCD shown");

await page.getByRole("button", { name: "Cài đặt" }).click();
await page.getByText("Nhật ký (log)").waitFor();
await page.waitForTimeout(300);
await page.getByRole("button", { name: "Kiểm tra bản mới" }).click();
await page.locator(".settings .alert").first().waitFor();
await shot("5-settings");
step("update check button");
await page.getByRole("button", { name: "Xóa toàn bộ log" }).click();
await page.getByText("Lịch sử hợp đồng").waitFor();
await shot("5b-settings-delete-log");
await page.getByRole("button", { name: "Xóa", exact: true }).click();
await page.getByText(/Đã xóa \d+ file log/).waitFor();
step("delete logs with confirmation");

// ---------- One-click update ("Cập nhật ngay"), update helper simulated ----------
{
  // The version the app really runs (0.4.0 locally, 0.0.0-ci on CI); the button needs a release-style number.
  const cur = (await (await page.request.get(`${BASE}/health`)).json()).version;
  let applied = 0;
  let polls = 0;
  let outcome = "rolled-back";
  const idle = { available: true, state: "idle", message: "", from: "", to: "", id: "" };
  await page.route("**/api/update/check", (r) =>
    r.fulfill({ json: { current: cur, latest: "9.9.9", updateAvailable: true } }),
  );
  await page.route("**/api/update/apply", (r) => {
    applied++;
    polls = 0;
    return r.fulfill({ json: { id: `req-${applied}` } });
  });
  await page.route("**/api/update/status", (r) => {
    if (!applied) return r.fulfill({ json: idle });
    polls++;
    const state = polls < 2 ? "pulling" : outcome;
    const message = outcome === "rolled-back" ? `Bản mới v9.9.9 không chạy được – đã quay về bản cũ v${cur}.` : "";
    return r.fulfill({ json: { ...idle, state, message, from: cur, to: "9.9.9", id: `req-${applied}` } });
  });

  await page.getByRole("button", { name: "Kiểm tra bản mới" }).click();
  await page.getByRole("button", { name: "Cập nhật ngay" }).waitFor();
  await shot("5c-settings-update-now");
  await page.getByRole("button", { name: "Cập nhật ngay" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Hợp đồng đang làm dở").waitFor();
  await shot("5d-settings-update-confirm");
  await dialog.getByRole("button", { name: "Cập nhật ngay" }).click();
  await page.getByText("Đang tải bản mới…").waitFor();
  await shot("5e-settings-update-progress");
  await page.getByText("Chưa cập nhật được.").waitFor({ timeout: 15000 });
  await page.getByText(`đã quay về bản cũ v${cur}`).waitFor();
  await shot("5f-settings-update-rolled-back");
  assert.ok(await page.getByText("Bấm đúp", { exact: false }).first().isVisible(), "shortcut steps shown as fallback");
  step("update now: confirm, progress, rollback shown with shortcut fallback");

  // Success: the app comes back with the new version → page reloads itself.
  outcome = "restarting";
  await page.route("**/health", (r) => r.fulfill({ json: { ok: true, version: polls >= 2 ? "9.9.9" : cur } }));
  await page.getByRole("button", { name: "Kiểm tra bản mới" }).click();
  await page.getByRole("button", { name: "Cập nhật ngay" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Cập nhật ngay" }).click();
  await page.getByText("Đã cập nhật lên v9.9.9").waitFor({ timeout: 15000 });
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.waitForEvent("load", { timeout: 10000 });
  step("update now: success reloads the page");

  // Helper not running → no button, the Desktop shortcut steps instead.
  await page.route("**/api/update/check", (r) =>
    r.fulfill({ json: { current: cur, latest: "9.9.9", updateAvailable: true } }),
  );
  await page.route("**/api/update/status", (r) => r.fulfill({ json: { ...idle, available: false } }));
  await page.getByRole("button", { name: "Cài đặt" }).click();
  await page.getByRole("button", { name: "Kiểm tra bản mới" }).click();
  await page.getByText("Có bản mới v9.9.9").waitFor();
  await page.waitForTimeout(300);
  assert.equal(await page.getByRole("button", { name: "Cập nhật ngay" }).count(), 0);
  assert.ok(await page.getByText("Bấm đúp").first().isVisible());
  await page.unrouteAll({ behavior: "ignoreErrors" });
  step("update helper not running: shortcut steps, no button");
}

// ---------- Batch: several PDFs at once ----------
const fs = await import("node:fs");
const pdfBuf = fs.readFileSync(PDF);
await page.getByRole("button", { name: "Xử lý" }).click();
await page.locator('input[type="file"]').setInputFiles([
  { name: "HD-1.pdf", mimeType: "application/pdf", buffer: pdfBuf },
  { name: "HD-2.pdf", mimeType: "application/pdf", buffer: fs.readFileSync("test/fixtures/hop-dong-mau-GIA-5.pdf") },
  { name: "hong.pdf", mimeType: "application/pdf", buffer: Buffer.from("not a pdf") },
]);
await page.getByText("Danh sách hợp đồng (0/3 đã xong)").waitFor();
await page.locator(".q-failed").waitFor();
assert.equal(await page.locator(".queue-item").count(), 3);
await page.locator(".q-ready").waitFor(); // HD-1: everything found
await page.locator(".q-needs-fix").waitFor(); // HD-2: two ID numbers, user must pick
step("batch: 3 files queued, broken file flagged");

// Duplicate name is skipped
await page.locator('.queue input[type="file"]').setInputFiles([{ name: "HD-1.pdf", mimeType: "application/pdf", buffer: pdfBuf }]);
await page.getByText("Bỏ qua: HD-1.pdf (trùng tên)").waitFor();
step("batch: duplicate skipped");

let pickShot = false;
async function finishActive() {
  const pick = page.locator(".candidate").first().locator('input[type="radio"]');
  if (await pick.count()) {
    if (!pickShot) {
      await page.waitForTimeout(800);
      await shot("2d-result-pick-cccd", true);
      pickShot = true;
    }
    await pick.click();
  }
  await page.getByRole("button", { name: "Xem lại bản cuối" }).click();
  await page.getByText("Tôi đã soát thông tin và vị trí ký").click();
  await page.getByRole("button", { name: "Đã tạo xong" }).click();
}
await finishActive();
await page.getByText("Mở hợp đồng tiếp theo: HD-2.pdf").waitFor();
await page.waitForTimeout(500);
await shot("7-batch-queue");
await finishActive();
await page.getByText("Lô đã xong hết").waitFor();
await page.getByText("2/3 hợp đồng đã xong").waitFor();
await shot("7b-batch-summary", true);
const downloads = [];
page.on("download", (d) => downloads.push(d.suggestedFilename()));
await page.getByRole("button", { name: /Tải tất cả PDF cuối cùng \(2\)/ }).click();
await page.getByText("~/Downloads/PURE - HDDV - HONGANH - AXE T11.pdf").first().waitFor();
await page.waitForTimeout(500);
assert.equal(downloads.length, 2);
step("batch: done items advance automatically, summary downloads all final PDFs");

await page.getByRole("button", { name: "Làm lô mới" }).click();
await page.getByText("Kéo thả 1 hoặc nhiều file PDF").waitFor();
step("batch: new batch resets");

// A single unreadable file must not trap the user.
await page.locator('input[type="file"]').setInputFiles([{ name: "hong.pdf", mimeType: "application/pdf", buffer: Buffer.from("x") }]);
await page.getByRole("button", { name: "✕ Bỏ file này" }).click();
await page.getByText("Kéo thả 1 hoặc nhiều file PDF").waitFor();
step("single broken file can be removed");

await browser.close();
console.log("\nUI flow OK");
