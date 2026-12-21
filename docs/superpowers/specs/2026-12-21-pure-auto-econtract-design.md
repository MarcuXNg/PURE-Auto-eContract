# PURE Auto eContract – Design

Ngày: 2026-12-21 · Trạng thái: chờ duyệt
Giao diện phác thảo: [README.md](../../../README.md) (Màn hình 1, 2, 2b, 3, 4)

## 1. Mục đích & lý do

Nhân viên PURE soạn hợp đồng KOC trên Google Docs, sau đó tạo hợp đồng điện tử trên
MobiFone eContract. Hiện tại họ phải tự đọc PDF, gõ lại tên/email/CCCD và tìm chỗ đặt ô ký.
Việc này chậm và dễ sai (gõ nhầm CCCD, đặt nhầm ô ký).

App giúp phần **chuẩn bị**: đọc PDF, lấy thông tin đối tác, kiểm tra hợp lệ, chỉ ra vị trí
ô ký, cho xem lại bản cuối, rồi user **tự copy sang MobiFone** và tự tạo hợp đồng ở đó.

Người dùng: nhân viên PURE **không rành kỹ thuật**, dùng MacBook Apple Silicon (M2).
Vì vậy cài đặt, mở app và cập nhật phải làm được bằng cách bấm đúp, không gõ lệnh.

## 2. Mục tiêu / Không làm / Thất bại nếu

**Mục tiêu**
- Upload PDF → lấy được tên đối tác, email, CCCD, tên hợp đồng (+ SĐT nếu có).
- Kiểm tra: thiếu tên, email sai định dạng, CCCD không đủ 12 số → **chặn**.
- Tìm trang và vị trí ô ký KOC và ô ký công ty, khoanh trên ảnh xem trước. User kéo chỉnh được.
- Sửa tay mọi trường, xem trước cập nhật ngay.
- Màn **Xem lại bản cuối**: chỉ đọc, đánh dấu mục đã sửa (cũ → mới), có ô tick xác nhận đã soát.
- Nút Copy từng dòng và Copy tất cả.
- Lịch sử xử lý (tìm theo tên đối tác).
- Cài đặt, mở, tắt, cập nhật bằng file bấm đúp.

**Không làm**
- Không kết nối MobiFone (không API, không Playwright). User tự thao tác trên MobiFone.
- Không ký thay, không tạo chữ ký, không eKYC/OTP.
- Không chỉnh sửa/ghi đè file PDF gốc. Không sửa nội dung hợp đồng trong app (sửa trên Google Docs).
- Không chạy trên Windows/Intel trong giai đoạn này. Không truy cập từ máy khác trong mạng.

**Thất bại nếu** (dù chạy đúng kỹ thuật)
- CCCD đầy đủ bị ghi vào log, lịch sử hoặc lưu trên đĩa.
- App để lại tiến trình chạy ngầm khi user đã tắt.
- User phải mở Terminal và gõ lệnh để dùng hoặc cập nhật hằng ngày.
- App đọc sai mà không có cách nào cho user nhận ra (thiếu bước xem lại).

## 3. Ràng buộc

- macOS trên Apple Silicon. Image Docker phải là `linux/arm64`.
- Chạy offline sau khi cài (trừ lúc cập nhật). OCR phải có sẵn dữ liệu tiếng Việt trong image.
- Dữ liệu cá nhân (CCCD) chỉ xử lý trong bộ nhớ hoặc thư mục tạm. Lịch sử chỉ giữ 4 số cuối.
- App chỉ nghe trên `127.0.0.1:3000`, không mở ra mạng LAN.
- Docker Desktop: miễn phí với công ty dưới 250 người và dưới 10 triệu USD doanh thu/năm. PURE tự xác nhận.

## 4. Các phương án đã cân nhắc

**Cách chạy**

