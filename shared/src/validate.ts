import { toUpperVi } from "./names.js";
import { CCCD_REGEX, type Rect, type SignatureBox } from "./schema.js";
import { hasValidProvinceCode, normalizeCccd } from "./cccd.js";
import { normalizeMonth } from "./names.js";

export type IssueTarget =
  | "partnerName"
  | "email"
  | "cccd"
  | "nameAscii"
  | "brand"
  | "month"
  | "taxCode"
  | "companyTaxCode"
  | "channelLink"
  | "channelName"
  | "birthDate"
  | "contractDate"
  | "signatureKoc"
  | "signatureCompany";

export interface Issue {
  target: IssueTarget;
  level: "error" | "warning";
  message: string;
}

export interface FormValues {
  partnerName: string;
  email: string;
  cccd: string;
  nameAscii: string;
  brand: string;
  month: string;
  /** KOC tax code; optional. */
  taxCode?: string;
  /** Company tax code; optional. */
  companyTaxCode?: string;
  /** Channel link; optional. */
  channelLink?: string;
  /** Channel name; optional. */
  channelName?: string;
  /** dd/mm/yyyy; optional. */
  birthDate?: string;
  /** dd/mm/yyyy. */
  contractDate?: string;
  signatures: { koc: SignatureBox; company: SignatureBox };
}

export interface PageSize {
  width: number;
  height: number;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

export function rectInsidePage(r: Rect, page: PageSize): boolean {
  return r.x >= 0 && r.y >= 0 && r.x + r.w <= page.width && r.y + r.h <= page.height;
}

/** Validation rules from the design (5.6b). Errors block the review step; warnings only inform. */
export function validateForm(v: FormValues, pages: PageSize[]): Issue[] {
  const issues: Issue[] = [];
  const err = (target: IssueTarget, message: string) => issues.push({ target, level: "error", message });
  const warn = (target: IssueTarget, message: string) => issues.push({ target, level: "warning", message });

  if (!v.partnerName.trim()) err("partnerName", "Thiếu tên đối tác");

  if (!v.email.trim()) err("email", "Thiếu email");
  else if (!EMAIL_REGEX.test(v.email.trim())) err("email", "Email sai định dạng");

  const cccd = normalizeCccd(v.cccd);
  if (!cccd) err("cccd", "Thiếu CCCD");
  else if (/\D/.test(cccd)) err("cccd", "CCCD chỉ được gồm chữ số");
  else if (!CCCD_REGEX.test(cccd)) err("cccd", `CCCD phải đủ 12 số (đang có ${cccd.length})`);
  else if (!hasValidProvinceCode(cccd)) warn("cccd", "3 số đầu không phải mã tỉnh hợp lệ (001–096) – soát lại");

  if (!v.nameAscii.trim()) err("nameAscii", "Thiếu tên không dấu");
  else if (!/^[A-Z0-9]+$/.test(v.nameAscii)) err("nameAscii", "Tên không dấu chỉ gồm chữ A–Z và số, viết liền");
  if (!v.brand.trim()) err("brand", "Thiếu nhãn hàng");
  if (!v.month.trim()) err("month", "Thiếu tháng");
  else if (!normalizeMonth(v.month)) err("month", "Tháng phải từ 1 đến 12");

  // Tax code: 10 digits, 10-3 (branch), or 12 digits (personal tax code = CCCD number since 2025). Optional.
  const tax = (v.taxCode ?? "").replace(/\s/g, "");
  if (tax && !/^(?:\d{10}(?:-\d{3})?|\d{12})$/.test(tax)) {
    warn("taxCode", "Mã số thuế thường có 10 số, 10 số-3 số, hoặc 12 số (trùng số CCCD) – soát lại");
  }

  const ctax = (v.companyTaxCode ?? "").replace(/\s/g, "");
  if (ctax && !/^\d{10}(?:-\d{3})?$/.test(ctax)) warn("companyTaxCode", "Mã số thuế công ty thường có 10 số (hoặc 10 số-3 số với chi nhánh) – soát lại");
  if (tax && ctax && tax === ctax) warn("taxCode", "Mã số thuế cộng tác viên đang trùng mã số thuế công ty – có thể lấy nhầm");

  const link = (v.channelLink ?? "").trim();
  if (link && !/^https?:\/\/[^\s]+\.[^\s]+$/i.test(link)) warn("channelLink", "Link kênh nên bắt đầu bằng https:// – soát lại");

  const birth = (v.birthDate ?? "").trim();
  if (birth && !isValidDmy(birth)) warn("birthDate", "Ngày sinh nên có dạng ngày/tháng/năm, ví dụ 18/01/2000");
  const cdate = (v.contractDate ?? "").trim();
  if (!cdate) {
    if (v.contractDate !== undefined) warn("contractDate", "Chưa có ngày hợp đồng");
  } else if (!isValidDmy(cdate)) warn("contractDate", "Ngày hợp đồng nên có dạng ngày/tháng/năm, ví dụ 12/11/2026");
  else if (normalizeMonth(v.month) && Number(cdate.split("/")[1]) !== Number(normalizeMonth(v.month))) {
    warn("month", `Tháng T${normalizeMonth(v.month)} khác tháng của ngày hợp đồng (${cdate}) – kiểm tra lại`);
  }

  const boxes: [IssueTarget, SignatureBox, string][] = [
    ["signatureKoc", v.signatures.koc, "KOC"],
    ["signatureCompany", v.signatures.company, "Công ty"],
  ];
  if (v.signatures.koc.removed && v.signatures.company.removed) {
    err("signatureKoc", "Đã xóa cả 2 ô ký – cần ít nhất 1 ô ký (bấm “Thêm lại”)");
  }
  for (const [target, box, label] of boxes) {
    if (box.removed) continue;
    const page = pages[box.page - 1];
    if (!page) err(target, `Ô ký ${label} nằm ở trang không tồn tại`);
    else if (!rectInsidePage(box, page)) err(target, `Ô ký ${label} nằm ngoài trang`);
    if (box.w < 20 || box.h < 15) err(target, `Ô ký ${label} quá nhỏ (tối thiểu rộng 20, cao 15 pt)`);
    if (!box.found) warn(target, `Ô ký ${label} chưa được app xác nhận vị trí – soát kỹ trên trang`);
    if (box.signer !== undefined && !box.signer?.trim()) warn(target, `Chưa chọn người ký cho ô ${label}`);
  }
  const kocSigner = v.signatures.koc.signer?.trim();
  if (!v.signatures.koc.removed && kocSigner && v.partnerName.trim() && toUpperVi(kocSigner) !== toUpperVi(v.partnerName)) {
    warn("signatureKoc", `Người ký ô KOC (${toUpperVi(kocSigner)}) khác tên đối tác (${toUpperVi(v.partnerName)})`);
  }
  const { koc, company } = v.signatures;
  if (!koc.removed && !company.removed && koc.page === company.page && rectsOverlap(koc, company)) {
    warn("signatureCompany", "Hai ô ký đang chồng lên nhau");
  }
  return issues;
}

/** dd/mm/yyyy that is a real calendar date. */
export function isValidDmy(s: string): boolean {
  const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return false;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d && y > 1900;
}

export const hasErrors = (issues: Issue[]) => issues.some((i) => i.level === "error");
