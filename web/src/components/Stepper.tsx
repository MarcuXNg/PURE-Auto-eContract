import { activeBoxKeys } from "@pure/shared";
import { hasErrors, type IssueTarget } from "@pure/shared";
import { issuesFor } from "../lib/form";
import type { QueueItem } from "../lib/session";

export const STEPS = [
  { title: "Tải PDF lên", hint: "Kéo thả hoặc chọn file" },
  { title: "App đọc dữ liệu", hint: "Đọc chữ, đếm trang" },
  { title: "Soát thông tin", hint: "Tên, email, CCCD, nhãn hàng, tháng" },
  { title: "Đặt ô ký", hint: "Trang, vị trí, kích thước, người ký, loại chữ ký" },
  { title: "Xem lại", hint: "Tick “Tôi đã soát”" },
  { title: "Tạo PDF & xong", hint: "PDF cuối cùng, “Đã tạo xong”" },
] as const;

const SIGN_TARGETS: IssueTarget[] = ["signatureKoc", "signatureCompany"];

export type StepStatus = "done" | "current" | "todo" | "error";

/** Status of every step for one contract (null = nothing uploaded yet). */
export function stepStatuses(item: QueueItem | null): StepStatus[] {
  const st: StepStatus[] = STEPS.map(() => "todo");
  if (!item) {
    st[0] = "current";
    return st;
  }
  st[0] = "done";
  if (item.loading) {
    st[1] = "current";
    return st;
  }
  if (item.error || !item.session) {
    st[1] = "error";
    return st;
  }
  st[1] = "done";
  if (item.done) return st.map(() => "done");
  const s = item.session;
  const issues = issuesFor(s);
  const cccdPending = !s.form.cccd && !!s.result.fields.cccd.candidates?.length;
  const infoOk = !cccdPending && !hasErrors(issues.filter((i) => !SIGN_TARGETS.includes(i.target)));
  const sig = s.form.signatures;
  const signers = activeBoxKeys(sig).length > 0 && activeBoxKeys(sig).every((k) => sig[k].signer?.trim());
  const boxesOk = !!signers && !hasErrors(issues.filter((i) => SIGN_TARGETS.includes(i.target)));
  if (item.stage === "review") {
    st[2] = st[3] = "done";
    st[4] = "current";
    return st;
  }
  st[2] = infoOk ? "done" : "current";
  st[3] = boxesOk ? "done" : infoOk ? "current" : "todo";
  if (infoOk && boxesOk) st[4] = "current";
  return st;
}

export function Stepper({ item }: { item: QueueItem | null }) {
  const st = stepStatuses(item);
  const at = st.findIndex((s) => s === "current" || s === "error");
  return (
    <ol className="stepper" aria-label="Các bước">
      {STEPS.map((step, i) => (
        <li key={step.title} className={`step step-${st[i]}`} aria-current={i === at ? "step" : undefined}>
          <span className="step-dot">{st[i] === "done" ? "✓" : st[i] === "error" ? "!" : i + 1}</span>
          <span className="step-text">
            <span className="step-title">{step.title}</span>
            <span className="step-hint">{step.hint}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
