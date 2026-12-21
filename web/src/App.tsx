import { useEffect, useState } from "react";
import { api } from "./api";
import type { Form, Session } from "./lib/form";
import { UploadScreen } from "./screens/UploadScreen";
import { ResultScreen } from "./screens/ResultScreen";
import { ReviewScreen } from "./screens/ReviewScreen";
import { HistoryScreen } from "./screens/HistoryScreen";
import { SettingsScreen } from "./screens/SettingsScreen";

type Tab = "process" | "history" | "settings";

export function App() {
  const [tab, setTab] = useState<Tab>("process");
  const [session, setSession] = useState<Session | null>(null);
  const [stage, setStage] = useState<"result" | "review">("result");
  const [version, setVersion] = useState("…");
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    api.health().then((h) => setVersion(h.version)).catch(() => setVersion("?"));
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const reset = () => {
    session?.doc.destroy();
    setSession(null);
    setStage("result");
  };

  const tabs: [Tab, string][] = [
    ["process", "Xử lý"],
    ["history", "Lịch sử"],
    ["settings", "⚙ Cài đặt"],
  ];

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
        {tab === "process" &&
          (!session ? (
            <UploadScreen
              onLoaded={(s) => {
                setSession(s);
                setStage("result");
              }}
            />
          ) : stage === "result" ? (
            <ResultScreen
              session={session}
              onChange={(form: Form) => setSession({ ...session, form })}
              onPickCccd={(cccd) => setSession({ ...session, readCccd: cccd, form: { ...session.form, cccd } })}
              onReview={() => setStage("review")}
              onReset={reset}
            />
          ) : (
            <ReviewScreen
              session={session}
              onBack={() => setStage("result")}
              onDone={() => {
                reset();
                setToast("Đã lưu vào lịch sử. Sẵn sàng cho hợp đồng tiếp theo.");
              }}
            />
          ))}
        {tab === "history" && <HistoryScreen />}
        {tab === "settings" && <SettingsScreen version={version} />}
      </main>

      <footer>💡 Làm xong nhớ bấm đúp “Tắt PURE eContract” trên Desktop để tắt hẳn app.</footer>
    </div>
  );
}
