import { normalizeBrand, normalizeMonth, toUpperVi, type Candidate, type Person, type ExtractResult, type Field, type SignatureBox, type Source, type NameSpot, stripDiacritics, toContractNameAscii } from "@pure/shared";
import type { Line, PdfText, Segment } from "./pdftext.js";
import { buildContractData } from "./contract.js";

type Party = "A" | "B";
type Role = "koc" | "company";

interface Section {
  party: Party;
  start: number; // index into allLines
  end: number; // exclusive
  lines: Line[];
}

const PARTY_HEADING = /^\s*(?:[IVX]+\.\s*|\d+\.\s*)?(?:BÊN|Bên)\s+([AB])\b/;
/** First line of the contract body: any "Điều …" (1, I, khoản…) or a common opening phrase. */
const BODY_START = /^\s*(?:ĐIỀU|Điều)(?![\p{L}])|^\s*(?:XÉT RẰNG|Xét rằng|Sau khi|Hai bên|HAI BÊN|Các bên|CÁC BÊN)/u;
const COMPANY_HINT = /CÔNG\s*TY|C[ôo]ng\s*ty|TNHH|CỔ\s*PHẦN|Cổ\s*phần|Mã\s*số\s*thuế|MST\b|Mã\s*số\s*doanh\s*nghiệp|Giấy\s*CNĐKDN/;
const CCCD_LABEL = /CCCD|CMND|CMT|Căn\s*cước|căn\s*cước|định\s*danh|ĐDCN|Hộ\s*chiếu|hộ\s*chiếu|Passport/i;
const NOT_CCCD_LABEL = /tài\s*khoản|STK|Số\s*TK|điện\s*thoại|SĐT|ĐT\s*:|Tel|Hotline|MST|Mã\s*số\s*thuế|Mã\s*số\s*doanh\s*nghiệp|Fax/i;
/** Name label at the start of a segment (or after "–", ",", ";"); honorifics only as whole words ("Công" ≠ "Ông"). */
const NAME_LABEL =
  /(?:^|\t|[–\-,;]\s*)\s*(?:Họ\s*(?:và\s*)?tên(?:\s*KOC)?|Tên\s*KOC|Tên\s*cá\s*nhân|Người\s*đại\s*diện|Đại\s*diện(?:\s*bởi)?|Ông\s*\/\s*Bà|Ông|Bà)(?![\p{L}])\s*[:：]?\s*/iu;
/** "Cộng tác viên: NAME" / "CTV: NAME" / "Bên cộng tác viên (…): NAME" – an explicit KOC name label (colon required). */
const CTV_LABEL = /(?:^|\t|[–\-,;]\s*)\s*(?:Bên\s*)?(?:Cộng\s*tác\s*viên|CTV)\s*(?:\([^)]*\)\s*)?[:：]\s*([^\t]+)/iu;
/** A party heading that says it is the collaborator / KOC. */
const KOC_HEADING = /CỘNG\s*TÁC\s*VIÊN|Cộng\s*tác\s*viên|\bCTV\b|\bKOC\b/u;
/** Words that describe a party, never part of a person's name. */
/** Job titles printed in signature blocks – never a person's name. */
const JOB_TITLE =
  /^(?:TỔNG\s*|PHÓ\s*)?(?:GIÁM\s*ĐỐC|CHỦ\s*TỊCH|TRƯỞNG\s*PHÒNG|KẾ\s*TOÁN(?:\s*TRƯỞNG)?|THỦ\s*TRƯỞNG|ĐẠI\s*DIỆN|NGƯỜI\s*ĐẠI\s*DIỆN)(?:\s+[\p{L}]+){0,3}$/iu;
const NOT_A_NAME = /^(?:BÊN|Bên)(?![\p{L}])|CUNG\s*CẤP|DỊCH\s*VỤ|CỘNG\s*TÁC\s*VIÊN|\bCTV\b|THUÊ|SỬ\s*DỤNG|KOC|CÔNG\s*TY|TNHH|CỔ\s*PHẦN|THÔNG\s*TIN/iu;
const NAME_STOP = /\s*(?:[,;(–-]|\t|Chức\s*vụ|Sinh\s*ngày|Ngày\s*sinh|Năm\s*sinh|Giới\s*tính|Quốc\s*tịch|CCCD|CMND|Số\s*CCCD).*$/i;
const NAME_VALUE = /^[\p{L}]+(?:\s+[\p{L}]+){1,5}$/u;
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,}/gi;
const ID12 = /(?<![\d.])(\d{3})[ .]?(\d{3})[ .]?(\d{3})[ .]?(\d{3})(?![\d])/g;
const BRAND_LABELS = [
  /(?:^|\t|\.\s)\s*Nhãn\s*hàng(?:\s*\/\s*dự\s*án)?\s*(?:[:：]|\t)\s*([^\t,.;()\n]+)/i,
  /Nhãn\s*hàng(?:\s*\/\s*dự\s*án)?\s*[:：]\s*([^\t,.;()\n]+)/i,
  /(?:Thương\s*hiệu|Brand)\s*(?:[:：]|\t)\s*([^\t,.;()\n]+)/i,
];
const SIGN_ANCHOR = /(?:ĐẠI\s*DIỆN\s*)?BÊN\s*([AB])\b/i;

function sourceOf(line: Line, seg?: Segment): Source {
  const r = seg ?? line;
  return { page: line.page, bbox: { x: r.x, y: r.y, w: Math.max(r.w, 1), h: Math.max(r.h, 1) }, line: line.text.replace(/\t/g, "  ") };
}