| Phương án | Ưu | Nhược | Kết luận |
|---|---|---|---|
| Script CLI (bản thiết kế gốc) | Đơn giản | Không xem trước/kéo ô ký được. Người không rành kỹ thuật dùng Terminal khó | Loại |
| Web localhost + Node chạy thẳng | Nhẹ | Mỗi máy phải cài Node và thư viện native, cập nhật dễ lệch phiên bản | Loại |
| **Web localhost trong 1 container Docker** | Máy nào cũng chạy giống nhau, cập nhật gọn | Phải cài Docker Desktop (~2GB RAM khi chạy) | **Chọn** (user quyết định) |

**Cách cập nhật**

| Phương án | Ưu | Nhược | Kết luận |
|---|---|---|---|
| A. `git pull` + build trên từng máy | Ít hạ tầng | 3–5 phút build, dễ lỗi mạng khi `npm install` | Loại |
| **B. Image build sẵn trên GHCR, máy chỉ `docker compose pull`** | Nhanh (~1 phút), không build trên máy user | Cần GitHub Actions build image | **Chọn** (user quyết định) |
| Watchtower tự cập nhật | Không cần bấm | Là container chạy ngầm liên tục | Loại: user không muốn tiến trình chạy ngầm |

## 5. Những gì đã quyết

### 5.1 Đóng gói & chạy
- **1 container** gồm web server, frontend, đọc PDF, OCR và SQLite.
- `docker-compose.yml` dùng `image: ghcr.io/<org>/pure-auto-econtract:latest`, `ports: "127.0.0.1:3000:3000"`,
  volume `./data:/app/data` (SQLite + `settings.json`), `restart: "no"` (tắt là tắt hẳn).
- Mở app tại `http://localhost:3000`.

### 5.2 File bấm đúp (đặt ở thư mục repo, kèm lối tắt ra Desktop)
- `Mở PURE eContract.command`
  1. Docker Desktop chưa chạy thì `open -a Docker`, chờ tới khi `docker info` OK (timeout 90s, báo lỗi dễ hiểu).
  2. Nếu `data/settings.json` có `autoUpdate: true` **và** `lastUpdateCheck` cũ hơn 24h → `docker compose pull`, ghi lại `lastUpdateCheck`. Mất mạng thì bỏ qua, vẫn mở bản đang có.
  3. `docker compose up -d`, chờ `/health` OK, mở trình duyệt.
- `Cập nhật.command`: `git pull --ff-only` (lấy bản mới của compose + các file `.command`; lỗi thì báo và
  vẫn tiếp tục), rồi `docker compose pull && docker compose up -d`, in phiên bản mới. *(Quyết định của Claude)*
- `Tắt PURE eContract.command`: `docker compose down` rồi thoát Docker Desktop.
- *(Quyết định của Claude)* "Tắt app" = bấm `Tắt PURE eContract.command`. Đóng tab trình duyệt không tắt
  container. Giao diện luôn hiện dòng nhắc "Làm xong nhớ bấm đúp 'Tắt PURE eContract' trên Desktop".
  Không làm tự tắt theo thời gian rảnh.
- **Tự cập nhật mặc định TẮT.** Bật/tắt trong trang Cài đặt của web (ghi vào `data/settings.json`).
  Không có tiến trình, cron hay container nào kiểm tra cập nhật ngoài lúc user bấm Mở app.
- Container **không** được gắn Docker socket (không tự cập nhật từ bên trong).

### 5.3 Phát hành
- **Repo GitHub và image GHCR đều công khai** (user quyết định). Máy user không cần đăng nhập GitHub/GHCR.
  Vì vậy repo **không bao giờ** chứa PDF thật, dữ liệu khách, hay secret. PDF mẫu trong test phải là dữ liệu giả.
- GitHub Actions: push tag `vX.Y.Z` → build `linux/arm64`, push `:vX.Y.Z` và `:latest` lên GHCR.
- Phiên bản hiện ở góc giao diện.

