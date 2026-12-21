import type { ReactNode } from "react";
import type { Issue, Source } from "@pure/shared";
import { Badge, type Status } from "./Badge";
import { CopyButton } from "./CopyButton";

export function FieldRow(props: {
  label: string;
  status?: Status;
  copyValue?: string;
  issues?: Issue[];
  note?: string;
  source?: Source;
  onShowSource?: (s: Source) => void;
  children: ReactNode;
}) {
  return (
    <div className={`field ${props.status ? `field-${props.status}` : ""}`}>
      <div className="field-head">
        <span className="field-label">{props.label}</span>
        {props.status && <Badge status={props.status} />}
      </div>
      <div className="field-body">
        <div className="field-value">{props.children}</div>
        {props.copyValue !== undefined && <CopyButton value={props.copyValue} />}
      </div>
      {props.issues?.map((i) => (
        <div key={i.message} className={`msg msg-${i.level}`}>
          └ {i.message}
        </div>
      ))}
      {props.note && !props.issues?.length && <div className="msg msg-warning">└ {props.note}</div>}
      {props.source && (
        <button type="button" className="source-link" onClick={() => props.onShowSource?.(props.source!)}>
          Đọc ở: Trang {props.source.page}, dòng “{props.source.line}” — bấm để xem
        </button>
      )}
    </div>
  );
}

export function statusOf(opts: {
  issues: Issue[];
  edited: boolean;
  confidence?: "sure" | "check" | "missing";
}): Status {
  if (opts.issues.some((i) => i.level === "error")) return "error";
  if (opts.edited) return "edited";
  if (opts.issues.some((i) => i.level === "warning") || opts.confidence === "check") return "warning";
  if (opts.confidence === "missing") return "empty"; // nothing found and nothing typed
  return "sure";
}