/** Split the header into "Bên A" / "Bên B" sections (before the first article). */
function findSections(lines: Line[]): Section[] {
  const firstHead = lines.findIndex((l) => PARTY_HEADING.test(l.text));
  if (firstHead === -1) return [];
  const bodyAt = lines.findIndex((l, i) => i > firstHead && BODY_START.test(l.text));
  const limit = bodyAt === -1 ? lines.length : bodyAt;
  const heads: { party: Party; i: number }[] = [];
  for (let i = 0; i < limit; i++) {
    const m = lines[i]!.text.match(PARTY_HEADING);
    if (m && !heads.some((h) => h.party === m[1])) heads.push({ party: m[1] as Party, i });
  }
  return heads.map((h, k) => {
    const end = heads[k + 1]?.i ?? limit;
    return { party: h.party, start: h.i, end, lines: lines.slice(h.i, end) };
  });
}

/** Which party is the KOC: the one whose section does NOT look like a company. */
type Roles = { koc: Party; company: Party; sure: boolean };
const UNSURE_ROLES = "Không chắc bên nào là KOC – soát lại";

/** A company name is decisive; a tax code alone is not (KOCs have a personal tax code too). */
const STRONG_COMPANY = /CÔNG\s*TY|C[ôo]ng\s*ty|TNHH|CỔ\s*PHẦN|Cổ\s*phần|Doanh\s*nghiệp|DOANH\s*NGHIỆP/u;

function partyRoles(sections: Section[]): Roles {
  const has = (p: Party, re: RegExp) => sections.find((s) => s.party === p)?.lines.some((l) => re.test(l.text)) ?? false;
  const kocByName = (p: Party) => {
    const sec = sections.find((s) => s.party === p);
    return !!sec && (KOC_HEADING.test(sec.lines[0]?.text ?? "") || sec.lines.some((l) => CTV_LABEL.test(l.text)));
  };
  const ka = kocByName("A");
  const kb = kocByName("B");
  if (kb && !ka) return { koc: "B", company: "A", sure: true };
  if (ka && !kb) return { koc: "A", company: "B", sure: true };
  for (const re of [STRONG_COMPANY, COMPANY_HINT]) {
    const a = has("A", re);
    const b = has("B", re);
    if (a && !b) return { koc: "B", company: "A", sure: true };
    if (b && !a) return { koc: "A", company: "B", sure: true };
  }
  return { koc: "B", company: "A", sure: false };
}

function sectionOf(sections: Section[], index: number): Section | undefined {
  return sections.find((s) => index >= s.start && index < s.end);
}

