# PURE Auto eContract – Kế hoạch triển khai

Thiết kế: [2026-12-21-pure-auto-econtract-design.md](../specs/2026-12-21-pure-auto-econtract-design.md) (đã duyệt 2026-12-21)
Giao diện: [README.md](../../../README.md)

## Tổng quan

**Tiến độ 21/12/2026:** giai đoạn 0–6 xong (v0.1, extract còn là dữ liệu giả). Chưa thử container trên Mac vì Docker Desktop máy dev bị treo; image được build + chạy thử trong CI (`ci.yml` job `docker`).

| Giai đoạn | Nội dung | Cần PDF mẫu? | Kết quả user thấy được |
|---|---|---|---|
| 0 ✅ | Khởi tạo repo | Không | Repo GitHub công khai |
| 1 ✅ | Docker + server tối thiểu | Không | `http://localhost:3000` hiện trang "Hello" |
| 2 ✅ | File bấm đúp Mở / Tắt / Cập nhật | Không | Bấm đúp là mở app, không cần Terminal |
| 3 ✅ | Tự build image khi ra bản mới (CI) | Không | Có thể cập nhật bằng nút |
| 4 ✅ | Giao diện đủ 5 màn hình (dữ liệu giả) | Không | Click thử toàn bộ luồng |
| 5 ✅ | Lịch sử (SQLite) | Không | Màn Lịch sử hoạt động |
| 6 ✅ | Hướng dẫn cài đặt cho user | Không | README cài từ đầu trên Mac M2 |
| 7 | Đọc PDF + trích dữ liệu | **Có** | Upload PDF thật ra dữ liệu thật |
| 8 | Tìm ô ký + kéo chỉnh | **Có** | Ô ký tự khoanh đúng chỗ |
| 9 | Màn Xem lại + xuất trang ký | Có | Tải PNG/PDF trang ký |
| 10 | Bộ test độ chính xác + bảo mật | Có | Báo cáo % đọc đúng |
| 11 | Nghiệm thu trên máy M2 thật | Có | Nhân viên dùng thử, ra v1.0.0 |

Giai đoạn 0–6 làm ngay được. Giai đoạn 7 trở đi phải chờ PDF mẫu (đã thay thông tin giả).

**Công nghệ** (thiết kế mục 5.5 và 6): Node 20 + TypeScript, Fastify (server), React + Vite (giao diện),
pdfjs-dist, pdf-lib, tesseract.js (+ `vie.traineddata`), zod, better-sqlite3, Vitest (test),
Playwright **chỉ để test giao diện**, không dùng để thao tác MobiFone.

---

## Giai đoạn 0 – Khởi tạo repo

- [ ] `git init`, commit thiết kế, kế hoạch và README phác thảo.
- [ ] Cấu trúc thư mục:
  ```
  pure-auto-econtract/
  ├── server/            # Fastify: API, đọc PDF, OCR, SQLite
  │   └── src/{index,pdf,extract,signature,validate,history,settings,log}.ts
  ├── web/               # React + Vite: 5 màn hình
  ├── shared/            # zod schema dùng chung (ContractData, SignatureBox...)
  ├── config/signature.json   # cụm từ neo tìm ô ký + nhãn trích dữ liệu
  ├── scripts/           # các file .command
  ├── test/fixtures/     # PDF mẫu GIẢ + JSON kết quả mong đợi
  ├── data/              # (gitignore) SQLite + settings.json – mount vào container
  ├── Dockerfile
  ├── docker-compose.yml
  └── .github/workflows/release.yml
  ```
- [ ] `.gitignore`: `data/`, `node_modules/`, `*.pdf` (trừ `test/fixtures/**`), `.env`.
- [ ] Thêm pre-commit check: chặn commit PDF nằm ngoài `test/fixtures/`.
- [ ] Tạo repo GitHub **công khai**, push lên.

**Xong khi:** repo trên GitHub có thiết kế, README, khung thư mục.

## Giai đoạn 1 – Docker + server tối thiểu

- [ ] Monorepo npm workspaces (`server`, `web`, `shared`), TypeScript strict.
- [ ] Fastify: `GET /health` → `{ok, version}`. Phục vụ file tĩnh build từ `web/`.
- [ ] `Dockerfile` nhiều tầng, base `node:20-bookworm-slim`, `--platform=linux/arm64`:
  - tầng build: cài deps, build `web` và `server`, build native `better-sqlite3`.
  - tầng chạy: chỉ copy `dist` + `node_modules` production + `vie.traineddata`, chạy user không phải root.
  - `HEALTHCHECK` gọi `/health`.
