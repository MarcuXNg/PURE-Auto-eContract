import {
  buildDocumentName,
  normalizeBrand,
  normalizeCccd,
  normalizeMonth,
  toContractNameAscii,
  toTitleVi,
  toUpperVi,
  validateForm,
  type ExtractResult,
  type FormValues,
  type Issue,
  type IssueTarget,
  type SignatureBox,
  SIGNATURE_KIND_LABEL,
  boxParts,
} from "@pure/shared";
import type { PDFDocumentProxy } from "pdfjs-dist";

export interface Form {
  partnerName: string;
  email: string;
  cccd: string;
  brand: string;
  month: string;
  taxCode: string;
  companyTaxCode: string;
  channelLink: string;
  channelName: string;
  birthDate: string;
  contractDate: string;
  /** null = derived automatically from partnerName. */
  nameAsciiOverride: string | null;
  signatures: { koc: SignatureBox; company: SignatureBox };
}

export interface Session {
  file: File;
  bytes: Uint8Array;
  doc: PDFDocumentProxy;
  result: ExtractResult;
  original: Form;
  form: Form;
  /** CCCD the app read, or the candidate the user picked. Edits are compared against this. */
  readCccd: string;
}

export function initialForm(r: ExtractResult): Form {
  const v = (k: keyof ExtractResult["fields"]) => r.fields[k].value ?? "";
  return {
    partnerName: v("partnerName"),
    email: v("email"),
    cccd: v("cccd"),
    brand: v("brand"),
    month: v("month"),
    taxCode: r.fields.taxCode?.value ?? "",
    companyTaxCode: r.fields.companyTaxCode?.value ?? "",
    channelLink: r.fields.channelLink?.value ?? "",
    channelName: r.fields.channelName?.value ?? "",
    birthDate: r.fields.birthDate?.value ?? "",
    contractDate: r.fields.contractDate?.value ?? "",
    nameAsciiOverride: r.fields.nameAscii?.value ?? null, // from the file name when it has one
    signatures: {
      koc: { ...r.signatures.koc },
      company: { ...r.signatures.company },
    },
  };
}

export const nameAscii = (f: Form) => f.nameAsciiOverride ?? toContractNameAscii(f.partnerName);

export const documentName = (f: Form) =>
  buildDocumentName({
    nameAscii: nameAscii(f),
    brand: f.brand,
    month: f.month,
  });

export function toValues(f: Form): FormValues {
  return {
    partnerName: f.partnerName,
    email: f.email,
    cccd: f.cccd,
    nameAscii: nameAscii(f),
    brand: f.brand,
    month: f.month,
    taxCode: f.taxCode,
    companyTaxCode: f.companyTaxCode,
    channelLink: f.channelLink,
    channelName: f.channelName,
    birthDate: f.birthDate,
    contractDate: f.contractDate,
    signatures: f.signatures,
  };
}

export const issuesFor = (s: Session): Issue[] => validateForm(toValues(s.form), s.result.pages);

export const EDIT_LABELS: Record<IssueTarget, string> = {
  partnerName: "Tên đối tác",
  email: "Email",
  cccd: "CCCD",
  nameAscii: "Tên không dấu",
  brand: "Nhãn hàng",
  month: "Tháng",
  taxCode: "Mã số thuế cộng tác viên",
  companyTaxCode: "Mã số thuế công ty",
  channelLink: "Link kênh",
  channelName: "Tên kênh",
  birthDate: "Ngày sinh",
  contractDate: "Ngày hợp đồng",
  signatureKoc: "Ô ký KOC",
  signatureCompany: "Ô ký công ty",
};

const sameBox = (a: SignatureBox, b: SignatureBox) =>
  !!a.removed === !!b.removed &&
  a.page === b.page &&
  Math.abs(a.x - b.x) < 0.5 &&
  Math.abs(a.y - b.y) < 0.5 &&
  Math.abs(a.w - b.w) < 0.5 &&
  Math.abs(a.h - b.h) < 0.5 &&
  (a.signer ?? "") === (b.signer ?? "") &&
  (a.kind ?? "") === (b.kind ?? "");

export const MIN_BOX = { w: 20, h: 15 };

