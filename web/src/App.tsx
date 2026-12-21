import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { syncKocSigner, type Form, type Session } from "./lib/form";
import { loadSession, MAX_BATCH_FILES, type QueueItem } from "./lib/session";
import { UploadScreen } from "./screens/UploadScreen";
import { ResultScreen } from "./screens/ResultScreen";
import { ReviewScreen } from "./screens/ReviewScreen";
import { HistoryScreen } from "./screens/HistoryScreen";
import { SettingsScreen } from "./screens/SettingsScreen";
import { BatchSummary } from "./screens/BatchSummary";
import { QueueBar } from "./components/QueueBar";
import { Stepper } from "./components/Stepper";

type Tab = "process" | "history" | "settings";

let nextId = 1;

export function App() {
  const [tab, setTab] = useState<Tab>("process");
  const [items, setItems] = useState<QueueItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [showSummary, setShowSummary] = useState(false);
  const [version, setVersion] = useState("…");
  const [toast, setToast] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Files are read one at a time; this chain keeps that order.
  const loadChain = useRef<Promise<void>>(Promise.resolve());
  // Latest items for async callbacks (loading chain, after awaits) – avoids writing back stale arrays.
  const itemsRef = useRef<QueueItem[]>([]);
  itemsRef.current = items;
  const isAlive = (id: string) => itemsRef.current.some((i) => i.id === id);

  useEffect(() => {
    api.health().then((h) => setVersion(h.version)).catch(() => setVersion("?"));
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const patch = (id: string, change: Partial<QueueItem>) =>
    setItems((list) => list.map((i) => (i.id === id ? { ...i, ...change } : i)));

  const addFiles = (files: File[]) => {
    setNotice(null);
    const existing = new Set(items.map((i) => i.file.name));
    const skipped: string[] = [];
    const accepted: File[] = [];
    for (const f of files) {
      if (existing.has(f.name)) skipped.push(`${f.name} (trùng tên)`);
      else if (items.length + accepted.length >= MAX_BATCH_FILES) skipped.push(`${f.name} (quá ${MAX_BATCH_FILES} file)`);
      else {
        accepted.push(f);
        existing.add(f.name);
      }
    }
    if (skipped.length) setNotice(`Bỏ qua: ${skipped.join(", ")}`);
    if (!accepted.length) return;

    const newItems: QueueItem[] = accepted.map((file) => ({
      id: `f${nextId++}`,
      file,
      loading: true,
      stage: "result",
      done: false,
    }));
    setItems((list) => [...list, ...newItems]);
    const current = items.find((i) => i.id === activeId);
    if (!current || current.done || showSummary) setActiveId(newItems[0]!.id);
    setShowSummary(false);

    for (const item of newItems) {
      loadChain.current = loadChain.current.then(async () => {
        if (!isAlive(item.id)) return; // removed before its turn: skip the upload entirely
        try {
          const session = await loadSession(item.file);
          if (!isAlive(item.id)) {
            session.doc.destroy(); // removed while loading
            return;
          }
          patch(item.id, { loading: false, session });
        } catch (e) {
          patch(item.id, { loading: false, error: e instanceof Error ? e.message : "Không đọc được file" });
        }
      });
    }
  };

  const remove = (id: string) => {
    const list = itemsRef.current;
    list.find((i) => i.id === id)?.session?.doc.destroy();
    const rest = list.filter((i) => i.id !== id);
    itemsRef.current = rest;
    setItems(rest);
    if (activeId === id) setActiveId(rest.find((i) => !i.done)?.id ?? rest[0]?.id ?? null);
    if (!rest.length) setShowSummary(false);
  };

  const newBatch = () => {
    itemsRef.current.forEach((i) => i.session?.doc.destroy());
    itemsRef.current = [];
    setItems([]);
    setActiveId(null);
    setShowSummary(false);
  };

  const active = items.find((i) => i.id === activeId) ?? null;
  const setSession = (s: Session) => active && patch(active.id, { session: s });

  const markDone = (doneId: string) => {
    // Called after an await: read the LATEST items so loads that finished meanwhile are kept.
    const updated = itemsRef.current.map((i) => (i.id === doneId ? { ...i, done: true } : i));
    itemsRef.current = updated;
    setItems(updated);
    const idx = updated.findIndex((i) => i.id === doneId);
    const next = [...updated.slice(idx + 1), ...updated.slice(0, idx)].find((i) => !i.done && !i.error);
    if (updated.length === 1) {
      newBatch();
      setToast("Đã lưu vào lịch sử. Sẵn sàng cho hợp đồng tiếp theo.");
    } else if (next) {
      setActiveId(next.id);
      setToast(`Đã lưu vào lịch sử. Mở hợp đồng tiếp theo: ${next.file.name}`);
    } else {
      setShowSummary(true);
      setToast("Đã lưu vào lịch sử. Lô đã xong hết.");
    }
  };

  const tabs: [Tab, string][] = [
    ["process", "Xử lý"],
    ["history", "Lịch sử"],
    ["settings", "⚙ Cài đặt"],
  ];

  const renderActive = () => {
    if (!active) return null;
    if (active.loading) {
      return (
        <div className="loading-file">
          <div className="spinner" />
          <p>Đang đọc {active.file.name} …</p>
        </div>
      );
    }
    if (active.error || !active.session) {
      return (
        <div className="failed-file">
          <div className="alert alert-error">
            ⛔ {active.file.name}: {active.error ?? "Không đọc được file"}
          </div>
          <button type="button" onClick={() => remove(active.id)}>
            ✕ Bỏ file này
          </button>
        </div>
      );
    }
    const session = active.session;
    if (active.stage === "result" && !active.done) {
      return (
        <ResultScreen
          key={active.id}
          session={session}
          onChange={(form: Form) => setSession({ ...session, form: syncKocSigner(session.form, form) })}
          onPickCccd={(cccd) => setSession({ ...session, readCccd: cccd, form: { ...session.form, cccd } })}
          onReview={() => patch(active.id, { stage: "review" })}
          onReset={() => remove(active.id)}
          resetLabel={items.length > 1 ? "✕ Bỏ file này" : "Đổi file khác"}
        />
      );
    }
    return (
      <ReviewScreen
        key={active.id}
        session={session}
        done={active.done}
        onBack={() => patch(active.id, { stage: "result" })}
        onDone={() => markDone(active.id)}
        onNewBatch={items.length === 1 ? newBatch : undefined}
      />
    );
  };

  return (
    <div className="app">
      <header>
        <h1>PURE Auto eContract</h1>
        <nav>
          {tabs.map(([t, label]) => (
            <button key={t} type="button" className={tab === t ? "active" : ""} onClick={() => setTab(t)}>
              {label}
            </button>
          ))}
        </nav>
        <span className="version">v{version}</span>
      </header>

      <main>
        {toast && <div className="alert alert-ok">✓ {toast}</div>}
        {notice && tab === "process" && <div className="alert alert-warning">⚠ {notice}</div>}
        {tab === "process" && (
          <>
            {(items.length > 1 || items.some((i) => i.done || i.error)) && (
              <QueueBar
                items={items}
                activeId={showSummary ? null : activeId}
                onSelect={(id) => {
                  setActiveId(id);
                  setShowSummary(false);
                }}
                onRemove={remove}
                onAdd={addFiles}
                onSummary={() => setShowSummary(true)}
              />
            )}
            {!showSummary && <Stepper item={active} />}
            {items.length === 0 ? (
              <UploadScreen onFiles={addFiles} />
            ) : showSummary ? (
              <BatchSummary
                items={items}
                onOpen={(id) => {
                  setActiveId(id);
                  setShowSummary(false);
                }}
                onNewBatch={newBatch}
              />
            ) : (
              renderActive()
            )}
          </>
        )}
        {tab === "history" && <HistoryScreen />}
        {tab === "settings" && <SettingsScreen version={version} />}
      </main>

      <footer>💡 Làm xong nhớ bấm đúp “Tắt PURE eContract” trên Desktop để tắt hẳn app.</footer>
    </div>
  );
}