### 5.4 Luồng màn hình (chi tiết trong README)
1. Upload (kéo thả, chỉ nhận `.pdf`, tối đa 20MB) + danh sách gần đây.
2. Kết quả: trái = ảnh trang ký có khoanh ô ① KOC (xanh) và ② Công ty (cam), kéo chỉnh được;
   phải = các trường, sửa tay được, có nút Copy. Lỗi đỏ chặn nút "Xem lại bản cuối".
3. Xem lại bản cuối: chỉ đọc, ✏️ đánh dấu mục đã sửa kèm giá trị cũ, "◄ Quay lại sửa" giữ nguyên
   chỉnh sửa, "⬇ Tải trang ký" (PNG hoặc PDF có khoanh ô, xuất bằng pdf-lib), ô tick "Tôi đã soát" mới bật nút "✅ Đã tạo xong".
4. Lịch sử: thời gian, tên file, đối tác, 4 số cuối CCCD. *(Quyết định của Claude)* Chỉ ghi khi user bấm
   "✅ Đã tạo xong". File bỏ dở hoặc còn lỗi không ghi gì, nên không cần cột trạng thái hay bộ lọc.
5. Cài đặt: bật/tắt tự cập nhật, xem phiên bản, xuất log, xóa log.

### 5.5 Công nghệ đọc PDF (user chọn)

| Thư viện | Dùng để |
|---|---|
| `pdfjs-dist` | Lấy chữ và tọa độ từng dòng, vẽ ảnh trang xem trước (vẽ trên trình duyệt) |
| `pdf-lib` | Kiểm tra file PDF hợp lệ, số trang, kích thước trang. Xuất bản sao PDF có khoanh ô ký khi user tải về. **Không** sửa file gốc |
| `tesseract.js` + `vie.traineddata` | OCR khi PDF không có lớp chữ |
| `zod` | Kiểm tra dữ liệu đã đọc (tên, email, CCCD 12 số) |

### 5.6 Dữ liệu đầu ra (user cung cấp mẫu)

```json
{
  "document_name": "PURE - HDDV - HONGANH - AXE T11",
  "partner_name": "MÁ HỒNG ANH",
  "email": "example@gmail.com",
  "cccd": "001234567890",
  "signing_method": "EKYC"
}
```

- **`cccd` luôn là string, tuyệt đối không ép sang number** (giữ số 0 đầu). Áp dụng ở mọi tầng: schema zod
  (`z.string().regex(/^\d{12}$/)`), API, SQLite (cột TEXT), clipboard.
- `document_name` = `PURE - HDDV - <TÊN KHÔNG DẤU> - <NHÃN HÀNG> T<THÁNG>` (user xác nhận).
  - Tên không dấu: bỏ dấu, viết hoa, viết liền. *(Quyết định của Claude)* Bỏ họ (từ đầu tiên),
    "MÁ HỒNG ANH" → `HONGANH`, khớp ví dụ của user. Sửa tay được.
  - Nhãn hàng, tháng: đọc từ PDF nếu có; không có thì để trống, cảnh báo vàng, user gõ. Mỗi phần là 1 ô
    sửa được; tên hợp đồng ghép lại ngay khi sửa. Thiếu nhãn hàng hoặc tháng → chặn (đỏ) ở bước Xem lại.
- `partner_name` hiện **2 bản**, mỗi bản 1 nút copy: VIẾT HOA (`MÁ HỒNG ANH`) và Hoa Chữ Đầu (`Má Hồng Anh`).
- `signing_method`: cố định `"EKYC"`, không cho chọn (user quyết định, giai đoạn này chỉ EKYC).
- Mọi trường dữ liệu đều có nút copy riêng bên cạnh (user yêu cầu).
- Bỏ trường số điện thoại (không có trong dữ liệu mẫu).

