import { useState } from "react";
import { SavedHint } from "../components/SavedHint";
import { documentName } from "../lib/form";
import { exportFinalPdf } from "../lib/pdf";
import { itemStatus, STATUS_LABEL, type QueueItem } from "../lib/session";

export function BatchSummary(props: { items: QueueItem[]; onOpen: (id: string) => void; onNewBatch: () => void }) {
  const [showBoxes, setShowBoxes] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [savedFiles, setSavedFiles] = useState<string[]>([]);
  const done = props.items.filter((i) => i.done && i.session);
  const pending = props.items.filter((i) => !i.done);

  const downloadAll = async () => {
    setBusy(true);
    setMessage(null);
    setSavedFiles([]);
    const names: string[] = [];
    const failed: string[] = [];
    for (const item of done) {
      const s = item.session!;
      try {
        names.push(await exportFinalPdf(s.doc, s.bytes, s.form.signatures, documentName(s.form), { showBoxes }));
        // Small gap so the browser does not drop rapid consecutive downloads.
        await new Promise((r) => setTimeout(r, 400));
      } catch {
        failed.push(item.file.name);
      }
    }
    setBusy(false);
    setSavedFiles(names);
    if (failed.length) setMessage(`Không tạo được: ${failed.join(", ")}`);
  };

  return (
    <div className="summary">
      <h2>Tổng kết lô</h2>
      <p>
        {done.length}/{props.items.length} hợp đồng đã xong.
        {pending.length > 0 && ` Còn ${pending.length} hợp đồng chưa xong.`}
      </p>
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>File</th>
            <th>Tên tài liệu</th>
            <th>Trạng thái</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {props.items.map((item, i) => {
            const status = itemStatus(item);
            return (
              <tr key={item.id}>
                <td>{i + 1}</td>
                <td>{item.file.name}</td>
                <td>{item.session ? documentName(item.session.form) : <span className="muted">{item.error}</span>}</td>
                <td>{STATUS_LABEL[status]}</td>
                <td>
                  {item.session && (
                    <button type="button" className="link" onClick={() => props.onOpen(item.id)}>
                      Mở
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="final-pdf">
        <h4>PDF cuối cùng cho các hợp đồng đã xong</h4>
        <label className="toggle">
          <input type="checkbox" checked={showBoxes} onChange={(e) => setShowBoxes(e.target.checked)} />
          Hiện khung ô ký trong PDF
        </label>
        <p className="muted small">
          Mỗi hợp đồng 1 file, tên file = tên tài liệu. Trình duyệt có thể hỏi “cho phép tải nhiều file” – chọn Cho phép.
        </p>
        <div className="actions left">
          <button type="button" className="primary" disabled={!done.length || busy} onClick={downloadAll}>
            {busy ? "Đang tạo…" : `⬇ Tải tất cả PDF cuối cùng (${done.length})`}
          </button>
          <button type="button" onClick={props.onNewBatch}>
            Làm lô mới
          </button>
        </div>
        {savedFiles.length > 0 && <SavedHint files={savedFiles} />}
        {message && <div className="msg msg-error">⛔ {message}</div>}
      </div>
    </div>
  );
}
