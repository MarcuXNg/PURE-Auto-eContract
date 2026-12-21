// Creates FAKE contracts (fake names/numbers, no customer data) in test/fixtures/ for UI demos and extractor tests.
// Usage: node scripts/make-sample-pdf.mjs [path-to-ttf]   (default: macOS Times New Roman)
//   hop-dong-mau-GIA.pdf    – "label: value" lines, Bên B (KOC) first, signature block on last page
//   hop-dong-mau-GIA-2.pdf  – company (Bên A) first, KOC details in a 2-column table, spaced CCCD, 3 pages
//   hop-dong-mau-GIA-3.pdf  – KOC is Bên A, Title-case name, signatures on page 2 of 3, brand/month only in file name
//   hop-dong-mau-GIA-4.pdf  – scanned-like: no text layer at all
//   hop-dong-mau-GIA-6.pdf  – traps: preamble "Các bên…", heading "BÊN B: BÊN CUNG CẤP DỊCH VỤ", address "Đông",
//                             "ĐIỀU I." roman articles, brand word in prose first, title + wrapped "(Ký, …)" in the signature block
//   hop-dong-mau-GIA-5.pdf  – like GIA but the KOC section has 2 ID numbers (guardian) → user must pick
import fs from "node:fs";
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";

const fontPath = process.argv[2] ?? "/System/Library/Fonts/Supplemental/Times New Roman.ttf";
const fontBytes = fs.readFileSync(fontPath);
const W = 595, H = 842;

async function make(file, pages) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(fontBytes, { subset: true });
  for (const lines of pages) {
    const p = doc.addPage([W, H]);
    if (lines === "SCAN") {
      // Only graphics, like an image scan: grey bars instead of text.
      for (let y = 80; y < 700; y += 22) p.drawRectangle({ x: 60, y: H - y, width: 300 + ((y * 7) % 170), height: 9, color: rgb(0.6, 0.6, 0.6) });
      continue;
    }
    for (const [text, x, y, size = 12, bold = false] of lines) {
      p.drawText(text, { x, y: H - y, size, font, color: rgb(0, 0, 0) });
      if (bold) p.drawText(text, { x: x + 0.4, y: H - y, size, font });
    }
  }
  fs.writeFileSync(`test/fixtures/${file}`, await doc.save());
  console.log(`wrote test/fixtures/${file}`);
}

const header = [
  ["CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", 160, 60, 13, true],
  ["Độc lập - Tự do - Hạnh phúc", 215, 78],
];
const signBlock = (a, b, top = 440) => [
  ["XÁC NHẬN HỢP ĐỒNG", 230, top, 14, true],
  ["ĐẠI DIỆN BÊN A", 90, top + 50, 12, true],
  ["ĐẠI DIỆN BÊN B", 390, top + 50, 12, true],
  ["(Ký và ghi rõ họ tên)", 88, top + 66, 10],
  ["(Ký và ghi rõ họ tên)", 388, top + 66, 10],
  [a, 85, top + 200, 12, true],
  [b, 395, top + 200, 12, true],
];

fs.mkdirSync("test/fixtures", { recursive: true });

await make("hop-dong-mau-GIA.pdf", [
  [
    ...header,
    ["HỢP ĐỒNG DỊCH VỤ QUẢNG CÁO (MẪU GIẢ – KHÔNG CÓ GIÁ TRỊ)", 90, 120, 14, true],
    ["BÊN B (KOC):", 60, 145, 12, true],
    ["Họ và tên: MÁ HỒNG ANH", 60, 165],
    ["Số CCCD: 001234567890", 60, 198],
    ["Email: example@gmail.com", 60, 232],
    ["Nền tảng: TikTok", 60, 265],
    ["Nhãn hàng: AXE", 60, 299],
    ["Ngày 05 tháng 11 năm 2026", 60, 333],
    ["BÊN A: CÔNG TY TNHH PURE MẪU – Đại diện: Ông NGUYỄN VĂN MẪU – CCCD: 079085001122", 60, 366],
    ["Điều 1. Nội dung dịch vụ: Bên B thực hiện nội dung quảng bá theo yêu cầu của Bên A.", 60, 410],
    ["Điều 2. Thời hạn hợp đồng: 01 tháng kể từ ngày ký.", 60, 430],
  ],
  [
    ["Điều 3. Thù lao và phương thức thanh toán: theo phụ lục đính kèm.", 60, 80],
    ["Điều 4. Quyền và nghĩa vụ của các bên.", 60, 100],
    ["Điều 5. Điều khoản chung.", 60, 120],
    ...signBlock("NGUYỄN VĂN MẪU", "MÁ HỒNG ANH"),
  ],
]);

await make("hop-dong-mau-GIA-2.pdf", [
  [
    ...header,
    ["HỢP ĐỒNG DỊCH VỤ (MẪU GIẢ)", 200, 115, 14, true],
    ["Số: 12/2026/HDDV-PURE", 230, 133, 11],
    ["BÊN A: CÔNG TY CỔ PHẦN PURE MẪU", 60, 165, 12, true],
    ["Mã số thuế: 0312345678", 60, 183],
    ["Đại diện: Ông PHẠM VĂN GIÁM – Chức vụ: Giám đốc", 60, 201],
    ["Email: hr@pure-mau.vn", 60, 219],
    ["BÊN B:", 60, 250, 12, true],
    ["Họ và tên", 60, 270], ["TRẦN THỊ THU", 220, 270],
    ["Số CCCD", 60, 290], ["012 345 678 901", 220, 290],
    ["Ngày cấp", 60, 310], ["01/02/2021", 220, 310],
    ["Số tài khoản", 60, 330], ["190312345678", 220, 330],
    ["Điện thoại", 60, 350], ["0901234567", 220, 350],
    ["Email", 60, 370], ["TranThu.KOC@gmail.com", 220, 370],
    ["Sau khi bàn bạc, hai bên thống nhất ký hợp đồng với các điều khoản sau:", 60, 400],
    ["Điều 1. Bên B sản xuất video giới thiệu sản phẩm. Thương hiệu: SUNSILK", 60, 425],
    ["Điều 2. Thời gian thực hiện: tháng 12/2026.", 60, 445],
  ],
  [["Điều 3. Thù lao: theo phụ lục.", 60, 80], ["Điều 4. Bảo mật thông tin.", 60, 100]],
  [["Điều 5. Điều khoản chung.", 60, 80], ...signBlock("PHẠM VĂN GIÁM", "TRẦN THỊ THU", 300)],
]);

