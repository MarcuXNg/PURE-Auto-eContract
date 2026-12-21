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
  const [update, setUpdate] = useState<
    { state: "idle" | "checking" } | { state: "done"; latest: string | null; available: boolean; error?: string }
  >({ state: "idle" });

  const check = async () => {
    setUpdate({ state: "checking" });
    try {
      const r = await api.checkUpdate();
      setUpdate({ state: "done", latest: r.latest, available: r.updateAvailable, error: r.error });
    } catch (e) {
      setUpdate({ state: "done", latest: null, available: false, error: (e as Error).message });
    }
  };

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
        <div className="actions left">
          <button type="button" className="primary" onClick={check} disabled={update.state === "checking"}>
            {update.state === "checking" ? "Đang kiểm tra…" : "🔄 Kiểm tra bản mới"}
          </button>
        </div>
        {update.state === "done" && update.error && <div className="alert alert-warning">⚠ {update.error}</div>}
        {update.state === "done" && !update.error && !update.available && (
          <div className="alert alert-ok">✓ Bạn đang dùng bản mới nhất{update.latest ? ` (v${update.latest})` : ""}.</div>
        )}
        {update.state === "done" && update.available && (
          <div className="alert alert-update">
            <strong>🔔 Có bản mới v{update.latest}</strong> (đang dùng v{version}). Để cập nhật:
            <ol>
              <li>
                Bấm đúp <strong>Tắt PURE eContract</strong> trên Desktop.
              </li>
              <li>
                Bấm đúp <strong>Cập nhật</strong> trên Desktop, chờ báo “Đã cập nhật”.
              </li>
              <li>
                Bấm đúp <strong>Mở PURE eContract</strong>.
              </li>
            </ol>
            <span className="muted small">Lịch sử, cài đặt và log không bị mất.</span>
          </div>
        )}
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
          Tự cập nhật chỉ chạy lúc bấm đúp “Mở PURE eContract”. Không có chương trình nào chạy ngầm. App không tự
          cập nhật từ bên trong được (vì bảo mật), nên cập nhật luôn qua nút “Cập nhật” trên Desktop.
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
