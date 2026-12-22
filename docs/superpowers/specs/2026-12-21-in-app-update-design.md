# Nút "Cập nhật ngay" trong app – Design

Ngày: 2026-12-21 · Trạng thái: đã duyệt 2026-12-22 (đã qua soát độc lập)

## 1. Mục đích & lý do

Hiện tại muốn lên bản mới, nhân viên phải: bấm đúp **Tắt** → bấm đúp **Cập nhật** → bấm đúp **Mở**
(lối tắt trên Desktop / menu ứng dụng Linux). Trong app chỉ có nút "Kiểm tra bản mới" và hướng dẫn 3 bước.
User muốn: **bấm 1 nút trong app → app tự tải bản mới, tự khởi động lại**.

## 2. Mục tiêu / Không làm / Không được xảy ra

**Mục tiêu**
- Cài đặt → "Kiểm tra bản mới" → có bản mới → **"Cập nhật ngay"** → app tự tải bản mới, khởi động lại,
  trang tự tải lại ở bản mới. Chạy trên Mac (Docker Desktop) và Linux (Docker Engine / Docker Desktop).
- Lịch sử, cài đặt, log giữ nguyên.
- Bản mới lỗi không chạy được → **tự quay về bản cũ**, báo rõ.

**Không làm**
- Không cập nhật bản tự build (`dev-local`) – hiện hướng dẫn build lại.
- Không hỗ trợ Docker rootless trên Linux (socket không ở `/var/run/docker.sock`) – nút không hiện, dùng lối tắt.

**Không được xảy ra (anti-goals)**
- App (container xử lý PDF) **không** được có quyền điều khiển Docker.
- Trang web lạ trong trình duyệt **không** kích hoạt được cập nhật.
- Trợ lý cập nhật hỏng/thiếu **không** được làm app không mở được.
- Không có gì chạy ngầm sau khi bấm "Tắt".

## 3. Ràng buộc

- App chạy 1 container (`app`), `read_only`, user `node`, cổng `127.0.0.1:3000`, data ở `./data`.
- Repo public; ảnh app build đa nền tảng (amd64/arm64) qua GitHub Actions, phát hành khi gắn tag.
- Lối tắt Mở/Tắt/Cập nhật đã có (`scripts/lib.sh`), máy nhân viên lấy repo bằng `git clone`.

## 4. Các cách đã cân nhắc

| Cách | Ưu | Nhược | Chọn |
|---|---|---|---|
| A. Cho app quyền Docker trực tiếp | Đơn giản nhất | App lỗi (PDF độc) → chiếm cả máy | ✗ |
| B. **Trợ lý cập nhật riêng** (container nhỏ, chỉ làm 1 việc) | App không có quyền Docker; trợ lý không nhận tham số | Thêm 1 container | **✓ user chọn** |
| C. Giữ như cũ (lối tắt Desktop) | An toàn nhất | Không đáp ứng yêu cầu | ✗ |

Trong B, cách nhận lệnh (quyết định của dev):
- B1. Trợ lý mở cổng HTTP nội bộ + mật mã chung → cần mạng, cần quản lý mật mã.
- **B2. "Hộp thư" là thư mục `data/.updater/`** (chỉ app và trợ lý thấy): app ghi file `request`,
  trợ lý đọc, ghi lại `status.json`. Trợ lý **không mở cổng nào**, trình duyệt không thể chạm tới.
  → **Chọn B2** (ít bộ phận hơn, chặt hơn B1).

Nguồn bản mới (user quyết định 2026-12-21): **`git pull` repo GitHub** (lối tắt, compose, script) **+ tải ảnh app
build sẵn từ GHCR**, rồi chạy lại – giống hệt lối tắt "Cập nhật" hiện có. Không build app trên máy nhân viên
(5–10 phút, cần công cụ build).

## 5. Thiết kế

