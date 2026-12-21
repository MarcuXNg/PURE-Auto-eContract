import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { activeBoxKeys, boxParts, type SignatureBox } from "@pure/shared";
import { drawBoxesOnPdf, type PdfRect } from "./finalPdf";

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

/** Divider and part names ("Chữ ký ảnh" | "Thông tin chữ ký ảnh", …) inside a box on a canvas. */
function drawParts(ctx: CanvasRenderingContext2D, b: SignatureBox, scale: number, color: string) {
  const [, info] = boxParts(b);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(info.x * scale, b.y * scale);
  ctx.lineTo(info.x * scale, (b.y + b.h) * scale);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.font = `600 ${Math.round(9 * scale)}px -apple-system, sans-serif`;
  ctx.textBaseline = "middle";
  for (const p of boxParts(b)) ctx.fillText(p.label, (p.x + p.w / 2) * scale, (p.y + p.h / 2) * scale, p.w * scale - 8);
  ctx.restore();
}

/** PNG of every page holding a signature box, boxes drawn on top. */
export async function exportPng(
  doc: pdfjs.PDFDocumentProxy,
  boxes: { koc: SignatureBox; company: SignatureBox },
  baseName: string,
) {
  const pages = [...new Set(activeBoxKeys(boxes).map((k) => boxes[k].page))].sort((a, b) => a - b);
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
      drawParts(ctx, b, scale, COLORS[key]);
      ctx.fillStyle = COLORS[key];
      ctx.font = "bold 28px -apple-system, sans-serif";
      ctx.fillText(label, b.x * scale, b.y * scale - 10);
    }
    const blob = await new Promise<Blob>((r, j) => canvas.toBlob((b) => (b ? r(b) : j(new Error("toBlob"))), "image/png"));
    download(blob, `${safeName(baseName)} - trang ${n}.png`);
  }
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
  const pages = [...new Set(activeBoxKeys(boxes).map((k) => boxes[k].page))].sort((a, b) => a - b);
  const crops: HTMLCanvasElement[] = [];
  for (const n of pages) {
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale });
    const full = document.createElement("canvas");
    full.width = vp.width;
    full.height = vp.height;
    await page.render({ canvas: full, viewport: vp }).promise;
    const onPage = activeBoxKeys(boxes).filter((k) => boxes[k].page === n);
    const ctx = full.getContext("2d")!;
    for (const key of onPage) {
      const b = boxes[key];
      ctx.strokeStyle = COLORS[key];
      ctx.lineWidth = 5;
      ctx.setLineDash([14, 7]);
      ctx.strokeRect(b.x * scale, b.y * scale, b.w * scale, b.h * scale);
      drawParts(ctx, b, scale, COLORS[key]);
      ctx.fillStyle = COLORS[key];
      ctx.font = "bold 30px -apple-system, sans-serif";
      ctx.fillText(key === "koc" ? "① KOC" : "② Công ty", b.x * scale, b.y * scale - 12);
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

/**
 * Final PDF to upload to MobiFone: ALL pages of the original, content untouched (vector, text selectable),
 * optionally with the two signature boxes outlined. Box coordinates are converted from the displayed
 * page (top-left origin, rotation/crop applied) to PDF user space through pdf.js, so rotated or cropped
 * pages stay correct. The original file is not modified; a new file is downloaded (browser → ~/Downloads).
 */
export async function exportFinalPdf(
  doc: pdfjs.PDFDocumentProxy,
  bytes: Uint8Array,
  boxes: { koc: SignatureBox; company: SignatureBox },
  fileName: string,
  opts: { showBoxes: boolean },
): Promise<string> {
  const rects: PdfRect[] = [];
  if (opts.showBoxes) {
    for (const key of activeBoxKeys(boxes)) {
      const b = boxes[key];
      const vp = (await doc.getPage(b.page)).getViewport({ scale: 1 });
      const [x1, y1] = vp.convertToPdfPoint(b.x, b.y) as [number, number];
      const [x2, y2] = vp.convertToPdfPoint(b.x + b.w, b.y + b.h) as [number, number];
      rects.push({
        page: b.page,
        x: Math.min(x1, x2),
        y: Math.min(y1, y2),
        width: Math.abs(x2 - x1),
        height: Math.abs(y2 - y1),
        color: key,
        splitX: (vp.convertToPdfPoint(boxParts(b)[1].x, b.y) as [number, number])[0],
      });
    }
  }
  const saved = rects.length ? await drawBoxesOnPdf(bytes, rects) : bytes.slice();
  const name = `${safeName(fileName)}.pdf`;
  download(new Blob([saved as BlobPart], { type: "application/pdf" }), name);
  return name;
}