function cleanName(raw: string): string | null {
  const v = raw
    .replace(NAME_STOP, "")
    .replace(/^(?:Ông|Bà|Anh|Chị|Mr\.?|Ms\.?|Mrs\.?)\s+/i, "")
    .replace(/[.:]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
  return NAME_VALUE.test(v) && !NOT_A_NAME.test(v) && !JOB_TITLE.test(v) ? toUpperVi(v) : null;
}

/** First person's name in a party section (heading "BÊN B: NAME" or a name label). */
function nameInSection(section: Section | undefined): { value: string; line: Line } | null {
  if (!section) return null;
  for (const line of section.lines) {
    const text = line.text;
    const afterHeading = text.match(/^\s*(?:[IVX]+\.\s*|\d+\.\s*)?(?:BÊN|Bên)\s+[AB]\b[^:：]*[:：]\s*(.+)$/);
    const candidates = [text.match(CTV_LABEL)?.[1], afterHeading?.[1]];
    const m = text.match(NAME_LABEL);
    if (m && m.index !== undefined) candidates.push(text.slice(m.index + m[0].length));
    for (const c of candidates) {
      if (!c || NOT_A_NAME.test(c)) continue;
      const name = cleanName(c);
      if (name) return { value: name, line };
    }
  }
  return null;
}

function findName(
  all: Line[],
  koc: Section | undefined,
  rolesSure: boolean,
  signName: { value: string; source: Source } | null,
): Field {
  for (const line of all) {
    const m = line.text.match(CTV_LABEL);
    const name = m ? cleanName(m[1]!) : null;
    if (name) return { value: name, confidence: "sure", source: sourceOf(line) };
  }
  if (koc) {
    for (const line of koc.lines) {
      // Heading itself may carry the name: "BÊN B (KOC): NGUYỄN VĂN A"
      const text = line.text;
      const afterHeading = text.match(/^\s*(?:[IVX]+\.\s*|\d+\.\s*)?(?:BÊN|Bên)\s+[AB]\b[^:：]*[:：]\s*(.+)$/);
      const candidates = [afterHeading?.[1]];
      const m = text.match(NAME_LABEL);
      if (m && m.index !== undefined) candidates.push(text.slice(m.index + m[0].length));
      for (const c of candidates) {
        if (c && NOT_A_NAME.test(c)) continue;
        const name = c ? cleanName(c) : null;
        if (!name) continue;
        const agrees = signName && signName.value === name;
        return {
          value: name,
          confidence: rolesSure || agrees ? "sure" : "check",
          note: rolesSure || agrees ? undefined : UNSURE_ROLES,
          source: sourceOf(line),
        };
      }
    }
  }
  if (signName) {
    return { value: signName.value, confidence: "check", note: "Lấy từ tên dưới chỗ ký của KOC", source: signName.source };
  }
  return { value: null, confidence: "missing", note: "Không tìm thấy tên KOC – gõ tay" };
}

function findCccd(lines: Line[], sections: Section[], roles: Roles): Field {
  const found: (Candidate & { party?: Party; labelled: boolean })[] = [];
  lines.forEach((line, i) => {
    for (const m of line.text.matchAll(ID12)) {
      const before = line.text.slice(0, m.index);
      const labelled = CCCD_LABEL.test(before.slice(-40)) || CCCD_LABEL.test(line.text);
      if (!labelled && NOT_CCCD_LABEL.test(before.slice(-30))) continue;
      if (NOT_CCCD_LABEL.test(before.slice(-30)) && !CCCD_LABEL.test(before.slice(-30))) continue;
      const value = m.slice(1, 5).join("");
      if (found.some((f) => f.value === value)) continue;
      const party = sectionOf(sections, i)?.party;
      const label =
        party === roles.koc ? `Mục BÊN ${party} (KOC)` : party === roles.company ? `Mục BÊN ${party} (công ty)` : `Trang ${line.page}`;
      found.push({ value, label, source: sourceOf(line), party, labelled });
    }
  });
  const strip = ({ value, label, source }: Candidate) => ({ value, label, source });
  const koc = found.filter((f) => f.party === roles.koc);
  if (koc.length === 1) {
    return roles.sure
      ? { value: koc[0]!.value, confidence: "sure", source: koc[0]!.source }
      : { value: koc[0]!.value, confidence: "check", note: UNSURE_ROLES, source: koc[0]!.source };
  }
  const notCompany = found.filter((f) => f.party !== roles.company && f.labelled);
  if (!koc.length && notCompany.length === 1) {
    return { value: notCompany[0]!.value, confidence: "check", note: "Không nằm trong mục của KOC – soát lại", source: notCompany[0]!.source };
  }
  if (found.length) {
    return {
      value: null,
      confidence: "check",
      note: `Tìm thấy ${found.length} số 12 chữ số – chọn số CCCD của KOC`,
      candidates: found.map(strip),
    };
  }
  return { value: null, confidence: "missing", note: "Không tìm thấy số CCCD 12 số – gõ tay" };
}

/** "ngày 12 tháng 11 năm 2026" or "12/11/2026" → "12/11/2026" (null when not a real date). */
export function parseViDate(text: string): string | null {
  const m =
    text.match(/ngày\s*(\d{1,2})\s*tháng\s*(\d{1,2})\s*năm\s*(\d{4})/i) ??
    text.match(/(?<!\d)(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4})(?!\d)/);
  if (!m) return null;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  const y = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${String(d).padStart(2, "0")}/${String(mo).padStart(2, "0")}/${y}`;
}

/** KOC's date of birth: "Ngày sinh: 18/01/2000", "Sinh ngày 18 tháng 01 năm 2000" in the KOC section. */
function findBirthDate(koc: Section | undefined, all: Line[], rolesSure: boolean): Field {
  const LABEL = /(?:Ngày\s*(?:tháng\s*năm\s*)?sinh|Sinh\s*ngày|Năm\s*sinh)\s*[:：]?\s*/iu;
  const scan = (lines: Line[]) => {
    for (const line of lines) {
      for (const seg of line.segments) {
        const m = seg.text.match(LABEL);
        if (!m || m.index === undefined) continue;
        const rest = seg.text.slice(m.index + m[0].length);
        const v = parseViDate(/^ngày/i.test(rest) ? rest : `x ${rest}`.replace(/^x\s*(\d)/, "$1")) ??
          parseViDate(`ngày ${rest.replace(/^\s*ngày\s*/i, "")}`);
        if (v) return { v, line, seg };
      }
    }
    return null;
  };
  const inKoc = scan(koc?.lines ?? []);
  if (inKoc) {
    return rolesSure
      ? { value: inKoc.v, confidence: "sure", source: sourceOf(inKoc.line, inKoc.seg) }
      : { value: inKoc.v, confidence: "check", note: UNSURE_ROLES, source: sourceOf(inKoc.line, inKoc.seg) };
  }
  if (!koc) {
    const any = scan(all);
    if (any) return { value: any.v, confidence: "check", note: "Không nằm trong mục của KOC – soát lại", source: sourceOf(any.line, any.seg) };
  }
  return { value: null, confidence: "missing", note: "Không thấy ngày sinh của KOC – hợp đồng không có thì để trống" };
}

/**
 * Contract date. Best: a sentence that says the contract is made/signed on a date
 * ("Hôm nay, ngày …", "… được lập ngày 12 tháng 11 năm 2026 …", "Hà Nội, ngày …").
 * Dates in legal references, birth dates and ID issue dates are skipped.
 */
function findContractDate(lines: Line[]): Field {
  const SKIP = /Căn\s*cứ|sinh|cấp|Bộ\s*luật|Luật|Nghị\s*định|Thông\s*tư|Quyết\s*định|Giấy\s*(?:chứng|phép)|hiệu\s*lực|thanh\s*toán|hạn/i;
  // "ngày 12 tháng 11 năm 2026" or "ngày 12/11/2026"
  const D = String.raw`ngày\s*\d{1,2}\s*(?:tháng\s*\d{1,2}\s*năm|[/.-]\s*\d{1,2}\s*[/.-])\s*\d{4}`;
  // "Hôm nay, ngày …", "… được lập ngày …", "… ký kết ngày …"
  const SIGNED = new RegExp(String.raw`(?:Hôm\s*nay|lập|ký\s*kết|được\s*ký|giao\s*kết)[^.;]*?${D}`, "iu");
  // a line that is only the date, maybe after a place: "Hà Nội, ngày 12 tháng 11 năm 2026", "Ngày 05/11/2026"
  const PLACE = new RegExp(String.raw`^\s*(?:[\p{L}\s.]{2,40},\s*)?${D}\s*[.,]?\s*$`, "iu");
  const ANY = new RegExp(D, "iu");
  for (const re of [SIGNED, PLACE]) {
    for (const line of lines) {
      const t = line.text.replace(/\t/g, " ");
      if (!re.test(t)) continue;
      const v = parseViDate(t.slice(t.search(/ngày\s*\d/i)));
      if (v) return { value: v, confidence: "sure", source: sourceOf(line) };
    }
  }
  for (const line of lines) {
    const t = line.text.replace(/\t/g, " ");
    if (SKIP.test(t) || !ANY.test(t)) continue;
    const v = parseViDate(t.slice(t.search(/ngày\s*\d/i)));
    if (v) return { value: v, confidence: "check", note: "Ngày đầu tiên ghi trong hợp đồng – soát lại", source: sourceOf(line) };
  }
  return { value: null, confidence: "missing", note: "Không tìm thấy ngày hợp đồng – gõ tay (ngày/tháng/năm)" };
}

const TAX_LABEL = /(?:Mã\s*số\s*thuế(?:\s*cá\s*nhân)?|MST(?:\s*cá\s*nhân)?)\s*[:：]?\s*(\d[\d\s.-]{8,16}\d)/iu;
/** Words that mean the tax code on this line belongs to a company, not a person. */
const COMPANY_WORDS = /Công\s*ty|doanh\s*nghiệp|TNHH|Cổ\s*phần|chi\s*nhánh|pháp\s*nhân/iu;

/** Tax codes labelled in a section, in order: { value (digits, "-" kept), line, segment }. */
function taxCodesIn(sec: Section | undefined) {
  const out: { value: string; line: Line; seg: Segment }[] = [];
  for (const line of sec?.lines ?? []) {
    for (const seg of line.segments) {
      const m = seg.text.match(TAX_LABEL);
      if (m) out.push({ value: m[1]!.replace(/[\s.]/g, ""), line, seg });
    }
  }
  return out;
}

/** Company tax code: 10 digits, or 10-3 for a branch, from the company's own section only. */
function findCompanyTaxCode(company: Section | undefined, rolesSure: boolean): Field {
  const hit = taxCodesIn(company).find((t) => /^\d{10}(?:-\d{3})?$/.test(t.value));
  if (!hit) return { value: null, confidence: "missing", note: "Không thấy mã số thuế của công ty trong mục bên công ty" };
  return rolesSure
    ? { value: hit.value, confidence: "sure", source: sourceOf(hit.line, hit.seg) }
    : { value: hit.value, confidence: "check", note: UNSURE_ROLES, source: sourceOf(hit.line, hit.seg) };
}

/**
 * Collaborator's personal tax code, from the KOC section only. Never the company's: a code on a line that names a
 * company, a branch code (10-3), or the same number as the company's tax code is skipped.
 */
function findTaxCode(koc: Section | undefined, rolesSure: boolean, companyTax: string | null): Field {
  for (const t of taxCodesIn(koc)) {
    if (COMPANY_WORDS.test(t.seg.text) || COMPANY_WORDS.test(t.line.text)) continue;
    if (!/^(?:\d{10}|\d{12})$/.test(t.value)) continue;
    if (companyTax && t.value === companyTax) continue;
    return rolesSure
      ? { value: t.value, confidence: "sure", source: sourceOf(t.line, t.seg) }
      : { value: t.value, confidence: "check", note: UNSURE_ROLES, source: sourceOf(t.line, t.seg) };
  }
  return { value: null, confidence: "missing", note: "Không thấy mã số thuế của cộng tác viên – hợp đồng không có thì để trống" };
}

function findEmail(lines: Line[], sections: Section[], roles: Roles): Field {
  const found: { value: string; line: Line; party?: Party }[] = [];
  lines.forEach((line, i) => {
    for (const m of line.text.matchAll(EMAIL)) {
      const value = m[0].toLowerCase();
      if (!found.some((f) => f.value === value)) found.push({ value, line, party: sectionOf(sections, i)?.party });
    }
  });
  const koc = found.filter((f) => f.party === roles.koc);
  if (koc.length === 1) {
    return roles.sure
      ? { value: koc[0]!.value, confidence: "sure", source: sourceOf(koc[0]!.line) }
      : { value: koc[0]!.value, confidence: "check", note: UNSURE_ROLES, source: sourceOf(koc[0]!.line) };
  }
  const pool = koc.length ? koc : found.filter((f) => f.party !== roles.company);
  if (pool.length) {
    return {
      value: pool[0]!.value,
      confidence: "check",
      note: pool.length > 1 ? `Có ${pool.length} email – kiểm tra đúng email của KOC` : "Email không nằm trong mục của KOC – soát lại",
      source: sourceOf(pool[0]!.line),
    };
  }
  return { value: null, confidence: "missing", note: "Không tìm thấy email – gõ tay" };
}

/** "PURE - HDDV - HONGANH - AXE T11.pdf" → { brand: "AXE", month: "11" } */
export function parseFileName(fileName: string): { brand?: string; month?: string; nameAscii?: string } {
  const base = fileName.replace(/\.pdf$/i, "").replace(/\s*\(\d+\)$/, "");
  const parts = base.split(/\s+-\s+/);
  const last = parts.at(-1) ?? "";
  const m = last.match(/^(.*?)\s*T(\d{1,2})$/i);
  const out: { brand?: string; month?: string; nameAscii?: string } = {};
  if (m) {
    if (parts.length >= 3 && m[1]) out.brand = normalizeBrand(m[1]);
    const month = normalizeMonth(m[2]!);
    if (month) out.month = month;
    // "PURE - HDDV - HONGANH - AXE T11": the part before "<brand> T<month>" is the name without accents
    if (parts.length >= 3) {
      const name = stripDiacritics(parts.at(-2)!).toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (name && !/^(?:PURE|HDDV|HD|HOPDONG)$/.test(name)) out.nameAscii = name;
    }
  }
  return out;
}

/** Name without accents for the document name: from the uploaded file name ("PURE - HDDV - HONGANH - AXE T11.pdf"). */
function findNameAscii(fileName: string, partnerName: string | null): Field {
  const fromFile = parseFileName(fileName).nameAscii;
  if (!fromFile) return { value: null, confidence: "missing" }; // the app builds it from the partner name
  const derived = partnerName ? toContractNameAscii(partnerName) : "";
  return derived === fromFile
    ? { value: fromFile, confidence: "sure", note: "Lấy từ tên file PDF" }
    : { value: fromFile, confidence: "check", note: `Lấy từ tên file PDF${derived ? ` (theo tên đối tác sẽ là ${derived})` : ""} – soát lại` };
}

/** Social / video platforms a KOC channel can be on. */
const CHANNEL_HOST = /(?:^|\.)(?:tiktok\.com|youtube\.com|youtu\.be|facebook\.com|fb\.com|instagram\.com|threads\.net|x\.com|twitter\.com|shopee\.vn|lazada\.vn)$/i;
const URL_IN_TEXT = /\b(?:https?:\/\/|www\.)[^\s,;()"“”<>]+|\b(?:tiktok\.com|youtube\.com|facebook\.com|instagram\.com)\/[^\s,;()"“”<>]+/gi;

function normalizeUrl(raw: string): string | null {
  const u = raw.replace(/[.。]+$/, "");
  try {
    const url = new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`);
    return /^https?:$/.test(url.protocol) ? url.toString().replace(/\/$/, "") : null;
  } catch {
    return null;
  }
}
const isChannelUrl = (u: string) => {
  try {
    return CHANNEL_HOST.test(new URL(u).hostname);
  } catch {
    return false;
  }
};

