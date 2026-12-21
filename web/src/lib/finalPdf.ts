import { PDFDocument, popGraphicsState, pushGraphicsState, rgb } from "pdf-lib";

export interface PdfRect {
  /** 1-based page number */
  page: number;
  /** PDF user-space rectangle (bottom-left origin) */
  x: number;
  y: number;
  width: number;
  height: number;
  color: "koc" | "company";
  /** x (PDF user space) of the line between the signature part and the info part, if any */
  splitX?: number;
}

const COLORS = { koc: rgb(0.15, 0.39, 0.92), company: rgb(0.92, 0.35, 0.05) };

/**
 * Copy of the original PDF with dashed rectangles drawn on top. Pure pdf-lib (no DOM) so it can be unit tested.
 * Existing page content is wrapped in q/Q first: Google Docs/Chrome (Skia) PDFs leave a y-flip CTM active at the
 * end of the page content, which would otherwise mirror anything appended after it.
 */
export async function drawBoxesOnPdf(bytes: Uint8Array, rects: PdfRect[]): Promise<Uint8Array> {
  const out = await PDFDocument.load(bytes.slice());
  const wrapped = new Set<number>();
  for (const r of rects) {
    const page = out.getPage(r.page - 1);
    if (!wrapped.has(r.page)) {
      // Wrap ONLY the original streams in q … Q, before pdf-lib creates its own drawing stream
      // (page.translateContent would also wrap the drawing stream, leaving the leftover CTM active).
      page.node.normalize();
      const start = out.context.register(out.context.contentStream([pushGraphicsState()]));
      const end = out.context.register(out.context.contentStream([popGraphicsState()]));
      page.node.wrapContentStreams(start, end);
      wrapped.add(r.page);
    }
    page.drawRectangle({
      x: r.x,
      y: r.y,
      width: r.width,
      height: r.height,
      borderColor: COLORS[r.color],
      borderWidth: 1.5,
      borderDashArray: [5, 3],
    });
    if (r.splitX !== undefined) {
      page.drawLine({
        start: { x: r.splitX, y: r.y },
        end: { x: r.splitX, y: r.y + r.height },
        color: COLORS[r.color],
        thickness: 1,
        dashArray: [3, 3],
      });
    }
  }
  return out.save();
}
