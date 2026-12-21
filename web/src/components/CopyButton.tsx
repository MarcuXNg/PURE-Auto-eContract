import { useState } from "react";

export function CopyButton({ value, label = "Copy", disabled }: { value: string; label?: string; disabled?: boolean }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = value;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setDone(true);
    setTimeout(() => setDone(false), 2000);
  };
  return (
    <button
      type="button"
      title={label ? undefined : "Copy"}
      className={`copy ${done ? "copied" : ""} ${label ? "" : "icon"}`} onClick={copy} disabled={disabled || !value}>
      {done ? (label ? "Đã copy ✓" : "✓") : label ? `📋 ${label}` : "📋"}
    </button>
  );
}
