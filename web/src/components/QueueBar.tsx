import { useRef } from "react";
import { itemStatus, STATUS_LABEL, type QueueItem } from "../lib/session";

export function QueueBar(props: {
  items: QueueItem[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
  onAdd: (files: File[]) => void;
  onSummary: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const done = props.items.filter((i) => i.done).length;
  return (
    <div className="queue">
      <div className="queue-head">
        <strong>
          Danh sách hợp đồng ({done}/{props.items.length} đã xong)
        </strong>
        <span className="spacer" />
        <button type="button" onClick={() => input.current?.click()}>
          ＋ Thêm file
        </button>
        <button type="button" onClick={props.onSummary}>
          📋 Tổng kết lô
        </button>
        <input
          ref={input}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          hidden
          onChange={(e) => {
            props.onAdd(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </div>
      <ol className="queue-list">
        {props.items.map((item, i) => {
          const status = itemStatus(item);
          return (
            <li key={item.id} className={`queue-item q-${status} ${item.id === props.activeId ? "active" : ""}`}>
              <button
                type="button"
                className="queue-open"
                disabled={status === "loading"}
                onClick={() => props.onSelect(item.id)}
                title={item.error ?? item.file.name}
              >
                <span className="queue-no">{i + 1}</span>
                <span className="queue-name">{item.file.name}</span>
                <span className="queue-status">{STATUS_LABEL[status]}</span>
              </button>
              <button
                type="button"
                className="queue-remove"
                aria-label={`Bỏ ${item.file.name} khỏi danh sách`}
                onClick={() => props.onRemove(item.id)}
              >
                ✕
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
