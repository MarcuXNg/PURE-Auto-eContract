import { useEffect, useState } from "react";
import type { LogStats } from "@pure/shared";
import { api } from "../api";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { formatBytes, formatDate } from "../lib/format";

export function SettingsScreen({ version }: { version: string }) {
  const [autoUpdate, setAutoUpdate] = useState<boolean | null>(null);
  const [stats, setStats] = useState<LogStats | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    api.settings().then((s) => setAutoUpdate(s.autoUpdate)).catch((e: Error) => setError(e.message));
    api.logStats().then(setStats).catch((e: Error) => setError(e.message));
  };
  useEffect(load, []);

  const toggle = async (v: boolean) => {
    setAutoUpdate(v);
    try {
      const s = await api.saveSettings({ autoUpdate: v });
      setAutoUpdate(s.autoUpdate);
      setMessage(v ? "Đã bật tự cập nhật" : "Đã tắt tự cập nhật");
    } catch (e) {
      setError((e as Error).message);
      setAutoUpdate(!v);
    }
  };

  const clear = async () => {
    setConfirm(false);
    try {
      const r = await api.clearLogs();
      setStats(r.stats);
      setMessage(`Đã xóa ${r.deleted} file log`);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="settings">
      {message && <div className="alert alert-ok">✓ {message}</div>}
      {error && <div className="alert alert-error">⛔ {error}</div>}

      <section>
        <h3>Cập nhật</h3>
        <p>
          Phiên bản hiện tại: <strong>{version}</strong>
        </p>
        <label className="toggle">
          <input
            type="checkbox"
            checked={!!autoUpdate}
            disabled={autoUpdate === null}
            onChange={(e) => toggle(e.target.checked)}
          />
          Tự cập nhật khi mở app (tối đa 1 lần / 24 giờ)
        </label>
        <p className="muted small">
          Chỉ kiểm tra lúc bấm đúp “Mở PURE eContract”. Không có chương trình nào chạy ngầm. Muốn cập nhật ngay: đóng
          app, bấm đúp “Cập nhật” trên Desktop.
        </p>
      </section>

      <section>
        <h3>Nhật ký (log)</h3>
        {stats && (
          <p>
            {stats.files} file · {formatBytes(stats.bytes)}
            {stats.oldest ? ` · cũ nhất ${formatDate(stats.oldest)}` : ""}
          </p>
        )}
        <p className="muted small">
          Tự xóa log cũ hơn {stats?.retentionDays ?? 30} ngày. Log không chứa CCCD, email hay tên đối tác.
        </p>
        <div className="actions left">
          <a className="button" href="/api/logs/export" download>
            ⬇ Xuất log gửi hỗ trợ
          </a>
          <button type="button" className="danger" disabled={!stats?.files} onClick={() => setConfirm(true)}>
            🗑 Xóa toàn bộ log
          </button>
        </div>
      </section>

      {confirm && stats && (
        <ConfirmDialog
          title={`Xóa toàn bộ ${stats.files} file log (${formatBytes(stats.bytes)})?`}
          confirmLabel="Xóa"
          danger
          onConfirm={clear}
          onCancel={() => setConfirm(false)}
        >
          Không khôi phục được. Lịch sử hợp đồng <strong>KHÔNG</strong> bị xóa.
        </ConfirmDialog>
      )}
    </div>
  );
}