- [ ] `docker-compose.yml`: image GHCR, `ports: "127.0.0.1:3000:3000"`, `volumes: ./data:/app/data`,
  `restart: "no"`, `tmpfs: /tmp` (PDF tạm nằm trong RAM, tắt là mất).
- [ ] Thêm `docker-compose.dev.yml` dùng `build: .` để dev build tại chỗ.

**Xong khi:** trên Mac M2 chạy `docker compose -f docker-compose.dev.yml up` → mở `localhost:3000` thấy trang,
từ máy khác trong mạng **không** truy cập được.

## Giai đoạn 2 – File bấm đúp

- [ ] `scripts/lib.sh` dùng chung: tìm thư mục repo, hiện thông báo tiếng Việt dễ hiểu, kiểm tra Docker.
- [ ] `Mở PURE eContract.command`:
  1. `docker info` lỗi → `open -a Docker`, chờ tối đa 90s, quá giờ → "Docker chưa bật được. Mở Docker Desktop rồi thử lại."
  2. Đọc `data/settings.json`. `autoUpdate == true` **và** `now - lastUpdateCheck > 24h` → `docker compose pull`
     (lỗi mạng → bỏ qua, in "Không cập nhật được, dùng bản hiện tại"), ghi `lastUpdateCheck`.
  3. `docker compose up -d`, chờ `/health` (tối đa 60s), `open http://localhost:3000`.
  4. Cổng 3000 bị chiếm → báo rõ.
- [ ] `Cập nhật.command`: `git pull --ff-only` (lỗi → báo, tiếp tục) → `docker compose pull` → `up -d` → in phiên bản cũ → mới.
- [ ] `Tắt PURE eContract.command`: `docker compose down` → `osascript -e 'quit app "Docker"'`.
- [ ] `Cài lối tắt Desktop.command`: tạo alias 3 file trên ra Desktop, `chmod +x`, gỡ cờ quarantine trong repo.
- [ ] Mặc định `settings.json`: `{ "autoUpdate": false, "lastUpdateCheck": null }`.
- [ ] Kiểm tra bằng `shellcheck`. Test thủ công: Docker tắt sẵn / mất mạng / cổng bị chiếm / autoUpdate bật+tắt.

**Xong khi:** máy đã cài Docker + clone repo, bấm đúp Mở → trình duyệt tự mở app; bấm Tắt →
`docker ps` rỗng và Docker Desktop đã thoát; không còn tiến trình nào của app.

## Giai đoạn 3 – Phát hành tự động

- [ ] `.github/workflows/release.yml`: push tag `v*` → buildx `linux/arm64` → push
  `ghcr.io/<org>/pure-auto-econtract:{vX.Y.Z,latest}`, gắn version vào image (`APP_VERSION`).
- [ ] Đặt package GHCR là **public**.
- [ ] Workflow `ci.yml` trên mỗi PR: lint, typecheck, test.

**Xong khi:** push tag `v0.1.0` → máy M2 bấm `Cập nhật.command` → góc giao diện hiện `v0.1.0`.

## Giai đoạn 4 – Giao diện (dữ liệu giả)

Làm đúng phác thảo trong README. API trả dữ liệu giả cố định để click thử toàn luồng.

- [ ] `shared/schema.ts` (zod):
  - `cccd: z.string().regex(/^\d{12}$/)` – **luôn string**.
  - `ContractData { document_name, partner_name, email, cccd, signing_method: z.literal("EKYC") }`.
  - Mỗi trường kèm `{ value, confidence: "sure"|"check"|"missing", source?: {page,bbox,line}, candidates? }`.
- [ ] Màn 1 Upload: kéo thả, chỉ `.pdf`, ≤20MB, thanh tiến trình, danh sách gần đây.
- [ ] Màn 2 Kết quả: trái = xem trước trang (pdfjs vẽ trên trình duyệt) + 2 ô ký kéo được; phải = các trường:
  - Tên hợp đồng ghép từ 3 ô (tên không dấu / nhãn hàng / tháng), sửa ô nào ghép lại ngay.
  - Tên đối tác 2 bản (VIẾT HOA, Hoa Chữ Đầu).
  - CCCD che giữa, 👁 để hiện; copy đủ 12 số.
  - EKYC cố định.
  - Mỗi dòng 1 nút 📋 + "Copy tất cả". Nhãn ✅/⚠/⛔. Bấm trường → nhảy trang + tô vàng nguồn.
  - Chọn ứng viên khi có nhiều giá trị.
  - Lỗi đỏ khóa nút "Xem lại bản cuối".
