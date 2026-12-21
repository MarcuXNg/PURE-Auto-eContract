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
} from "@pure/shared";
import type { PDFDocumentProxy } from "pdfjs-dist";

export interface Form {
  partnerName: string;
  email: string;
  cccd: string;
  brand: string;
  month: string;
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
    nameAsciiOverride: null,
    signatures: { koc: { ...r.signatures.koc }, company: { ...r.signatures.company } },
  };
}

export const nameAscii = (f: Form) => f.nameAsciiOverride ?? toContractNameAscii(f.partnerName);

export const documentName = (f: Form) =>
  buildDocumentName({ nameAscii: nameAscii(f), brand: f.brand, month: f.month });

export function toValues(f: Form): FormValues {
  return {
    partnerName: f.partnerName,
    email: f.email,
    cccd: f.cccd,
    nameAscii: nameAscii(f),
    brand: f.brand,
    month: f.month,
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
  signatureKoc: "Ô ký KOC",
  signatureCompany: "Ô ký công ty",
};

const sameBox = (a: SignatureBox, b: SignatureBox) =>
  a.page === b.page && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;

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
  return { ...box, page, w, h, x: clamp(box.x, size.width - w), y: clamp(box.y, size.height - h), found: false, anchor: null };
}

export function boxSide(box: SignatureBox, pageWidth: number): string {
  return box.x + box.w / 2 < pageWidth / 2 ? "bên TRÁI" : "bên PHẢI";
}

export function boxDescription(s: Session, which: "koc" | "company"): string {
  const box = s.form.signatures[which];
  const page = s.result.pages[box.page - 1];
  const parts = [`Trang ${box.page}`];
  if (page) parts.push(boxSide(box, page.width));
  const moved = editedTargets(s).includes(which === "koc" ? "signatureKoc" : "signatureCompany");
  if (moved) parts.push("bạn đã kéo lại vị trí");
  else if (box.anchor && box.found) parts.push(`dưới “${box.anchor}”`);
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
export function copyAllText(s: Session): string {
  const f = s.form;
  const koc = s.form.signatures.koc;
  const company = s.form.signatures.company;
  return [
    `- Tên tài liệu: ${documentName(f)}`,
    `- Số trang: ${s.result.pageCount}`,
    `- Người ký 1 (KOC – Bên B):`,
    `   + Họ tên: ${toUpperVi(f.partnerName)}`,
    `   + Họ tên (viết thường): ${toTitleVi(f.partnerName)}`,
    `   + Loại ký: EKYC`,
    `   + Email: ${f.email.trim()}`,
    `   + CMT/CCCD/Số hộ chiếu: ${normalizeCccd(f.cccd)}`,
    `   + Vị trí ký: ${boxDescription(s, "koc")}`,
    `   + Trang ký: ${koc.page}`,
    `   + Tọa độ ô ký: ${boxCoords(s, "koc")}`,
    `- Người ký 2 (Công ty – Bên A):`,
    `   + Vị trí ký: ${boxDescription(s, "company")}`,
    `   + Trang ký: ${company.page}`,
    `   + Tọa độ ô ký: ${boxCoords(s, "company")}`,
    `- Thông tin phụ:`,
    `   + Tên không dấu: ${nameAscii(f)}`,
    `   + Nhãn hàng: ${normalizeBrand(f.brand)}`,
    `   + Tháng: T${normalizeMonth(f.month)}`,
  ].join("\n");
}