await make("hop-dong-mau-GIA-3.pdf", [
  [
    ...header,
    ["HỢP ĐỒNG CUNG CẤP DỊCH VỤ (MẪU GIẢ)", 160, 115, 14, true],
    ["BÊN A (Bên cung cấp dịch vụ)", 60, 150, 12, true],
    ["Ông/Bà: Lê Văn Cường", 60, 170],
    ["CCCD số: 079201009988, cấp ngày 10/10/2021", 60, 190],
    ["Email: cuong.le@yahoo.com", 60, 210],
    ["BÊN B (Bên sử dụng dịch vụ): CÔNG TY TNHH PURE MẪU", 60, 240, 12, true],
    ["Người đại diện: Bà ĐỖ THỊ HOA – CCCD: 001199000111", 60, 260],
    ["Email: contact@pure-mau.vn", 60, 280],
    ["Điều 1. Bên A đăng tải nội dung theo kịch bản Bên B cung cấp.", 60, 320],
  ],
  [["Điều 2. Điều khoản chung.", 60, 80], ...signBlock("LÊ VĂN CƯỜNG", "ĐỖ THỊ HOA", 200)],
  [["PHỤ LỤC: KỊCH BẢN NỘI DUNG", 200, 80, 14, true], ["Nội dung chi tiết theo email trao đổi giữa hai bên.", 60, 110]],
]);

await make("hop-dong-mau-GIA-4.pdf", ["SCAN", "SCAN"]);

await make("hop-dong-mau-GIA-5.pdf", [
  [
    ...header,
    ["HỢP ĐỒNG DỊCH VỤ QUẢNG CÁO (MẪU GIẢ – KHÔNG CÓ GIÁ TRỊ)", 90, 120, 14, true],
    ["BÊN B (KOC):", 60, 145, 12, true],
    ["Họ và tên: VŨ MINH KHANG", 60, 165],
    ["Số CCCD: 001306001234", 60, 185],
    ["Người giám hộ: Bà VŨ THỊ LAN – CCCD: 001180009876", 60, 205],
    ["Email: minhkhang.koc@gmail.com", 60, 225],
    ["Nhãn hàng: OMO", 60, 245],
    ["Tháng thực hiện: 10", 60, 265],
    ["BÊN A: CÔNG TY TNHH PURE MẪU – Đại diện: Ông NGUYỄN VĂN MẪU", 60, 300],
    ["Điều 1. Nội dung dịch vụ theo phụ lục.", 60, 340],
  ],
  [["Điều 2. Điều khoản chung.", 60, 80], ...signBlock("NGUYỄN VĂN MẪU", "VŨ MINH KHANG")],
]);

await make("hop-dong-mau-GIA-6.pdf", [
  [
    ...header,
    ["HỢP ĐỒNG DỊCH VỤ (MẪU GIẢ)", 200, 115, 14, true],
    ["Các bên tham gia hợp đồng gồm:", 60, 145],
    ["BÊN A: CÔNG TY TNHH PURE MẪU", 60, 170, 12, true],
    ["Mã số thuế: 0312345678 – Email: hr@pure-mau.vn", 60, 188],
    ["BÊN B: BÊN CUNG CẤP DỊCH VỤ", 60, 215, 12, true],
    ["Thông tin liên hệ KOC như sau", 60, 233],
    ["Địa chỉ: Phường Đông Hưng Thuận, Quận 12", 60, 251],
    ["Họ và tên: ĐINH CÔNG BẢO", 60, 269],
    ["CCCD: 040203004455", 60, 287],
    ["Email: bao.dinh@gmail.com", 60, 305],
    ["ĐIỀU I. NỘI DUNG", 60, 340, 12, true],
    ["Bên B quảng bá thương hiệu của Bên A trên TikTok. Liên hệ hỗ trợ: support@pure-mau.vn", 60, 360],
    ["Nhãn hàng: LIFEBUOY", 60, 380],
    ["ĐIỀU II. THỜI GIAN: Tháng thực hiện: 9", 60, 400],
    ["Công ty thanh toán vào tài khoản 012345678901 của Bên B.", 60, 420],
  ],
  [
    ["ĐIỀU III. ĐIỀU KHOẢN CHUNG", 60, 80, 12, true],
    ["ĐẠI DIỆN BÊN A", 90, 300, 12, true],
    ["ĐẠI DIỆN BÊN B", 390, 300, 12, true],
    ["GIÁM ĐỐC", 112, 316, 11, true],
    ["(Ký, ghi rõ họ tên,", 98, 332, 10],
    ["đóng dấu)", 118, 344, 10],
    ["(Ký, ghi rõ họ tên)", 392, 316, 10],
    ["NGUYỄN VĂN MẪU", 85, 470, 12, true],
    ["ĐINH CÔNG BẢO", 395, 470, 12, true],
  ],
]);
