# PURE Auto eContract – phác thảo giao diện (bản đầu)

> Bản phác thảo ASCII dùng lúc thiết kế (21/12/2026). Giao diện thật: xem ảnh chụp trong [README](../README.md).

App web chạy trên MacBook (localhost). Đọc PDF hợp đồng KOC, lấy thông tin đối tác,
tìm vị trí ô ký, hiện bảng thông tin để user **tự copy sang MobiFone eContract**.

App **không** kết nối MobiFone, **không** ký thay ai.

---

## Luồng sử dụng

```
Tải PDF từ Google Docs ──► Kéo thả vào app ──► Kiểm tra thông tin + xem vị trí ký
        ──► Sửa nếu sai ──► Xem lại bản cuối ──► Copy sang MobiFone eContract
        ──► Bấm "Đã tạo xong" (lưu lịch sử)
```

Truy cập: mở trình duyệt, vào **http://localhost:3000**

---

## Màn hình 1 – Upload

```
┌──────────────────────────────────────────────────────────────────────┐
│  PURE Auto eContract                          [ Xử lý ]  [ Lịch sử ] │
├──────────────────────────────────────────────────────────────────────┤
│                                                                      │
│      ┌──────────────────────────────────────────────────────────┐    │
│      │                                                          │    │
│      │                         📄                               │    │
│      │                                                          │    │
│      │          Kéo thả file PDF hợp đồng vào đây               │    │
│      │                        hoặc                              │    │
│      │                  [  Chọn file PDF  ]                     │    │
│      │                                                          │    │
│      │          Chỉ nhận .pdf · tối đa 20MB                     │    │
│      └──────────────────────────────────────────────────────────┘    │
│                                                                      │
│      Gần đây:                                                        │
│      • Hop-dong-KOC-NguyenVanA.pdf     hôm nay 09:12   ✅ Đã xong    │
│      • Hop-dong-KOC-TranThiB.pdf       hôm qua 16:40   ✅ Đã xong    │
│                                                                      │
└──────────────────────────────────────────────────────────────────────┘
```

Khi đang đọc file:

```
│      ⏳ Đang đọc Hop-dong-KOC.pdf ...  (trang 3/5)                    │
│      ▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░                                            │
```

---

## Màn hình 2 – Kết quả (dữ liệu hợp lệ)