- [ ] Màn 3 Xem lại: chỉ đọc, ✏️ cũ → mới, "Quay lại sửa" giữ nguyên chỉnh sửa, tick "Tôi đã soát" mở nút "Đã tạo xong".
- [ ] Màn Lịch sử, màn Cài đặt (bật/tắt tự cập nhật, phiên bản).
- [ ] Log: pino → `data/logs/app-YYYY-MM-DD.log` (JSON lines), dọn file > 30 ngày lúc server khởi động.
  - `GET /api/logs/stats` → số file, dung lượng, ngày cũ nhất.
  - `GET /api/logs/export` → zip 7 ngày gần nhất (tải về).
  - `DELETE /api/logs` → xóa toàn bộ, hộp xác nhận trên giao diện; không đụng `history.db`.
  - Test: xóa log xong `history.db` còn nguyên; log đang ghi dở vẫn ghi tiếp được sau khi xóa.
- [ ] Dòng nhắc cố định: "Làm xong nhớ bấm đúp 'Tắt PURE eContract' trên Desktop".
- [ ] Test giao diện (Playwright): đi hết luồng hợp lệ; luồng lỗi bị chặn; copy đúng giá trị; CCCD copy đủ số 0 đầu.

**Xong khi:** user click thử toàn bộ luồng trên dữ liệu giả và duyệt giao diện.

## Giai đoạn 5 – Lịch sử

- [ ] SQLite tại `data/history.db`: `id, created_at, file_name, partner_name, cccd_last4 TEXT, document_name, edited_fields TEXT(JSON tên trường)`.
- [ ] Chỉ ghi khi bấm "Đã tạo xong". Tìm theo tên đối tác.
- [ ] Test: không có cột nào chứa CCCD đầy đủ; cập nhật image không mất dữ liệu.

## Giai đoạn 6 – Hướng dẫn cài đặt cho user (README)

Viết cho người không rành kỹ thuật, mỗi bước có ảnh chụp màn hình.

- [ ] **Cài Git:** mở Terminal (Spotlight ⌘+Space → "Terminal") → `xcode-select --install` → Cài đặt → `git --version`.
- [ ] **Cấu hình Git:** `git config --global user.name "Tên"` và `user.email`.
- [ ] **Cài Docker Desktop:** tải bản **Apple Silicon** tại docker.com → kéo vào Applications → mở lần đầu, đồng ý điều khoản, bỏ qua đăng nhập.
  - Ghi chú bản quyền: miễn phí với công ty <250 người và <10 triệu USD doanh thu/năm.
- [ ] **Tải app:** `cd ~/Documents && git clone https://github.com/<org>/pure-auto-econtract.git`.
- [ ] **Tạo lối tắt:** mở Finder → thư mục `pure-auto-econtract/scripts` → chuột phải `Cài lối tắt Desktop.command` → Mở
  (lần đầu macOS cảnh báo → System Settings → Privacy & Security → "Open Anyway").
- [ ] **Dùng hằng ngày:** bấm đúp **Mở PURE eContract** → trình duyệt tự mở `http://localhost:3000` → làm việc → bấm đúp **Tắt PURE eContract**.
- [ ] **Cập nhật:** bấm đúp **Cập nhật**; hoặc bật "Tự cập nhật" trong Cài đặt (kiểm tra lúc mở app, tối đa 1 lần/24h).
- [ ] **Lỗi thường gặp:** Docker chưa bật · cổng 3000 bị chiếm · macOS chặn file `.command` · trang không mở → tự gõ `localhost:3000`.
- [ ] Phần cho dev riêng ở cuối: chạy dev, build, phát hành bằng tag.

**Xong khi:** một người chưa từng cài gì làm theo README trên Mac M2 sạch và mở được app.

## Giai đoạn 7 – Đọc PDF + trích dữ liệu ⛔ chờ PDF mẫu