### 5.6b Kiểm tra dữ liệu
- Tên: không rỗng.
- Email: định dạng email hợp lệ.
- CCCD: đúng 12 chữ số (bỏ khoảng trắng/dấu chấm trước khi kiểm tra).
- Ô ký: cả 2 ô phải nằm trong trang, không chồng lấn nhau. Không tìm thấy thì cảnh báo vàng và đặt
  ô mặc định giữa trang ký để user kéo.
- PDF không có lớp chữ → chạy OCR, cảnh báo vàng "PDF dạng ảnh – soát kỹ".

### 5.6c Cho user biết app đọc đúng hay sai *(user đã duyệt)*
1. **Truy vết nguồn:** mỗi trường lưu `{page, bbox, sourceLine}`. Bấm vào trường thì khung xem trước nhảy tới trang đó và tô vàng vùng chữ đã đọc.
2. **Độ tin cậy từng trường:** ✅ khớp nhãn và giá trị hợp lệ · ⚠ đoán không theo nhãn / OCR / nhiều ứng viên · ⛔ thiếu hoặc không hợp lệ.
3. **Nhiều ứng viên** (ví dụ 2 số CCCD của Bên A và Bên B): không tự chọn. Hiện danh sách kèm vị trí, user chọn. Ưu tiên giá trị nằm trong mục BÊN B (KOC).
4. **Đối chiếu chéo:** tên ở mục BÊN B phải khớp tên dưới ô ký KOC (không khớp → ⚠). CCCD: 3 số đầu là mã tỉnh hợp lệ (001–096) → không hợp lệ thì ⚠.
5. **Kiểm tra ô ký:** nằm trong trang · không đè lên chữ (so với tọa độ chữ từ pdfjs) · hai ô không chồng nhau · nằm cách cụm "ĐẠI DIỆN BÊN A/B" trong khoảng cho phép. Vi phạm → ⚠.
6. **Phía phát triển:** bộ PDF mẫu kèm JSON kết quả mong đợi. Test tự động chạy trước mỗi lần phát hành, báo số trường đọc đúng / tổng số. Cần user cung cấp PDF mẫu (có thể thay thông tin giả).
7. **Chốt chặn cuối:** màn Xem lại + ô tick "Tôi đã soát".

### 5.7 Bảo mật
- PDF upload chỉ nằm trong thư mục tạm của container, xóa ngay khi xử lý xong hoặc khi user đổi file.
- Log không chứa CCCD, email hay tên đầy đủ (chỉ ID phiên, tên file, mã lỗi).
- Log: `data/logs/app-YYYY-MM-DD.log`, mỗi dòng 1 JSON (pino), 1 file/ngày, tự xóa file > 30 ngày
  (*đề xuất, chờ user chốt số ngày*).
- Màn Cài đặt: hiện số file, dung lượng, ngày cũ nhất · **"Xuất log gửi hỗ trợ"** (zip 7 ngày gần nhất ra Desktop
  – qua tải file trình duyệt) · **"Xóa toàn bộ log"** có hộp xác nhận (user yêu cầu). Xóa log không đụng Lịch sử.
- SQLite chỉ lưu: thời gian, tên file, tên đối tác, 4 số cuối CCCD, trạng thái, danh sách trường đã sửa (chỉ tên trường).

### 5.8 Tài liệu cho user (README)
Viết cho người không rành kỹ thuật, có ảnh chụp màn hình: cài Git (`xcode-select --install`), cấu hình
Git (`user.name`, `user.email`), cài Docker Desktop bản Apple Silicon, clone repo, tạo lối tắt Desktop,
mở / tắt / cập nhật app, truy cập `http://localhost:3000`, xử lý lỗi thường gặp (Docker chưa chạy,
cổng 3000 bị chiếm, macOS chặn file `.command` lần đầu → chuột phải → Mở).

