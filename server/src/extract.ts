import { PDFDocument } from "pdf-lib";
import type { ExtractResult } from "@pure/shared";
import { extractFields } from "./fields.js";
import { readPdfText, type PdfText } from "./pdftext.js";

export class ExtractError extends Error {
  constructor(
    readonly code: "NOT_PDF" | "PDF_ENCRYPTED" | "PDF_INVALID",
    message: string,
  ) {
    super(message);
  }
}

export interface PdfInfo {
  pageCount: number;
  pages: { width: number; height: number }[];
}

/** Validate the PDF with pdf-lib and read page sizes. Works on an in-memory buffer only. */
export async function readPdfInfo(buf: Buffer): Promise<PdfInfo> {
  if (buf.subarray(0, 5).toString("latin1") !== "%PDF-") {
    throw new ExtractError("NOT_PDF", "File không phải PDF");
  }
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(buf, { updateMetadata: false });
  } catch (e) {
    if (e instanceof Error && /encrypt/i.test(e.message)) {
      throw new ExtractError("PDF_ENCRYPTED", "PDF đang đặt mật khẩu – bỏ mật khẩu rồi tải lại");
    }
    throw new ExtractError("PDF_INVALID", "PDF bị lỗi, không đọc được");
  }
  // Size as displayed (what pdf.js getViewport({scale:1}) gives): CropBox, then /Rotate applied.
  const pages = doc.getPages().map((p) => {
    const { width, height } = p.getCropBox();
    const angle = ((p.getRotation().angle % 360) + 360) % 360;
    return angle === 90 || angle === 270 ? { width: height, height: width } : { width, height };
  });
  if (pages.length === 0) throw new ExtractError("PDF_INVALID", "PDF không có trang nào");
  return { pageCount: pages.length, pages };
}

/**
 * Read the contract: text layer via pdf.js, then rule-based field and signature detection (fields.ts).
 * A PDF without a text layer (scanned image) returns all fields "missing" with a notice – no OCR yet.
 */
export async function extractContract(fileName: string, buf: Buffer): Promise<ExtractResult> {
  const info = await readPdfInfo(buf);
  let text: PdfText;
  try {
    text = await readPdfText(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength));
  } catch {
    throw new ExtractError("PDF_INVALID", "PDF bị lỗi, không đọc được chữ");
  }
  const { fields, signatures, notice, people, kocParty, contract, nameSpots } = extractFields(fileName, text);
  const scanned = text.charCount < 30;
  return {
    fileName,
    ...info,
    ocr: false,
    mock: false,
    notice: scanned
      ? "PDF này là ảnh (scan), không có chữ để đọc. Gõ tay các thông tin và kéo ô ký vào đúng chỗ – hoặc tải lại PDF trực tiếp từ Google Docs (Tệp › Tải xuống › PDF)."
      : notice,
    kocParty,
    people,
    nameSpots,
    contract,
    fields,
    signatures,
  };
}
