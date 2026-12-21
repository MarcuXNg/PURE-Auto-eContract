import { useState } from "react";
import type { Person } from "@pure/shared";

const OTHER = "__other__";

/** "Người ký" for one signature box: names the app read from the PDF, or typed by hand. */
export function SignerPicker(props: {
  which: "koc" | "company";
  people: Person[];
  value: string;
  onChange: (name: string) => void;
}) {
  const known = props.people.some((p) => p.name === props.value);
  const [typing, setTyping] = useState(!known && props.value !== "");
  const label = props.which === "koc" ? "KOC" : "Công ty";
  // KOC first for the KOC box, company people first for the company box.
  const sorted = [...props.people].sort((a, b) => Number(b.role === props.which) - Number(a.role === props.which));
  return (
    <div className="signer">
      <label>
        Người ký
        <select
          aria-label={`Người ký ô ${label}`}
          value={typing ? OTHER : props.value}
          onChange={(e) => {
            if (e.target.value === OTHER) {
              setTyping(true);
              return;
            }
            setTyping(false);
            props.onChange(e.target.value);
          }}
        >
          <option value="">— chưa chọn —</option>
          {sorted.map((p) => (
            <option key={p.name} value={p.name}>
              {p.name} ({p.label})
            </option>
          ))}
          <option value={OTHER}>✏️ Người khác (gõ tay)…</option>
        </select>
      </label>
      {typing && (
        <input
          aria-label={`Tên người ký ô ${label}`}
          placeholder="Gõ họ tên người ký"
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
        />
      )}
      {props.people.length === 0 && <span className="muted small">App không tìm thấy tên nào trong PDF – chọn “gõ tay”.</span>}
    </div>
  );
}