/** Apply typed / dragged geometry, kept inside the page and above the minimum size. */
export function setBoxGeometry(
  box: SignatureBox,
  change: Partial<Pick<SignatureBox, "x" | "y" | "w" | "h">>,
  page: { width: number; height: number },
): SignatureBox {
  const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));
  // Size change only: the top-left corner stays put, growth stops at the page edge.
  const resizeOnly = change.x === undefined && change.y === undefined;
  const w = clamp(change.w ?? box.w, MIN_BOX.w, resizeOnly ? page.width - box.x : page.width);
  const h = clamp(change.h ?? box.h, MIN_BOX.h, resizeOnly ? page.height - box.y : page.height);
  const x = clamp(change.x ?? box.x, 0, page.width - w);
  const y = clamp(change.y ?? box.y, 0, page.height - h);
  return { ...box, x, y, w, h };
}

/**
 * The KOC box's signer follows the partner name while it still matches the old name (or is empty),
 * so correcting the name never leaves a stale signer behind. A different signer picked by the user is kept.
 */
export function syncKocSigner(prev: Form, next: Form): Form {
  if (prev.partnerName === next.partnerName) return next;
  const signer = next.signatures.koc.signer?.trim() ?? "";
  if (signer && toUpperVi(signer) !== toUpperVi(prev.partnerName)) return next;
  const name = next.partnerName.trim() ? toUpperVi(next.partnerName) : null;
  return {
    ...next,
    signatures: {
      ...next.signatures,
      koc: { ...next.signatures.koc, signer: name },
    },
  };
}

/** Which fields differ from what the app read (CCCD: from what was read or picked). */
export function editedTargets(s: Session): IssueTarget[] {
  const o = s.original;
  const f = s.form;
  const out: IssueTarget[] = [];
  if (o.partnerName.trim() !== f.partnerName.trim()) out.push("partnerName");
  if (o.email.trim() !== f.email.trim()) out.push("email");
  if (normalizeCccd(s.readCccd) !== normalizeCccd(f.cccd)) out.push("cccd");
  if (nameAscii(o) !== nameAscii(f)) out.push("nameAscii");
  if (o.brand.trim() !== f.brand.trim()) out.push("brand");
  if (o.month.trim() !== f.month.trim()) out.push("month");
  if (o.taxCode.replace(/\s/g, "") !== f.taxCode.replace(/\s/g, "")) out.push("taxCode");
  if (o.companyTaxCode.replace(/\s/g, "") !== f.companyTaxCode.replace(/\s/g, "")) out.push("companyTaxCode");
  if (o.channelLink.trim() !== f.channelLink.trim()) out.push("channelLink");
  if (o.channelName.trim() !== f.channelName.trim()) out.push("channelName");
  if (o.birthDate.trim() !== f.birthDate.trim()) out.push("birthDate");
  if (o.contractDate.trim() !== f.contractDate.trim()) out.push("contractDate");
  if (!sameBox(o.signatures.koc, f.signatures.koc)) out.push("signatureKoc");
  if (!sameBox(o.signatures.company, f.signatures.company)) out.push("signatureCompany");
  return out;
}

/** Move a box to another page, keeping its relative position and size (clamped inside the page). */
export function moveBoxToPage(box: SignatureBox, page: number, size: { width: number; height: number }): SignatureBox {
  if (page === box.page) return box;
  const from = { w: box.w, h: box.h };
  const w = Math.min(from.w, size.width * 0.9);
  const h = Math.min(from.h, size.height * 0.5);
  const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), max);
  return {
    ...box,
    page,
    w,
    h,
    x: clamp(box.x, size.width - w),
    y: clamp(box.y, size.height - h),
    found: false,
    anchor: null,
  };
}

export function boxSide(box: SignatureBox, pageWidth: number): string {
  return box.x + box.w / 2 < pageWidth / 2 ? "bên TRÁI" : "bên PHẢI";
}

export function boxDescription(s: Session, which: "koc" | "company"): string {
  if (s.form.signatures[which].removed) return "Đã xóa ô ký này";
  const box = s.form.signatures[which];
  const page = s.result.pages[box.page - 1];
  const parts = [`Trang ${box.page}`];
  if (page) parts.push(boxSide(box, page.width));
  const o = s.original.signatures[which];
  const moved = o.page !== box.page || Math.abs(o.x - box.x) >= 0.5 || Math.abs(o.y - box.y) >= 0.5;
  const resized = Math.abs(o.w - box.w) >= 0.5 || Math.abs(o.h - box.h) >= 0.5;
  if (moved) parts.push("bạn đã kéo lại vị trí");
  if (resized) parts.push("bạn đã đổi kích thước");
  if (!moved && !resized && box.anchor && box.found) parts.push(`dưới “${box.anchor}”`);
  return parts.join(" · ");
}

