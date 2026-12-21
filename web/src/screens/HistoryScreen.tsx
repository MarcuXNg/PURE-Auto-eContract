import { useEffect, useState } from "react";
import type { HistoryEntry } from "@pure/shared";
import { api } from "../api";
import { formatTime } from "../lib/format";

export function HistoryScreen() {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<HistoryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    const t = setTimeout(() => {
      api
        .history(q)
        .then((r) => {
          if (stale) return;
          setRows(r);
          setError(null);
        })
        .catch((e: Error) => !stale && setError(e.message));
    }, 250);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [q]);

  return (
    <div className="history">
      <input className="search" placeholder="🔍 Tìm theo tên đối tác…" value={q} onChange={(e) => setQ(e.target.value)} />
      {error && <div className="alert alert-error">⛔ {error}</div>}
      <table>
        <thead>
          <tr>
            <th>Thời gian</th>
            <th>Tên hợp đồng</th>
            <th>Đối tác</th>
            <th>File</th>
            <th>CCCD</th>
          </tr>
        </thead>
        <tbody>
          {rows?.map((r) => (
            <tr key={r.id}>
              <td>{formatTime(r.createdAt)}</td>
              <td>{r.documentName}</td>
              <td>{r.partnerName}</td>
              <td className="muted">{r.fileName}</td>
              <td className="mono">••••{r.cccdLast4}</td>
            </tr>
          ))}
          {rows?.length === 0 && (
            <tr>
              <td colSpan={5} className="muted center">
                {q ? "Không tìm thấy" : "Chưa có hợp đồng nào"}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <p className="muted small">
        Chỉ lưu hợp đồng đã bấm “Đã tạo xong”. Chỉ lưu 4 số cuối CCCD. Không lưu file PDF. Tự xóa sau 12 tháng.
      </p>
    </div>
  );
}
