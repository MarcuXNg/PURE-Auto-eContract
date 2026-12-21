import { useEffect, useRef, useState } from "react";
import { MAX_UPLOAD_BYTES, type HistoryEntry } from "@pure/shared";
import { api } from "../api";
import { initialForm, type Session } from "../lib/form";
import { loadPdf } from "../lib/pdf";
import { formatTime } from "../lib/format";

export function UploadScreen({ onLoaded }: { onLoaded: (s: Session) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [recent, setRecent] = useState<HistoryEntry[]>([]);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api.history("", 5).then(setRecent).catch(() => undefined);
  }, []);

  const handle = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") return setError("Chỉ nhận file .pdf");
    if (file.size > MAX_UPLOAD_BYTES) return setError("File lớn hơn 20MB");
    setBusy(file.name);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const [extracted, doc] = await Promise.all([api.extract(file), loadPdf(bytes)]);
      // Page count is read from the PDF structure twice (pdf-lib on the server, pdf.js here). They must agree.
      if (extracted.pageCount !== doc.numPages) {
        doc.destroy();
        throw new Error(
          `Không xác định chắc số trang (đọc được ${extracted.pageCount} và ${doc.numPages}). File PDF có thể bị lỗi – tải lại PDF từ Google Docs.`,
        );
      }
      // Page sizes exactly as pdf.js displays them (rotation and crop applied).
      const pages = await Promise.all(
        Array.from({ length: doc.numPages }, async (_, i) => {
          const vp = (await doc.getPage(i + 1)).getViewport({ scale: 1 });
          return { width: vp.width, height: vp.height };
        }),
      );
      const result = { ...extracted, pages };
      const form = initialForm(result);
      onLoaded({ file, bytes, doc, result, original: structuredClone(form), form, readCccd: form.cccd });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không đọc được file");
    } finally {
      setBusy(null);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div className="upload">
      <div
        className={`dropzone ${over ? "over" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          handle(e.dataTransfer.files[0]);
        }}
      >
        {busy ? (
          <>
            <div className="spinner" />
            <p>Đang đọc {busy} …</p>
          </>
        ) : (
          <>
            <div className="big-icon">📄</div>
            <p>Kéo thả file PDF hợp đồng vào đây</p>
            <p className="muted">hoặc</p>
            <button type="button" className="primary" onClick={() => input.current?.click()}>
              Chọn file PDF
            </button>
            <p className="muted small">Chỉ nhận .pdf · tối đa 20MB</p>
          </>
        )}
        <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => handle(e.target.files?.[0])} />
      </div>
      {error && <div className="alert alert-error">⛔ {error}</div>}
      {recent.length > 0 && (
        <div className="recent">
          <h4>Gần đây</h4>
          <ul>
            {recent.map((r) => (
              <li key={r.id}>
                <span>{r.documentName}</span>
                <span className="muted">{formatTime(r.createdAt)}</span>
                <span>✅ Đã xong</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
