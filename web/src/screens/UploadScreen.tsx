import { useEffect, useRef, useState } from "react";
import type { HistoryEntry } from "@pure/shared";
import { api } from "../api";
import { formatTime } from "../lib/format";
import { MAX_BATCH_FILES } from "../lib/session";

export function UploadScreen({ onFiles }: { onFiles: (files: File[]) => void }) {
  const [over, setOver] = useState(false);
  const [recent, setRecent] = useState<HistoryEntry[]>([]);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api.history("", 5).then(setRecent).catch(() => undefined);
  }, []);

  const handle = (list: FileList | null | undefined) => {
    const files = Array.from(list ?? []);
    if (files.length) onFiles(files);
    if (input.current) input.current.value = "";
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
          handle(e.dataTransfer.files);
        }}
      >
        <div className="big-icon">📄</div>
        <p>Kéo thả 1 hoặc nhiều file PDF hợp đồng vào đây</p>
        <p className="muted">hoặc</p>
        <button type="button" className="primary" onClick={() => input.current?.click()}>
          Chọn file PDF
        </button>
        <p className="muted small">Chỉ nhận .pdf · tối đa 20MB mỗi file · tối đa {MAX_BATCH_FILES} file một lần</p>
        <input
          ref={input}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          hidden
          onChange={(e) => handle(e.target.files)}
        />
      </div>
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
