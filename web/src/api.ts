import type { ExtractResult, HistoryEntry, HistoryInput, LogStats, Settings, UpdateStatus } from "@pure/shared";

export class ApiError extends Error {}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new ApiError("Không kết nối được app. Bấm đúp “Mở PURE eContract” rồi tải lại trang.");
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(body.message ?? `Lỗi ${res.status}`);
  return body as T;
}

const json = (method: string, data: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(data),
});

export const api = {
  health: () => call<{ ok: boolean; version: string }>("/health"),
  extract: (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return call<ExtractResult>("/api/extract", { method: "POST", body: fd });
  },
  history: (q = "", limit = 200) =>
    call<HistoryEntry[]>(`/api/history?q=${encodeURIComponent(q)}&limit=${limit}`),
  addHistory: (entry: HistoryInput) => call<HistoryEntry>("/api/history", json("POST", entry)),
  settings: () => call<Settings & { version: string }>("/api/settings"),
  saveSettings: (s: Settings) => call<Settings & { version: string }>("/api/settings", json("PUT", s)),
  checkUpdate: () =>
    call<{ current: string; latest: string | null; updateAvailable: boolean; error?: string }>("/api/update/check"),
  updateStatus: () => call<UpdateStatus>("/api/update/status"),
  applyUpdate: () => call<{ id: string }>("/api/update/apply", json("POST", {})),
  logStats: () => call<LogStats>("/api/logs/stats"),
  clearLogs: () => call<{ deleted: number; stats: LogStats }>("/api/logs", { method: "DELETE" }),
};