Bên trái: xem trước trang ký, ô ký được khoanh màu. Bên phải: thông tin để copy.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│  PURE Auto eContract                                  [ Xử lý ]  [ Lịch sử ] │
├──────────────────────────────────────────────────────────────────────────────┤
│  📄 HDDV-HongAnh-AXE.pdf  ·  5 trang                       [ Đổi file khác ] │
│  ✅ Dữ liệu hợp lệ – sẵn sàng tạo trên MobiFone                              │
├─────────────────────────────────────┬────────────────────────────────────────┤
│  XEM TRƯỚC TRANG KÝ                 │  THÔNG TIN COPY SANG MOBIFONE          │
│                                     │                                        │
│  ◄ Trang 5 / 5 ►        [ 🔍+ 🔍- ] │  Tên hợp đồng                          │
│  ┌───────────────────────────────┐  │  PURE - HDDV - HONGANH - AXE T11 [📋] │
│  │  XÁC NHẬN HỢP ĐỒNG            │  │    Tên không dấu [HONGANH ]            │
│  │                               │  │    Nhãn hàng     [AXE     ]            │
│  │  ĐẠI DIỆN BÊN A  ĐẠI DIỆN BÊN B│  │    Tháng         [T11     ]            │
│  │  (Công ty)       (KOC)        │  │                                        │
│  │ ┏━━━━━━━━━━┓   ┏━━━━━━━━━━┓   │  │  Tên đối tác (VIẾT HOA)                │
│  │ ┃    ②     ┃   ┃    ①     ┃   │  │  MÁ HỒNG ANH                     [📋] │
│  │ ┃ Công ty  ┃   ┃   KOC    ┃   │  │  Tên đối tác (Hoa chữ đầu)             │
│  │ ┗━━━━━━━━━━┛   ┗━━━━━━━━━━┛   │  │  Má Hồng Anh                     [📋] │
│  │   PURE          Má Hồng Anh   │  │                                        │
│  └───────────────────────────────┘  │  Email                                 │
│                                     │  example@gmail.com               [📋] │
│  ① ô xanh = KOC ký                  │                                        │
│  ② ô cam  = Công ty ký              │  CCCD                                  │
│                                     │  0012••••7890                👁  [📋] │
│  Ô sai chỗ? Kéo ô để chỉnh lại.     │                                        │
│                                     │  Phương thức ký                        │
│                                     │  EKYC                            [📋] │
│                                     │ ────────────────────────────────────── │
│                                     │  VỊ TRÍ Ô KÝ (đặt tay trên MobiFone)   │
│                                     │  ① KOC     : Trang 5 · bên PHẢI        │
│                                     │  ② Công ty : Trang 5 · bên TRÁI        │
│                                     │                                        │
│                                     │  [ Copy tất cả ] [ Xem lại bản cuối ► ]│
└─────────────────────────────────────┴────────────────────────────────────────┘
```

- **📋 Copy:** mỗi dòng dữ liệu có nút copy riêng. Bấm → hiện "Đã copy ✓" 2 giây.
- **Tên hợp đồng** ghép tự động: `PURE - HDDV - <tên không dấu> - <nhãn hàng> T<tháng>`.
  App điền sẵn 3 phần nhỏ nếu đọc được trong PDF; phần nào không đọc được thì để trống, viền vàng, user gõ vào.
  Sửa phần nhỏ → tên hợp đồng đổi theo ngay.
- **Tên đối tác** hiện 2 bản: VIẾT HOA và Hoa Chữ Đầu, mỗi bản 1 nút copy.
- **Phương thức ký:** cố định EKYC.
- **👁 CCCD:** mặc định hiện `0123••••8901`, bấm 👁 mới hiện đủ. Nút Copy vẫn copy đủ 12 số.
- **Sửa tay:** bấm vào giá trị nào cũng sửa được (khi app đọc sai). Ô đã sửa có chấm ✏️.
- **Xem trước cập nhật ngay:** kéo ô ký hoặc sửa tên → khung xem trước bên trái đổi theo liền.
- **Xem lại bản cuối ►:** sang Màn hình 3.

---

## Màn hình 2b – Kết quả (dữ liệu lỗi)

App **chặn**, không cho sang bước Xem lại khi còn lỗi đỏ.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│  📄 Hop-dong-KOC-LeVanC.pdf  ·  4 trang                    [ Đổi file khác ] │
│  ⛔ Có 2 lỗi cần kiểm tra trước khi tạo hợp đồng                              │
├─────────────────────────────────────┬────────────────────────────────────────┤
│  XEM TRƯỚC TRANG KÝ                 │  Tên đối tác                           │
│  ...                                │  Lê Văn C                     [📋 Copy]│
│                                     │                                        │
│                                     │  Email                                 │
│                                     │  levanc@gmail                ⛔        │
│                                     │  └ Email sai định dạng – sửa tay       │
│                                     │                                        │
│                                     │  CCCD                                  │
│                                     │  01234567                    ⛔        │
│                                     │  └ CCCD phải đủ 12 số (đang có 8)      │
│                                     │                                        │
│                                     │  ⚠ Không tìm thấy ô ký Công ty.        │
│                                     │    Kéo ô ② vào đúng chỗ trên trang.    │
│                                     │                                        │
│                                     │        [ Xem lại bản cuối ► ]          │
│                                     │              (đang khóa)               │
└─────────────────────────────────────┴────────────────────────────────────────┘
```

Mức cảnh báo:
- ⛔ **Đỏ – chặn:** thiếu tên, email sai, CCCD không đủ 12 số.
- ⚠ **Vàng – nhắc:** không tự tìm được ô ký (user kéo tay), PDF dạng ảnh scan (đọc bằng OCR, cần soát kỹ).

---

## Màn hình 3 – Xem lại bản cuối (sau khi sửa)

