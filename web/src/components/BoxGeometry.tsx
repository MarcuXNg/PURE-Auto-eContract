import { useEffect, useState } from "react";
import type { SignatureBox } from "@pure/shared";

type Key = "x" | "y" | "w" | "h";
const FIELDS: [Key, string, string][] = [
  ["x", "X", "Khoảng cách từ mép TRÁI trang tới ô"],
  ["y", "Y", "Khoảng cách từ mép TRÊN trang tới ô"],
  ["w", "Rộng", "Chiều rộng ô (ngang)"],
  ["h", "Cao", "Chiều cao ô (dọc)"],
];

/** Typed position and size of a signature box, in PDF points (1 pt = 1/72 inch), origin top-left. */
export function BoxGeometry(props: {
  which: "koc" | "company";
  box: SignatureBox;
  page: { width: number; height: number };
  onChange: (change: Partial<Record<Key, number>>) => void;
}) {
  const label = props.which === "koc" ? "KOC" : "Công ty";
  // Local text while typing; the box (clamped to the page) wins on blur / Enter.
  const [draft, setDraft] = useState<Partial<Record<Key, string>>>({});
  useEffect(() => setDraft({}), [props.box.x, props.box.y, props.box.w, props.box.h, props.box.page]);
  const commit = (k: Key) => {
    const raw = draft[k];
    if (raw === undefined) return;
    setDraft((d) => ({ ...d, [k]: undefined }));
    if (!raw.trim()) return; // emptied field: keep the old value
    const n = Number(raw.replace(",", "."));
    if (Number.isFinite(n)) props.onChange({ [k]: n });
  };
  return (
    <div className="geometry">
      {FIELDS.map(([k, name, help]) => (
        <label key={k} title={help}>
          {name}
          <input
            aria-label={`${name} ô ký ${label}`}
            inputMode="decimal"
            value={draft[k] ?? String(Math.round(props.box[k]))}
            onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value }))}
            onBlur={() => commit(k)}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit(k);
              if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                e.preventDefault();
                const step = (e.shiftKey ? 10 : 1) * (e.key === "ArrowUp" ? 1 : -1);
                props.onChange({ [k]: props.box[k] + step });
              }
            }}
          />
        </label>
      ))}
      <span className="muted small">
        pt · trang {Math.round(props.page.width)}×{Math.round(props.page.height)} · ↑↓ chỉnh 1 (Shift: 10)
      </span>
    </div>
  );
}
