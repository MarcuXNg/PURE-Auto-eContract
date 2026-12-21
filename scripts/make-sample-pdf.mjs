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

// Collaborator contract laid out like PURE's real "Hợp đồng cộng tác viên" – every value invented.
await make("hop-dong-mau-GIA-7.pdf", [
  [
    ...header,
    ["HỢP ĐỒNG CỘNG TÁC VIÊN", 205, 112, 14, true],
    ["Số: 010127/HDCTV/PURE-HOANGGIA", 200, 130, 11],
    ["- Căn cứ Bộ luật Dân sự số 91/2015/QH13 ngày 24/11/2015 và các văn bản hướng dẫn thi hành;", 60, 155, 11],
    ["- Căn cứ nhu cầu và khả năng của hai Bên;", 60, 171, 11],
    ["- Căn cứ tinh thần trung thực và thiện chí hợp tác của các bên.", 60, 187, 11],
    ["Hôm nay, ngày 01 tháng 01 năm 2027, chúng tôi gồm:", 60, 210, 11],
    ["BÊN A: CÔNG TY TNHH PURE MẪU (sau đây gọi là “PURE MẪU”)", 60, 232, 11, true],
    ["Trụ sở: Số 1, Ngõ 2, Phường Mẫu, TP Hà Nội, Việt Nam", 60, 248, 11],
    ["Mã số thuế: 0100000001", 60, 264, 11],
    ["Người đại diện: Ông Trần Văn Mẫu", 60, 280, 11], ["Chức vụ: Giám Đốc", 360, 280, 11],
    ["BÊN B: CỘNG TÁC VIÊN (sau đây gọi là “CTV”)", 60, 304, 11, true],
    ["Họ và tên: HOÀNG THỊ GIẢ", 60, 320, 11], ["Ngày sinh: 02/02/2001", 360, 320, 11],
    ["Số CCCD: 001301002233", 60, 336, 11], ["Ngày cấp: 05/05/2024", 250, 336, 11], ["Nơi cấp: Bộ Công An", 410, 336, 11],
    ["Mã số thuế: 001301002233", 60, 352, 11],
    ["Số tài khoản: 1234567890123", 60, 368, 11], ["Ngân hàng: Ngân hàng Mẫu", 360, 368, 11],
    ["Chủ tài khoản: HOANG THI GIA", 60, 384, 11],
    ["Email: hoanggia.mau@gmail.com", 60, 400, 11],
    ["ĐIỀU 1. ĐỐI TƯỢNG HỢP ĐỒNG", 60, 428, 11, true],
    ["Nhãn hàng/dự án: SUNSILK T1", 60, 444, 11],
    ["Thời gian thực hiện: Trao đổi và thống nhất qua email", 60, 460, 11],
    ["Công việc:", 60, 476, 11],
    ["- Tham gia sản xuất 01 video ngắn giới thiệu sản phẩm của nhãn hàng và đăng trên kênh TikTok của CTV", 60, 492, 10],
    ["- Cấp quyền cho nhãn hàng sử dụng hình ảnh theo thời gian và yêu cầu PURE MẪU thông báo (nếu có)", 60, 507, 10],
    ["Kênh đăng: TikTok", 60, 523, 11], ["Tên kênh: Kênh Mẫu Giả", 250, 523, 11],
    ["Link kênh: https://www.tiktok.com/@kenhmaugia", 60, 539, 11],
  ],
  [
    ["ĐIỀU 2. THÙ LAO VÀ THANH TOÁN", 60, 70, 11, true],
    ["Tổng giá trị hợp đồng: 3.000.000 VNĐ (chưa bao gồm thuế TNCN)", 60, 88, 11],
    ["Bằng chữ: Ba triệu đồng chẵn", 60, 104, 11],
    ["Thuế TNCN: PURE MẪU kê khai và nộp thay (nếu có)", 60, 120, 11],
    ["Hình thức thanh toán: Chuyển khoản vào tài khoản CTV", 60, 136, 11],
    ["Thanh toán 01 đợt: 100% giá trị hợp đồng, tương đương 3.000.000 VNĐ", 60, 152, 11],
    ["Thời hạn: Trong vòng 07 ngày làm việc sau khi CTV hoàn thành các yêu cầu công việc còn lại", 60, 168, 10],
    ["Điều kiện thanh toán:", 60, 184, 11],
    ["- Đã ký hợp đồng", 70, 200, 11],
    ["- CTV đã đăng video", 70, 216, 11],
    ["- PURE MẪU đã nhận được thanh toán từ nhãn hàng", 70, 232, 11],
    ["ĐIỀU 3. VI PHẠM HỢP ĐỒNG", 60, 260, 11, true],
    ["Bên vi phạm chịu phạt vi phạm 8% giá trị hợp đồng bị vi phạm và bồi thường toàn bộ thiệt hại cho PURE MẪU,", 60, 276, 10],
    ["trừ trường hợp sự kiện bất khả kháng.", 60, 290, 10],
    ["ĐIỀU 4. GIẢI QUYẾT TRANH CHẤP", 60, 316, 11, true],
    ["Hai bên thương lượng trực tiếp; nếu không thành, tranh chấp được đưa ra Tòa án nhân dân có thẩm quyền.", 60, 332, 10],
    ["ĐIỀU 5. BẢN QUYỀN VÀ BẢO MẬT", 60, 358, 11, true],
    ["Toàn bộ sản phẩm thuộc quyền sở hữu của PURE MẪU, bao gồm cả tư liệu gốc.", 60, 374, 10],
    ["Nghĩa vụ bảo mật vẫn có hiệu lực sau khi hợp đồng kết thúc.", 60, 388, 10],
    ["ĐIỀU 6. HIỆU LỰC", 60, 414, 11, true],
    ["Hợp đồng có hiệu lực từ ngày 01/01/2027, được lập thành 02 bản gốc bằng tiếng Việt.", 60, 430, 10],
    ["Hợp đồng có thể được ký trực tiếp hoặc ký điện tử.", 60, 444, 10],
    ["Hợp đồng tự động thanh lý sau khi CTV hoàn thành công việc và PURE MẪU đã thanh toán đầy đủ.", 60, 458, 10],
  ],
  [
    ["ĐẠI DIỆN BÊN A", 90, 120, 12, true],
    ["ĐẠI DIỆN BÊN B", 390, 120, 12, true],
    ["GIÁM ĐỐC", 112, 136, 11, true],
    ["(Ký, ghi rõ họ tên)", 392, 136, 10],
    ["TRẦN VĂN MẪU", 95, 280, 12, true],
    ["HOÀNG THỊ GIẢ", 395, 280, 12, true],
  ],
  [["PHỤ LỤC: ẢNH CĂN CƯỚC CÔNG DÂN", 170, 80, 13, true]],
]);

