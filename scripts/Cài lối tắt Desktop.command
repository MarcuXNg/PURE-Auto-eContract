#!/bin/bash
# Chạy 1 lần sau khi tải app: tạo 3 nút bấm đúp trên Desktop.
source "$(cd "$(dirname "$0")" && pwd)/lib.sh"

say "=== Tạo lối tắt trên Desktop ==="
# Allow the scripts to run without the "unidentified developer" prompt each time.
xattr -dr com.apple.quarantine "$REPO_DIR/scripts" 2>/dev/null
chmod +x "$REPO_DIR"/scripts/*.command

for name in "Mở PURE eContract" "Tắt PURE eContract" "Cập nhật"; do
  target="$HOME/Desktop/$name.command"
  printf '#!/bin/bash\nexec "%s/scripts/%s.command"\n' "$REPO_DIR" "$name" > "$target"
  chmod +x "$target"
  ok "Desktop/$name"
done
finish "Xong! Trên Desktop đã có 3 nút: Mở / Tắt / Cập nhật."
