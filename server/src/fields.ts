import { normalizeBrand, normalizeMonth, toUpperVi, type Candidate, type ExtractResult, type Field, type SignatureBox, type Source } from "@pure/shared";
import type { Line, PdfText, Segment } from "./pdftext.js";

type Party = "A" | "B";
type Role = "koc" | "company";

interface Section {
  party: Party;
  start: number; // index into allLines
  end: number; // exclusive
  lines: Line[];
}

const PARTY_HEADING = /^\s*(?:[IVX]+\.\s*|\d+\.\s*)?(?:BÊN|Bên)\s+([AB])\b/;
const BODY_START = /^\s*(?:ĐIỀU|Điều)\s*\d|^\s*(?:XÉT RẰNG|Xét rằng|Sau khi|Hai bên|HAI BÊN|Các bên|CÁC BÊN)/;
const COMPANY_HINT = /CÔNG\s*TY|C[ôo]ng\s*ty|TNHH|CỔ\s*PHẦN|Cổ\s*phần|Mã\s*số\s*thuế|MST\b|Mã\s*số\s*doanh\s*nghiệp|Giấy\s*CNĐKDN/;
const CCCD_LABEL = /CCCD|CMND|CMT|Căn\s*cước|căn\s*cước|định\s*danh|ĐDCN|Hộ\s*chiếu|hộ\s*chiếu|Passport/i;
const NOT_CCCD_LABEL = /tài\s*khoản|STK|Số\s*TK|điện\s*thoại|SĐT|ĐT\s*:|Tel|Hotline|MST|Mã\s*số\s*thuế|Mã\s*số\s*doanh\s*nghiệp|Fax/i;
const NAME_LABEL =
  /(?:Họ\s*(?:và\s*)?tên(?:\s*KOC)?|Ông\s*\/\s*Bà|Ông\/Bà|Tên\s*KOC|Tên\s*cá\s*nhân|Người\s*đại\s*diện|Đại\s*diện(?:\s*bởi)?|Ông|Bà)\s*[:：]?\s*/i;
const NAME_STOP = /\s*(?:[,;(–-]|\t|Chức\s*vụ|Sinh\s*ngày|Ngày\s*sinh|Năm\s*sinh|Giới\s*tính|Quốc\s*tịch|CCCD|CMND|Số\s*CCCD).*$/i;
const NAME_VALUE = /^[\p{L}]+(?:\s+[\p{L}]+){1,5}$/u;
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,}/gi;
const ID12 = /(?<![\d.])(\d{3})[ .]?(\d{3})[ .]?(\d{3})[ .]?(\d{3})(?![\d])/g;
const BRAND_LABEL = /(?:Nhãn\s*hàng|Thương\s*hiệu|Brand)\s*[:：]?\s*\t?\s*([^\t,.;()\n]+)/i;
const SIGN_ANCHOR = /(?:ĐẠI\s*DIỆN\s*)?BÊN\s*([AB])\b/i;

function sourceOf(line: Line, seg?: Segment): Source {
  const r = seg ?? line;
  return { page: line.page, bbox: { x: r.x, y: r.y, w: Math.max(r.w, 1), h: Math.max(r.h, 1) }, line: line.text.replace(/\t/g, "  ") };
}