- [ ] Nhận PDF mẫu → ghi nhận nhãn thật vào `config/signature.json` (nhãn tên, CCCD, email, nhãn hàng, tháng, cụm BÊN A/B).
- [ ] `POST /api/extract` (multipart): lưu vào `/tmp` (tmpfs) → xử lý → **xóa ngay** (kể cả khi lỗi) → trả JSON.
- [ ] `pdf-lib`: kiểm tra PDF hợp lệ, số trang, kích thước trang.
- [ ] `pdfjs-dist` (legacy build cho Node): chữ + tọa độ từng item → ghép thành dòng.
- [ ] Không có lớp chữ → `tesseract.js` với `vie` → dòng + bbox, đánh dấu nguồn là OCR (độ tin cậy tối đa ⚠).
- [ ] Bộ trích dữ liệu:
  - Tìm theo nhãn trong phạm vi mục **BÊN B (KOC)**; ngoài phạm vi thì chỉ là ứng viên.
  - CCCD: chuẩn hóa bỏ khoảng trắng/dấu chấm, **giữ string**; nhiều ứng viên → trả `candidates`.
  - Tên: 2 bản VIẾT HOA / Hoa Chữ Đầu (xử lý đúng tiếng Việt có dấu).
  - Tên không dấu: bỏ dấu (gồm đ→D), bỏ họ, viết liền, viết hoa.
  - Nhãn hàng, tháng: nếu có trong PDF thì lấy, không có thì `missing`.
  - Đối chiếu chéo: tên BÊN B so với tên dưới ô ký; mã tỉnh CCCD 001–096.
- [ ] Test đơn vị cho từng quy tắc, có ca CCCD bắt đầu bằng `0`, có ca 2 số CCCD.

## Giai đoạn 8 – Tìm ô ký ⛔ chờ PDF mẫu

- [ ] Tìm cụm neo ("ĐẠI DIỆN BÊN A/B", "Ký và ghi rõ họ tên") → trang + bbox.
- [ ] Đặt ô ký trong vùng trống ngay dưới neo; kích thước mặc định cấu hình được.
- [ ] Kiểm tra: trong trang · không đè chữ · 2 ô không chồng nhau · khoảng cách tới neo hợp lý → vi phạm là ⚠ kèm gợi ý.
- [ ] Không tìm thấy neo → ⚠, đặt ô mặc định giữa trang cuối để user kéo.
- [ ] Kéo ô trên giao diện: đổi tọa độ, chạy lại kiểm tra ngay.
- [ ] Mô tả chữ cho user: "Trang 5 · bên PHẢI · dưới 'ĐẠI DIỆN BÊN B'".

## Giai đoạn 9 – Xem lại + xuất trang ký

- [ ] Nối màn Xem lại với dữ liệu thật, so sánh với giá trị app đọc ban đầu.
- [ ] "Tải trang ký": PNG (vẽ trang + ô trên canvas trình duyệt) hoặc PDF (pdf-lib copy trang ký + vẽ khung ô) – **không sửa file gốc**.

## Giai đoạn 10 – Bộ test độ chính xác + bảo mật

- [ ] `test/fixtures/`: mỗi PDF giả kèm `expected.json`. Lệnh `npm run accuracy` → báo "đúng X/Y trường, ô ký đúng X/Y".
- [ ] Chạy trong CI; giảm so với bản trước → CI đỏ.
- [ ] Test bảo mật:
  - Chạy cả bộ fixture, rồi quét log + `data/` bằng regex 12 chữ số → không được có CCCD đầy đủ.
  - `/tmp` trống sau mỗi request (kể cả request lỗi).
  - Port chỉ bind `127.0.0.1`.
  - Container không có Docker socket.

## Giai đoạn 11 – Nghiệm thu

- [ ] Cài từ đầu trên 1 Mac M2 theo README (người làm là nhân viên thật, mình chỉ quan sát).
- [ ] Chạy 5–10 hợp đồng thật (trên máy họ, không đưa vào repo), ghi lại chỗ đọc sai → sửa quy tắc → thêm fixture giả tương ứng.
- [ ] Kiểm tra tắt app: `ps`/`docker ps` không còn tiến trình.
- [ ] Phát hành `v1.0.0`.

---

## Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| Mẫu hợp đồng thay đổi theo thời gian | Nhãn và cụm neo nằm trong `config/signature.json`; thêm fixture mỗi khi đổi mẫu |
| OCR tiếng Việt sai dấu | Luôn ⚠ với dữ liệu OCR; bắt buộc soát ở màn Xem lại |
| Docker Desktop đổi bản quyền / nặng máy | App vẫn là Node thuần, có thể chuyển sang chạy không Docker sau này |
| macOS chặn file `.command` | Hướng dẫn "Open Anyway" + script gỡ quarantine |
| User quên bấm Tắt | Dòng nhắc cố định; `restart: "no"` để khởi động lại máy là tắt hẳn |