## 6. Để builder tự quyết
- Framework (đề xuất: Node 20 + Fastify, frontend React + Vite build tĩnh do cùng server phục vụ).
- Thư viện còn lại (SQLite: đề xuất `better-sqlite3`).
- Thuật toán tìm ô ký: neo theo cụm từ cấu hình trong `config/signature.json`
  ("ĐẠI DIỆN BÊN A", "ĐẠI DIỆN BÊN B", "Ký và ghi rõ họ tên"...), lấy vùng trống ngay bên dưới.
- Quy tắc extract (regex theo nhãn trong mẫu), cấu trúc mã nguồn, cách viết test.
- Kéo ô ký: chỉ cần đổi vị trí; đổi kích thước là tùy chọn.

## 7. Điều kiện trước khi làm phần đọc PDF
- User cung cấp ≥1 PDF hợp đồng mẫu (đã thay thông tin giả) để xác định nhãn, bố cục trang ký,
  vị trí nhãn hàng/tháng. Các phần khác (Docker, scripts, giao diện, lịch sử) làm trước được.

## 7b. Bổ sung khi làm (21/12/2026, user yêu cầu)
- Lịch sử lưu tên đối tác; giữ lịch sử 12 tháng, log 30 ngày (user chốt).
- Nút copy riêng cho từng phần của tên hợp đồng: tên không dấu, nhãn hàng, tháng (`T11`).
- "Copy tất cả" theo mẫu cố định để dán sang công cụ khác:
  `- Tên tài liệu / - Người ký 1 (KOC): + Họ tên, + Loại ký, + Email, + CMT/CCCD/Số hộ chiếu, + Vị trí ký, + Trang ký,
  + Tọa độ ô ký / - Người ký 2 (Công ty) / - Thông tin phụ`. Tọa độ tính bằng pt, gốc góc trên-trái.
  ⚠ Đoạn này chứa CCCD đầy đủ + email: dán vào công cụ AI bên ngoài là đưa dữ liệu cá nhân ra ngoài máy.
- "Chụp vùng 2 ô ký": cắt vùng quanh 2 ô ký (kèm tiêu đề ĐẠI DIỆN BÊN A/B), copy ảnh vào clipboard hoặc tải PNG.
- Docker image dùng Node 24 LTS (Node 20 đã hết hỗ trợ 04/2026).
- Thời điểm kiểm tra cập nhật gần nhất lưu ở `data/.last-update-check` (epoch giây), không trong settings.json.

- **PDF cuối cùng** (user yêu cầu): nút "Tạo PDF cuối cùng" ở màn Xem lại → file MỚI gồm đủ các trang của PDF gốc
  (pdf-lib, giữ vector/chữ), vẽ khung 2 ô ký theo vị trí đã đặt (tọa độ đổi qua pdf.js `convertToPdfPoint`, đúng cả
  trang xoay/cắt lề). Tên file = tên tài liệu. Lưu bằng tải xuống của trình duyệt → mặc định `~/Downloads`
  (không mount Downloads vào container). Ô tick "Hiện khung ô ký trong PDF", mặc định bật. Thay cho "Tải trang ký (PDF)".

## 8. Quyết định của Claude (user soát khi đọc)
- Lịch sử chỉ ghi khi bấm "Đã tạo xong"; không lưu PDF; chỉ 4 số cuối CCCD.
- "Tắt app" = bấm file Tắt; đóng tab không tắt; giao diện luôn nhắc.
- Mở app chỉ kiểm tra cập nhật khi đã bật và quá 24h; không có tiến trình ngầm.
- `Cập nhật.command` chạy `git pull --ff-only` trước rồi mới pull image.
- Tên không dấu trong tên hợp đồng bỏ họ ("MÁ HỒNG ANH" → HONGANH).
- CCCD che giữa khi hiển thị, nút copy vẫn copy đủ.
- pdf-lib chỉ tạo bản sao có khoanh ô ký, không sửa file gốc.
- App chỉ nghe 127.0.0.1:3000.