function boxCoords(s: Session, which: "koc" | "company"): string {
  const b = s.form.signatures[which];
  const page = s.result.pages[b.page - 1];
  const r = (n: number) => Math.round(n);
  const size = page ? `, trang rộng=${r(page.width)}, cao=${r(page.height)}` : "";
  return `x=${r(b.x)}, y=${r(b.y)}, rộng=${r(b.w)}, cao=${r(b.h)} (đơn vị pt, gốc góc trên-trái${size})`;
}

/**
 * "Copy tất cả" text. Fixed field labels so it can be pasted into another tool
 * that fills the MobiFone form (requested format: Tên tài liệu / Người ký 1 / …).
 */
/**
 * The whole contract as JSON (structure requested by PURE), read from the PDF on the server.
 * Values the user corrected in the app win over what was read. Nothing is invented: unknown = null.
 */
/** Job title printed under the company signer's name, if the PDF has one. */
export function companyTitle(s: Session): string | null {
  return s.result.people?.find((p) => p.role === "company" && p.title)?.title ?? null;
}

export function contractJson(s: Session): Record<string, unknown> {
  const f = s.form;
  const c = structuredClone(s.result.contract ?? {}) as Record<string, Record<string, unknown>>;
  const ctv = (c.ben_cong_tac_vien ??= {});
  ctv.ho_ten = f.partnerName.trim() ? toUpperVi(f.partnerName) : null;
  ctv.email = f.email.trim() || null;
  ctv.cccd = {
    ...((ctv.cccd as object) ?? {}),
    so: normalizeCccd(f.cccd) || null,
  };
  ctv.ma_so_thue = f.taxCode.replace(/\s/g, "") || null;
  const cty = (c.ben_cong_ty ??= {});
  cty.ma_so_thue = f.companyTaxCode.replace(/\s/g, "") || null;
  const dt = (c.doi_tuong_hop_dong ??= {});
  const kenh = ((dt.kenh_dang as Record<string, unknown> | undefined) ?? {}) as Record<string, unknown>;
  dt.kenh_dang = { ...kenh, ten_kenh: f.channelName.trim() || null, url: f.channelLink.trim() || null };
  ctv.ngay_sinh = f.birthDate.trim() || null;
  const hd = (c.hop_dong ??= {});
  hd.ngay_lap = f.contractDate.trim() || null;
  const ky = (c.ky_ket ??= {});
  const kocSigner = f.signatures.koc.signer?.trim();
  if (kocSigner) ky.ben_ctv = toUpperVi(kocSigner);
  const companySigner = f.signatures.company.signer?.trim();
  if (companySigner) {
    const title = typeof ky.ben_cong_ty === "string" ? ky.ben_cong_ty.split(" - ")[1] : undefined;
    ky.ben_cong_ty = [toUpperVi(companySigner), title].filter(Boolean).join(" - ");
  }
  const box = (b: SignatureBox, who: string) => ({
    ben: who,
    nguoi_ky: b.signer?.trim() ? toUpperVi(b.signer) : null,
    loai_chu_ky: b.kind ? SIGNATURE_KIND_LABEL[b.kind] : null,
    trang: b.page,
    toa_do_pt: {
      x: Math.round(b.x),
      y: Math.round(b.y),
      rong: Math.round(b.w),
      cao: Math.round(b.h),
    },
    vung: boxParts(b).map((p) => ({
      ten: p.label,
      toa_do_pt: {
        x: Math.round(p.x),
        y: Math.round(p.y),
        rong: Math.round(p.w),
        cao: Math.round(p.h),
      },
    })),
  });
  const kocParty = s.result.kocParty ?? "B";
  return {
    econtract: {
      ten_tai_lieu: documentName(f),
      so_trang: s.result.pageCount,
      phuong_thuc_ky: "EKYC",
      o_ky: [
        ...(f.signatures.koc.removed ? [] : [box(f.signatures.koc, `KOC – Bên ${kocParty}`)]),
        ...(f.signatures.company.removed
          ? []
          : [box(f.signatures.company, `Công ty – Bên ${kocParty === "A" ? "B" : "A"}`)]),
      ],
    },
    ...c,
  };
}

