import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { extractContract } from "./extract.js";
import { extractFields, parseFileName } from "./fields.js";
import type { PdfText } from "./pdftext.js";

/** Minimal one-page text: each string is a line; TAB splits segments (left column x=60, right x=360). */
function textOf(rows: string[]): PdfText {
  const lines = rows.map((text, i) => {
    const y = 60 + i * 20;
    const segments = text.split("\t").map((t, k) => ({ text: t, x: k ? 360 : 60, y, w: t.length * 6, h: 12 }));
    return { page: 1, text, x: 60, y, w: 480, h: 12, segments };
  });
  return { pages: [{ width: 595, height: 842, lines }], charCount: 999 };
}

/** Free layout: [y, [x, text][]] rows on one A4 page. */
function layout(rows: [number, [number, string][]][]): PdfText {
  const lines = rows.map(([y, segs]) => {
    const segments = segs.map(([x, t]) => ({ text: t, x, y, w: t.length * 6, h: 12 }));
    return { page: 1, text: segs.map((g) => g[1]).join("\t"), x: segs[0]![0], y, w: 480, h: 12, segments };
  });
  return { pages: [{ width: 595, height: 842, lines }], charCount: 999 };
}

const FIX = path.resolve(import.meta.dirname, "../../test/fixtures");
const read = (f: string) => fs.readFileSync(path.join(FIX, f));

/** Expected values for every fake fixture. Accuracy = every field and both boxes right. */
const CASES = [
  {
    file: "hop-dong-mau-GIA.pdf",
    name: "hop-dong-mau-GIA.pdf",
    expect: { partnerName: "MÁ HỒNG ANH", email: "example@gmail.com", cccd: "001234567890", brand: "AXE", month: "11" },
    sure: ["partnerName", "email", "cccd", "brand"],
    koc: { page: 2, side: "right", anchor: "ĐẠI DIỆN BÊN B" },
    company: { page: 2, side: "left", anchor: "ĐẠI DIỆN BÊN A" },
  },
  {
    file: "hop-dong-mau-GIA-2.pdf",
    name: "hop-dong-mau-GIA-2.pdf",
    expect: { partnerName: "TRẦN THỊ THU", email: "tranthu.koc@gmail.com", cccd: "012345678901", brand: "SUNSILK", month: "12" },
    sure: ["partnerName", "email", "cccd", "brand", "month"],
    koc: { page: 3, side: "right", anchor: "ĐẠI DIỆN BÊN B" },
    company: { page: 3, side: "left", anchor: "ĐẠI DIỆN BÊN A" },
  },
  {
    file: "hop-dong-mau-GIA-3.pdf",
    name: "PURE - HDDV - VANCUONG - CLEAR T1.pdf",
    expect: { partnerName: "LÊ VĂN CƯỜNG", email: "cuong.le@yahoo.com", cccd: "079201009988", brand: "CLEAR", month: "1" },
    sure: ["partnerName", "email", "cccd"],
    koc: { page: 2, side: "left", anchor: "ĐẠI DIỆN BÊN A" },
    company: { page: 2, side: "right", anchor: "ĐẠI DIỆN BÊN B" },
  },
  {
    file: "hop-dong-mau-GIA-6.pdf",
    name: "hop-dong-mau-GIA-6.pdf",
    expect: { partnerName: "ĐINH CÔNG BẢO", email: "bao.dinh@gmail.com", cccd: "040203004455", brand: "LIFEBUOY", month: "9" },
    sure: ["partnerName", "email", "cccd", "brand", "month"],
    koc: { page: 2, side: "right", anchor: "ĐẠI DIỆN BÊN B" },
    company: { page: 2, side: "left", anchor: "ĐẠI DIỆN BÊN A" },
  },
] as const;

