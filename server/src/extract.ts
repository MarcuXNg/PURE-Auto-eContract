import { PDFDocument } from "pdf-lib";
import type { ExtractResult, SignatureBox } from "@pure/shared";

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
 * PLACEHOLDER until the real extractor exists (plan phase 7, needs sample contracts).
 * Returns fixed sample data so the whole UI flow can be clicked through.
 * The UI shows a big "DỮ LIỆU GIẢ" banner whenever `mock` is true.
 */
export async function extractContract(fileName: string, buf: Buffer): Promise<ExtractResult> {
  const info = await readPdfInfo(buf);
  const first = info.pages[0]!;
  const lastIndex = info.pageCount;
  const last = info.pages[lastIndex - 1]!;
  const src = (row: number, line: string) => ({
    page: 1,
    bbox: { x: first.width * 0.1, y: first.height * (0.18 + row * 0.04), w: first.width * 0.6, h: 16 },
    line,
  });
  const box = (side: "left" | "right", anchor: string): SignatureBox => ({
    page: lastIndex,
    x: side === "left" ? last.width * 0.1 : last.width * 0.58,
    y: last.height * 0.62,
    w: last.width * 0.32,
    h: last.height * 0.09,
    anchor,
    found: true,
  });
  return {
    fileName,
    ...info,
    ocr: false,
    mock: true,
    fields: {
      partnerName: { value: "MÁ HỒNG ANH", confidence: "sure", source: src(0, "Họ và tên: MÁ HỒNG ANH") },
      email: { value: "example@gmail.com", confidence: "sure", source: src(2, "Email: example@gmail.com") },
      cccd: {
        value: null,
        confidence: "check",
        note: "Tìm thấy 2 số CCCD – chọn số của KOC",
        candidates: [
          { value: "001234567890", label: "Mục BÊN B (KOC)", source: src(1, "Số CCCD: 001234567890") },
          { value: "079085001122", label: "Mục BÊN A (Đại diện công ty)", source: src(6, "CCCD: 079085001122") },
        ],
      },
      brand: { value: "AXE", confidence: "sure", source: src(4, "Nhãn hàng: AXE") },
      month: {
        value: "11",
        confidence: "check",
        note: "Đoán từ ngày ký, không có nhãn \"Tháng\"",
        source: src(5, "Ngày 05 tháng 11 năm 2026"),
      },
    },
    signatures: { koc: box("right", "ĐẠI DIỆN BÊN B"), company: box("left", "ĐẠI DIỆN BÊN A") },
  };
}
