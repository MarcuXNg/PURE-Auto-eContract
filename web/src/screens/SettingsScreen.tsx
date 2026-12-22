import { useEffect, useRef, useState } from "react";
import type { LogStats, UpdateStatus } from "@pure/shared";
import { api } from "../api";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { formatBytes, formatDate } from "../lib/format";

/** Only released builds (0.5.0) can update themselves; a local build says "dev-local". */
const isRelease = (v: string) => /^\d+\.\d+\.\d+/.test(v);
const POLL_MS = 2000;
const GIVE_UP_MS = 6 * 60 * 1000;

type Run =
  | { phase: "idle" }
  | { phase: "running"; label: string }
  | { phase: "success"; message: string }
  | { phase: "failed"; message: string };

const ShortcutSteps = () => (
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
);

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
    setRun((r) => (r.phase === "running" ? r : { phase: "idle" }));
    api.updateStatus().then(setHelper).catch(() => setHelper(null));
    try {
      const r = await api.checkUpdate();
      setUpdate({ state: "done", latest: r.latest, available: r.updateAvailable, error: r.error });
    } catch (e) {
      setUpdate({ state: "done", latest: null, available: false, error: (e as Error).message });
    }
  };

  const [helper, setHelper] = useState<UpdateStatus | null>(null);
  const [askUpdate, setAskUpdate] = useState(false);
  const [run, setRun] = useState<Run>({ phase: "idle" });
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const startUpdate = async () => {
    setAskUpdate(false);
    let id: string;
    try {
      id = (await api.applyUpdate()).id;
    } catch (e) {
      setRun({ phase: "failed", message: (e as Error).message });
      return;
    }
    setRun({ phase: "running", label: "Đang chuẩn bị…" });
    const started = Date.now();
    const tick = async () => {
      // The app restarts during the update: errors here just mean "not back yet".
      const health = await api.health().catch(() => null);
      if (health && health.version !== version) {
        setRun({ phase: "success", message: `Đã cập nhật lên v${health.version} – đang tải lại trang…` });
        timer.current = window.setTimeout(() => window.location.reload(), 2500);
        return;
      }
      const s = await api.updateStatus().catch(() => null);
      if (s && s.id === id && (s.state === "failed" || s.state === "rolled-back")) {
        setRun({ phase: "failed", message: s.message });
        return;
      }
      if (s && s.id === id && s.state === "done" && health) {
        setRun({ phase: "success", message: s.message });
        return;
      }
      if (Date.now() - started > GIVE_UP_MS) {
        setRun({ phase: "failed", message: "Không thấy app chạy lại sau 6 phút." });
        return;
      }
      const label = !s
        ? "Đang khởi động lại app…"
        : s.state === "pulling"
          ? "Đang tải bản mới…"
          : s.state === "restarting"
            ? "Đang khởi động lại app…"
            : "Đang chuẩn bị…";
      setRun({ phase: "running", label });
      timer.current = window.setTimeout(tick, POLL_MS);
    };
    timer.current = window.setTimeout(tick, POLL_MS);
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
      {message && <div className="alert alert-ok">{message}</div>}
      {error && <div className="alert alert-error">{error}</div>}

      <section>
        <h3>Cập nhật</h3>
        <p>
          Phiên bản hiện tại: <strong>{version}</strong>
        </p>
        <div className="actions left">
          <button type="button" className="primary" onClick={check} disabled={update.state === "checking" || run.phase === "running"}>
            {update.state === "checking" ? "Đang kiểm tra…" : "Kiểm tra bản mới"}
          </button>
        </div>
        {update.state === "done" && update.error && <div className="alert alert-warning">{update.error}</div>}
        {update.state === "done" && !update.error && !update.available && (
          <div className="alert alert-ok">Bạn đang dùng bản mới nhất{update.latest ? ` (v${update.latest})` : ""}.</div>
        )}
        {update.state === "done" && update.available && run.phase === "idle" && (
          <div className="alert alert-update">
            <strong>Có bản mới v{update.latest}</strong> (đang dùng v{version}).
            {isRelease(version) && helper?.available ? (
              <div className="actions left update-now">
                <button type="button" className="primary" onClick={() => setAskUpdate(true)}>
                  Cập nhật ngay
                </button>
                <span className="muted small">App tự tải bản mới và khởi động lại (khoảng 1 phút).</span>
              </div>
            ) : (
              <>
                {" "}
                Để cập nhật:
                <ShortcutSteps />
              </>
            )}
            <span className="muted small">Lịch sử, cài đặt và log không bị mất.</span>
          </div>
        )}
        {run.phase === "running" && (
          <div className="alert alert-update" role="status">
            <strong>{run.label}</strong>
            <div className="muted small">Đừng đóng trang này. Trang sẽ tự tải lại khi xong.</div>
          </div>
        )}
        {run.phase === "success" && (
          <div className="alert alert-ok" role="status">
            {run.message}
          </div>
        )}
        {run.phase === "failed" && (
          <div className="alert alert-error" role="alert">
            <strong>Chưa cập nhật được.</strong> {run.message}
            <div>Cập nhật bằng lối tắt trên Desktop:</div>
            <ShortcutSteps />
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
          Tự cập nhật chỉ chạy lúc bấm đúp “Mở PURE eContract”. Không có chương trình nào chạy ngầm: bấm “Tắt PURE
          eContract” là tắt hết.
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
            Xuất log gửi hỗ trợ
          </a>
          <button type="button" className="danger" disabled={!stats?.files} onClick={() => setConfirm(true)}>
            Xóa toàn bộ log
          </button>
        </div>
      </section>

      {askUpdate && (
        <ConfirmDialog
          title={`Cập nhật lên v${update.state === "done" ? update.latest : ""}?`}
          confirmLabel="Cập nhật ngay"
          onConfirm={startUpdate}
          onCancel={() => setAskUpdate(false)}
        >
          App sẽ khởi động lại, mất khoảng 1 phút. Hợp đồng đang làm dở (chưa bấm <strong>Đã tạo xong</strong>) ở
          tab Xử lý sẽ mất. Lịch sử, cài đặt và log không bị mất.
        </ConfirmDialog>
      )}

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
