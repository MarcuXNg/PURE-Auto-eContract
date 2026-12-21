import { MAX_UPLOAD_BYTES } from "@pure/shared";
import { api } from "../api";
import { hasErrors } from "@pure/shared";
import { initialForm, issuesFor, type Session } from "./form";
import { loadPdf } from "./pdf";

export const MAX_BATCH_FILES = 20;

/** Read one PDF: server extraction + pdf.js document, with the page-count cross-check. */
export async function loadSession(file: File): Promise<Session> {
  if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") throw new Error("Không phải file .pdf");
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("File lớn hơn 20MB");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const docPromise = loadPdf(bytes);
  let extracted: Awaited<ReturnType<typeof api.extract>>;
  let doc: Awaited<typeof docPromise>;
  try {
    [extracted, doc] = await Promise.all([api.extract(file), docPromise]);
  } catch (e) {
    // Free the pdf.js document if it opened while the server request failed.
    docPromise.then((d) => d.destroy()).catch(() => undefined);
    throw e;
  }
  let pages: { width: number; height: number }[];
  try {
    // Page count is read from the PDF structure twice (pdf-lib on the server, pdf.js here). They must agree.
    if (extracted.pageCount !== doc.numPages) {
      throw new Error(
        `Không xác định chắc số trang (đọc được ${extracted.pageCount} và ${doc.numPages}). File PDF có thể bị lỗi – tải lại PDF từ Google Docs.`,
      );
    }
    // Page sizes exactly as pdf.js displays them (rotation and crop applied).
    pages = await Promise.all(
      Array.from({ length: doc.numPages }, async (_, i) => {
        const vp = (await doc.getPage(i + 1)).getViewport({ scale: 1 });
        return { width: vp.width, height: vp.height };
      }),
    );
  } catch (e) {
    doc.destroy();
    throw e;
  }
  const result = { ...extracted, pages };
  const form = initialForm(result);
  return { file, bytes, doc, result, original: structuredClone(form), form, readCccd: form.cccd };
}

export type ItemStatus = "loading" | "failed" | "needs-fix" | "ready" | "done";

export interface QueueItem {
  id: string;
  file: File;
  loading: boolean;
  error?: string;
  session?: Session;
  stage: "result" | "review";
  done: boolean;
}

export function itemStatus(item: QueueItem): ItemStatus {
  if (item.loading) return "loading";
  if (item.error || !item.session) return "failed";
  if (item.done) return "done";
  const s = item.session;
  const cccdPending = !s.form.cccd && !!s.result.fields.cccd.candidates?.length;
  return cccdPending || hasErrors(issuesFor(s)) ? "needs-fix" : "ready";
}

export const STATUS_LABEL: Record<ItemStatus, string> = {
  loading: "⏳ Đang đọc",
  failed: "⛔ Không đọc được",
  "needs-fix": "⚠ Cần sửa",
  ready: "✅ Sẵn sàng",
  done: "✔ Đã xong",
};