### 5.1 Trợ lý cập nhật (service `updater` trong `docker-compose.yml`)
- Ảnh nhỏ build tại máy (`updater/Dockerfile`: `FROM docker:28-cli` + `git` + `su-exec`) – build 1 lần khi chạy lối tắt
  Cập nhật/Mở; **không phải phát hành ảnh mới** trên GHCR.
- Chạy script `updater/run.sh` trong repo (mount repo tại `/project`, ghi được – để `git pull`).
- `git` chạy **dưới tài khoản chủ repo** (`su-exec <uid:gid của /project>`) → file repo không bị đổi chủ sang root.
- Mount: `/var/run/docker.sock`, `.:/project`, `./data/.updater:/mailbox`.
- Cứng hóa: không mở cổng, `read_only: true`, `cap_drop: [ALL]` + `cap_add: [SETUID, SETGID]` (cho su-exec),
  `tmpfs /tmp`, `HOME=/tmp`, `restart: "no"`. Có mạng ra ngoài (cần cho `git pull`).
- Vòng lặp mỗi 2 giây: ghi `alive` (thời gian hiện tại); nếu có `request` → xóa → chạy cập nhật.
- Việc cập nhật (**cố định, không nhận tham số nào từ app**):
  1. Tự tìm đường dẫn repo trên máy thật (nguồn của mount `/project`) và tên project compose (nhãn của chính nó).
  2. `git pull --ff-only` (lỗi ⇒ cảnh báo trong status, vẫn tiếp tục cập nhật app – như lối tắt hiện nay).
  3. Ghi nhớ ảnh app hiện tại, gắn nhãn dự phòng `…:previous`.
  4. `docker compose pull app` → ảnh không đổi và repo không đổi ⇒ `done` "Đang dùng bản mới nhất".
  5. `docker compose up -d --no-deps app` (tạo lại container app với ảnh mới + compose mới, giữ nguyên data).
  6. Chờ app "healthy" tối đa 90 giây. Không lên ⇒ gắn lại ảnh `previous` làm `latest`, `up -d` lại ⇒ `rolled-back`.
  7. Ghi `done`, rồi `docker compose up -d --build --no-deps updater` – tự khởi động lại trợ lý ở bản mới
     (bước cuối, sau khi đã ghi kết quả).
- `status.json`: `{state, from, to, message, at}`; `state` ∈ `idle | pulling | restarting | done | failed | rolled-back`.

### 5.2 Server app
- `GET /api/update/status` → `{ available: bool (alive < 10 giây), state, from, to, message }`.
- `POST /api/update/apply` → ghi `request` (ghi file tạm rồi đổi tên); từ chối nếu trợ lý không chạy (503)
  hoặc đang cập nhật (409). Được bảo vệ bởi chặn Host/Origin sẵn có (chống trang lạ / DNS rebinding).
- Log: `update_apply`, `update_status` (không có dữ liệu cá nhân).

### 5.3 Giao diện (Cài đặt)
- Có bản mới + trợ lý chạy + phiên bản dạng số (không phải `dev-local`) → nút **"Cập nhật ngay"**.
- Bấm → hỏi xác nhận: "App sẽ khởi động lại khoảng 1 phút. Hợp đồng đang làm dở (chưa bấm *Đã tạo xong*) sẽ mất."
- Tiến trình: "Đang tải bản mới…" → "Đang khởi động lại…" → hỏi `/health` tới khi đổi phiên bản →
  "Đã cập nhật lên vX" → tự tải lại trang.
- Lỗi / quay về bản cũ → báo rõ + hiện lại 3 bước lối tắt như cũ.
- Trợ lý không chạy / `dev-local` → giữ hướng dẫn 3 bước như hiện nay (bản dev: nói rõ "bản tự build").

