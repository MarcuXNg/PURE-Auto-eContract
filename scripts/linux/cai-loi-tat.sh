#!/bin/bash
# Linux: tạo 3 lối tắt "PURE eContract – Mở / Tắt / Cập nhật" trong menu ứng dụng (và trên Desktop nếu có).
set -eu
HERE="$(cd "$(dirname "$0")" && pwd)"
chmod +x "$HERE"/*.sh "$HERE"/../*.command "$HERE"/../lib.sh
APPS="$HOME/.local/share/applications"
mkdir -p "$APPS"
DESKTOP_DIR="$(xdg-user-dir DESKTOP 2>/dev/null || echo "$HOME/Desktop")"

make() { # file  name  script  icon
  local f="$APPS/$1.desktop"
  cat > "$f" <<DESK
[Desktop Entry]
Type=Application
Name=$2
Exec=bash "$HERE/$3"
Terminal=true
Icon=$4
Categories=Office;
DESK
  chmod +x "$f"
  if [ -d "$DESKTOP_DIR" ]; then
    cp "$f" "$DESKTOP_DIR/"
    gio set "$DESKTOP_DIR/$1.desktop" metadata::trusted true >/dev/null 2>&1 || true
  fi
}
make pure-econtract-mo "PURE eContract – Mở" mo.sh x-office-document
make pure-econtract-tat "PURE eContract – Tắt" tat.sh system-shutdown
make pure-econtract-cap-nhat "PURE eContract – Cập nhật" cap-nhat.sh system-software-update
echo "✓ Đã tạo lối tắt trong menu ứng dụng${DESKTOP_DIR:+ và trên Desktop ($DESKTOP_DIR)}."
echo "  Trên Desktop (Ubuntu): bấm chuột phải lối tắt → “Allow Launching” lần đầu."