/** Split the header into "Bên A" / "Bên B" sections (before the first article). */
function findSections(lines: Line[]): Section[] {
  const bodyAt = lines.findIndex((l) => BODY_START.test(l.text));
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
function partyRoles(sections: Section[]): { koc: Party; company: Party; sure: boolean } {
  const isCompany = (p: Party) => sections.find((s) => s.party === p)?.lines.some((l) => COMPANY_HINT.test(l.text)) ?? false;
  const a = isCompany("A");
  const b = isCompany("B");
  if (a && !b) return { koc: "B", company: "A", sure: true };
  if (b && !a) return { koc: "A", company: "B", sure: true };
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
  return NAME_VALUE.test(v) ? toUpperVi(v) : null;
}

function findName(koc: Section | undefined, rolesSure: boolean, signName: { value: string; source: Source } | null): Field {
  if (koc) {
    for (const line of koc.lines) {
      // Heading itself may carry the name: "BÊN B (KOC): NGUYỄN VĂN A"
      const text = line.text;
      const afterHeading = text.match(/^\s*(?:[IVX]+\.\s*|\d+\.\s*)?(?:BÊN|Bên)\s+[AB]\b[^:：]*[:：]\s*(.+)$/);
      const candidates = [afterHeading?.[1]];
      const m = text.match(NAME_LABEL);
      if (m && m.index !== undefined) candidates.push(text.slice(m.index + m[0].length));
      for (const c of candidates) {
        const name = c ? cleanName(c) : null;
        if (!name) continue;
        const agrees = signName && signName.value === name;
        return {
          value: name,
          confidence: rolesSure || agrees ? "sure" : "check",
          note: rolesSure || agrees ? undefined : "Không chắc bên nào là KOC – soát lại tên",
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

function findCccd(lines: Line[], sections: Section[], roles: { koc: Party; company: Party }): Field {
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
  if (koc.length === 1) return { value: koc[0]!.value, confidence: "sure", source: koc[0]!.source };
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

function findEmail(lines: Line[], sections: Section[], roles: { koc: Party; company: Party }): Field {
  const found: { value: string; line: Line; party?: Party }[] = [];
  lines.forEach((line, i) => {
    for (const m of line.text.matchAll(EMAIL)) {
      const value = m[0].toLowerCase();
      if (!found.some((f) => f.value === value)) found.push({ value, line, party: sectionOf(sections, i)?.party });
    }
  });
  const koc = found.filter((f) => f.party === roles.koc);
  if (koc.length === 1) return { value: koc[0]!.value, confidence: "sure", source: sourceOf(koc[0]!.line) };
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
export function parseFileName(fileName: string): { brand?: string; month?: string } {
  const base = fileName.replace(/\.pdf$/i, "").replace(/\s*\(\d+\)$/, "");
  const parts = base.split(/\s+-\s+/);
  const last = parts.at(-1) ?? "";
  const m = last.match(/^(.*?)\s*T(\d{1,2})$/i);
  const out: { brand?: string; month?: string } = {};
  if (m) {
    if (parts.length >= 3 && m[1]) out.brand = normalizeBrand(m[1]);
    const month = normalizeMonth(m[2]!);
    if (month) out.month = month;
  }
  return out;
}

function findBrand(lines: Line[], fileName: string): Field {
  for (const line of lines) {
    const m = line.text.match(BRAND_LABEL);
    if (m) {
      const v = normalizeBrand(m[1]!.split(/\s+/).slice(0, 3).join(" "));
      if (v) return { value: v, confidence: "sure", source: sourceOf(line) };
    }
  }
  const fromName = parseFileName(fileName).brand;
  if (fromName) return { value: fromName, confidence: "check", note: "Lấy từ tên file PDF – soát lại" };
  return { value: null, confidence: "missing", note: "Không tìm thấy nhãn hàng – gõ tay" };
}

function findMonth(lines: Line[], fileName: string): Field {
  for (const line of lines) {
    const m =
      line.text.match(/Tháng\s*(?:thực\s*hiện|triển\s*khai|chiến\s*dịch)\s*[:：]?\s*(\d{1,2})\b/i) ??
      line.text.match(/(?:Thời\s*gian\s*(?:thực\s*hiện|triển\s*khai)|Chiến\s*dịch)[^\t]*?\bt(?:háng)?\s*(\d{1,2})(?:\s*[/-]\s*\d{4}|\s*năm|\b)/i);
    const v = m ? normalizeMonth(m[1]!) : null;
    if (v) return { value: v, confidence: "sure", source: sourceOf(line) };
  }
  const fromName = parseFileName(fileName).month;
  if (fromName) return { value: fromName, confidence: "check", note: "Lấy từ tên file PDF – soát lại" };
  for (const line of lines) {
    const m = line.text.match(/ngày\s*\d{1,2}\s*tháng\s*(\d{1,2})\s*năm\s*\d{4}/i) ?? line.text.match(/\b\d{1,2}\/(\d{1,2})\/\d{4}\b/);
    const v = m ? normalizeMonth(m[1]!) : null;
    if (v) return { value: v, confidence: "check", note: "Đoán từ ngày ghi trong hợp đồng – soát lại", source: sourceOf(line) };
  }
  return { value: null, confidence: "missing", note: "Không tìm thấy tháng – gõ tay" };
}

interface Anchor {
  party: Party;
  line: Line;
  seg: Segment;
}

/** Signature anchors ("ĐẠI DIỆN BÊN A/B") on the LAST page that has any, below the contract body. */
function findAnchors(text: PdfText): Anchor[] {
  for (let p = text.pages.length - 1; p >= 0; p--) {
    const anchors: Anchor[] = [];
    for (const line of text.pages[p]!.lines) {
      if (BODY_START.test(line.text)) continue;
      for (const seg of line.segments) {
        const t = seg.text.trim();
        // Short segment that IS the anchor (not a sentence that merely mentions "bên A").
        if (t.length > 40) continue;
        const m = t.match(SIGN_ANCHOR);
        if (m && /^(?:ĐẠI\s*DIỆN\s*)?BÊN\s*[AB]\b/i.test(t) && t === t.toUpperCase()) {
          anchors.push({ party: m[1]!.toUpperCase() as Party, line, seg });
        }
      }
    }
    // Keep the last occurrence per party (signature block is at the end of the page).
    const last = new Map<Party, Anchor>();
    for (const a of anchors) last.set(a.party, a);
    if (last.size) return [...last.values()];
  }
  return [];
}

function boxUnder(a: Anchor, text: PdfText): { box: SignatureBox; name: { value: string; source: Source } | null } {
  const page = text.pages[a.line.page - 1]!;
  const center = a.seg.x + a.seg.w / 2;
  const w = Math.min(page.width * 0.32, 200);
  const inColumn = (s: Segment) => Math.abs(s.x + s.w / 2 - center) < w / 2 + 20;
  let top = a.seg.y + a.seg.h + 4;
  let nameLine: { line: Line; seg: Segment } | null = null;
  for (const line of page.lines) {
    if (line.y <= a.seg.y + 1) continue;
    const seg = line.segments.find(inColumn);
    if (!seg) continue;
    if (/^\(.*\)$/.test(seg.text.trim()) && seg.y - top < 30) {
      top = seg.y + seg.h + 4; // "(Ký và ghi rõ họ tên)"
      continue;
    }
    nameLine = { line, seg };
    break;
  }
  const defaultH = page.height * 0.09;
  const h = nameLine ? Math.max(40, Math.min(defaultH, nameLine.seg.y - top - 4)) : defaultH;
  const x = Math.max(0, Math.min(page.width - w, center - w / 2));
  const y = Math.max(0, Math.min(page.height - h, top));
  const name = nameLine ? cleanName(nameLine.seg.text) : null;
  return {
    box: { page: a.line.page, x, y, w, h, anchor: a.seg.text.trim(), found: true },
    name: name && nameLine ? { value: name, source: sourceOf(nameLine.line, nameLine.seg) } : null,
  };
}

function fallbackBox(text: PdfText, side: "left" | "right"): SignatureBox {
  const pageNo = text.pages.length;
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

export function extractFields(fileName: string, text: PdfText): Pick<ExtractResult, "fields" | "signatures"> & { notice?: string } {
  const lines = text.pages.flatMap((p) => p.lines);
  const sections = findSections(lines);
  const roles = partyRoles(sections);
  const kocSection = sections.find((s) => s.party === roles.koc);

  const anchors = findAnchors(text);
  const kocAnchor = anchors.find((a) => a.party === roles.koc);
  const companyAnchor = anchors.find((a) => a.party === roles.company);
  const kocSig = kocAnchor ? boxUnder(kocAnchor, text) : null;
  const companySig = companyAnchor ? boxUnder(companyAnchor, text) : null;

  // KOC box on the right by default only when nothing is found; otherwise follow the document.
  const signatures = {
    koc: kocSig?.box ?? fallbackBox(text, roles.koc === "B" ? "right" : "left"),
    company: companySig?.box ?? fallbackBox(text, roles.company === "A" ? "left" : "right"),
  };

  return {
    fields: {
      partnerName: findName(kocSection, roles.sure, kocSig?.name ?? null),
      email: findEmail(lines, sections, roles),
      cccd: findCccd(lines, sections, roles),
      brand: findBrand(lines, fileName),
      month: findMonth(lines, fileName),
    },
    signatures,
    notice: roles.sure ? undefined : "Không xác định chắc bên nào là KOC (Bên A hay Bên B) – app tạm coi Bên B là KOC. Soát kỹ.",
  };
}