/**
 * Channel link: a URL written in the contract ("Link kênh: https://www.tiktok.com/@…") or a hyperlink attached to
 * the PDF. A labelled link or a social-platform link wins; other links are a fallback to check.
 */
function findChannelLink(text: PdfText): Field & { all: string[] } {
  type Hit = { url: string; labelled: boolean; source: Source };
  const hits: Hit[] = [];
  for (const line of text.pages.flatMap((p) => p.lines)) {
    for (const seg of line.segments) {
      for (const m of seg.text.matchAll(URL_IN_TEXT)) {
        const url = normalizeUrl(m[0]);
        if (!url) continue;
        const before = seg.text.slice(0, m.index ?? 0);
        hits.push({ url, labelled: /(?:Link|Đường\s*dẫn|URL|Kênh)[^:：]{0,20}[:：]?\s*$/iu.test(before), source: sourceOf(line, seg) });
      }
    }
  }
  for (const l of text.links ?? []) {
    const url = normalizeUrl(l.url);
    if (url) hits.push({ url, labelled: false, source: { page: l.page, bbox: { x: l.x, y: l.y, w: l.w, h: l.h }, line: `Link gắn trong PDF: ${url}` } });
  }
  const all = [...new Set(hits.map((h) => h.url))];
  const best = hits.find((h) => isChannelUrl(h.url) && h.labelled) ?? hits.find((h) => isChannelUrl(h.url)) ?? hits.find((h) => h.labelled);
  if (best) return { value: best.url, confidence: "sure", source: best.source, all };
  if (hits[0]) return { value: hits[0].url, confidence: "check", note: "Link này không phải link kênh mạng xã hội quen thuộc – soát lại", source: hits[0].source, all };
  return { value: null, confidence: "missing", note: "Không thấy link kênh trong hợp đồng", all };
}

