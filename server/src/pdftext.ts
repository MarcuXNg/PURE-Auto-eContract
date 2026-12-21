import { createRequire } from "node:module";
import path from "node:path";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";

const require = createRequire(import.meta.url);
const PDFJS_DIR = path.dirname(require.resolve("pdfjs-dist/package.json"));

/** A piece of a line; table cells and columns become separate segments. Coordinates: PDF points, top-left origin. */
export interface Segment {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Line {
  page: number;
  /** Segments joined: one space for small gaps, a TAB between columns / table cells. */
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  segments: Segment[];
}

export interface PdfLink {
  page: number;
  url: string;
  /** viewport rectangle (top-left origin), points */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PdfText {
  pages: { width: number; height: number; lines: Line[] }[];
  /** Hyperlinks attached to the pages (link annotations), in page order. */
  links?: PdfLink[];
  /** Non-space characters in the whole document (0 for a scanned PDF without text layer). */
  charCount: number;
}

interface Item {
  str: string;
  x: number;
  top: number;
  base: number;
  w: number;
  h: number;
}

const COLUMN_GAP = 14; // points; a gap wider than this starts a new segment (table cell / column)

/** Read the text layer of every page with pdf.js and group it into visual lines. In memory only. */
export async function readPdfText(buf: Uint8Array): Promise<PdfText> {
  const doc = await pdfjs.getDocument({
    data: buf.slice(),
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
    verbosity: 0,
    cMapUrl: path.join(PDFJS_DIR, "cmaps") + path.sep,
    cMapPacked: true,
    standardFontDataUrl: path.join(PDFJS_DIR, "standard_fonts") + path.sep,
  }).promise;
  try {
    const pages: PdfText["pages"] = [];
    const links: PdfLink[] = [];
    let charCount = 0;
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const vp = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const items: Item[] = [];
      for (const raw of content.items) {
        if (!("str" in raw)) continue;
        const str = raw.str.normalize("NFC");
        if (!str.trim()) continue;
        const t = raw.transform as number[];
        const size = Math.hypot(t[2]!, t[3]!) || raw.height || 10;
        const [vx, vy] = vp.convertToViewportPoint(t[4]!, t[5]!) as [number, number];
        items.push({ str, x: vx, base: vy, top: vy - size * 0.85, w: Math.max(raw.width, 0.1), h: size });
        charCount += str.replace(/\s/g, "").length;
      }
      pages.push({ width: vp.width, height: vp.height, lines: groupLines(items, n) });
      for (const a of await page.getAnnotations({ intent: "display" })) {
        const url = typeof a.url === "string" ? a.url : null;
        if (a.subtype !== "Link" || !url || !/^https?:\/\//i.test(url)) continue;
        const [x1, y1, x2, y2] = a.rect as number[];
        const [ax, ay] = vp.convertToViewportPoint(x1!, y2!) as [number, number];
        const [bx, by] = vp.convertToViewportPoint(x2!, y1!) as [number, number];
        links.push({ page: n, url, x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax), h: Math.abs(by - ay) });
      }
      page.cleanup();
    }
    return { pages, links, charCount };
  } finally {
    await doc.destroy();
  }
}

function groupLines(items: Item[], page: number): Line[] {
  items.sort((a, b) => a.base - b.base || a.x - b.x);
  const rows: Item[][] = [];
  for (const it of items) {
    const row = rows.find((r) => Math.abs(r[0]!.base - it.base) < Math.max(2.5, it.h * 0.35));
    if (row) row.push(it);
    else rows.push([it]);
  }
  const lines: Line[] = [];
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);
    // Drop "fake bold" overprints: the same text drawn again at almost the same place.
    const dedup = row.filter((it, i) => !row.slice(0, i).some((o) => o.str === it.str && Math.abs(o.x - it.x) < 2));
    const segments: Segment[] = [];
    let cur: { parts: string[]; x: number; end: number; top: number; bottom: number } | null = null;
    const flush = () => {
      if (!cur) return;
      const text = cur.parts.join("").replace(/\s+/g, " ").trim();
      if (text) segments.push({ text, x: cur.x, y: cur.top, w: cur.end - cur.x, h: cur.bottom - cur.top });
      cur = null;
    };
    for (const it of dedup) {
      const gap: number = cur ? it.x - cur.end : 0;
      if (cur && gap > COLUMN_GAP) flush();
      if (!cur) {
        cur = { parts: [it.str], x: it.x, end: it.x + it.w, top: it.top, bottom: it.base + it.h * 0.2 };
      } else {
        cur.parts.push(gap > it.h * 0.15 && !/\s$/.test(cur.parts.at(-1)!) && !/^\s/.test(it.str) ? ` ${it.str}` : it.str);
        cur.end = Math.max(cur.end, it.x + it.w);
        cur.top = Math.min(cur.top, it.top);
        cur.bottom = Math.max(cur.bottom, it.base + it.h * 0.2);
      }
    }
    flush();
    if (!segments.length) continue;
    const x = Math.min(...segments.map((s) => s.x));
    const y = Math.min(...segments.map((s) => s.y));
    const right = Math.max(...segments.map((s) => s.x + s.w));
    const bottom = Math.max(...segments.map((s) => s.y + s.h));
    lines.push({ page, text: segments.map((s) => s.text).join("\t"), x, y, w: right - x, h: bottom - y, segments });
  }
  return lines;
}
