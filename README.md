# PURE Auto eContract

App chạy trên **MacBook (chip Apple M1/M2…)** hoặc **máy Linux (Intel/AMD hoặc ARM)** giúp nhân viên PURE **chuẩn bị hợp đồng KOC trước khi tạo trên MobiFone eContract**:
đọc PDF hợp đồng, lấy thông tin đối tác, kiểm tra lỗi, chỉ ra vị trí 2 ô ký, cho xem lại bản cuối
và **copy từng dòng** (hoặc copy tất cả) để dán sang MobiFone.

- App **không** kết nối MobiFone, **không** ký thay ai. Nhân viên tự tạo hợp đồng và ký eKYC trên MobiFone.
- App chỉ mở được trên chính máy đó: **http://localhost:3000**.

> ### ⚠ Trạng thái hiện tại (v0.3)
> App **đọc dữ liệu thật** trong PDF: tên KOC, email, CCCD, nhãn hàng, tháng, và tự tìm chỗ ký (“ĐẠI DIỆN BÊN A/B”).
> Cách đọc được viết và kiểm tra trên **hợp đồng giả** có nhiều kiểu trình bày; **chưa thử trên hợp đồng thật của PURE**.
> Vì vậy **luôn soát lại từng mục** – nhất là mục có nhãn 🟡 *cần kiểm tra* / 🔴 *thiếu* – trước khi bấm “Đã tạo xong”.
> Gặp hợp đồng đọc sai: gửi dev 1 bản đã che thông tin thật để chỉnh.

---

## Mục lục