/** Channel name: "Tên kênh: …"; otherwise the @handle in the channel link (to check). */
function findChannelName(lines: Line[], link: Field): Field {
  for (const line of lines) {
    for (const seg of line.segments) {
      const m = seg.text.match(/Tên\s*(?:kênh|tài\s*khoản|channel)\s*[:：]\s*(.+)$/iu);
      const v = m?.[1]?.trim().replace(/[;,.]+$/, "");
      if (v && !/^https?:/i.test(v)) return { value: v, confidence: "sure", source: sourceOf(line, seg) };
    }
  }
  const handle = link.value?.match(/\/(@[\w.\-]+)/)?.[1];
  if (handle) return { value: handle, confidence: "check", note: "Lấy từ link kênh – soát lại tên kênh", source: link.source };
  return { value: null, confidence: "missing", note: "Không thấy tên kênh trong hợp đồng" };
}

/** Brand written in the contract: a "Nhãn hàng: …" label first, then "… cho nhãn hàng DOVE …" in a sentence. */
function brandInPdf(lines: Line[]): { value: string; source: Source } | null {
  for (const re of BRAND_LABELS) {
    for (const line of lines) {
      const m = line.text.match(re);
      const raw = m ? m[1]!.trim().replace(/\s+T\d{1,2}$/i, "") : "";
      const v = normalizeBrand(raw.split(/\s+/).slice(0, 3).join(" "));
      if (v) return { value: v, source: sourceOf(line) };
    }
  }
  for (const line of lines) {
    const m = line.text.match(/nhãn\s*hàng\s+([A-ZĐ0-9][A-ZĐ0-9&'+.\-]*(?:\s+[A-ZĐ0-9][A-ZĐ0-9&'+.\-]*){0,2})(?![\p{Ll}])/u);
    const v = m ? normalizeBrand(m[1]!.replace(/[.\-]+$/, "").replace(/\s+T\d{1,2}$/, "")) : "";
    if (v && !/^(?:CỦA|CHO|VÀ)$/.test(v)) return { value: v, source: sourceOf(line) };
  }
  return null;
}