Hiện **đúng những gì sẽ nhập vào MobiFone**, sau mọi chỉnh sửa. Dòng nào user đã sửa
thì ghi rõ giá trị cũ → mới, để soát lại lần cuối.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│  PURE Auto eContract                                  [ Xử lý ]  [ Lịch sử ] │
├──────────────────────────────────────────────────────────────────────────────┤
│  XEM LẠI BẢN CUỐI  ·  Hop-dong-KOC-LeVanC.pdf                                │
│  ✅ Không còn lỗi  ·  ✏️ Bạn đã sửa 3 mục                                     │
├─────────────────────────────────────┬────────────────────────────────────────┤
│  TRANG KÝ – VỊ TRÍ CUỐI CÙNG        │  THÔNG TIN CUỐI CÙNG                   │
│                                     │                                        │
│  ◄ Trang 4 / 4 ►        [ 🔍+ 🔍- ] │  Tên hợp đồng                          │
│  ┌───────────────────────────────┐  │  Hợp đồng KOC - Lê Văn C      [📋 Copy]│
│  │  XÁC NHẬN HỢP ĐỒNG            │  │                                        │
│  │                               │  │  Tên đối tác                           │
│  │  ĐẠI DIỆN BÊN A  ĐẠI DIỆN BÊN B│  │  Lê Văn C                     [📋 Copy]│
│  │ ┏━━━━━━━━━━┓   ┏━━━━━━━━━━┓   │  │                                        │
│  │ ┃ ② ✏️     ┃   ┃    ①     ┃   │  │  Email                        ✏️ đã sửa│
│  │ ┃ Công ty  ┃   ┃   KOC    ┃   │  │  levanc@gmail.com             [📋 Copy]│
│  │ ┗━━━━━━━━━━┛   ┗━━━━━━━━━━┛   │  │  └ cũ: levanc@gmail                    │
│  │   PURE          Lê Văn C      │  │                                        │
│  └───────────────────────────────┘  │  CCCD                         ✏️ đã sửa│
│                                     │  0123••••5678          👁  [📋 Copy]  │
│  ① KOC     : Trang 4 · bên PHẢI     │  └ cũ: 01234567 (thiếu 4 số)           │
│  ② Công ty : Trang 4 · bên TRÁI ✏️  │                                        │
│     (bạn đã kéo lại vị trí)         │ ────────────────────────────────────── │
│                                     │  ☐ Tôi đã soát thông tin và vị trí ký  │
│  [ ⬇ Tải ảnh trang ký ]             │                                        │
│                                     │  [ ◄ Quay lại sửa ]                    │
│                                     │  [ Copy tất cả ]  [ ✅ Đã tạo xong ]   │
└─────────────────────────────────────┴────────────────────────────────────────┘
```

- **Chỉ đọc:** màn này không sửa được. Muốn sửa bấm **◄ Quay lại sửa** (giữ nguyên mọi chỉnh sửa).
- **✏️ đã sửa:** đánh dấu mục user đổi so với app đọc được, kèm giá trị cũ. Ô ký kéo lại cũng có ✏️.
- **⬇ Tải ảnh trang ký:** lưu ảnh trang ký có khoanh ô, mở cạnh MobiFone để đặt ô ký cho đúng.
- **✅ Đã tạo xong:** chỉ bấm được khi đã tick ô "Tôi đã soát". Lưu lịch sử, về màn hình Upload.

---

## Kiểm tra app đọc đúng hay sai

### a) Bấm vào dòng nào → xem app đọc nó ở đâu trong PDF

```
┌─────────────────────────────────────┬────────────────────────────────────────┐
│  ◄ Trang 1 / 5 ►                    │                                        │
│  ┌───────────────────────────────┐  │  CCCD                    ✅ Chắc chắn  │
│  │ BÊN B (KOC)                   │  │  0012••••7890            👁  [📋]     │
│  │ Họ và tên: MÁ HỒNG ANH        │  │  └ Đọc ở: Trang 1, dòng "Số CCCD:"     │
│  │ ┌───────────────────────────┐ │  │    ◄── đang tô vàng bên trái           │
│  │ │Số CCCD: 001234567890      │◄┼──┤                                        │
│  │ └───────────────────────────┘ │  │                                        │
│  │ Email: example@gmail.com      │  │                                        │
│  └───────────────────────────────┘  │                                        │
└─────────────────────────────────────┴────────────────────────────────────────┘
```

Bấm vào một trường thì khung bên trái nhảy tới đúng trang và tô vàng chỗ app đã đọc.
Tô nhầm chỗ tức là app đọc sai.

### b) Mỗi trường có nhãn độ tin cậy

| Nhãn | Nghĩa | User làm gì |
|---|---|---|
| ✅ Chắc chắn | Tìm thấy đúng nhãn ("Số CCCD:", "Email:") và giá trị hợp lệ | Liếc qua |
| ⚠ Cần soát | Đoán không theo nhãn, đọc bằng OCR, hoặc tìm thấy nhiều giá trị | Bấm xem chỗ tô vàng, soát kỹ |
| ⛔ Không tìm thấy / sai | Thiếu hoặc không hợp lệ | Phải sửa tay |

### c) Nhiều giá trị giống nhau → bắt user chọn

```
│  CCCD                                          ⚠ Tìm thấy 2 số          │
│  ( ) 001234567890   – Trang 1, mục BÊN B  (KOC)            [Xem]        │
│  ( ) 079085001122   – Trang 1, mục BÊN A  (Đại diện công ty) [Xem]      │
│  → Chọn số của KOC                                                       │
```

### d) Ô ký đặt có đúng chỗ không

```
│  ① KOC     : Trang 5 · bên PHẢI   ✅ ngay dưới "ĐẠI DIỆN BÊN B"         │
│  ② Công ty : Trang 5 · bên TRÁI   ⚠ ô đang đè lên chữ – kéo xuống thấp hơn│
```

App tự kiểm tra: ô có nằm trong trang không, có đè lên chữ không, hai ô có chồng nhau không,
có nằm gần cụm "ĐẠI DIỆN BÊN A/B" không.

---

## Màn hình 4 – Lịch sử

```
┌──────────────────────────────────────────────────────────────────────┐
│  PURE Auto eContract                          [ Xử lý ]  [ Lịch sử ] │
├──────────────────────────────────────────────────────────────────────┤
│  🔍 Tìm theo tên đối tác...                                         │
│                                                                      │
│  Thời gian        File                       Đối tác       CCCD      │
│  ───────────────────────────────────────────────────────────────────│
│  21/12 09:12      Hop-dong-KOC-NguyenVanA    Nguyễn Văn A  ••••8901 ✅│
│  20/12 16:40      Hop-dong-KOC-TranThiB      Trần Thị B    ••••4412 ✅│
│                                                                      │
│  Chỉ lưu hợp đồng đã bấm "Đã tạo xong". Chỉ lưu 4 số cuối CCCD.     │
│  Không lưu file PDF.                                                 │
└──────────────────────────────────────────────────────────────────────┘
```

---

## Màn hình 5 – Cài đặt

```
┌──────────────────────────────────────────────────────────────────────┐
│  PURE Auto eContract                [ Xử lý ] [ Lịch sử ] [ ⚙ Cài đặt ]│
├──────────────────────────────────────────────────────────────────────┤
│  CẬP NHẬT                                                            │
│  Phiên bản hiện tại: v1.0.0                                          │
│  [  ] Tự cập nhật khi mở app (tối đa 1 lần / 24 giờ)                 │
│                                                                      │
│  NHẬT KÝ (LOG)                                                       │
│  12 file · 3,4 MB · cũ nhất 21/11/2026                               │
│  Tự xóa log cũ hơn 30 ngày.                                          │
│  [ ⬇ Xuất log gửi hỗ trợ ]   [ 🗑 Xóa toàn bộ log ]                  │
└──────────────────────────────────────────────────────────────────────┘
```

Bấm **🗑 Xóa toàn bộ log** → hỏi lại:

```
        ┌──────────────────────────────────────────────┐
        │  Xóa toàn bộ 12 file log (3,4 MB)?           │
        │  Không khôi phục được. Lịch sử hợp đồng      │
        │  KHÔNG bị xóa.                               │
        │                                              │
        │              [ Hủy ]   [ Xóa ]               │
        └──────────────────────────────────────────────┘
```

- Log nằm ở `data/logs/app-YYYY-MM-DD.log`, mỗi dòng là 1 sự kiện dạng JSON, **không chứa CCCD, email, tên**.
- Xóa log không ảnh hưởng Lịch sử.

---

## Cài đặt & chạy

> Chưa viết – chờ chốt phương án chạy (Node.js trực tiếp hay Docker).
> Sẽ gồm: cài Git, cấu hình Git, clone code, cài đặt trên Mac M2, chạy app, mở http://localhost:3000.