const kindLabel = (b: SignatureBox) => (b.kind ? SIGNATURE_KIND_LABEL[b.kind] : "(chưa chọn)");

/**
 * "Copy tất cả" text. Fixed field labels so it can be pasted into another tool
 * that fills the MobiFone form (requested format: Tên tài liệu / Người ký 1 / …).
 */
export function copyAllText(s: Session): string {
  const f = s.form;
  const koc = s.form.signatures.koc;
  const company = s.form.signatures.company;
  const kocParty = s.result.kocParty ?? "B";
  const companyParty = kocParty === "A" ? "B" : "A";
  const signer = (b: SignatureBox) => (b.signer?.trim() ? toUpperVi(b.signer) : "(chưa chọn)");
  const boxes = [
    { key: "koc" as const, box: koc, who: `KOC – Bên ${kocParty}` },
    {
      key: "company" as const,
      box: company,
      who: `Công ty – Bên ${companyParty}`,
    },
  ].filter((b) => !b.box.removed);
  const boxLines = (key: "koc" | "company", b: SignatureBox) =>
    b.removed
      ? [`   + Ô ký: (đã xóa – không đặt ô ký)`]
      : [
          `   + Người ký tại ô: ${signer(b)}`,
          `   + Loại chữ ký: ${kindLabel(b)}`,
          `   + Vị trí ký: ${boxDescription(s, key)}`,
          `   + Trang ký: ${b.page}`,
          `   + Tọa độ ô ký: ${boxCoords(s, key)}`,
          ...boxParts(b).map(
            (p) =>
              `   + Ô “${p.label}”: x=${Math.round(p.x)}, y=${Math.round(p.y)}, rộng=${Math.round(p.w)}, cao=${Math.round(p.h)}`,
          ),
        ];
  const section = (kind: "image" | "digital") => {
    const list = boxes.filter((b) => b.box.kind === kind);
    if (!list.length) return [`   + (không có ô nào)`];
    return list.flatMap((b, i) => [
      `   ${i + 1}. ${signer(b.box)} (${b.who})`,
      `      + Trang ký: ${b.box.page}`,
      `      + Tọa độ ô ký: ${boxCoords(s, b.key)}`,
    ]);
  };
  return [
    `- Tên tài liệu: ${documentName(f)}`,
    `- Số trang: ${s.result.pageCount}`,
    `- Ngày hợp đồng: ${f.contractDate.trim() || "(chưa có)"}`,
    `- Người ký 1 (KOC – Bên ${kocParty}):`,
    `   + Họ tên: ${toUpperVi(f.partnerName)}`,
    `   + Họ tên (viết thường): ${toTitleVi(f.partnerName)}`,
    `   + Loại ký: EKYC`,
    `   + Ngày sinh: ${f.birthDate.trim() || "(không có trong hợp đồng)"}`,
    `   + Email: ${f.email.trim()}`,
    `   + CMT/CCCD/Số hộ chiếu: ${normalizeCccd(f.cccd)}`,
    `   + Tên kênh: ${f.channelName.trim() || "(không có trong hợp đồng)"}`,
    `   + Link kênh: ${f.channelLink.trim() || "(không có trong hợp đồng)"}`,
    `   + Mã số thuế: ${f.taxCode.replace(/\s/g, "") || "(không có trong hợp đồng)"}`,
    ...boxLines("koc", koc),
    `- Người ký 2 (Công ty – Bên ${companyParty}):`,
    `   + Họ tên: ${signer(company)}`,
    `   + Mã số thuế công ty: ${f.companyTaxCode.replace(/\s/g, "") || "(không có trong hợp đồng)"}`,
    `   + Chức danh: ${companyTitle(s) || "(không ghi)"}`,
    ...boxLines("company", company).filter((l) => !l.includes("Người ký tại ô")),
    `- Thông tin chữ ký ảnh:`,
    ...section("image"),
    `- Thông tin chữ ký số (con dấu + chữ ký):`,
    ...section("digital"),
    `- Thông tin phụ:`,
    `   + Tên không dấu: ${nameAscii(f)}`,
    `   + Nhãn hàng: ${normalizeBrand(f.brand)}`,
    `   + Tháng: T${normalizeMonth(f.month)}`,
    ``,
    `- Dữ liệu hợp đồng (JSON):`,
    JSON.stringify(contractJson(s), null, 2),
  ].join("\n");
}