/** Brand: the uploaded file name first ("PURE - HDDV - HONGANH - AXE T11.pdf"); only without one, the contract text. */
function findBrand(lines: Line[], fileName: string): Field {
  const fromName = parseFileName(fileName).brand;
  const inPdf = brandInPdf(lines);
  if (fromName) {
    if (!inPdf || inPdf.value === fromName) return { value: fromName, confidence: "sure", note: "Lấy từ tên file PDF", source: inPdf?.source };
    return {
      value: fromName,
      confidence: "check",
      note: `Lấy từ tên file PDF; trong hợp đồng ghi ${inPdf.value} – soát lại`,
      source: inPdf.source,
    };
  }
  if (inPdf) return { value: inPdf.value, confidence: "sure", source: inPdf.source };
  return { value: null, confidence: "missing", note: "Không tìm thấy nhãn hàng (tên file và hợp đồng đều không có) – gõ tay" };
}

function findMonth(lines: Line[], fileName: string, contractDate: Field): Field {
  for (const line of lines) {
    const m =
      line.text.match(/Tháng\s*(?:thực\s*hiện|triển\s*khai|chiến\s*dịch)\s*[:：]?\s*(\d{1,2})\b/i) ??
      line.text.match(/(?:Thời\s*gian\s*(?:thực\s*hiện|triển\s*khai)|Chiến\s*dịch)[^\t]*?\bt(?:háng)?\s*(\d{1,2})(?:\s*[/-]\s*\d{4}|\s*năm|\b)/i);
    const v = m ? normalizeMonth(m[1]!) : null;
    if (v) return { value: v, confidence: "sure", source: sourceOf(line) };
  }
  // "Nhãn hàng/dự án: AXE T11" – the month is part of the brand label.
  for (const line of lines) {
    const m = line.text.match(/Nhãn\s*hàng(?:\s*\/\s*dự\s*án)?\s*[:：]\s*[^\t]*?\sT(\d{1,2})(?![\d\p{L}])/iu);
    const v = m ? normalizeMonth(m[1]!) : null;
    if (v) return { value: v, confidence: "sure", source: sourceOf(line) };
  }
  const fromName = parseFileName(fileName).month;
  if (fromName) return { value: fromName, confidence: "check", note: "Lấy từ tên file PDF – soát lại" };
  if (contractDate.value) {
    const v = normalizeMonth(contractDate.value.split("/")[1]!);
    if (v) return { value: v, confidence: "check", note: "Lấy từ ngày hợp đồng – soát lại", source: contractDate.source };
  }
  return { value: null, confidence: "missing", note: "Không tìm thấy tháng – gõ tay" };
}

interface Anchor {
  party: Party;
  /** found by a role title ("CỘNG TÁC VIÊN", "CÔNG TY …") rather than "ĐẠI DIỆN BÊN A/B" */
  byRole?: boolean;
  line: Line;
  seg: Segment;
}

const STRONG_ANCHOR = /^ĐẠI\s*DIỆN\s*BÊN\s*([AB])(?![\p{L}])/u;
const WEAK_ANCHOR = /^BÊN\s*([AB])\s*(?:\([^)]*\))?$/u;
/** Signature block titled by role instead of party letter (only after the contract body). */
const KOC_ANCHOR = /^(?:ĐẠI\s*DIỆN\s*)?(?:BÊN\s*)?(?:CỘNG\s*TÁC\s*VIÊN|CTV|KOC)(?:\s*\([^)]*\))?$/iu;
const COMPANY_ANCHOR = /^(?:ĐẠI\s*DIỆN\s*)?(?:BÊN\s*)?(?:QUÝ\s*)?CÔNG\s*TY(?![\p{L}])[^:：;.,]*$/iu;

/**
 * Signature anchors on the LAST page that has any. "ĐẠI DIỆN BÊN A/B" is always accepted; a bare "BÊN A" only
 * after the body of the contract has started (so the party headings at the top are never taken as anchors).
 */
function findAnchors(text: PdfText, afterBody: (line: Line) => boolean, roles: Roles): Anchor[] {
  for (let p = text.pages.length - 1; p >= 0; p--) {
    const ph = text.pages[p]!.height;
    // Letterhead / footer lines repeat the company name on every page: never a signature title.
    const inMargin = (seg: Segment) => seg.y < ph * 0.08 || seg.y > ph * 0.92;
    const anchors: Anchor[] = [];
    for (const line of text.pages[p]!.lines) {
      if (BODY_START.test(line.text)) continue;
      for (const seg of line.segments) {
        const t = seg.text.trim();
        if (t.length > 90) continue;
        const upper = t === t.toUpperCase();
        const m = upper && t.length <= 40 ? (t.match(STRONG_ANCHOR) ?? (afterBody(line) ? t.match(WEAK_ANCHOR) : null)) : null;
        if (m) {
          anchors.push({ party: m[1] as Party, line, seg, byRole: false });
          continue;
        }
        if (!afterBody(line) || inMargin(seg)) continue;
        // A role title ("CỘNG TÁC VIÊN", "Công ty TNHH PURE Imagination") counts only when it heads a signature
        // block: blank signing space below it, then a person's name.
        const party = t.length <= 40 && KOC_ANCHOR.test(t) ? roles.koc : COMPANY_ANCHOR.test(t) ? roles.company : null;
        if (!party) continue;
        const a: Anchor = { party, line, seg, byRole: true };
        const under = boxUnder(a, text);
        if (under.name && under.gap >= 24) anchors.push(a);
      }
    }
    // "ĐẠI DIỆN BÊN A/B" wins over a role title ("CỘNG TÁC VIÊN", "CÔNG TY …") for the same party.
    const last = new Map<Party, Anchor>();
    for (const a of anchors) {
      const prev = last.get(a.party);
      if (!prev || prev.byRole || !a.byRole) last.set(a.party, a);
    }
    if (last.size) return [...last.values()];
  }
  return [];
}

