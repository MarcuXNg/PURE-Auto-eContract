import { describe, expect, it } from "vitest";
import { PDFDocument, PDFArray, PDFRawStream, concatTransformationMatrix, decodePDFRawStream, rgb } from "pdf-lib";
import { drawBoxesOnPdf } from "./finalPdf";

async function skiaLikePdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  // Like Skia: flip the y axis at top level and never restore it.
  page.pushOperators(concatTransformationMatrix(1, 0, 0, -1, 0, 842));
  page.drawRectangle({ x: 10, y: 10, width: 5, height: 5, color: rgb(0, 0, 0) });
  return doc.save();
}

function streamsText(doc: PDFDocument, pageIndex: number): string[] {
  const contents = doc.getPage(pageIndex).node.Contents();
  const arr = contents instanceof PDFArray ? contents.asArray() : [contents];
  return arr.map((ref) => {
    const stream = doc.context.lookup(ref as never) as PDFRawStream;
    return new TextDecoder().decode(decodePDFRawStream(stream).decode());
  });
}

describe("drawBoxesOnPdf", () => {
  it("wraps the original content in q/Q before drawing, so a leftover flip CTM cannot affect the boxes", async () => {
    const out = await drawBoxesOnPdf(await skiaLikePdf(), [
      { page: 1, x: 345, y: 244, width: 190, height: 76, color: "koc" },
    ]);
    const doc = await PDFDocument.load(out);
    const streams = streamsText(doc, 0).map((s) => s.trim());
    const flipIdx = streams.findIndex((s) => s.includes("1 0 0 -1 0 842 cm"));
    const drawIdx = streams.findIndex((s) => s.includes("345 244 cm"));
    // Balanced q/Q around everything up to and including the flip, then the box drawing.
    const before = streams.slice(0, drawIdx).join("\n");
    const q = (before.match(/(^|\n)q(\n|$)/g) ?? []).length;
    const Q = (before.match(/(^|\n)Q(\n|$)/g) ?? []).length;
    expect(flipIdx).toBeGreaterThanOrEqual(0);
    expect(drawIdx).toBeGreaterThan(flipIdx);
    expect(q).toBe(Q);
    expect(streams[0]).toBe("q");
  });

  it("keeps all pages", async () => {
    const src = await PDFDocument.create();
    src.addPage();
    src.addPage();
    src.addPage();
    const out = await drawBoxesOnPdf(await src.save(), [{ page: 3, x: 1, y: 1, width: 10, height: 10, color: "company" }]);
    expect((await PDFDocument.load(out)).getPageCount()).toBe(3);
  });
});
