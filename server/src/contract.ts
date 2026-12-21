import { toUpperVi } from "@pure/shared";
import type { Line, PdfText } from "./pdftext.js";

/**
 * The whole contract as structured data (the "Copy tất cả" JSON). Every value comes from the PDF text;
 * anything not found is null – nothing is guessed or filled with sample values.
 */
export type ContractData = Record<string, unknown>;

export interface ContractContext {
  text: PdfText;
  lines: Line[];
  kocLines: Line[];
  companyLines: Line[];
  headerLines: Line[];
  partnerName: string | null;
  contractDate: string | null;
  birthDate: string | null;
  taxCode: string | null;
  companyTaxCode: string | null;
  channelLink: string | null;
  /** every link found in the text and attached to the PDF */
  links: string[];
  email: string | null;
  cccd: string | null;
  companyName: string | null;
  kocSigner: string | null;
  companySigner: string | null;
  companySignerTitle: string | null;
}

const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
const clean = (s: string) => s.replace(/\s+/g, " ").replace(/[;.,:]+$/, "").trim();
const dmy = (d: string, m: string, y: string) => `${d.padStart(2, "0")}/${m.padStart(2, "0")}/${y}`;
const toNumber = (s: string | null) => {
  if (!s) return null;
  const n = Number(s.replace(/[.,\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Value after "Label:" in a segment (table cells / columns) or in the line, up to the next TAB. */
function labelValue(lines: Line[], label: RegExp): { value: string; line: Line } | null {
  const re = new RegExp(`(?:^|\\s|[–\\-,;])(?:${label.source})\\s*[:：]\\s*([^\\t]+)`, "iu");
  for (const line of lines) {
    for (const seg of line.segments) {
      const m = seg.text.match(re);
      if (m && clean(m[1]!)) return { value: clean(m[1]!), line };
    }
  }
  return null;
}

/** Bullet lines ("- …") right after a "Label:" line, until the next labelled line or heading. */
function bulletsAfter(lines: Line[], label: RegExp): string[] | null {
  const start = lines.findIndex((l) => new RegExp(`^\\s*(?:${label.source})\\s*[:：]?\\s*$`, "iu").test(l.text));
  if (start === -1) return null;
  const out: string[] = [];
  for (const l of lines.slice(start + 1)) {
    const m = l.text.match(/^\s*[-–•+]\s*(.+)$/);
    if (!m) break;
    out.push(cap(clean(m[1]!)));
  }
  return out.length ? out : null;
}

export function buildContractData(c: ContractContext): ContractData {
  const flat = c.lines.map((l) => l.text.replace(/\t/g, " ")).join(" ").replace(/\s+/g, " ");
  const find = (re: RegExp) => flat.match(re);
  const first = c.text.pages[0]?.lines ?? [];

  // ---- hop_dong
  const title = first.find((l) => /^\s*HỢP\s*ĐỒNG\b/u.test(l.text) && l.text === l.text.toUpperCase());
  const loai = title ? cap(clean(title.text.replace(/\(.*?\)/g, "")).toLowerCase()) : null;
  const soHd = labelValue(c.headerLines, /Số(?:\s*HĐ)?/)?.value.split(/\s/)[0] ?? null;
  const ngayLap = (() => {
    for (const l of c.headerLines) {
      const m = l.text.match(/ngày\s*(\d{1,2})\s*tháng\s*(\d{1,2})\s*năm\s*(\d{4})/i);
      if (m) return dmy(m[1]!, m[2]!, m[3]!);
    }
    return null;
  })();
  const hieuLuc = find(/hiệu\s*lực\s*(?:kể\s*)?từ\s*(?:ngày\s*)?(\d{1,2})\s*[/-]\s*(\d{1,2})\s*[/-]\s*(\d{4})/i);
  const hieuLucKy = /hiệu\s*lực\s*(?:kể\s*)?từ\s*(?:ngày|thời\s*điểm)\s*ký/i.test(flat);
  const canCu = c.headerLines
    .map((l) => l.text.match(/^\s*[-–•]?\s*Căn\s*cứ\s+(.+)$/i)?.[1])
    .filter((v): v is string => !!v)
    .map((v) => cap(clean(v)));
  const soBan = find(/lập\s*thành\s*(\d{1,2})\s*bản/i);
  const ngonNgu = find(/bằng\s*(tiếng\s*\p{L}+)/iu);
  const hinhThuc = [
    /ký\s*trực\s*tiếp/i.test(flat) ? "Ký trực tiếp" : null,
    /ký\s*điện\s*tử/i.test(flat) ? "Ký điện tử" : null,
  ].filter((v): v is string => !!v);
  const thanhLy = find(/(tự\s*động\s*thanh\s*lý[^.;]*)/i);

  // ---- ben_cong_ty
  const companyHead = c.companyLines[0]?.text ?? "";
  const goiTat = companyHead.match(/gọi\s*(?:tắt\s*)?là\s*[“"«]([^”"»]+)[”"»]/i)?.[1] ?? null;
  const daiDien = labelValue(c.companyLines, /Người\s*đại\s*diện|Đại\s*diện(?:\s*bởi)?/);
  const daiDienRaw = daiDien?.value.replace(/\s*(?:Chức\s*vụ|[–,;(-]).*$/i, "") ?? null;
  const danhXung = daiDienRaw?.match(/^(Ông|Bà)\b/i)?.[1] ?? null;
  const daiDienName = daiDienRaw ? clean(daiDienRaw.replace(/^(Ông|Bà)\s+/i, "")) : null;

  // ---- ben_cong_tac_vien
  const k = (re: RegExp) => labelValue(c.kocLines, re)?.value ?? null;
  const stk = k(/Số\s*tài\s*khoản|STK|Số\s*TK/)?.match(/\d[\d\s.]{5,}\d/)?.[0].replace(/[\s.]/g, "") ?? null;

  // ---- doi_tuong_hop_dong
  const kenhLine = labelValue(c.lines, /Kênh\s*đăng|Nền\s*tảng/)?.value ?? null;
  const platform =
    (kenhLine ?? flat).match(/\b(TikTok|YouTube|Facebook|Instagram|Threads|Shopee|Lazada)\b/i)?.[1] ?? null;
  const url = find(/(https?:\/\/[^\s,;)]+)/)?.[1] ?? null;
  const owner = find(/kênh\s*\p{L}+\s*của\s*(CTV|Bên\s*[AB]|KOC)/iu)?.[1] ?? null;
  const videos = find(/(\d{1,3})\s*video/i);

  // ---- thu_lao / thanh_toan
  const tong = labelValue(c.lines, /Tổng\s*giá\s*trị(?:\s*hợp\s*đồng)?|Giá\s*trị\s*hợp\s*đồng|Tổng\s*thù\s*lao/);
  const tongSo = toNumber(tong?.value.match(/[\d][\d.,\s]*\d/)?.[0] ?? null);
  const donVi = tong?.value.match(/(?<![\p{L}])(VNĐ|VND|đồng|USD)(?![\p{L}])/iu)?.[1] ?? null;
  const thue = tong ? (/chưa\s*bao\s*gồm/i.test(tong.value) ? false : /đã\s*bao\s*gồm|bao\s*gồm/i.test(tong.value) ? true : null) : null;
  const dotLine = c.lines.find((l) => /(?:đợt\s*\d|\d+\s*đợt)/i.test(l.text) && /%/.test(l.text));
  const soDot = find(/(\d{1,2})\s*đợt/i);
  const dotTien = toNumber(dotLine?.text.match(/(?:tương\s*đương|số\s*tiền)\s*[:：]?\s*([\d][\d.,]*\d)/i)?.[1] ?? null);

  // ---- vi_pham / tranh_chap / ban_quyen / bao_mat
  const phat = find(/phạt\s*vi\s*phạm\s*(?:là\s*)?(\d{1,2}\s*%.*?)(?=\s+và\s|[,;.]|$)/i);
  const boiThuong = find(/bồi\s*thường\s*(toàn\s*bộ\s*thiệt\s*hại(?:\s*cho\s*[^,;.]+)?)/i);
  const toaAn = find(/(Tòa\s*án\s*nhân\s*dân\s*có\s*thẩm\s*quyền|Tòa\s*án[^,;.]*)/i);
  const thuongLuong = find(/(thương\s*lượng(?:\s*trực\s*tiếp)?)/i);
  const soHuu = find(/quyền\s*sở\s*hữu\s*của\s*([^,;.]+)/i);
  const baoMat = /bảo\s*mật[^.]*?(?:sau\s*khi|kể\s*cả\s*khi)[^.]*?(?:kết\s*thúc|chấm\s*dứt)/i.test(flat);

  // ---- phu_luc: titled annex pages and pages without text (images such as the ID card)
  const phuLuc: Record<string, string> = {};
  c.text.pages.forEach((p, i) => {
    const head = p.lines.find((l) => /^\s*PHỤ\s*LỤC/i.test(l.text));
    if (head) phuLuc[`trang_${i + 1}`] = cap(clean(head.text.replace(/^\s*PHỤ\s*LỤC\s*(?:\d+|[IVX]+)?\s*[:：.-]?\s*/i, "")).toLowerCase());
    else if (i > 0 && p.lines.length === 0) phuLuc[`trang_${i + 1}`] = "(Trang ảnh, không có chữ)";
  });

  const companySign = c.companySigner
    ? [toUpperVi(c.companySigner), c.companySignerTitle ? cap(c.companySignerTitle.toLowerCase()) : null].filter(Boolean).join(" - ")
    : null;

  return {
    hop_dong: {
      loai,
      so_hop_dong: soHd,
      ngay_lap: c.contractDate ?? ngayLap,
      ngay_hieu_luc: hieuLuc ? dmy(hieuLuc[1]!, hieuLuc[2]!, hieuLuc[3]!) : hieuLucKy ? ngayLap : null,
      can_cu_phap_ly: canCu.length ? canCu : null,
      so_ban_goc: soBan ? Number(soBan[1]) : null,
      ngon_ngu: ngonNgu ? cap(ngonNgu[1]!) : null,
      hinh_thuc_ky: hinhThuc.length ? hinhThuc : null,
      thanh_ly: thanhLy ? cap(clean(thanhLy[1]!)) : null,
    },
    ben_cong_ty: {
      ten_cong_ty: c.companyName,
      ten_goi_tat: goiTat,
      tru_so: labelValue(c.companyLines, /Trụ\s*sở(?:\s*chính)?|Địa\s*chỉ/)?.value ?? null,
      ma_so_thue: c.companyTaxCode,
      nguoi_dai_dien: daiDienName,
      danh_xung: danhXung ? cap(danhXung.toLowerCase()) : null,
      chuc_vu: labelValue(c.companyLines, /Chức\s*vụ/)?.value ?? null,
    },
    ben_cong_tac_vien: {
      ho_ten: c.partnerName,
      ngay_sinh: c.birthDate ?? k(/Ngày\s*sinh|Sinh\s*ngày/)?.match(/\d{1,2}\/\d{1,2}\/\d{4}/)?.[0] ?? null,
      cccd: {
        so: c.cccd,
        ngay_cap: k(/Ngày\s*cấp|Cấp\s*ngày/)?.match(/\d{1,2}\/\d{1,2}\/\d{4}/)?.[0] ?? null,
        noi_cap: k(/Nơi\s*cấp|Cấp\s*tại/),
      },
      ma_so_thue: c.taxCode,
      tai_khoan_ngan_hang: {
        so_tai_khoan: stk,
        ngan_hang: k(/Ngân\s*hàng|Tại\s*ngân\s*hàng|Mở\s*tại/),
        chu_tai_khoan: k(/Chủ\s*tài\s*khoản|Tên\s*tài\s*khoản/),
      },
      email: c.email,
    },
    doi_tuong_hop_dong: {
      nhan_hang_du_an: labelValue(c.lines, /Nhãn\s*hàng(?:\s*\/\s*dự\s*án)?|Dự\s*án/)?.value ?? null,
      thoi_gian_thuc_hien: labelValue(c.lines, /Thời\s*gian\s*thực\s*hiện/)?.value ?? null,
      cong_viec: bulletsAfter(c.lines, /Công\s*việc|Nội\s*dung\s*công\s*việc|Phạm\s*vi\s*công\s*việc/),
      so_luong_video: videos ? Number(videos[1]) : null,
      lien_ket: c.links,
      kenh_dang: {
        nen_tang: platform,
        ten_kenh: labelValue(c.lines, /Tên\s*kênh/)?.value ?? null,
        url: c.channelLink ?? url,
        chu_so_huu: owner,
      },
    },
    thu_lao: {
      tong_gia_tri: tongSo,
      don_vi: donVi ? (/^(vnd|vnđ|đồng)$/i.test(donVi) ? "VNĐ" : donVi.toUpperCase()) : null,
      bao_gom_thue_tncn: thue,
      bang_chu: labelValue(c.lines, /Bằng\s*chữ/)?.value ?? null,
      thue_tncn: labelValue(c.lines, /Thuế\s*TNCN|Thuế\s*thu\s*nhập\s*cá\s*nhân/)?.value ?? null,
    },
    thanh_toan: {
      hinh_thuc: labelValue(c.lines, /Hình\s*thức\s*thanh\s*toán|Phương\s*thức\s*thanh\s*toán/)?.value ?? null,
      so_dot: soDot ? Number(soDot[1]) : null,
      dot_1: dotLine
        ? {
            ty_le: dotLine.text.match(/(\d{1,3}\s*%)/)?.[1]?.replace(/\s/g, "") ?? null,
            so_tien: dotTien ?? (soDot && Number(soDot[1]) === 1 ? tongSo : null),
            thoi_han: labelValue(c.lines, /Thời\s*hạn(?:\s*thanh\s*toán)?/)?.value ?? null,
            dieu_kien: bulletsAfter(c.lines, /Điều\s*kiện(?:\s*thanh\s*toán)?/),
          }
        : null,
    },
    vi_pham_hop_dong: {
      phat_vi_pham: phat ? clean(phat[1]!).replace(/\s*%/, "%") : null,
      boi_thuong: boiThuong ? cap(clean(boiThuong[1]!)) : null,
      ngoai_tru: /bất\s*khả\s*kháng/i.test(flat) ? "Sự kiện bất khả kháng" : null,
    },
    giai_quyet_tranh_chap: {
      buoc_1: thuongLuong ? cap(clean(thuongLuong[1]!).toLowerCase()) : null,
      buoc_2: toaAn ? cap(clean(toaAn[1]!)) : null,
    },
    ban_quyen: {
      chu_so_huu_san_pham: soHuu ? clean(soHuu[1]!) : null,
      bao_gom_tu_lieu_goc: /tư\s*liệu\s*gốc/i.test(flat) ? true : null,
    },
    bao_mat: { hieu_luc_sau_khi_ket_thuc_hop_dong: baoMat ? true : null },
    ky_ket: {
      ben_ctv: c.kocSigner ? toUpperVi(c.kocSigner) : null,
      ben_cong_ty: companySign,
    },
    phu_luc: Object.keys(phuLuc).length ? phuLuc : null,
  };
}