describe("extractor accuracy on fake fixtures", () => {
  for (const c of CASES) {
    it(c.file, async () => {
      const r = await extractContract(c.name, read(c.file));
      expect(r.mock).toBe(false);
      for (const [key, value] of Object.entries(c.expect)) {
        expect(r.fields[key as keyof typeof c.expect].value, key).toBe(value);
      }
      for (const key of c.sure) expect(r.fields[key].confidence, key).toBe("sure");
      expect(typeof r.fields.cccd.value).toBe("string"); // never a number
      for (const role of ["koc", "company"] as const) {
        const box = r.signatures[role];
        const want = c[role];
        const page = r.pages[box.page - 1]!;
        expect(box.found, role).toBe(true);
        expect(box.page, role).toBe(want.page);
        expect(box.anchor, role).toBe(want.anchor);
        const center = box.x + box.w / 2;
        expect(want.side === "left" ? center < page.width / 2 : center > page.width / 2, `${role} side`).toBe(true);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.w).toBeLessThanOrEqual(page.width);
      }
      // The KOC box sits between its anchor and the printed name, never on top of the name.
      expect(r.notice).toBeUndefined();
    });
  }

  it("two ID numbers in the KOC section → user must pick, both offered as strings", async () => {
    const r = await extractContract("x.pdf", read("hop-dong-mau-GIA-5.pdf"));
    expect(r.fields.cccd.value).toBeNull();
    expect(r.fields.cccd.candidates?.map((c) => c.value)).toEqual(["001306001234", "001180009876"]);
    expect(r.fields.partnerName.value).toBe("VŨ MINH KHANG");
    expect(r.fields.month).toMatchObject({ value: "10", confidence: "sure" });
  });

  it("signature box goes into the blank space, below title and wrapped '(Ký, …' lines, above the printed name", async () => {
    const r = await extractContract("x.pdf", read("hop-dong-mau-GIA-6.pdf"));
    const box = r.signatures.company; // anchor y≈300, last note line ≈344, printed name ≈470
    expect(box.y).toBeGreaterThan(345);
    expect(box.y + box.h).toBeLessThan(460);
  });

  it("does not take the party heading as a signature anchor on a one-page contract", async () => {
    const r = extractFields("x.pdf", textOf([
      "BÊN A: CÔNG TY TNHH PURE MẪU",
      "BÊN B (KOC):",
      "Họ và tên: TRẦN VĂN BA",
      "Điều 1. Nội dung.",
      "KOC\tĐẠI DIỆN CÔNG TY",
    ]));
    // Never the party heading at the top; the role row has no signing space + name under it, so no anchor either.
    expect(r.signatures.koc).toMatchObject({ anchor: null, found: false });
    expect(r.signatures.company).toMatchObject({ anchor: null, found: false });
  });

  it("a personal tax code on the KOC side does not hide which party is the company", () => {
    const r = extractFields("x.pdf", textOf([
      "BÊN A: Ông LÊ VĂN TƯ – Mã số thuế cá nhân: 8012345678",
      "CCCD: 001111222333 – Email: tu@gmail.com",
      "BÊN B: CÔNG TY TNHH PURE MẪU – MST: 0312345678",
      "Điều 1. Nội dung.",
    ]));
    expect(r.kocParty).toBe("A");
    expect(r.fields.cccd).toMatchObject({ value: "001111222333", confidence: "sure" });
  });

  it("when the KOC party is unclear, CCCD and email are 'check', not 'sure'", () => {
    const r = extractFields("x.pdf", textOf([
      "BÊN A: Ông LÊ VĂN TƯ – Mã số thuế: 8012345678",
      "CCCD: 001111222333 – Email: tu@gmail.com",
      "BÊN B: Bà TRẦN THỊ NĂM – MST: 0312345678",
      "CCCD: 001999888777 – Email: nam@gmail.com",
      "Điều 1. Nội dung.",
    ]));
    expect(r.notice).toBeDefined();
    expect(r.fields.cccd.confidence).not.toBe("sure");
    expect(r.fields.email.confidence).not.toBe("sure");
  });

  it("lists the people for the signer pickers and pre-selects both signers", async () => {
    const r = await extractContract("x.pdf", read("hop-dong-mau-GIA-6.pdf"));
    expect(r.people.map((p) => [p.name, p.role])).toEqual([
      ["ĐINH CÔNG BẢO", "koc"],
      ["NGUYỄN VĂN MẪU", "company"],
    ]);
    expect(r.signatures.koc.signer).toBe("ĐINH CÔNG BẢO");
    expect(r.people[0]).toMatchObject({ email: "bao.dinh@gmail.com" });
    expect(r.people[1]).toMatchObject({ email: "hr@pure-mau.vn", organization: "CÔNG TY TNHH PURE MẪU" });
    expect(r.signatures.company.signer).toBe("NGUYỄN VĂN MẪU");
    const r3 = await extractContract("x.pdf", read("hop-dong-mau-GIA-3.pdf"));
    expect(r3.kocParty).toBe("A");
    expect(r3.signatures.company.signer).toBe("ĐỖ THỊ HOA");
  });

  it("collaborator contract: the whole contract is read into the copy-all JSON", async () => {
    const r = await extractContract("x.pdf", read("hop-dong-mau-GIA-7.pdf"));
    expect(r.fields.email.confidence).toBe("sure"); // KOC's personal tax code must not make it look like a company
    expect(r.fields.cccd).toMatchObject({ value: "001301002233", confidence: "sure" });
    expect(r.fields.brand.value).toBe("SUNSILK");
    expect(r.fields.month.value).toBe("1");
    expect(r.fields.taxCode).toMatchObject({ value: "001301002233", confidence: "sure" }); // KOC's, not the company's
    expect(r.fields.companyTaxCode).toMatchObject({ value: "0100000001", confidence: "sure" });
    expect(r.fields.channelLink).toMatchObject({ value: "https://www.tiktok.com/@kenhmaugia", confidence: "sure" });
    expect(r.fields.channelName).toMatchObject({ value: "Kênh Mẫu Giả", confidence: "sure" });
    expect(r.contract).toEqual({
      hop_dong: {
        loai: "Hợp đồng cộng tác viên",
        so_hop_dong: "010127/HDCTV/PURE-HOANGGIA",
        ngay_lap: "01/01/2027",
        ngay_hieu_luc: "01/01/2027",
        can_cu_phap_ly: [
          "Bộ luật Dân sự số 91/2015/QH13 ngày 24/11/2015 và các văn bản hướng dẫn thi hành",
          "Nhu cầu và khả năng của hai Bên",
          "Tinh thần trung thực và thiện chí hợp tác của các bên",
        ],
        so_ban_goc: 2,
        ngon_ngu: "Tiếng Việt",
        hinh_thuc_ky: ["Ký trực tiếp", "Ký điện tử"],
        thanh_ly: "Tự động thanh lý sau khi CTV hoàn thành công việc và PURE MẪU đã thanh toán đầy đủ",
      },
      ben_cong_ty: {
        ten_cong_ty: "CÔNG TY TNHH PURE MẪU",
        ten_goi_tat: "PURE MẪU",
        tru_so: "Số 1, Ngõ 2, Phường Mẫu, TP Hà Nội, Việt Nam",
        ma_so_thue: "0100000001",
        nguoi_dai_dien: "Trần Văn Mẫu",
        danh_xung: "Ông",
        chuc_vu: "Giám Đốc",
      },
      ben_cong_tac_vien: {
        ho_ten: "HOÀNG THỊ GIẢ",
        ngay_sinh: "02/02/2001",
        cccd: { so: "001301002233", ngay_cap: "05/05/2024", noi_cap: "Bộ Công An" },
        ma_so_thue: "001301002233",
        tai_khoan_ngan_hang: { so_tai_khoan: "1234567890123", ngan_hang: "Ngân hàng Mẫu", chu_tai_khoan: "HOANG THI GIA" },
        email: "hoanggia.mau@gmail.com",
      },
      doi_tuong_hop_dong: {
        nhan_hang_du_an: "SUNSILK T1",
        thoi_gian_thuc_hien: "Trao đổi và thống nhất qua email",
        cong_viec: [
          "Tham gia sản xuất 01 video ngắn giới thiệu sản phẩm của nhãn hàng và đăng trên kênh TikTok của CTV",
          "Cấp quyền cho nhãn hàng sử dụng hình ảnh theo thời gian và yêu cầu PURE MẪU thông báo (nếu có)",
        ],
        so_luong_video: 1,
        lien_ket: ["https://www.tiktok.com/@kenhmaugia"],
        kenh_dang: { nen_tang: "TikTok", ten_kenh: "Kênh Mẫu Giả", url: "https://www.tiktok.com/@kenhmaugia", chu_so_huu: "CTV" },
      },
      thu_lao: {
        tong_gia_tri: 3000000,
        don_vi: "VNĐ",
        bao_gom_thue_tncn: false,
        bang_chu: "Ba triệu đồng chẵn",
        thue_tncn: "PURE MẪU kê khai và nộp thay (nếu có)",
      },
      thanh_toan: {
        hinh_thuc: "Chuyển khoản vào tài khoản CTV",
        so_dot: 1,
        dot_1: {
          ty_le: "100%",
          so_tien: 3000000,
          thoi_han: "Trong vòng 07 ngày làm việc sau khi CTV hoàn thành các yêu cầu công việc còn lại",
          dieu_kien: ["Đã ký hợp đồng", "CTV đã đăng video", "PURE MẪU đã nhận được thanh toán từ nhãn hàng"],
        },
      },
      vi_pham_hop_dong: {
        phat_vi_pham: "8% giá trị hợp đồng bị vi phạm",
        boi_thuong: "Toàn bộ thiệt hại cho PURE MẪU",
        ngoai_tru: "Sự kiện bất khả kháng",
      },
      giai_quyet_tranh_chap: { buoc_1: "Thương lượng trực tiếp", buoc_2: "Tòa án nhân dân có thẩm quyền" },
      ban_quyen: { chu_so_huu_san_pham: "PURE MẪU", bao_gom_tu_lieu_goc: true },
      bao_mat: { hieu_luc_sau_khi_ket_thuc_hop_dong: true },
      ky_ket: { ben_ctv: "HOÀNG THỊ GIẢ", ben_cong_ty: "TRẦN VĂN MẪU - Giám đốc" },
      phu_luc: { trang_4: "Ảnh căn cước công dân" },
    });
  });

  it("values missing from the PDF stay null in the contract JSON (nothing is invented)", async () => {
    const r = await extractContract("x.pdf", read("hop-dong-mau-GIA.pdf"));
    const c = r.contract as Record<string, Record<string, unknown>>;
    expect(c.thu_lao!.tong_gia_tri).toBeNull();
    expect(c.ben_cong_tac_vien!.ngay_sinh).toBeNull();
    expect(c.doi_tuong_hop_dong!.kenh_dang).toMatchObject({ url: null, ten_kenh: null });
  });

  it("a job title under the anchor is never taken as the company signer", () => {
    const t = textOf([
      "BÊN A: CÔNG TY TNHH PURE MẪU",
      "Người đại diện: Ông TRẦN VĂN MẪU",
      "BÊN B (KOC):",
      "Họ và tên: LÊ THỊ BA",
      "Điều 1. Nội dung.",
    ]);
    const page = t.pages[0]!;
    const seg = (text: string, x: number, y: number) => ({ text, x, y, w: text.length * 6, h: 12 });
    const row = (y: number, ...segs: ReturnType<typeof seg>[]) =>
      page.lines.push({ page: 1, text: segs.map((s) => s.text).join("\t"), x: segs[0]!.x, y, w: 480, h: 12, segments: segs });
    row(300, seg("ĐẠI DIỆN BÊN A", 90, 300), seg("ĐẠI DIỆN BÊN B", 390, 300));
    row(420, seg("GIÁM ĐỐC", 105, 420));
    row(440, seg("TRẦN VĂN MẪU", 95, 440), seg("LÊ THỊ BA", 400, 440));
    const r = extractFields("x.pdf", t);
    expect(r.signatures.company.signer).toBe("TRẦN VĂN MẪU");
    expect(r.people.map((p) => p.name)).not.toContain("GIÁM ĐỐC");
  });

  it("partner name from a 'Cộng tác viên:' label (colon required), marked sure", () => {
    const r = extractFields("x.pdf", textOf([
      "BÊN A: CÔNG TY TNHH PURE MẪU",
      "Đại diện: Ông TRẦN VĂN MẪU",
      "BÊN B: CỘNG TÁC VIÊN (sau đây gọi là “CTV”)",
      "Cộng tác viên: Long Văn Mẫu",
      "CCCD: 001200003344",
      "Điều 1. Cộng tác viên có trách nhiệm đăng video đúng hạn.",
    ]));
    expect(r.fields.partnerName).toMatchObject({ value: "LONG VĂN MẪU", confidence: "sure" });
    expect(r.kocParty).toBe("B");
    expect(r.signatures.koc.signer).toBe("LONG VĂN MẪU");
  });

  it("'Cộng tác viên:' identifies the KOC party even without company words", () => {
    const r = extractFields("x.pdf", textOf([
      "BÊN A: Bà ĐẶNG THỊ BỐN – MST: 0312345678",
      "BÊN B:",
      "Cộng tác viên (CTV): LÊ VĂN NĂM",
      "Email: nam.le@gmail.com",
      "Điều 1. Nội dung.",
    ]));
    expect(r.kocParty).toBe("B");
    expect(r.fields.partnerName).toMatchObject({ value: "LÊ VĂN NĂM", confidence: "sure" });
    expect(r.fields.email.confidence).toBe("sure");
  });

  it("a sentence starting with 'Cộng tác viên' is not a name", () => {
    const r = extractFields("x.pdf", textOf([
      "BÊN A: CÔNG TY TNHH PURE MẪU",
      "BÊN B (KOC):",
      "Họ và tên: PHAN THỊ SÁU",
      "Điều 1. Nội dung.",
      "Cộng tác viên có trách nhiệm bảo mật thông tin",
    ]));
    expect(r.fields.partnerName.value).toBe("PHAN THỊ SÁU");
  });

  it("no tax code in the KOC section → empty, the company's tax code is never used", async () => {
    const r = await extractContract("x.pdf", read("hop-dong-mau-GIA-6.pdf"));
    expect(r.fields.taxCode.value).toBeNull();
    expect(r.fields.taxCode.confidence).toBe("missing");
  });

  it("contract date from '… lập ngày 12 tháng 11 năm 2026 …' → 12/11/2026, not a legal reference date", () => {
    const r = extractFields("x.pdf", textOf([
      "Căn cứ Bộ luật Dân sự ngày 24 tháng 11 năm 2015;",
      "Hợp đồng này được lập ngày 12 tháng 11 năm 2026 tại Hà Nội, giữa:",
      "BÊN A: CÔNG TY TNHH PURE MẪU",
      "BÊN B (KOC):",
      "Họ và tên: PHAN THỊ SÁU",
      "Ngày sinh: 18/1/2000",
      "Điều 1. Nội dung.",
    ]));
    expect(r.fields.contractDate).toMatchObject({ value: "12/11/2026", confidence: "sure" });
    expect(r.fields.birthDate).toMatchObject({ value: "18/01/2000", confidence: "sure" });
  });

  it("birth date in words, only from the KOC section; impossible dates rejected", () => {
    const r = extractFields("x.pdf", textOf([
      "BÊN A: CÔNG TY TNHH PURE MẪU",
      "Đại diện: Ông TRẦN VĂN MẪU – Ngày sinh: 01/01/1970",
      "BÊN B (KOC):",
      "Họ và tên: LÊ VĂN NĂM",
      "Sinh ngày 05 tháng 03 năm 1999",
      "Điều 1. Nội dung.",
      "Hà Nội, ngày 31 tháng 02 năm 2026",
    ]));
    expect(r.fields.birthDate.value).toBe("05/03/1999");
    expect(r.fields.contractDate.value).toBeNull(); // 31/02 is not a date
  });

  it("signature block titled 'CỘNG TÁC VIÊN' and 'CÔNG TY …' with name and job title below", () => {
    const r = extractFields("x.pdf", layout([
      [60, [[60, "BÊN A: CÔNG TY TNHH PURE MẪU"]]],
      [80, [[60, "BÊN B: Cộng tác viên"]]],
      [100, [[60, "Cộng tác viên: LÊ VĂN NĂM"]]],
      [120, [[60, "Điều 1. Nội dung."]]],
      [500, [[90, "CÔNG TY TNHH PURE MẪU"], [380, "CỘNG TÁC VIÊN"]]],
      [620, [[110, "NGUYỄN MINH VŨ"], [390, "LÊ VĂN NĂM"]]],
      [636, [[120, "Giám đốc"]]],
    ]));
    expect(r.signatures.koc).toMatchObject({ anchor: "CỘNG TÁC VIÊN", found: true });
    expect(r.signatures.company).toMatchObject({ anchor: "CÔNG TY TNHH PURE MẪU", found: true });
    expect(r.signatures.koc.y).toBeGreaterThan(512);
    expect(r.signatures.koc.y + r.signatures.koc.h).toBeLessThan(620);
    expect(r.signatures.company.signer).toBe("NGUYỄN MINH VŨ");
    expect(r.signatures.koc.signer).toBe("LÊ VĂN NĂM");
    expect(r.people.find((p) => p.role === "company")).toMatchObject({ name: "NGUYỄN MINH VŨ", title: "Giám đốc" });
  });

  it("mixed-case 'Công ty … PURE Imagination' / 'Cộng tác viên' signature titles on the last page", () => {
    const r = extractFields("x.pdf", layout([
      [60, [[60, "BÊN A: CÔNG TY TNHH PURE IMAGINATION"]]],
      [80, [[60, "BÊN B: Cộng tác viên"]]],
      [100, [[60, "Cộng tác viên: LÊ VĂN NĂM"]]],
      [120, [[60, "Điều 1. Nội dung."]]],
      [140, [[60, "Công ty có trách nhiệm thanh toán đúng hạn."]]],
      [500, [[80, "Công ty TNHH PURE Imagination"], [380, "Cộng tác viên"]]],
      [620, [[110, "NGUYỄN MINH VŨ"], [390, "LÊ VĂN NĂM"]]],
    ]));
    expect(r.signatures.company).toMatchObject({ anchor: "Công ty TNHH PURE Imagination", found: true, kind: "digital" });
    expect(r.signatures.koc).toMatchObject({ anchor: "Cộng tác viên", found: true, kind: "digital" });
    expect(r.signatures.company.y).toBeGreaterThan(512);
    expect(r.signatures.company.y + r.signatures.company.h).toBeLessThan(620);
  });

  it("a role word with no signing space and name below is not a signature title", () => {
    const r = extractFields("x.pdf", layout([
      [60, [[60, "BÊN A: CÔNG TY TNHH PURE IMAGINATION"]]],
      [80, [[60, "BÊN B (KOC): LÊ VĂN NĂM"]]],
      [120, [[60, "Điều 1. Nội dung."]]],
      [140, [[60, "CÔNG TY TNHH PURE IMAGINATION"]]],
      [156, [[60, "Cam kết thực hiện đúng các điều khoản trên."]]],
      [172, [[60, "CỘNG TÁC VIÊN"]]],
      [188, [[60, "Có trách nhiệm bảo mật thông tin."]]],
    ]));
    expect(r.signatures.company.found).toBe(false);
    expect(r.signatures.koc.found).toBe(false);
  });

  it("company letterhead in the page footer is not a signature title", () => {
    const r = extractFields("x.pdf", layout([
      [60, [[60, "BÊN A: CÔNG TY TNHH PURE MẪU"]]],
      [80, [[60, "BÊN B (KOC): LÊ VĂN NĂM"]]],
      [120, [[60, "Điều 1. Nội dung."]]],
      [500, [[90, "ĐẠI DIỆN BÊN A"], [380, "ĐẠI DIỆN BÊN B"]]],
      [620, [[110, "NGUYỄN MINH VŨ"], [390, "LÊ VĂN NĂM"]]],
      [700, [[90, "CÔNG TY TNHH PURE MẪU"]]],
      [810, [[60, "CÔNG TY TNHH PURE MẪU"]]],
    ]));
    expect(r.signatures.company.anchor).toBe("ĐẠI DIỆN BÊN A");
  });

  it("job title above the name in the company block", () => {
    const r = extractFields("x.pdf", layout([
      [60, [[60, "BÊN A: CÔNG TY TNHH PURE MẪU"]]],
      [80, [[60, "BÊN B (KOC): LÊ VĂN NĂM"]]],
      [120, [[60, "Điều 1. Nội dung."]]],
      [500, [[90, "ĐẠI DIỆN BÊN A"], [380, "ĐẠI DIỆN BÊN B"]]],
      [620, [[110, "Giám đốc"], [390, "LÊ VĂN NĂM"]]],
      [636, [[110, "NGUYỄN MINH VŨ"]]],
    ]));
    expect(r.signatures.company.signer).toBe("NGUYỄN MINH VŨ");
    expect(r.people.find((p) => p.role === "company")?.title).toBe("Giám đốc");
  });

  it("an ID-card photo page at the end is skipped: anchors on the page before it", () => {
    const t = layout([
      [60, [[60, "BÊN A: CÔNG TY TNHH PURE MẪU"]]],
      [80, [[60, "BÊN B (KOC): LÊ VĂN NĂM"]]],
      [120, [[60, "Điều 1. Nội dung."]]],
      [500, [[90, "ĐẠI DIỆN BÊN A"], [380, "ĐẠI DIỆN BÊN B"]]],
      [620, [[110, "NGUYỄN MINH VŨ"], [390, "LÊ VĂN NĂM"]]],
    ]);
    const photo = { width: 595, height: 842, lines: [] };
    const caption = {
      width: 595,
      height: 842,
      lines: [{ page: 3, text: "Ảnh CCCD mặt trước", x: 60, y: 60, w: 200, h: 12, segments: [{ text: "Ảnh CCCD mặt trước", x: 60, y: 60, w: 200, h: 12 }] }],
    };
    for (const extra of [[photo], [photo, caption]]) {
      const r = extractFields("x.pdf", { ...t, pages: [...t.pages, ...extra] });
      expect(r.signatures.koc).toMatchObject({ page: 1, found: true });
      expect(r.signatures.company).toMatchObject({ page: 1, found: true });
    }
  });

  it("no signature heading: the fallback box goes on the last text page, not the ID photo", () => {
    const t = textOf(["BÊN A: CÔNG TY TNHH PURE MẪU", "BÊN B (KOC): LÊ VĂN NĂM", "Điều 1. Nội dung."]);
    const caption = {
      width: 595,
      height: 842,
      lines: [{ page: 3, text: "Căn cước công dân", x: 60, y: 60, w: 200, h: 12, segments: [{ text: "Căn cước công dân", x: 60, y: 60, w: 200, h: 12 }] }],
    };
    const r = extractFields("x.pdf", { ...t, pages: [...t.pages, { width: 595, height: 842, lines: [] }, caption] });
    expect(r.signatures.koc).toMatchObject({ page: 1, found: false });
    expect(r.signatures.company.page).toBe(1);
  });

  it("GIA-8: role-titled signature blocks on the page before an ID scan; first-page headings ignored", async () => {
    const r = await extractContract("x.pdf", read("hop-dong-mau-GIA-8.pdf"));
    expect(r.pageCount).toBe(3);
    expect(r.signatures.company).toMatchObject({ page: 2, found: true, anchor: "Công ty TNHH PURE Imagination", kind: "digital", signer: "NGUYỄN MINH GIẢ" });
    expect(r.signatures.koc).toMatchObject({ page: 2, found: true, anchor: "Cộng tác viên", kind: "digital", signer: "PHẠM THỊ MẪU" });
    for (const b of [r.signatures.company, r.signatures.koc]) {
      expect(b.y).toBeGreaterThan(176); // under "(Ký, …)"
      expect(b.y + b.h).toBeLessThan(290); // above the printed name
    }
    expect(r.people.find((p) => p.role === "company")?.title).toBe("Giám đốc");
    expect(r.fields.partnerName).toMatchObject({ value: "PHẠM THỊ MẪU", confidence: "sure" });
    // names printed under the signing spaces are located, so a moved box can pick its signer
    expect(r.nameSpots).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "NGUYỄN MINH GIẢ", page: 2 }),
      expect.objectContaining({ name: "PHẠM THỊ MẪU", page: 2 }),
    ]));
    expect(r.fields.contractDate.value).toBe("12/11/2026");
    expect(r.fields.birthDate.value).toBe("09/09/1999");
    // brand written in a sentence; channel link only attached as a hyperlink (no URL printed)
    expect(r.fields.brand).toMatchObject({ value: "DOVE", confidence: "sure" });
    expect(r.fields.channelLink).toMatchObject({ value: "https://www.tiktok.com/@phamthimau.gia", confidence: "sure" });
    expect(r.fields.channelLink.source?.page).toBe(1);
    expect(r.fields.channelName).toMatchObject({ value: "@phamthimau.gia", confidence: "check" });
  });

  it("defaults: both boxes digital; nothing found → collaborator left, company right", () => {
    const r = extractFields("x.pdf", textOf(["BÊN A: CÔNG TY TNHH PURE MẪU", "BÊN B (KOC): LÊ VĂN NĂM", "Điều 1. Nội dung."]));
    expect(r.signatures.koc.kind).toBe("digital");
    expect(r.signatures.company.kind).toBe("digital");
    expect(r.signatures.koc.x).toBeLessThan(595 / 2);
    expect(r.signatures.company.x).toBeGreaterThan(595 / 2);
  });

  it("only the company block found → collaborator box on the same row, left side, marked to check", () => {
    const r = extractFields("x.pdf", layout([
      [60, [[60, "BÊN A: CÔNG TY TNHH PURE MẪU"]]],
      [80, [[60, "BÊN B (KOC): LÊ VĂN NĂM"]]],
      [120, [[60, "Điều 1. Nội dung."]]],
      [500, [[380, "ĐẠI DIỆN BÊN A"]]],
      [620, [[390, "NGUYỄN MINH VŨ"]]],
    ]));
    expect(r.signatures.company).toMatchObject({ found: true, anchor: "ĐẠI DIỆN BÊN A" });
    expect(r.signatures.koc).toMatchObject({ found: false, page: 1, y: r.signatures.company.y });
    expect(r.signatures.koc.x + r.signatures.koc.w).toBeLessThan(595 / 2 + 1);
  });

  it("contract date written with numbers, on the first page", () => {
    const cases: [string, string][] = [
      ["Hôm nay, ngày 12/11/2026, tại văn phòng PURE, chúng tôi gồm:", "12/11/2026"],
      ["Hà Nội, ngày 3/2/2027", "03/02/2027"],
      ["Ngày 05 tháng 11 năm 2026", "05/11/2026"],
      ["TP. Hồ Chí Minh, ngày 07 tháng 08 năm 2026", "07/08/2026"],
      ["Hợp đồng được ký kết ngày 01.12.2026 giữa:", "01/12/2026"],
    ];
    for (const [line, want] of cases) {
      const r = extractFields("x.pdf", textOf(["HỢP ĐỒNG DỊCH VỤ", line, "BÊN A: CÔNG TY TNHH PURE MẪU", "BÊN B (KOC): LÊ VĂN NĂM", "Điều 1. Nội dung."]));
      expect(r.fields.contractDate, line).toMatchObject({ value: want, confidence: "sure" });
    }
  });

  it("company and collaborator tax codes come from their own sections and are never mixed up", () => {
    const r = extractFields("x.pdf", textOf([
      "BÊN A: CÔNG TY TNHH PURE MẪU",
      "Mã số thuế: 0312345678",
      "BÊN B (KOC):",
      "Họ và tên: LÊ VĂN NĂM",
      "Mã số thuế cá nhân: 8012345678",
      "Điều 1. Nội dung.",
    ]));
    expect(r.fields.companyTaxCode).toMatchObject({ value: "0312345678", confidence: "sure" });
    expect(r.fields.taxCode).toMatchObject({ value: "8012345678", confidence: "sure" });
    expect((r.contract.ben_cong_ty as Record<string, unknown>).ma_so_thue).toBe("0312345678");
    expect((r.contract.ben_cong_tac_vien as Record<string, unknown>).ma_so_thue).toBe("8012345678");
  });

  it("collaborator tax code: skips a company's code that sits in the collaborator section", () => {
    const r = extractFields("x.pdf", textOf([
      "BÊN A: CÔNG TY TNHH PURE MẪU",
      "MST: 0312345678",
      "BÊN B (KOC): LÊ VĂN NĂM",
      "Đơn vị chủ quản: Công ty TNHH Kênh Mẫu – MST: 0109999999",
      "Chi nhánh MST: 0312345678-001",
      "MST: 0312345678",
      "Điều 1. Nội dung.",
    ]));
    expect(r.fields.companyTaxCode.value).toBe("0312345678");
    expect(r.fields.taxCode).toMatchObject({ value: null, confidence: "missing" });
  });

  it("name without accents is taken from the uploaded file name", () => {
    const lines = ["BÊN A: CÔNG TY TNHH PURE MẪU", "BÊN B (KOC):", "Họ và tên: MÁ HỒNG ANH", "Điều 1. Nội dung."];
    expect(extractFields("PURE - HDDV - HONGANH - AXE T11.pdf", textOf(lines)).fields.nameAscii).toMatchObject({ value: "HONGANH", confidence: "sure" });
    expect(extractFields("PURE - HDDV - ANHMA - AXE T11.pdf", textOf(lines)).fields.nameAscii).toMatchObject({ value: "ANHMA", confidence: "check" });
    expect(extractFields("hop-dong.pdf", textOf(lines)).fields.nameAscii.value).toBeNull();
  });

  it("brand: file name first; the contract only when the file name has none", () => {
    const body = (l: string) => ["BÊN A: CÔNG TY TNHH PURE MẪU", "BÊN B (KOC): LÊ VĂN NĂM", "Điều 1. Nội dung.", l];
    // no brand in the file name → read in the contract (label, then sentence)
    expect(extractFields("x.pdf", textOf(body("Nhãn hàng: SUNSILK"))).fields.brand).toMatchObject({ value: "SUNSILK", confidence: "sure" });
    expect(extractFields("x.pdf", textOf(body("CTV quảng bá sản phẩm cho nhãn hàng SUNSILK trên TikTok."))).fields.brand).toMatchObject({ value: "SUNSILK", confidence: "sure" });
    // file name wins; same in the contract → sure
    expect(extractFields("PURE - HDDV - NAM - AXE T11.pdf", textOf(body("Nhãn hàng: AXE"))).fields.brand).toMatchObject({ value: "AXE", confidence: "sure" });
    // file name wins; contract says something else → still the file name, flagged
    const r = extractFields("PURE - HDDV - NAM - AXE T11.pdf", textOf(body("Nhãn hàng: SUNSILK")));
    expect(r.fields.brand).toMatchObject({ value: "AXE", confidence: "check" });
    expect(r.fields.brand.note).toContain("SUNSILK");
    // file name only
    expect(extractFields("PURE - HDDV - NAM - AXE T11.pdf", textOf(body("Không có gì."))).fields.brand).toMatchObject({ value: "AXE", confidence: "sure" });
  });


  it("channel link: a social link wins over other links; a non-social link alone is 'check'", () => {
    const body = (l: string[]) => ["BÊN A: CÔNG TY TNHH PURE MẪU", "Website: https://pure.vn", "BÊN B (KOC): LÊ VĂN NĂM", "Điều 1. Nội dung.", ...l];
    const r = extractFields("x.pdf", textOf(body(["Kênh đăng: www.youtube.com/@namreview."])));
    expect(r.fields.channelLink).toMatchObject({ value: "https://www.youtube.com/@namreview", confidence: "sure" });
    expect(r.fields.channelName.value).toBe("@namreview");
    expect(r.contract.doi_tuong_hop_dong).toMatchObject({ lien_ket: ["https://pure.vn", "https://www.youtube.com/@namreview"] });
    const r2 = extractFields("x.pdf", textOf(body([])));
    expect(r2.fields.channelLink).toMatchObject({ value: "https://pure.vn", confidence: "check" });
  });

  it("scanned PDF: no text → all fields missing, boxes not found, notice shown", async () => {
    const r = await extractContract("scan.pdf", read("hop-dong-mau-GIA-4.pdf"));
    expect(r.notice).toMatch(/ảnh \(scan\)/);
    for (const f of Object.values(r.fields)) expect(f.value).toBeNull();
    expect(r.signatures.koc.found).toBe(false);
  });

  it("source highlight points at the line the value came from", async () => {
    const r = await extractContract("x.pdf", read("hop-dong-mau-GIA-2.pdf"));
    expect(r.fields.cccd.source?.line).toContain("012 345 678 901");
    expect(r.fields.cccd.source?.page).toBe(1);
  });

  it("parses brand and month from the document-style file name", () => {
    expect(parseFileName("PURE - HDDV - HONGANH - AXE T11.pdf")).toEqual({ brand: "AXE", month: "11", nameAscii: "HONGANH" });
    expect(parseFileName("PURE - HDDV - HONGANH - DOVE MEN T3 (1).pdf")).toEqual({ brand: "DOVE MEN", month: "3", nameAscii: "HONGANH" });
    expect(parseFileName("PURE - HDDV - Hồng Anh - AXE T11.pdf").nameAscii).toBe("HONGANH");
    expect(parseFileName("PURE - AXE T11.pdf").nameAscii).toBeUndefined();
    expect(parseFileName("hop dong.pdf")).toEqual({});
  });
});
