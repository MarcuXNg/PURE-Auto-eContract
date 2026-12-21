import { useState } from "react";
import {
  cccdLast4,
  maskCccd,
  normalizeBrand,
  normalizeCccd,
  normalizeMonth,
  toTitleVi,
  toUpperVi,
  type IssueTarget,
} from "@pure/shared";
import { PdfPreview } from "../components/PdfPreview";
import { SavedHint } from "../components/SavedHint";
import { CopyButton } from "../components/CopyButton";
import { SignatureShot } from "../components/SignatureShot";
import { api } from "../api";
import { PartiesPanel } from "../components/PartiesPanel";
import { SIGNATURE_KIND_LABEL } from "@pure/shared";
import { boxDescription, contractJson, copyAllText, documentName, editedTargets, issuesFor, nameAscii, type Session } from "../lib/form";
import { exportFinalPdf, exportPng } from "../lib/pdf";

export function ReviewScreen(props: {
  session: Session;
  done?: boolean;
  onBack: () => void;
  onDone: () => void;
  onNewBatch?: () => void;
}) {
  const { session } = props;
  const { form, original, result } = session;
  const [page, setPage] = useState(form.signatures.koc.page);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showBoxes, setShowBoxes] = useState(true);
  const [saved, setSaved] = useState<string | null>(null);
  const edited = editedTargets(session);
  const warnings = issuesFor(session).filter((i) => i.level === "warning");
  const docName = documentName(form);

  const Row = (p: {
    label: string;
    value: string;
    display?: string;
    target?: IssueTarget;
    isEdited?: boolean;
    old?: string;
  }) => {
    const isEdited = p.isEdited ?? (p.target ? edited.includes(p.target) : false);
    return (
      <div className={`review-row ${isEdited ? "is-edited" : ""}`}>
        <div className="field-head">
          <span className="field-label">{p.label}</span>
          {isEdited && <span className="badge badge-edited">✏️ đã sửa</span>}
        </div>
        <div className="field-body">
          <div className="field-value">
            <strong>{p.display ?? p.value}</strong>
          </div>
          <CopyButton value={p.value} />
        </div>
        {isEdited && p.old !== undefined && <div className="msg muted">└ cũ: {p.old || "(trống)"}</div>}
      </div>
    );
  };

  const runExport = async (fn: () => Promise<void>) => {
    setError(null);
    try {
      await fn();
    } catch {
      setError("Không tạo được file. Thử lại; nếu vẫn lỗi gửi log cho dev (Cài đặt › Xuất log).");
    }
  };

  const done = async () => {
    setSaving(true);
    setError(null);
    try {
      await api.addHistory({
        fileName: session.file.name,
        partnerName: toUpperVi(form.partnerName),
        documentName: docName,
        cccdLast4: cccdLast4(form.cccd),
        editedFields: edited,
      });
      props.onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được");
      setSaving(false);
    }
  };

  return (
    <div className="result">
      <div className="file-bar">
        <span>
          <strong>XEM LẠI BẢN CUỐI</strong> · {session.file.name}
        </span>
        <span>
          ✅ Không còn lỗi · {edited.length ? `✏️ Bạn đã sửa ${edited.length} mục` : "Không sửa mục nào"}
        </span>
      </div>
      {result.mock && (
        <div className="alert alert-mock">
          ⚠ <strong>BẢN THỬ GIAO DIỆN</strong> – dữ liệu giả, không dùng để tạo hợp đồng thật.
        </div>
      )}
      <div className="columns">
        <div>
          <PdfPreview
            doc={session.doc}
            pages={result.pages}
            page={page}
            onPage={setPage}
            boxes={form.signatures}
            editable={false}
            edited={{ koc: edited.includes("signatureKoc"), company: edited.includes("signatureCompany") }}
          />
          <SignatureShot doc={session.doc} boxes={form.signatures} fileBase={docName} />
          <div className="final-pdf">
            <h4>PDF cuối cùng</h4>
            <label className="toggle">
              <input type="checkbox" checked={showBoxes} onChange={(e) => setShowBoxes(e.target.checked)} />
              Hiện khung ô ký trong PDF
            </label>
            <p className="muted small">
              Đủ {result.pageCount} trang, nội dung giữ nguyên. Bỏ tick nếu MobiFone tự đặt ô ký (khung sẽ bị in vào hợp đồng).
            </p>
            <div className="export">
              <button
                type="button"
                className="primary"
                onClick={() =>
                  runExport(async () => {
                    setSaved(await exportFinalPdf(session.doc, session.bytes, form.signatures, docName, { showBoxes }));
                  })
                }
              >
                ⬇ Tạo PDF cuối cùng
              </button>
              <button type="button" onClick={() => runExport(() => exportPng(session.doc, form.signatures, docName))}>
                ⬇ Ảnh trang ký (PNG)
              </button>
            </div>
            {saved && <SavedHint files={[saved]} />}
          </div>
        </div>
        <div className="panel">
          <h3>Thông tin cuối cùng</h3>
          <Row label="Tên hợp đồng" value={docName} isEdited={edited.some((t) => ["nameAscii", "brand", "month"].includes(t))} old={documentName(original)} />
          <div className="subrows">
            <Row label="Tên không dấu" value={nameAscii(form)} target="nameAscii" old={nameAscii(original)} />
            <Row label="Nhãn hàng" value={normalizeBrand(form.brand)} target="brand" old={normalizeBrand(original.brand)} />
            <Row
              label="Tháng"
              value={`T${normalizeMonth(form.month)}`}
              target="month"
              old={normalizeMonth(original.month) ? `T${normalizeMonth(original.month)}` : ""}
            />
          </div>
          <Row label="Ngày hợp đồng" value={form.contractDate.trim()} target="contractDate" old={original.contractDate} />
          <Row label="Tên đối tác (VIẾT HOA)" value={toUpperVi(form.partnerName)} target="partnerName" old={toUpperVi(original.partnerName)} />
          <Row label="Tên đối tác (Hoa chữ đầu)" value={toTitleVi(form.partnerName)} />
          <Row label="Ngày sinh (KOC)" value={form.birthDate.trim()} display={form.birthDate.trim() || "(không có)"} target="birthDate" old={original.birthDate} />
          <Row label="Email" value={form.email.trim()} target="email" old={original.email} />
          <Row
            label="CCCD"
            value={normalizeCccd(form.cccd)}
            display={maskCccd(form.cccd)}
            target="cccd"
            old={session.readCccd ? `${maskCccd(session.readCccd)} (${normalizeCccd(session.readCccd).length} số)` : ""}
          />
          <Row label="Tên kênh" value={form.channelName.trim()} display={form.channelName.trim() || "(không có)"} target="channelName" old={original.channelName} />
          <Row label="Link kênh" value={form.channelLink.trim()} display={form.channelLink.trim() || "(không có)"} target="channelLink" old={original.channelLink} />
          <Row
            label="Mã số thuế cộng tác viên"
            value={form.taxCode.replace(/\s/g, "")}
            display={form.taxCode.replace(/\s/g, "") || "(không có)"}
            target="taxCode"
            old={original.taxCode}
          />
          <Row
            label="Mã số thuế công ty"
            value={form.companyTaxCode.replace(/\s/g, "")}
            display={form.companyTaxCode.replace(/\s/g, "") || "(không có)"}
            target="companyTaxCode"
            old={original.companyTaxCode}
          />
          <Row label="Phương thức ký" value="EKYC" />
          <PartiesPanel session={session} />
          <details className="contract-json">
            <summary>Toàn bộ dữ liệu hợp đồng (JSON) – đọc từ PDF, mục “null” = không tìm thấy</summary>
            <pre>{JSON.stringify(contractJson(session), null, 2)}</pre>
          </details>
          <div className="sig-section">
            <h4>Vị trí ô ký</h4>
            {(["koc", "company"] as const).map((w) => {
              const b = form.signatures[w];
              if (b.removed) return <div key={w}>{w === "koc" ? "① KOC" : "② Công ty"}: <em>đã xóa ô ký này</em></div>;
              return (
                <div key={w}>
                  {w === "koc" ? "① KOC" : "② Công ty"}: <strong>{b.signer || "(chưa chọn người ký)"}</strong> ·{" "}
                  {b.kind ? SIGNATURE_KIND_LABEL[b.kind] : "(chưa chọn loại chữ ký)"} · {boxDescription(session, w)} · x=
                  {Math.round(b.x)}, y={Math.round(b.y)}, rộng={Math.round(b.w)}, cao={Math.round(b.h)} pt
                </div>
              );
            })}
          </div>
          {warnings.length > 0 && (
            <div className="alert alert-warning">
              {warnings.map((w) => (
                <div key={w.message}>⚠ {w.message}</div>
              ))}
            </div>
          )}
          {props.done ? (
            <div className="alert alert-ok">
              ✔ Hợp đồng này đã xong và đã lưu lịch sử.{" "}
              {props.onNewBatch && (
                <button type="button" className="link" onClick={props.onNewBatch}>
                  Làm hợp đồng mới
                </button>
              )}
            </div>
          ) : (
            <label className="confirm">
              <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
              Tôi đã soát thông tin và vị trí ký
            </label>
          )}
          {error && <div className="alert alert-error">⛔ {error}</div>}
          <div className="actions">
            {!props.done && (
              <button type="button" onClick={props.onBack}>
                ◄ Quay lại sửa
              </button>
            )}
            <CopyButton value={copyAllText(session)} label="Copy tất cả" />
            <CopyButton value={JSON.stringify(contractJson(session), null, 2)} label="Copy JSON" />
            {!props.done && (
              <button type="button" className="primary" disabled={!checked || saving} onClick={done}>
                ✅ Đã tạo xong
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
