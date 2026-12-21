// Creates test/fixtures/hop-dong-mau-GIA.pdf – a FAKE contract (fake names/numbers) for UI demos.
// Usage: node scripts/make-sample-pdf.mjs [path-to-ttf]   (default: macOS Times New Roman)
import fs from "node:fs";
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";

const fontPath = process.argv[2] ?? "/System/Library/Fonts/Supplemental/Times New Roman.ttf";
const doc = await PDFDocument.create();
doc.registerFontkit(fontkit);
const font = await doc.embedFont(fs.readFileSync(fontPath), { subset: true });
const W = 595, H = 842;

function page(lines) {
  const p = doc.addPage([W, H]);
  for (const [text, x, y, size = 12, bold = false] of lines) {
    p.drawText(text, { x, y: H - y, size, font, color: rgb(0, 0, 0) });
    if (bold) p.drawText(text, { x: x + 0.4, y: H - y, size, font });
  }
  return p;
}

page([
  ["CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", 160, 60, 13, true],
  ["Độc lập - Tự do - Hạnh phúc", 215, 78],
  ["HỢP ĐỒNG DỊCH VỤ QUẢNG CÁO (MẪU GIẢ – KHÔNG CÓ GIÁ TRỊ)", 90, 120, 14, true],
  ["BÊN B (KOC):", 60, 145, 12, true],
  ["Họ và tên: MÁ HỒNG ANH", 60, 165],
  ["Số CCCD: 001234567890", 60, 198],
  ["Email: example@gmail.com", 60, 232],
  ["Nền tảng: TikTok", 60, 265],
  ["Nhãn hàng: AXE", 60, 299],
  ["Ngày 05 tháng 11 năm 2026", 60, 333],
  ["BÊN A – Đại diện: Ông NGUYỄN VĂN MẪU – CCCD: 079085001122", 60, 366],
  ["Điều 1. Nội dung dịch vụ: Bên B thực hiện nội dung quảng bá theo yêu cầu của Bên A.", 60, 410],
  ["Điều 2. Thời hạn hợp đồng: 01 tháng kể từ ngày ký.", 60, 430],
]);
page([
  ["Điều 3. Thù lao và phương thức thanh toán: theo phụ lục đính kèm.", 60, 80],
  ["Điều 4. Quyền và nghĩa vụ của các bên.", 60, 100],
  ["Điều 5. Điều khoản chung.", 60, 120],
  ["XÁC NHẬN HỢP ĐỒNG", 230, 440, 14, true],
  ["ĐẠI DIỆN BÊN A", 90, 490, 12, true],
  ["ĐẠI DIỆN BÊN B", 390, 490, 12, true],
  ["(Ký và ghi rõ họ tên)", 88, 506, 10],
  ["(Ký và ghi rõ họ tên)", 388, 506, 10],
  ["NGUYỄN VĂN MẪU", 85, 640, 12, true],
  ["MÁ HỒNG ANH", 395, 640, 12, true],
]);

fs.mkdirSync("test/fixtures", { recursive: true });
fs.writeFileSync("test/fixtures/hop-dong-mau-GIA.pdf", await doc.save());
console.log("wrote test/fixtures/hop-dong-mau-GIA.pdf");