function boxUnder(
  a: Anchor,
  text: PdfText,
): { box: SignatureBox; name: { value: string; source: Source } | null; title: string | null; gap: number } {
  const page = text.pages[a.line.page - 1]!;
  const center = a.seg.x + a.seg.w / 2;
  const w = Math.min(page.width * 0.32, 200);
  const defaultH = page.height * 0.09;
  const reach = page.height * 0.4; // look this far below the anchor
  const inColumn = (s: Segment) => Math.abs(s.x + s.w / 2 - center) < w / 2 + 20;
  const below: { line: Line; seg: Segment }[] = [];
  for (const line of page.lines) {
    if (line.y <= a.seg.y + 1 || line.y > a.seg.y + reach) continue;
    const seg = line.segments.find(inColumn);
    if (seg) below.push({ line, seg });
  }
  below.sort((p, q) => p.seg.y - q.seg.y);
  // The signing space is the largest vertical gap between consecutive text pieces in this column.
  let prevBottom = a.seg.y + a.seg.h;
  let best = { top: prevBottom, gap: -1, next: null as { line: Line; seg: Segment } | null };
  for (const item of below) {
    const gap = item.seg.y - prevBottom;
    if (gap > best.gap) best = { top: prevBottom, gap, next: item };
    prevBottom = Math.max(prevBottom, item.seg.y + item.seg.h);
  }
  const tail = Math.min(page.height, a.seg.y + reach) - prevBottom;
  if (tail > best.gap && (best.gap < defaultH || !best.next)) best = { top: prevBottom, gap: tail, next: null };
  const h = best.next ? Math.max(40, Math.min(defaultH, best.gap - 8)) : defaultH;
  const top = best.next ? best.top + Math.max(4, (best.gap - h) / 2) : best.top + 4;
  const x = Math.max(0, Math.min(page.width - w, center - w / 2));
  const y = Math.max(0, Math.min(page.height - h, top));
  // Under the signing space: the name, with the job title just above or just below it
  // ("NGUYỄN MINH VŨ" / "Giám đốc"  or  "Giám đốc" / "NGUYỄN MINH VŨ").
  const after = best.next ? below.slice(below.indexOf(best.next)) : [];
  const isTitle = (t: string) => JOB_TITLE.test(t.trim().replace(/[.:]+$/, ""));
  let nameItem = after[0] ?? null;
  let title: string | null = null;
  if (nameItem && isTitle(nameItem.seg.text) && after[1]) {
    title = nameItem.seg.text.trim();
    nameItem = after[1];
  } else if (after[1] && isTitle(after[1].seg.text) && after[1].seg.y - (after[0]!.seg.y + after[0]!.seg.h) < 30) {
    title = after[1].seg.text.trim();
  }
  // e.g. "GIÁM ĐỐC" between the anchor and the blank signing space
  title ??=
    below
      .filter((b) => b.seg.y < best.top + 1)
      .map((b) => b.seg.text.trim())
      .find((t) => !/^\(/.test(t) && !/\)$/.test(t) && t === t.toUpperCase() && /\p{L}/u.test(t) && isTitle(t)) ?? null;
  const name = nameItem ? cleanName(nameItem.seg.text) : null;
  return {
    box: { page: a.line.page, x, y, w, h, anchor: a.seg.text.trim(), found: true },
    name: name && nameItem ? { value: name, source: sourceOf(nameItem.line, nameItem.seg) } : null,
    title,
    /** height of the blank signing space found (0 when there is no text below it) */
    gap: best.next ? best.gap : 0,
  };
}

/** A page that is only an image, or a short caption over a photo of an ID card ("Ảnh CCCD", "Căn cước công dân"). */
function isAttachmentPage(page: PdfText["pages"][number]): boolean {
  if (page.lines.length === 0) return true;
  return page.lines.length <= 6 && page.lines.some((l) => /căn\s*cước|CCCD|CMND|chứng\s*minh|hộ\s*chiếu|giấy\s*tờ/iu.test(l.text));
}

function fallbackBox(text: PdfText, side: "left" | "right"): SignatureBox {
  // Last page with text: trailing pages that are only images (e.g. a photo of the ID card) are skipped.
  let pageNo = text.pages.length;
  while (pageNo > 1 && isAttachmentPage(text.pages[pageNo - 1]!)) pageNo--;
  if (text.pages.every((pg) => pg.lines.length === 0)) pageNo = text.pages.length; // fully scanned: nothing to go by
  const p = text.pages[pageNo - 1]!;
  return {
    page: pageNo,
    x: side === "left" ? p.width * 0.1 : p.width * 0.58,
    y: p.height * 0.62,
    w: p.width * 0.32,
    h: p.height * 0.09,
    anchor: null,
    found: false,
  };
}

