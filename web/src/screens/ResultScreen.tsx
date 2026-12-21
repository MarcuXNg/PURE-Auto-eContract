import { useState } from "react";
import {
  hasErrors,
  maskCccd,
  normalizeBrand,
  normalizeCccd,
  normalizeMonth,
  stripDiacritics,
  toTitleVi,
  toUpperVi,
  type Issue,
  type IssueTarget,
  type Rect,
  type SignatureBox,
  type Source,
  boxParts,
  signerAt,
} from "@pure/shared";
import { PdfPreview } from "../components/PdfPreview";
import { FieldRow, statusOf } from "../components/FieldRow";
import { CopyButton } from "../components/CopyButton";
import { SignatureShot } from "../components/SignatureShot";
import { PartiesPanel } from "../components/PartiesPanel";
import { SignerPicker } from "../components/SignerPicker";
import { BoxGeometry } from "../components/BoxGeometry";
import {
  boxDescription,
  copyAllText,
  moveBoxToPage,
  setBoxGeometry,
  documentName,
  editedTargets,
  issuesFor,
  nameAscii,
  type Form,
  type Session,
} from "../lib/form";

export function ResultScreen(props: {
  session: Session;
  onChange: (form: Form) => void;
  onPickCccd: (value: string) => void;
  onReview: () => void;
  onReset: () => void;
  resetLabel?: string;
}) {
  const { session, onChange } = props;
  const { form, result } = session;
  const [page, setPage] = useState(result.signatures.koc.page);
  const [highlight, setHighlight] = useState<(Rect & { page: number }) | null>(null);
  const [revealCccd, setRevealCccd] = useState(false);
  const [pickCccd, setPickCccd] = useState(!form.cccd && !!result.fields.cccd.candidates?.length);

  const issues = issuesFor(session);
  const edited = editedTargets(session);
  const errors = issues.filter((i) => i.level === "error");
  const of = (t: IssueTarget): Issue[] => issues.filter((i) => i.target === t);
  const st = (t: IssueTarget, key?: keyof typeof result.fields) =>
    statusOf({
      issues: of(t),
      edited: edited.includes(t),
      confidence: key ? result.fields[key].confidence : undefined,
    });
  const note = (key: keyof typeof result.fields, t: IssueTarget) =>
    edited.includes(t) ? undefined : result.fields[key].note;

  const set = (patch: Partial<Form>) => onChange({ ...form, ...patch });
  const showSource = (s: Source) => {
    setPage(s.page);
    setHighlight({ ...s.bbox, page: s.page });
  };
  const setBox = (which: "koc" | "company", box: SignatureBox) =>
    set({ signatures: { ...form.signatures, [which]: box } });
  /** Box moved/resized/changed page: unless the user picked the signer by hand, take the name printed under the box. */
  const placeBox = (which: "koc" | "company", box: SignatureBox) =>
    setBox(which, box.signerManual ? box : { ...box, signer: signerAt(box, result.nameSpots ?? []) ?? box.signer });

  const cccdIssues = pickCccd ? [] : of("cccd");

  return (
    <div className="result">
      <div className="file-bar">
        <span>
          <strong>{session.file.name}</strong> · {result.pageCount} trang
        </span>
        <button type="button" onClick={props.onReset}>
          {props.resetLabel ?? "Đổi file khác"}
        </button>
      </div>
      {result.mock && (
        <div className="alert alert-mock">
          <strong>BẢN THỬ GIAO DIỆN</strong> – thông tin bên phải là <strong>DỮ LIỆU GIẢ</strong>, không đọc từ PDF
          của bạn. Không dùng để tạo hợp đồng thật.
        </div>
      )}
      {errors.length || pickCccd ? (
        <div className="alert alert-error">
          Còn {errors.length + (pickCccd ? 1 : 0)} mục cần kiểm tra trước khi tạo hợp đồng
        </div>
      ) : (
        <div className="alert alert-ok">Dữ liệu hợp lệ – bấm “Xem lại bản cuối” để soát lần cuối</div>
      )}
      {result.notice && <div className="alert alert-warning">{result.notice}</div>}
      {result.ocr && (
        <div className="alert alert-warning">PDF dạng ảnh scan – app đọc bằng OCR, soát kỹ từng dòng.</div>
      )}

      <div className="columns">
        <PdfPreview
          doc={session.doc}
          pages={result.pages}
          page={page}
          onPage={(n) => {
            setPage(n);
            setHighlight(null);
          }}
          boxes={form.signatures}
          editable
          onBoxChange={placeBox}
          highlight={highlight}
          edited={{
            koc: edited.includes("signatureKoc"),
            company: edited.includes("signatureCompany"),
          }}
          footer={<SignatureShot doc={session.doc} boxes={form.signatures} fileBase={documentName(form)} />}
        />

        <div className="panel">
          <h3>Thông tin copy sang MobiFone</h3>

          <FieldRow label="Tên hợp đồng" copyValue={documentName(form)}>
            <div className="computed">{documentName(form)}</div>
            <div className="subfields">
              <label>
                Tên không dấu
                <span className="with-copy">
                  <input
                    className={`input-${st("nameAscii")}`}
                    value={nameAscii(form)}
                    onChange={(e) =>
                      set({
                        nameAsciiOverride: stripDiacritics(e.target.value)
                          .toUpperCase()
                          .replace(/[^A-Z0-9]/g, ""),
                      })
                    }
                  />
                  <CopyButton value={nameAscii(form)} label="" />
                </span>
              </label>
              <label>
                Nhãn hàng
                <span className="with-copy">
                  <input
                    className={`input-${st("brand", "brand")}`}
                    value={form.brand}
                    placeholder="VD: AXE"
                    onChange={(e) => set({ brand: e.target.value })}
                    onFocus={() => result.fields.brand.source && showSource(result.fields.brand.source)}
                  />
                  <CopyButton value={normalizeBrand(form.brand)} label="" />
                </span>
              </label>
              <label>
                Tháng
                <span className="with-copy">
                  <span className="prefix">T</span>
                  <input
                    className={`input-${st("month", "month")}`}
                    value={form.month}
                    placeholder="11"
                    inputMode="numeric"
                    onChange={(e) => set({ month: e.target.value.replace(/^t/i, "") })}
                    onFocus={() => result.fields.month.source && showSource(result.fields.month.source)}
                  />
                  <CopyButton value={normalizeMonth(form.month) ? `T${normalizeMonth(form.month)}` : ""} label="" />
                </span>
              </label>
            </div>
            {[...of("nameAscii"), ...of("brand"), ...of("month")].map((i) => (
              <div key={i.message} className={`msg msg-${i.level}`}>
                └ {i.message}
              </div>
            ))}
            {note("nameAscii", "nameAscii") && (
              <div className={`msg msg-${result.fields.nameAscii?.confidence === "sure" ? "ok" : "warning"}`}>
                └ Tên không dấu: {note("nameAscii", "nameAscii")}
              </div>
            )}
            {note("brand", "brand") && (
              <div className={`msg msg-${result.fields.brand.confidence === "sure" ? "ok" : "warning"}`}>
                └ Nhãn hàng: {note("brand", "brand")}
              </div>
            )}
            {note("month", "month") && <div className="msg msg-warning">└ Tháng: {note("month", "month")}</div>}
          </FieldRow>

          <FieldRow
            label="Ngày hợp đồng"
            status={st("contractDate", "contractDate")}
            copyValue={form.contractDate.trim() || undefined}
            issues={of("contractDate")}
            note={note("contractDate", "contractDate")}
            source={result.fields.contractDate?.source}
            onShowSource={showSource}
          >
            <input
              className="mono"
              inputMode="numeric"
              placeholder="ngày/tháng/năm, ví dụ 12/11/2026"
              value={form.contractDate}
              onChange={(e) => set({ contractDate: e.target.value })}
            />
          </FieldRow>

          <FieldRow
            label="Tên đối tác"
            status={st("partnerName", "partnerName")}
            issues={of("partnerName")}
            note={note("partnerName", "partnerName")}
            source={result.fields.partnerName.source}
            onShowSource={showSource}
          >
            <input value={form.partnerName} onChange={(e) => set({ partnerName: e.target.value })} />
            <div className="variants">
              <div>
                <span className="muted small">VIẾT HOA</span> <strong>{toUpperVi(form.partnerName)}</strong>
                <CopyButton value={toUpperVi(form.partnerName)} />
              </div>
              <div>
                <span className="muted small">Hoa chữ đầu</span> <strong>{toTitleVi(form.partnerName)}</strong>
                <CopyButton value={toTitleVi(form.partnerName)} />
              </div>
            </div>
          </FieldRow>

          <FieldRow
            label="Ngày sinh (KOC)"
            status={st("birthDate", "birthDate")}
            copyValue={form.birthDate.trim() || undefined}
            issues={of("birthDate")}
            note={note("birthDate", "birthDate")}
            source={result.fields.birthDate?.source}
            onShowSource={showSource}
          >
            <input
              className="mono"
              inputMode="numeric"
              placeholder="ngày/tháng/năm – không bắt buộc"
              value={form.birthDate}
              onChange={(e) => set({ birthDate: e.target.value })}
            />
          </FieldRow>

          <FieldRow
            label="Email"
            status={st("email", "email")}
            copyValue={form.email.trim()}
            issues={of("email")}
            note={note("email", "email")}
            source={result.fields.email.source}
            onShowSource={showSource}
          >
            <input type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} />
          </FieldRow>

          <FieldRow
            label="CCCD"
            status={pickCccd ? "warning" : st("cccd", "cccd")}
            copyValue={pickCccd ? undefined : normalizeCccd(form.cccd)}
            issues={cccdIssues}
            note={pickCccd ? result.fields.cccd.note : undefined}
            source={
              pickCccd
                ? undefined
                : (result.fields.cccd.candidates?.find((c) => c.value === normalizeCccd(form.cccd))?.source ??
                  result.fields.cccd.source)
            }
            onShowSource={showSource}
          >
            {pickCccd ? (
              <div className="candidates">
                {result.fields.cccd.candidates!.map((c) => (
                  <label key={c.value} className="candidate">
                    <input
                      type="radio"
                      name="cccd"
                      onChange={() => {
                        props.onPickCccd(c.value);
                        setPickCccd(false);
                        showSource(c.source);
                      }}
                    />
                    <span className="mono">{maskCccd(c.value)}</span>
                    <span className="muted small">
                      – Trang {c.source.page}, {c.label}
                    </span>
                    <button type="button" className="link" onClick={() => showSource(c.source)}>
                      Xem
                    </button>
                  </label>
                ))}
                <div className="muted small">Chọn số của KOC</div>
              </div>
            ) : (
              <div className="cccd">
                {revealCccd ? (
                  <input
                    className="mono"
                    value={form.cccd}
                    inputMode="numeric"
                    onChange={(e) => set({ cccd: e.target.value })}
                  />
                ) : (
                  <span className="mono">{maskCccd(form.cccd) || "—"}</span>
                )}
                <button type="button" className="link" onClick={() => setRevealCccd((r) => !r)}>
                  {revealCccd ? "Ẩn" : "Hiện / sửa"}
                </button>
                {!!result.fields.cccd.candidates?.length && (
                  <button type="button" className="link" onClick={() => setPickCccd(true)}>
                    Chọn lại
                  </button>
                )}
              </div>
            )}
          </FieldRow>

          <FieldRow
            label="Tên kênh"
            status={st("channelName", "channelName")}
            copyValue={form.channelName.trim() || undefined}
            issues={of("channelName")}
            note={note("channelName", "channelName")}
            source={result.fields.channelName?.source}
            onShowSource={showSource}
          >
            <input
              placeholder="(không bắt buộc)"
              value={form.channelName}
              onChange={(e) => set({ channelName: e.target.value })}
            />
          </FieldRow>

          <FieldRow
            label="Link kênh"
            status={st("channelLink", "channelLink")}
            copyValue={form.channelLink.trim() || undefined}
            issues={of("channelLink")}
            note={note("channelLink", "channelLink")}
            source={result.fields.channelLink?.source}
            onShowSource={showSource}
          >
            <input
              placeholder="https://www.tiktok.com/@…"
              value={form.channelLink}
              onChange={(e) => set({ channelLink: e.target.value })}
            />
            {/^https?:\/\//i.test(form.channelLink.trim()) && (
              <a className="link small" href={form.channelLink.trim()} target="_blank" rel="noopener noreferrer">
                Mở link
              </a>
            )}
          </FieldRow>

          <FieldRow
            label="Mã số thuế cộng tác viên"
            status={st("taxCode", "taxCode")}
            copyValue={form.taxCode.replace(/\s/g, "") || undefined}
            issues={of("taxCode")}
            note={note("taxCode", "taxCode")}
            source={result.fields.taxCode?.source}
            onShowSource={showSource}
          >
            <input
              className="mono"
              inputMode="numeric"
              placeholder="(không bắt buộc)"
              value={form.taxCode}
              onChange={(e) => set({ taxCode: e.target.value })}
            />
          </FieldRow>

          <FieldRow label="Phương thức ký" copyValue="EKYC">
            <strong>EKYC</strong>
          </FieldRow>

          <PartiesPanel
            session={session}
            companyTaxSlot={
              <FieldRow
                label="Mã số thuế công ty"
                status={st("companyTaxCode", "companyTaxCode")}
                copyValue={form.companyTaxCode.replace(/\s/g, "") || undefined}
                issues={of("companyTaxCode")}
                note={note("companyTaxCode", "companyTaxCode")}
                source={result.fields.companyTaxCode?.source}
                onShowSource={showSource}
              >
                <input
                  className="mono"
                  inputMode="numeric"
                  placeholder="10 số, hoặc 10 số-3 số (chi nhánh)"
                  value={form.companyTaxCode}
                  onChange={(e) => set({ companyTaxCode: e.target.value })}
                />
              </FieldRow>
            }
          />

          <div className="sig-section">
            <h4>Vị trí ô ký</h4>
            <p className="muted small hint">
              PDF có {result.pageCount} trang. Với từng ô: chọn trang, chọn người ký, rồi kéo ô trên trang bên trái (kéo
              góc ◢ để đổi kích thước) hoặc gõ số X, Y, Rộng, Cao.
            </p>
            {(["koc", "company"] as const).map((which) => {
              const t = which === "koc" ? "signatureKoc" : "signatureCompany";
              const box = form.signatures[which];
              return (
                <div key={which} className={`sig-row sig-card sig-card-${which}${box.removed ? " removed" : ""}`}>
                  <div className="sig-line sig-head">
                    <strong className={`sig-name sig-${which}`}>{which === "koc" ? "① KOC" : "② Công ty"}</strong>
                    <span className="sig-head-spacer" />
                    <label className="page-select">
                      Trang
                      <select
                        aria-label={`Trang đặt ô ký ${which === "koc" ? "KOC" : "Công ty"}`}
                        disabled={!!box.removed}
                        value={box.page}
                        onChange={(e) => {
                          const target = Number(e.target.value);
                          const original = session.original.signatures[which];
                          placeBox(
                            which,
                            target === original.page
                              ? {
                                  ...original,
                                  signer: box.signer,
                                  signerManual: box.signerManual,
                                  kind: box.kind,
                                  removed: box.removed,
                                } // back to where the app found it
                              : moveBoxToPage(box, target, result.pages[target - 1]!),
                          );
                          setPage(target);
                          setHighlight(null);
                        }}
                      >
                        {result.pages.map((_, i) => (
                          <option key={i + 1} value={i + 1}>
                            {i + 1}
                          </option>
                        ))}
                      </select>
                      <span className="muted">/ {result.pageCount}</span>
                    </label>
                    {!box.removed && (
                      <button type="button" className="link" onClick={() => setPage(box.page)}>
                        Xem
                      </button>
                    )}
                    <button
                      type="button"
                      className="link danger"
                      aria-label={`${box.removed ? "Thêm lại" : "Xóa"} ô ký ${which === "koc" ? "KOC" : "Công ty"}`}
                      onClick={() => setBox(which, { ...box, removed: !box.removed })}
                    >
                      {box.removed ? "Thêm lại ô ký" : "Xóa ô ký"}
                    </button>
                  </div>
                  {box.removed ? (
                    <div className="muted small">
                      Đã xóa ô ký này – không vẽ trên PDF, không có trong Copy tất cả / JSON.
                    </div>
                  ) : (
                    <>
                      <div className="sig-group">
                        <div className="sig-group-label">Loại chữ ký</div>
                        <div
                          className="kind-toggle"
                          role="radiogroup"
                          aria-label={`Loại chữ ký ô ${which === "koc" ? "KOC" : "Công ty"}`}
                        >
                          {(["image", "digital"] as const).map((k) => (
                            <button
                              key={k}
                              type="button"
                              role="radio"
                              aria-checked={box.kind === k}
                              className={box.kind === k ? "on" : ""}
                              onClick={() => setBox(which, { ...box, kind: k })}
                            >
                              {k === "image" ? "Chữ ký ảnh" : "Chữ ký số (con dấu + chữ ký)"}
                            </button>
                          ))}
                        </div>
                        <div className="part-map" aria-label={`Ô ký ${which === "koc" ? "KOC" : "Công ty"} gồm 2 phần`}>
                          {boxParts(box).map((p, i) => (
                            <span key={p.label} className={`part-cell part-${i ? "info" : "sign"}`}>
                              {p.label}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="sig-group">
                        <div className="sig-group-label">Người ký</div>
                        <SignerPicker
                          which={which}
                          people={result.people ?? []}
                          value={box.signer ?? ""}
                          onChange={(signer) => setBox(which, { ...box, signer, signerManual: true })}
                        />
                        <div className="muted small">
                          {box.signerManual ? (
                            <>
                              Đã chọn tay.{" "}
                              <button
                                type="button"
                                className="link"
                                onClick={() =>
                                  setBox(which, {
                                    ...box,
                                    signerManual: false,
                                    signer: signerAt(box, result.nameSpots ?? []) ?? box.signer,
                                  })
                                }
                              >
                                Lấy theo tên in dưới ô
                              </button>
                            </>
                          ) : (
                            "Tự lấy theo tên in ngay dưới ô – kéo ô sang chỗ khác thì người ký đổi theo."
                          )}
                        </div>
                      </div>
                      <div className="sig-group">
                        <div className="sig-group-label">Vị trí &amp; kích thước</div>
                        <BoxGeometry
                          which={which}
                          box={box}
                          page={result.pages[box.page - 1]!}
                          onChange={(change) => {
                            placeBox(which, setBoxGeometry(box, change, result.pages[box.page - 1]!));
                            setPage(box.page);
                          }}
                        />
                        <div className="muted small">{boxDescription(session, which)}</div>
                      </div>
                    </>
                  )}
                  {of(t).map((i) => (
                    <div key={i.message} className={`msg msg-${i.level}`}>
                      └ {i.message}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>

          <div className="actions">
            <CopyButton value={copyAllText(session)} label="Copy tất cả" disabled={pickCccd || hasErrors(issues)} />
            <button type="button" className="primary" disabled={pickCccd || hasErrors(issues)} onClick={props.onReview}>
              Xem lại bản cuối
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