### 5.4 Lối tắt
- **Mở**: bật `app` trước (bắt buộc), rồi bật `updater` (lỗi chỉ cảnh báo, app vẫn chạy).
- **Cập nhật**: `docker compose pull` kéo cả ảnh trợ lý.
- **Tắt**: `docker compose down` tắt cả hai (như cũ).
- Lần đầu lên bản có tính năng này: nhân viên dùng lối tắt **Cập nhật** 1 lần (để lấy compose + script mới);
  từ lần sau bấm trong app.

### 5.5 Kiểm thử
- Unit test server: status/apply (hộp thư giả, trợ lý sống/chết, đang chạy, ghi file nguyên tử).
- E2E giao diện: giả lập `/api/update/*` → kiểm tra nút, xác nhận, tiến trình, lỗi.
- **CI thật với Docker**: registry nội bộ `localhost:5000`; chạy app bản 1 → đẩy bản 2 → gọi `apply` →
  `/health` báo bản 2. Thêm trường hợp bản 2 hỏng → tự quay về bản 1.
- `sh -n` + shellcheck cho `updater/run.sh`.

### 5.6 Chi tiết kỹ thuật (dev tự quyết – sau buổi soát độc lập)
- **Đường dẫn compose**: luôn chạy `docker compose -p <project> --project-directory <đường dẫn repo trên máy thật> -f /project/…`.
  Nếu `cd /project` rồi chạy compose, `./data` sẽ thành `/project/data` trên máy thật → Linux tạo thư mục rỗng (mất lịch sử),
  Mac báo lỗi. Danh sách file compose lấy từ nhãn `com.docker.compose.project.config_files` của chính trợ lý
  (đổi tiền tố đường dẫn repo → `/project`) ⇒ tự đúng với bản dev và bản CI.
- **Quyền hộp thư**: lối tắt Mở/Cập nhật tạo `data/.updater` với quyền `777` (app chạy uid 1000, trợ lý là root không có
  `DAC_OVERRIDE` – không quyền chung thì một bên không ghi được trên Linux). File trong đó `644`. Hộp thư chỉ nhận
  lệnh "cập nhật bản chính thức", nên ai ghi được cũng không làm hại được.
- **App chết ngay khi khởi động** (`restart: "no"` ⇒ container dừng, không bao giờ "unhealthy"): thấy trạng thái `exited` ⇒
  quay về bản cũ **ngay**, không chờ hết 90 giây.
- **Ảnh dự phòng** `:previous`: giữ 1 bản (bản trước đó), ghi đè mỗi lần cập nhật.
- **Bị ngắt giữa chừng** (bấm Tắt / tắt Docker khi đang cập nhật): lối tắt Mở thấy `status.json` kẹt ở
  `pulling`/`restarting` ⇒ ghi `failed` "Cập nhật bị ngắt"; nếu app không lên được và có `:previous` ⇒ tự quay về bản cũ.
- **CI**: file `docker-compose.ci.yml` đổi ảnh sang `localhost:5000/…`; trợ lý tự dùng đúng file đó nhờ nhãn ở trên.
- **Rootless / Docker Desktop chặn mount socket**: trợ lý không khởi động được ⇒ không có `alive` ⇒ nút không hiện. Không cần dò riêng.

## 6. Rủi ro còn lại
- Trợ lý có quyền Docker = quyền quản trị máy. Giảm thiểu: không mở cổng, không tham số, script ngắn dễ soát.
- Ai ghi được repo GitHub thì ảnh hưởng được máy nhân viên (giống lối tắt Cập nhật hiện nay) – giữ quyền ghi repo hạn chế.
- Ảnh `docker:28-cli` là ảnh bên thứ ba (Docker Official Image) – ghim major version.
- `git pull` lấy nhánh `main` còn ảnh app là bản tag mới nhất → giữ quy ước: compose/script trên `main` phải chạy được với ảnh đang phát hành.

## 7. Để lại cho người làm
- Chi tiết UI (vị trí nút, chữ) theo phong cách hiện có của màn Cài đặt.
- Chọn có ghim ảnh `docker:cli` theo digest hay không.
