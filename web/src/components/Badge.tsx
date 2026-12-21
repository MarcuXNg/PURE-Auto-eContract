export type Status = "error" | "warning" | "sure" | "edited" | "empty";

const TEXT: Record<Status, string> = {
  error: "⛔ Sai / thiếu",
  warning: "⚠ Cần soát",
  sure: "✅ Chắc chắn",
  edited: "✏️ Đã sửa",
  empty: "∅ Không có trong PDF",
};

export function Badge({ status }: { status: Status }) {
  return <span className={`badge badge-${status}`}>{TEXT[status]}</span>;
}