export function extractFields(
  fileName: string,
  text: PdfText,
): Pick<ExtractResult, "fields" | "signatures" | "people" | "kocParty" | "contract" | "nameSpots"> & { notice?: string } {
  const lines = text.pages.flatMap((p) => p.lines);
  const sections = findSections(lines);
  const roles = partyRoles(sections);
  const kocSection = sections.find((s) => s.party === roles.koc);

  const firstHead = lines.findIndex((l) => PARTY_HEADING.test(l.text));
  const bodyIdx = lines.findIndex((l, i) => i > firstHead && BODY_START.test(l.text));
  const bodyLine = bodyIdx === -1 ? undefined : lines[bodyIdx];
  const afterBody = (l: Line) =>
    !!bodyLine && (l.page > bodyLine.page || (l.page === bodyLine.page && l.y > bodyLine.y));
  const anchors = findAnchors(text, afterBody, roles);
  const kocAnchor = anchors.find((a) => a.party === roles.koc);
  const companyAnchor = anchors.find((a) => a.party === roles.company);
  const kocSig = kocAnchor ? boxUnder(kocAnchor, text) : null;
  const companySig = companyAnchor ? boxUnder(companyAnchor, text) : null;

  // Found boxes follow the document. Otherwise: collaborator on the LEFT, company on the RIGHT (PURE's usual
  // layout); when only one side was found, the other box goes on the same row, opposite side (to be checked).
  const mirror = (b: SignatureBox, side: "left" | "right"): SignatureBox => {
    const pw = text.pages[b.page - 1]!.width;
    const center = side === "left" ? pw * 0.25 : pw * 0.75;
    return { ...b, x: Math.max(0, Math.min(pw - b.w, center - b.w / 2)), anchor: null, found: false };
  };
  const signatures = {
    koc: kocSig?.box ?? (companySig ? mirror(companySig.box, "left") : fallbackBox(text, "left")),
    company: companySig?.box ?? (kocSig ? mirror(kocSig.box, "right") : fallbackBox(text, "right")),
  };

  const partnerName = findName(lines, kocSection, roles.sure, kocSig?.name ?? null);
  const headerEnd = bodyIdx === -1 ? lines.length : bodyIdx;
  // Prefer a date near the top (header); fall back to the whole document.
  const headerDate = findContractDate(lines.slice(0, headerEnd));
  const contractDate = headerDate.value ? headerDate : findContractDate(lines);
  const birthDate = findBirthDate(kocSection, lines, roles.sure);
  const companyTaxCode = findCompanyTaxCode(sections.find((x) => x.party === roles.company), roles.sure);
  const taxCode = findTaxCode(kocSection, roles.sure, companyTaxCode.value);
  const { all: allLinks, ...channelLink } = findChannelLink(text);

  // Everyone we can name: party sections first, then names printed under the signature anchors.
  const people: Person[] = [];
  const sectionEmail = (party: Party | null) => {
    const sec = sections.find((x) => x.party === party);
    for (const l of sec?.lines ?? []) {
      const m = l.text.match(EMAIL);
      if (m) return m[0].toLowerCase();
    }
    return null;
  };
  const organization = (party: Party | null) => {
    const sec = sections.find((x) => x.party === party);
    for (const l of sec?.lines ?? []) {
      const m = l.text.match(/((?:CÔNG\s*TY|Công\s*ty)[^\t–,;:(]*?)(?=\s*(?:[–,;\t(]|-\s|Mã\s*số|MST|$))/u);
      if (m) return toUpperVi(m[1]!.trim());
    }
    return null;
  };
  const addPerson = (name: string | null | undefined, party: Party | null, source?: Source) => {
    if (!name || people.some((p) => p.name === name)) return;
    const role: Person["role"] = party === roles.koc ? "koc" : party === roles.company ? "company" : null;
    const label = party ? `Bên ${party} – ${role === "koc" ? "KOC" : "đại diện công ty"}` : "Tên trong hợp đồng";
    const email = role === "koc" ? (findEmail(lines, sections, roles).value ?? null) : sectionEmail(party);
    const title = role === "company" ? (companySig?.title ?? null) : null;
    people.push({ name, party, role, label, source, email, title, organization: role === "company" ? organization(party) : null });
  };
  addPerson(partnerName.value, roles.koc, partnerName.source);
  for (const sec of sections) {
    const n = nameInSection(sec);
    addPerson(n?.value, sec.party, n ? sourceOf(n.line) : undefined);
  }
  if (kocSig?.name) addPerson(kocSig.name.value, roles.koc, kocSig.name.source);
  if (companySig?.name) addPerson(companySig.name.value, roles.company, companySig.name.source);
  const companyRep = people.find((p) => p.role === "company");
  signatures.koc.signer = partnerName.value ?? null;
  // Both default to a digital signature (stamp/signature + info); switchable per box in the app.
  signatures.koc.kind = "digital";
  signatures.company.kind = "digital";
  signatures.company.signer = companyRep?.name ?? companySig?.name?.value ?? null;

  const contract = buildContractData({
    text,
    lines,
    kocLines: kocSection?.lines ?? [],
    companyLines: sections.find((x) => x.party === roles.company)?.lines ?? [],
    headerLines: lines.slice(0, bodyIdx === -1 ? lines.length : bodyIdx),
    partnerName: partnerName.value,
    contractDate: contractDate.value,
    birthDate: birthDate.value,
    taxCode: taxCode.value,
    companyTaxCode: companyTaxCode.value,
    channelLink: channelLink.value,
    links: allLinks,
    email: findEmail(lines, sections, roles).value,
    cccd: findCccd(lines, sections, roles).value,
    companyName: people.find((p) => p.role === "company")?.organization ?? organization(roles.company),
    kocSigner: kocSig?.name?.value ?? null,
    companySigner: signatures.company.signer ?? null,
    companySignerTitle: companySig?.title ?? null,
  });

  // Every place a known person's name is printed on its own (e.g. under a signing space).
  const known = new Set(people.map((p) => p.name));
  const nameSpots: NameSpot[] = [];
  for (const line of lines) {
    for (const seg of line.segments) {
      const n = cleanName(seg.text);
      if (n && known.has(n)) nameSpots.push({ name: n, page: line.page, x: seg.x, y: seg.y, w: seg.w, h: seg.h });
    }
  }

  return {
    kocParty: roles.koc,
    people,
    nameSpots,
    contract,
    fields: {
      partnerName,
      email: findEmail(lines, sections, roles),
      cccd: findCccd(lines, sections, roles),
      brand: findBrand(lines, fileName),
      month: findMonth(lines, fileName, contractDate),
      birthDate,
      contractDate,
      taxCode,
      companyTaxCode,
      nameAscii: findNameAscii(fileName, partnerName.value),
      channelLink,
      channelName: findChannelName(lines, channelLink),
    },
    signatures,
    notice: roles.sure ? undefined : "Không xác định chắc bên nào là KOC (Bên A hay Bên B) – app tạm coi Bên B là KOC. Soát kỹ.",
  };
}
