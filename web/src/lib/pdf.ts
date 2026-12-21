import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { PDFDocument } from "pdf-lib";
import type { SignatureBox } from "@pure/shared";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export const COLORS = { koc: "#2563eb", company: "#ea580c" } as const;

export function loadPdf(bytes: Uint8Array) {
  // pdf.js transfers the buffer to its worker, so give it a copy.
  return pdfjs.getDocument({ data: bytes.slice() }).promise;
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const safeName = (s: string) => s.replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "trang-ky";

/** PNG of every page holding a signature box, boxes drawn on top. */
export async function exportPng(
  doc: pdfjs.PDFDocumentProxy,
  boxes: { koc: SignatureBox; company: SignatureBox },
  baseName: string,
) {
  const pages = [...new Set([boxes.koc.page, boxes.company.page])].sort((a, b) => a - b);
  for (const n of pages) {
    const page = await doc.getPage(n);
    const scale = 2;
    const vp = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = vp.width;
    canvas.height = vp.height;
    await page.render({ canvas, viewport: vp }).promise;
    const ctx = canvas.getContext("2d")!;
    for (const [key, label] of [["koc", "① KOC"], ["company", "② Công ty"]] as const) {
      const b = boxes[key];
      if (b.page !== n) continue;
      ctx.strokeStyle = COLORS[key];
      ctx.lineWidth = 4;
      ctx.setLineDash([12, 6]);
      ctx.strokeRect(b.x * scale, b.y * scale, b.w * scale, b.h * scale);
      ctx.fillStyle = COLORS[key];
      ctx.font = "bold 28px -apple-system, sans-serif";
      ctx.fillText(label, b.x * scale + 10, b.y * scale + 36);
    }
    const blob = await new Promise<Blob>((r, j) => canvas.toBlob((b) => (b ? r(b) : j(new Error("toBlob"))), "image/png"));
    download(blob, `${safeName(baseName)} - trang ${n}.png`);
  }
}

async function renderWithBoxes(
  doc: pdfjs.PDFDocumentProxy,
  n: number,
  boxes: { koc: SignatureBox; company: SignatureBox },
  scale: number,
): Promise<HTMLCanvasElement> {
  const page = await doc.getPage(n);
  const vp = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = vp.width;
  canvas.height = vp.height;
  await page.render({ canvas, viewport: vp }).promise;
  const ctx = canvas.getContext("2d")!;
  for (const [key, label] of [["koc", "① KOC"], ["company", "② Công ty"]] as const) {
    const b = boxes[key];
    if (b.page !== n) continue;
    ctx.strokeStyle = COLORS[key];
    ctx.lineWidth = 2 * scale;
    ctx.setLineDash([6 * scale, 3 * scale]);
    ctx.strokeRect(b.x * scale, b.y * scale, b.w * scale, b.h * scale);
    ctx.fillStyle = COLORS[key];
    ctx.font = `bold ${12 * scale}px -apple-system, sans-serif`;
    ctx.fillText(label, b.x * scale + 4 * scale, b.y * scale + 15 * scale);
  }
  return canvas;
}

/**
 * A NEW PDF containing only the signature page(s) with boxes drawn, made from the pages exactly as
 * displayed (rotation and crop applied). The original file is not modified.
 */
export async function exportPdf(
  doc: pdfjs.PDFDocumentProxy,
  boxes: { koc: SignatureBox; company: SignatureBox },
  baseName: string,
) {
  const out = await PDFDocument.create();
  const pages = [...new Set([boxes.koc.page, boxes.company.page])].sort((a, b) => a - b);
  for (const n of pages) {
    const view = (await doc.getPage(n)).getViewport({ scale: 1 });
    const canvas = await renderWithBoxes(doc, n, boxes, 2);
    const png = await new Promise<Blob>((r, j) => canvas.toBlob((b) => (b ? r(b) : j(new Error("toBlob"))), "image/png"));
    const img = await out.embedPng(await png.arrayBuffer());
    out.addPage([view.width, view.height]).drawImage(img, { x: 0, y: 0, width: view.width, height: view.height });
  }
  const saved = await out.save();
  download(new Blob([saved as BlobPart], { type: "application/pdf" }), `${safeName(baseName)} - trang ky.pdf`);
}

/**
 * Image of the area around both signature boxes (with the "ĐẠI DIỆN BÊN A/B" headings above them).
 * Boxes on different pages are stacked into one image.
 */
export async function captureSignatureArea(
  doc: pdfjs.PDFDocumentProxy,
  boxes: { koc: SignatureBox; company: SignatureBox },
): Promise<Blob> {
  const scale = 2.5;
  const margin = 70; // pt around the boxes, enough to include the headings above
  const pages = [...new Set([boxes.koc.page, boxes.company.page])].sort((a, b) => a - b);
  const crops: HTMLCanvasElement[] = [];
  for (const n of pages) {
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale });
    const full = document.createElement("canvas");
    full.width = vp.width;
    full.height = vp.height;
    await page.render({ canvas: full, viewport: vp }).promise;
    const onPage = (["koc", "company"] as const).filter((k) => boxes[k].page === n);
    const ctx = full.getContext("2d")!;
    for (const key of onPage) {
      const b = boxes[key];
      ctx.strokeStyle = COLORS[key];
      ctx.lineWidth = 5;
      ctx.setLineDash([14, 7]);
      ctx.strokeRect(b.x * scale, b.y * scale, b.w * scale, b.h * scale);
      ctx.fillStyle = COLORS[key];
      ctx.font = "bold 30px -apple-system, sans-serif";
      ctx.fillText(key === "koc" ? "① KOC" : "② Công ty", b.x * scale + 10, b.y * scale + 38);
    }
    const { width, height } = page.getViewport({ scale: 1 });
    const x0 = Math.max(0, Math.min(...onPage.map((k) => boxes[k].x)) - margin);
    const y0 = Math.max(0, Math.min(...onPage.map((k) => boxes[k].y)) - margin);
    const x1 = Math.min(width, Math.max(...onPage.map((k) => boxes[k].x + boxes[k].w)) + margin);
    const y1 = Math.min(height, Math.max(...onPage.map((k) => boxes[k].y + boxes[k].h)) + margin / 2);
    const crop = document.createElement("canvas");
    crop.width = (x1 - x0) * scale;
    crop.height = (y1 - y0) * scale;
    crop.getContext("2d")!.drawImage(full, x0 * scale, y0 * scale, crop.width, crop.height, 0, 0, crop.width, crop.height);
    crops.push(crop);
  }
  const out = document.createElement("canvas");
  out.width = Math.max(...crops.map((c) => c.width));
  out.height = crops.reduce((h, c) => h + c.height, 0);
  const octx = out.getContext("2d")!;
  octx.fillStyle = "#fff";
  octx.fillRect(0, 0, out.width, out.height);
  let y = 0;
  for (const c of crops) {
    octx.drawImage(c, 0, y);
    y += c.height;
  }
  return new Promise<Blob>((r, j) => out.toBlob((b) => (b ? r(b) : j(new Error("toBlob"))), "image/png"));
}

/** Copy a PNG to the clipboard. Returns false when the browser refuses (then download instead). */
export async function copyImage(blob: Blob): Promise<boolean> {
  try {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    return true;
  } catch {
    return false;
  }
}

export function downloadBlob(blob: Blob, name: string) {
  download(blob, name);
}