// Signature blocks titled by role ("CÔNG TY TNHH PURE IMAGINATION" / "Cộng tác viên") instead of
// "ĐẠI DIỆN BÊN A/B"; the same words are also in the party headings on page 1; the last page is
// an ID-card scan (image only). Fake data.
await make("hop-dong-mau-GIA-8.pdf", [
  [
    ["HỢP ĐỒNG CỘNG TÁC", 230, 80, 14, true],
    ["Hôm nay, ngày 12 tháng 11 năm 2026, tại Hà Nội, chúng tôi gồm:", 60, 120, 11],
    ["BÊN A: CÔNG TY TNHH PURE IMAGINATION", 60, 144, 11, true],
    ["Người đại diện: Ông Nguyễn Minh Giả", 60, 160, 11], ["Chức vụ: Giám đốc", 360, 160, 11],
    ["BÊN B: CỘNG TÁC VIÊN", 60, 184, 11, true],
    ["Cộng tác viên: PHẠM THỊ MẪU", 60, 200, 11],
    ["Ngày sinh: 09/09/1999", 60, 216, 11],
    ["Số CCCD: 001199009988", 60, 232, 11],
    ["Email: pham.mau@gmail.com", 60, 248, 11],
    ["ĐIỀU 1. ĐỐI TƯỢNG HỢP ĐỒNG", 60, 276, 11, true],
    ["Nhãn hàng/dự án: DOVE T11", 60, 292, 11],
    ["Công ty có trách nhiệm thanh toán đúng hạn cho Cộng tác viên.", 60, 308, 11],
    ["Nội dung: quảng bá sản phẩm cho nhãn hàng DOVE trên kênh TikTok của CTV.", 60, 324, 11],
    ["Kênh TikTok của CTV (bấm để mở)", 60, 340, 11],
  ],
  [
    ["ĐIỀU 2. HIỆU LỰC", 60, 70, 11, true],
    ["Hợp đồng có hiệu lực kể từ ngày ký.", 60, 86, 11],
    ["Công ty TNHH PURE Imagination", 70, 160, 12, true],
    ["Cộng tác viên", 405, 160, 12, true],
    ["(Ký, đóng dấu)", 110, 176, 10],
    ["(Ký, ghi rõ họ tên)", 395, 176, 10],
    ["NGUYỄN MINH GIẢ", 100, 300, 12, true],
    ["PHẠM THỊ MẪU", 400, 300, 12, true],
    ["Giám đốc", 125, 316, 11],
  ],
  "SCAN",
]);

// GIA-8: the channel link is only a hyperlink on the text "Kênh TikTok của CTV" (no URL printed).
{
  const { PDFName, PDFString } = await import("pdf-lib");
  const doc = await PDFDocument.load(fs.readFileSync("test/fixtures/hop-dong-mau-GIA-8.pdf"));
  const page = doc.getPage(0);
  const link = doc.context.register(
    doc.context.obj({
      Type: "Annot",
      Subtype: "Link",
      Rect: [60, H - 344, 240, H - 330],
      Border: [0, 0, 0],
      A: { Type: "Action", S: "URI", URI: PDFString.of("https://www.tiktok.com/@phamthimau.gia") },
    }),
  );
  page.node.set(PDFName.of("Annots"), doc.context.obj([link]));
  fs.writeFileSync("test/fixtures/hop-dong-mau-GIA-8.pdf", await doc.save());
  console.log("added link annotation to GIA-8");
}