1. [Mô hình hệ thống](#1-mô-hình-hệ-thống)
2. [Tính năng & giao diện](#2-tính-năng--giao-diện)
3. [Cài đặt lần đầu trên MacBook M2](#3-cài-đặt-lần-đầu-trên-macbook-m2) · [3b. Trên Linux](#3b-cài-đặt-trên-linux-intelamd-hoặc-arm)
4. [Dùng hằng ngày](#4-dùng-hằng-ngày)
5. [Cập nhật app](#5-cập-nhật-app)
6. [Dữ liệu cá nhân & bảo mật](#6-dữ-liệu-cá-nhân--bảo-mật)
7. [Lỗi thường gặp](#7-lỗi-thường-gặp)
8. [Dành cho dev](#8-dành-cho-dev)

---

## 1. Mô hình hệ thống

![Mô hình hệ thống PURE Auto eContract](docs/images/architecture.svg)

Bản tương tác (bấm vào từng khối để xem chi tiết): [docs/architecture/pure-auto-econtract.html](docs/architecture/pure-auto-econtract.html)

| Thành phần | Chạy ở đâu | Làm gì |
|---|---|---|
| **Lối tắt** `Mở`, `Tắt`, `Cập nhật` | Mac (`.command`) · Linux (`scripts/linux/*.sh`) | Bật/tắt Docker, chạy app, tải bản mới. Không cần gõ lệnh. |
| **Trợ lý cập nhật** (`updater/`) | 1 container Docker nhỏ, cạnh app | Chỉ làm 1 việc khi bấm **Cập nhật ngay**: `git pull` thư mục app, tải bản app mới, chạy lại, bản mới lỗi thì quay về bản cũ. Không mở cổng nào; app nhờ nó qua thư mục `data/.updater`. Chỉ nó có quyền điều khiển Docker, app thì không. |
| **App server** (Fastify + pdf.js + zod) | 1 container Docker | Nhận PDF (chỉ trong RAM), **đọc chữ thật** trong PDF: tên, email, CCCD, nhãn hàng, tháng, người ký, ô ký dưới “ĐẠI DIỆN BÊN A/B”, JSON toàn bộ hợp đồng. Lưu lịch sử và log. Chỉ nghe `127.0.0.1:3000`. |
| **Giao diện** (React + pdf.js + pdf-lib) | Trình duyệt trên máy | Hàng loạt nhiều PDF, vẽ trang, kéo/đổi kích thước ô ký, chọn trang · người ký · loại chữ ký, sửa dữ liệu, copy, tạo PDF cuối cùng. |
| **Thư mục `data/`** | Máy nhân viên (ngoài container) | `history.db` (lịch sử), `settings.json` (cài đặt), `logs/` (nhật ký). Cập nhật app không mất dữ liệu. |
| **Thư mục Tải về** | Máy nhân viên | PDF cuối cùng (tên = tên tài liệu). |
| **GitHub Actions → GHCR** | Internet | Mỗi bản mới (tag `v*`) tự build image cho **amd64** (Intel/AMD) và **arm64** (Apple chip, ARM), gộp thành 1 tag công khai; Docker tự chọn đúng bản. |

Thiết kế chi tiết: [docs/superpowers/specs/2026-12-21-pure-auto-econtract-design.md](docs/superpowers/specs/2026-12-21-pure-auto-econtract-design.md)
· Kế hoạch: [docs/superpowers/plans/2026-12-21-pure-auto-econtract-plan.md](docs/superpowers/plans/2026-12-21-pure-auto-econtract-plan.md)

---

## 2. Tính năng & giao diện

Luồng làm việc:

```
Tải PDF từ Google Docs ─► Kéo thả vào app ─► Soát / sửa / kéo ô ký ─► Xem lại bản cuối
   ─► Tạo PDF cuối cùng (lưu vào Downloads) ─► Upload + copy sang MobiFone eContract
   ─► Bấm “Đã tạo xong” (lưu lịch sử)
```

Ảnh dưới đây chụp từ app thật, chạy với file [hợp đồng mẫu GIẢ](test/fixtures/hop-dong-mau-GIA.pdf).

### 2.1 Màn Xử lý – Upload

![Upload](docs/images/1-upload.png)

- Kéo thả PDF hoặc bấm **Chọn file PDF**. Chỉ nhận `.pdf`, tối đa 20MB mỗi file. Chọn được **nhiều file** (xem 2.1b).
- PDF lỗi hoặc có mật khẩu → báo lỗi rõ ràng (“PDF đang đặt mật khẩu – bỏ mật khẩu rồi tải lại”).
- **Số trang đọc chính xác từ cấu trúc file PDF, không đoán**: đếm 2 lần độc lập (pdf-lib trên server,
  pdf.js trên trình duyệt). Hai số lệch nhau → app chặn lại, yêu cầu tải lại PDF.
- Bên dưới hiện 5 hợp đồng làm gần nhất.

### 2.1b Làm hàng loạt nhiều PDF một lúc

Kéo thả (hoặc chọn) **nhiều file PDF cùng lúc**, tối đa **20 file**. App đọc lần lượt từng file và hiện **Danh sách hợp đồng**:

![Danh sách hợp đồng](docs/images/7-batch-queue.png)

| Trạng thái | Nghĩa |
|---|---|
| ⏳ Đang đọc | App đang đọc file |
| ⛔ Không đọc được | File lỗi / không phải PDF / có mật khẩu – rê chuột vào để xem lý do, bấm ✕ để bỏ |
| ⚠ Cần sửa | Còn lỗi đỏ hoặc chưa chọn CCCD |
| ✅ Sẵn sàng | Hợp lệ, chờ bạn soát và bấm “Đã tạo xong” |
| ✔ Đã xong | Đã lưu lịch sử |

- Bấm vào file nào thì mở file đó. **Mỗi hợp đồng vẫn phải soát riêng** (Kết quả → Xem lại → Đã tạo xong).
- Bấm **Đã tạo xong** → app tự mở hợp đồng chưa làm tiếp theo.
- **＋ Thêm file**: thêm PDF vào lô đang làm. File **trùng tên** với file đã có bị bỏ qua.
- **✕**: bỏ 1 file khỏi danh sách.
- **Tổng kết lô**: bảng toàn bộ lô + nút **Tải tất cả PDF cuối cùng** (mỗi hợp đồng đã xong 1 file, lưu vào Downloads)
  và **Làm lô mới**. Trình duyệt có thể hỏi “cho phép tải nhiều file” → chọn **Cho phép**.

![Tổng kết lô](docs/images/7b-batch-summary.png)

Chỉ có 1 file thì app làm như bình thường, không hiện danh sách.

### 2.2 Màn Kết quả – soát & sửa

![Kết quả](docs/images/2a-result.png)

**App đọc gì, đọc thế nào** (chỉ đọc chữ có sẵn trong PDF, không gửi file ra ngoài):

| Mục | Cách tìm | 🟢 chắc chắn khi | 🟡 cần kiểm tra khi |
|---|---|---|---|
| Bên nào là KOC | Bên (A hoặc B) **không** có “Công ty / TNHH / Mã số thuế” | phân biệt rõ | không phân biệt được → tạm coi Bên B là KOC, hiện cảnh báo |
| Tên đối tác | “Họ và tên / Ông/Bà / Đại diện …” trong mục của KOC, đối chiếu tên dưới chỗ ký | tìm thấy trong mục KOC | chỉ thấy ở chỗ ký |
| CCCD | Số 12 chữ số (kể cả viết cách “012 345 678 901”), bỏ qua số tài khoản / điện thoại / MST | đúng 1 số trong mục KOC | nhiều số → **bạn chọn** (ảnh dưới) |
| Email | Địa chỉ email trong mục KOC (bỏ email công ty) | đúng 1 email trong mục KOC | nhiều email / không nằm trong mục KOC |
| Nhãn hàng | “Nhãn hàng / Thương hiệu / Brand: …” | có nhãn | lấy từ tên file `… - AXE T11.pdf` |
| Tháng | “Tháng thực hiện: …”, “Thời gian thực hiện: tháng 12/2026” | có nhãn | lấy từ tên file, hoặc đoán từ ngày ký |
| Ô ký | Dòng “ĐẠI DIỆN BÊN A / BÊN B” ở trang cuối có chữ này; ô đặt giữa dòng đó và tên in bên dưới | tìm thấy | không thấy → ô đặt tạm ở trang cuối, hiện cảnh báo |

**Toàn bộ hợp đồng → JSON.** Ngoài các mục trên, app đọc cả hợp đồng ra JSON (nút **Copy JSON**, và nằm cuối
**Copy tất cả**): số hợp đồng, ngày lập/hiệu lực, căn cứ, bên công ty (tên, tên gọi tắt, trụ sở, MST, người đại diện,
chức vụ), bên cộng tác viên (họ tên, ngày sinh, CCCD + ngày/nơi cấp, MST, tài khoản ngân hàng, email), nhãn hàng,
công việc, kênh đăng, thù lao, thanh toán, vi phạm, tranh chấp, bản quyền, bảo mật, ký kết, phụ lục.
**Mọi giá trị đều đọc từ PDF**; mục không tìm thấy là `null` – app không tự điền gì. Mục bạn sửa tay (tên, email,
CCCD, người ký) thì JSON dùng giá trị đã sửa. Xem trước ở màn **Xem lại › Toàn bộ dữ liệu hợp đồng (JSON)**.

> ⚠ JSON có thông tin cá nhân (CCCD, tài khoản ngân hàng). Chỉ dán vào công cụ công ty cho phép.

PDF dạng **ảnh scan** (không có chữ): app báo, các mục để trống để gõ tay. Nên tải PDF thẳng từ Google Docs (*Tệp › Tải xuống › PDF*).

Khi có nhiều số CCCD (ví dụ KOC chưa đủ tuổi có người giám hộ), app bắt chọn trước khi đi tiếp:

![Kết quả – chọn CCCD](docs/images/2d-result-pick-cccd.png)

**Bên trái – xem trước PDF**
- Vẽ đúng trang PDF, chuyển trang ◄ ►, phóng to/thu nhỏ 🔍.
- **2 ô ký** được khoanh sẵn: ① KOC (xanh), ② Công ty (cam). **Kéo ô để chỉnh vị trí**; ô đã kéo có dấu ✏️.
- **Chọn trang ký:** ở mục **Vị trí ô ký** (bên phải), mỗi ô có ô chọn **Trang [▾]** → chọn trang muốn ký,
  khung xem trước tự nhảy tới trang đó → **kéo ô** tới chỗ muốn ký. Hai ô có thể nằm ở hai trang khác nhau.
  (Hoặc chuyển ◄ ► tới trang đó rồi bấm **“Đặt ô … vào trang này”** dưới khung xem trước.)
- **Copy ảnh vùng 2 ô ký** / **Tải ảnh vùng 2 ô ký** (xem [2.6](#26-chụp-vùng-2-ô-ký)).

**Bên phải – thông tin copy sang MobiFone** (mỗi dòng có nút 📋 copy riêng)

| Trường | Ghi chú |
|---|---|
| **Tên hợp đồng** | Ghép tự động: `PURE - HDDV - <TÊN KHÔNG DẤU> - <NHÃN HÀNG> T<THÁNG>`, ví dụ `PURE - HDDV - HONGANH - AXE T11`. |
| ├ Tên không dấu | Bỏ dấu, bỏ họ, viết liền: “MÁ HỒNG ANH” → `HONGANH`. Sửa được, có nút copy riêng. |
| ├ Nhãn hàng | Ví dụ `AXE`. Sửa được, có nút copy riêng. |
| └ Tháng | Ví dụ `T11`. Sửa được, có nút copy riêng. |
| **Tên đối tác** | 2 bản, mỗi bản 1 nút copy: `MÁ HỒNG ANH` và `Má Hồng Anh`. |
| **Email** | Kiểm tra đúng định dạng. |
| **CCCD** | Luôn giữ số 0 ở đầu. Hiển thị che `0012••••7890`, bấm 👁 để hiện/sửa. Nút copy vẫn copy đủ 12 số. |
| **Phương thức ký** | Cố định `EKYC`. |
| **Vị trí ô ký** | Chọn **trang** cho từng ô, kéo ô trên trang tới chỗ muốn ký. Mô tả ví dụ “Trang 2 · bên PHẢI · dưới ‘ĐẠI DIỆN BÊN B’”. |

**Nhãn độ tin cậy** cạnh mỗi trường:

| Nhãn | Nghĩa |
|---|---|
| ✅ Chắc chắn | App tìm thấy đúng nhãn (“Số CCCD:”…) và giá trị hợp lệ |
| ⚠ Cần soát | App phải đoán, đọc bằng OCR, hoặc tìm thấy nhiều giá trị |
| ⛔ Sai / thiếu | Bắt buộc sửa |
| ✏️ Đã sửa | Bạn đã sửa so với giá trị app đọc được |

**Có nhiều số CCCD** (ví dụ CCCD của KOC và của người đại diện công ty) → app **không tự chọn**,
liệt kê kèm vị trí để bạn chọn số của KOC.

**Xem app đọc ở đâu:** bấm “Đọc ở: Trang 1, dòng …” → trang PDF nhảy tới đúng chỗ và **tô vàng** dòng app đã đọc.
Tô nhầm chỗ = app đọc sai.

![Tô vàng nguồn dữ liệu](docs/images/2b-result-source-highlight.png)

**Lỗi chặn lại:** email sai, CCCD không đủ 12 số, thiếu nhãn hàng/tháng… → báo đỏ và **khóa** nút “Xem lại bản cuối”.

![Lỗi bị chặn](docs/images/2c-result-errors.png)

### 2.3 Màn Xem lại bản cuối

![Xem lại bản cuối](docs/images/3-review.png)

- **Chỉ xem**, không sửa được. Muốn sửa bấm **Quay lại sửa** (giữ nguyên mọi chỉnh sửa).
- Mục đã sửa có **đã sửa** kèm giá trị cũ, ví dụ `cũ: example@gmail.com`.
- **Tạo PDF cuối cùng**: file PDF **đủ tất cả các trang**, nội dung giữ nguyên (chữ vẫn chọn/copy được),
  có khung 2 ô ký đúng trang, đúng vị trí bạn đã đặt. Tên file = tên tài liệu, ví dụ
  `PURE - HDDV - HONGANH - AXE T11.pdf`, lưu vào **Downloads (Tải về)** như mọi file tải về của trình duyệt.
  - Ô tick **“Hiện khung ô ký trong PDF”** (mặc định bật). Bỏ tick nếu MobiFone tự đặt ô ký,
    vì khung vẽ trong PDF sẽ bị in luôn vào hợp đồng đã ký.
  - File PDF gốc **không bị sửa**; app tạo file mới.
  - Muốn sửa nội dung hợp đồng (tên, CCCD, điều khoản…) → sửa trên Google Docs rồi tải PDF mới vào app.
- **Ảnh trang ký (PNG)**: ảnh các trang có ô ký.
- Phải tick **“Tôi đã soát thông tin và vị trí ký”** thì nút **Đã tạo xong** mới bấm được.
- Bấm **Đã tạo xong** → lưu lịch sử, quay về màn Upload cho hợp đồng tiếp theo.

  **File lưu ở đâu?** App hiện đúng đường dẫn ngay dưới nút, ví dụ `~/Downloads/PURE - HDDV - HONGANH - AXE T11.pdf`
  (`~` = thư mục người dùng của bạn). Cách mở: **Finder** → cột trái bấm **Tải về** (Downloads), hoặc trong Finder bấm
  `⌘ ⌥ L`. Bấm **“Tìm file ở đâu?”** trong app để xem hướng dẫn chi tiết. Trùng tên thì trình duyệt tự thêm “ (1)”.

  ![Đã lưu PDF cuối cùng](docs/images/3b-saved-hint.png)

### 2.4 Copy tất cả

Nút **Copy tất cả** (màn Kết quả và màn Xem lại) copy một đoạn theo mẫu cố định, để dán sang công cụ khác:

```
- Tên tài liệu: PURE - HDDV - HONGANH - AXE T11
- Số trang: 2
- Người ký 1 (KOC – Bên B):
   + Họ tên: MÁ HỒNG ANH
   + Họ tên (viết thường): Má Hồng Anh
   + Loại ký: EKYC
   + Email: example@gmail.com
   + CMT/CCCD/Số hộ chiếu: 001234567890
   + Vị trí ký: Trang 2 · bên PHẢI · dưới “ĐẠI DIỆN BÊN B”
   + Trang ký: 2
   + Tọa độ ô ký: x=345, y=522, rộng=190, cao=76 (đơn vị pt, gốc góc trên-trái, trang rộng=595, cao=842)
- Người ký 2 (Công ty – Bên A):
   + Vị trí ký: Trang 2 · bên TRÁI · dưới “ĐẠI DIỆN BÊN A”
   + Trang ký: 2
   + Tọa độ ô ký: x=60, y=522, rộng=190, cao=76 (đơn vị pt, gốc góc trên-trái, trang rộng=595, cao=842)
- Thông tin phụ:
   + Tên không dấu: HONGANH
   + Nhãn hàng: AXE
   + Tháng: T11
```

> ⚠ **Lưu ý bảo mật:** đoạn này chứa **CCCD đầy đủ và email** của KOC. Dán vào ChatGPT hay công cụ AI bên ngoài
> nghĩa là gửi dữ liệu cá nhân ra khỏi máy công ty. Hãy kiểm tra chính sách của PURE trước khi làm vậy.

### 2.5 Lịch sử

![Lịch sử](docs/images/4-history.png)

- Tìm theo tên đối tác, **không cần gõ dấu** (“hong anh” tìm ra “MÁ HỒNG ANH”).
- Chỉ lưu hợp đồng đã bấm “Đã tạo xong”: thời gian, tên hợp đồng, đối tác, tên file, **4 số cuối CCCD**.
- Không lưu file PDF. Tự xóa bản ghi cũ hơn **12 tháng**.

### 2.6 Chụp vùng 2 ô ký

Bấm **Copy ảnh vùng 2 ô ký** → ảnh dưới đây vào clipboard, dán thẳng vào Zalo/Slack/ChatGPT (⌘V).
Hoặc bấm **Tải ảnh vùng 2 ô ký** để lưu file PNG.

![Vùng 2 ô ký](docs/images/6-signature-area.png)

Nếu 2 ô ký nằm ở 2 trang khác nhau, app ghép thành 1 ảnh (trang trước ở trên).

### 2.7 Cài đặt

![Cài đặt](docs/images/5-settings.png)

- **Kiểm tra bản mới**: hỏi GitHub xem có phiên bản mới không (chỉ khi bấm). Có bản mới thì hiện nút
  **Cập nhật ngay** → hỏi xác nhận → app tự tải bản mới, khởi động lại (khoảng 1 phút), trang tự tải lại.
  Bản mới không chạy được thì **tự quay về bản cũ**. Nếu trợ lý cập nhật chưa chạy (hoặc máy dùng bản tự build),
  app hiện 3 bước lối tắt: **Tắt** → **Cập nhật** → **Mở**.

  | Có bản mới | Hỏi xác nhận |
  |---|---|
  | ![Cập nhật ngay](docs/images/5c-settings-update-now.png) | ![Xác nhận](docs/images/5d-settings-update-confirm.png) |
  | **Đang cập nhật** | **Bản mới lỗi → đã quay về bản cũ** |
  | ![Đang cập nhật](docs/images/5e-settings-update-progress.png) | ![Quay về bản cũ](docs/images/5f-settings-update-rolled-back.png) |
- **Tự cập nhật khi mở app**: mặc định **tắt**. Bật thì chỉ kiểm tra lúc bấm đúp “Mở”, tối đa 1 lần / 24 giờ. Không có chương trình chạy ngầm.
- **Nhật ký (log)**: hiện số file, dung lượng, ngày cũ nhất. Tự xóa log cũ hơn **30 ngày**.
  - **Xuất log gửi hỗ trợ**: tải file `.zip` log 7 ngày gần nhất để gửi dev khi app lỗi.
  - **Xóa toàn bộ log**: có hỏi lại trước khi xóa. **Không** xóa lịch sử.

![Xác nhận xóa log](docs/images/5b-settings-delete-log.png)

Thanh vàng dưới cùng luôn nhắc: *“Làm xong nhớ bấm đúp ‘Tắt PURE eContract’ trên Desktop để tắt hẳn app.”*

---

## 3. Cài đặt lần đầu trên MacBook M2

Chỉ làm **1 lần** cho mỗi máy, khoảng 15–20 phút. Cần Internet và mật khẩu đăng nhập máy Mac.

### Bước 1 – Mở Terminal

Bấm `⌘ Command` + `Space`, gõ **Terminal**, bấm `Enter`. Một cửa sổ chữ trắng/đen hiện ra.
Ở các bước dưới, **copy từng dòng lệnh**, dán vào Terminal (`⌘V`) rồi bấm `Enter`.

### Bước 2 – Cài Git

```bash
xcode-select --install
```

Một hộp thoại hiện ra → bấm **Install** (Cài đặt) → **Agree** → chờ 5–10 phút tới khi báo xong.
Nếu báo *“command line tools are already installed”* là máy đã có sẵn, sang bước tiếp.

Kiểm tra:

```bash
git --version
```

Thấy dạng `git version 2.x.x` là được.

### Bước 3 – Cấu hình Git

Thay tên và email của bạn vào:

```bash
git config --global user.name "Ten Cua Ban"
git config --global user.email "email-cua-ban@pure.vn"
```

### Bước 4 – Cài Docker Desktop

1. Vào **https://www.docker.com/products/docker-desktop/** → bấm **Download for Mac – Apple Silicon**
   (máy M1/M2/M3/M4 đều chọn **Apple Silicon**, không chọn Intel).
2. Mở file `Docker.dmg` vừa tải → kéo biểu tượng **Docker** vào thư mục **Applications**.
3. Mở **Docker** trong Applications → bấm **Accept** điều khoản → có thể bấm **Skip** phần đăng nhập/khảo sát.
4. Chờ biểu tượng cá voi 🐳 trên thanh menu đứng yên là xong.

> Docker Desktop miễn phí cho công ty **dưới 250 nhân viên và dưới 10 triệu USD doanh thu/năm**.
> Lớn hơn thì cần mua bản quyền – PURE tự xác nhận.

### Bước 5 – Tải app về máy

```bash
cd ~/Downloads
git clone https://github.com/MarcuXNg/PURE-Auto-eContract.git
```

App nằm ở **Downloads (Tải về) › PURE-Auto-eContract**.

> ⚠ Khi dọn thư mục Downloads, **đừng xóa thư mục `PURE-Auto-eContract`**: trong đó có app và lịch sử hợp đồng
> (`data/`). Lỡ xóa thì clone lại theo bước này và chạy lại Bước 6; lịch sử cũ sẽ mất.

### Bước 6 – Tạo nút bấm trên Desktop

1. Mở **Finder** → **Downloads** (Tải về) → **PURE-Auto-eContract** → **scripts**.
2. **Chuột phải** vào **`Cài lối tắt Desktop.command`** → chọn **Mở (Open)**.
3. Lần đầu macOS có thể cảnh báo *“không thể xác minh nhà phát triển”*:
   - Bấm **Mở / Open** nếu có nút đó, **hoặc**
   - Vào **System Settings › Privacy & Security**, kéo xuống, bấm **Open Anyway**, rồi làm lại bước 2.
4. Xong, trên Desktop có 3 nút:

| Nút | Dùng khi |
|---|---|
| **Mở PURE eContract** | Bắt đầu làm việc |
| **Tắt PURE eContract** | Làm xong |
| **Cập nhật** | Muốn lên bản mới |

### Bước 7 – Mở app lần đầu

Bấm đúp **Mở PURE eContract** trên Desktop. Lần đầu app tự tải về (1–3 phút), rồi trình duyệt tự mở
**http://localhost:3000**. Từ lần sau chỉ mất vài giây.

---

## 3b. Cài đặt trên Linux (Intel/AMD hoặc ARM)

App chạy y hệt trên Linux: Docker tự tải đúng bản cho chip của máy (**amd64** cho Intel/AMD, **arm64** cho ARM).
Đã thử trên Ubuntu 22.04/24.04; các bản Linux khác có Docker cũng dùng được.

**Bước 1 – Cài Git và Docker Engine** (mở *Terminal*: `Ctrl + Alt + T`):

```bash
sudo apt update && sudo apt install -y git curl
curl -fsSL https://get.docker.com | sudo sh      # cài Docker Engine + Docker Compose (script chính thức của Docker)
sudo usermod -aG docker $USER                     # cho tài khoản của bạn dùng Docker không cần sudo
```

Sau lệnh cuối, **đăng xuất rồi đăng nhập lại** (hoặc khởi động lại máy). Kiểm tra: `docker run --rm hello-world`
hiện “Hello from Docker!” là được. (Dùng Docker Desktop for Linux thay vì Docker Engine cũng được.)

**Bước 2 – Tải app về** (giống Mac, đặt trong thư mục Tải về):

```bash
cd ~/Downloads
git clone https://github.com/MarcuXNg/PURE-Auto-eContract.git
cd PURE-Auto-eContract
```

⚠ **Không xóa / đổi tên thư mục này** – lịch sử, cài đặt, log nằm trong `data/` bên trong nó.

**Bước 3 – Tạo lối tắt**:

```bash
bash scripts/linux/cai-loi-tat.sh
```

Tạo 3 lối tắt **PURE eContract – Mở / Tắt / Cập nhật** trong menu ứng dụng (phím ⊞ rồi gõ “PURE”) và trên
Desktop. Trên Desktop Ubuntu, lần đầu bấm chuột phải từng lối tắt → **Allow Launching**.

**Dùng hằng ngày / cập nhật** – giống Mac, hoặc gõ lệnh:

| Việc | Lối tắt | Lệnh |
|---|---|---|
| Mở app | PURE eContract – Mở | `bash scripts/linux/mo.sh` |
| Tắt app | PURE eContract – Tắt | `bash scripts/linux/tat.sh` |
| Cập nhật | PURE eContract – Cập nhật | `bash scripts/linux/cap-nhat.sh` |

Khác Mac một chút:
- Docker Engine trên Linux là **dịch vụ hệ thống**: nếu Docker chưa chạy, lối tắt “Mở” sẽ hỏi **mật khẩu máy** để bật.
- “Tắt” tắt hẳn app; Docker Engine vẫn là dịch vụ của máy (gần như không tốn tài nguyên khi không chạy app).
  Muốn tắt cả Docker: `sudo systemctl stop docker docker.socket`. (Docker Desktop for Linux thì được tắt luôn như trên Mac.)
- File PDF cuối cùng lưu vào thư mục **Tải về / Downloads** của trình duyệt (`~/Downloads` hoặc `~/Tải về`).

**Lỗi hay gặp trên Linux**

| Thấy | Làm |
|---|---|
| `permission denied … docker.sock` | Chạy `sudo usermod -aG docker $USER`, đăng xuất rồi đăng nhập lại |
| Bấm lối tắt không có gì | Chuột phải → **Allow Launching**; hoặc chạy lệnh trong bảng trên |
| `no matching manifest for linux/…` | Máy chưa có bản mới nhất: chạy `bash scripts/linux/cap-nhat.sh` (bản ≥ 0.4.0 có cả amd64 và arm64) |

## 4. Dùng hằng ngày

1. Bấm đúp **Mở PURE eContract** trên Desktop → trình duyệt tự mở app.
   (Nếu không tự mở: mở Safari/Chrome, gõ **localhost:3000**.)
2. Trên Google Docs: **File › Download › PDF Document (.pdf)**.
3. Kéo file PDF vào app → soát, sửa, kéo ô ký nếu cần → **Xem lại bản cuối**.
4. Bấm **Tạo PDF cuối cùng** → file nằm trong **Downloads**.
   Upload file đó lên MobiFone eContract, copy từng dòng sang, đặt 2 ô ký theo vị trí app chỉ.
5. Tick **“Tôi đã soát”** → **Đã tạo xong**.
6. Làm xong cả ngày: bấm đúp **Tắt PURE eContract** → app và Docker Desktop tắt hẳn, không còn chạy ngầm.

---

## 5. Cập nhật app

- **Cách 1 – trong app (nhanh nhất):** **Cài đặt › Kiểm tra bản mới › Cập nhật ngay**. App tự `git pull`, tải bản
  mới, khởi động lại và tải lại trang; bản mới lỗi thì tự quay về bản cũ. Giống hệt 3 lối tắt Tắt → Cập nhật → Mở,
  nhưng không phải rời app. *Lần đầu lên bản có nút này phải dùng Cách 2 một lần* (để lấy trợ lý cập nhật).
- **Cách 2 – lối tắt:** tắt app, bấm đúp **Cập nhật** trên Desktop. Cửa sổ báo `Đã cập nhật: 0.1.0 → 0.2.0`
  hoặc `Bạn đang dùng bản mới nhất`.
- **Cách 3 – tự động khi mở:** vào **Cài đặt** → bật **Tự cập nhật khi mở app**. Lúc bấm “Mở”, nếu đã quá 24 giờ
  từ lần kiểm tra trước, app tự tải bản mới. Không có gì chạy ngầm ngoài lúc đó.

Lịch sử, cài đặt và log **không mất** khi cập nhật.

---

## 6. Dữ liệu cá nhân & bảo mật

| Dữ liệu | Lưu ở đâu | Lưu bao lâu |
|---|---|---|
| File PDF | **Không lưu.** Chỉ nằm trong RAM lúc đọc, xóa ngay sau đó | 0 |
| CCCD đầy đủ, email | **Không lưu** ở đâu cả | 0 |
| Lịch sử (tên hợp đồng, tên đối tác, tên file, **4 số cuối CCCD**) | `data/history.db` trên máy | 12 tháng |
| Log kỹ thuật (thời gian, bước xử lý, mã lỗi, tên file) | `data/logs/app-YYYY-MM-DD.log` | 30 ngày |
| Cài đặt | `data/settings.json` | – |

- App chỉ mở được trên chính máy đó (`127.0.0.1`), máy khác trong mạng **không** truy cập được.
- App **không gửi dữ liệu đi đâu**. Không có thống kê, không kết nối MobiFone.
- Thư mục `data/` không bao giờ được đưa lên GitHub (đã chặn trong `.gitignore`).
- Repo có chặn commit file PDF ngoài `test/fixtures/` (chỉ chứa hợp đồng **giả**).

---

## 7. Lỗi thường gặp

| Hiện tượng | Cách xử lý |
|---|---|
| “Chưa cài Docker Desktop” | Làm lại [Bước 4](#bước-4--cài-docker-desktop). |
| “Docker chưa bật được sau 90 giây” | Mở **Docker** trong Applications, chờ cá voi 🐳 đứng yên, bấm “Mở” lại. |
| “Cổng 3000 đang bị chương trình khác dùng” | Tắt chương trình đó, hoặc khởi động lại máy rồi bấm “Mở”. |
| macOS chặn file `.command` | **Chuột phải › Mở**, hoặc **System Settings › Privacy & Security › Open Anyway**. |
| Trình duyệt không tự mở | Tự gõ **localhost:3000** vào Safari/Chrome. |
| Trang báo “Không kết nối được app” | Bấm đúp **Tắt** rồi **Mở** lại. |
| App lỗi lạ | **Cài đặt › Xuất log gửi hỗ trợ**, gửi file zip cho dev. |

---

## 8. Dành cho dev

**Công nghệ:** Node 24 (Docker) / ≥20 (dev) · TypeScript · Fastify 5 · React 19 + Vite · pdfjs-dist · pdf-lib · zod 4 ·
better-sqlite3 · pino · Vitest · Playwright (**chỉ để test giao diện và chụp ảnh README**, không có trong image).

```
shared/   zod schema + quy tắc kiểm tra dùng chung (CCCD luôn là string)
server/   Fastify API: /api/extract, /api/history, /api/settings, /api/logs
web/      React UI: Upload, Kết quả, Xem lại, Lịch sử, Cài đặt
scripts/  File bấm đúp cho nhân viên + tạo PDF mẫu giả
test/     fixtures (PDF GIẢ) + e2e UI flow
docs/     thiết kế, kế hoạch, sơ đồ, ảnh chụp
```

```bash
npm install
npm run dev            # server :3000 + Vite :5173 (mở http://127.0.0.1:5173)
npm test               # unit + API tests (gồm test log không chứa CCCD/email/tên)
npm run build && npm start
npm run test:ui        # cần app đang chạy ở :3000
npm run screenshots    # chụp lại ảnh cho README
npm run sample-pdf     # tạo lại test/fixtures/hop-dong-mau-GIA.pdf

# Build image tại chỗ thay vì pull từ GHCR
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
```

**Phát hành bản mới:**

```bash
npm version patch            # hoặc minor
git push --follow-tags       # tag v* → GitHub Actions build arm64 → ghcr.io/marcuxng/pure-auto-econtract
```

Lần phát hành đầu: vào **GitHub › Packages › pure-auto-econtract › Package settings** → đặt **Public**,
để máy nhân viên tải được mà không cần đăng nhập.

**Còn lại** (cần PDF hợp đồng mẫu – xem [kế hoạch](docs/superpowers/plans/2026-12-21-pure-auto-econtract-plan.md)):
đọc dữ liệu thật bằng pdfjs + OCR tiếng Việt (giai đoạn 7), tự tìm ô ký theo “ĐẠI DIỆN BÊN A/B” (giai đoạn 8),
bộ test độ chính xác (giai đoạn 10), nghiệm thu trên máy thật (giai đoạn 11).
