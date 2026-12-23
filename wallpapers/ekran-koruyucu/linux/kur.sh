#!/bin/sh
# Ekran koruyucuyu yalnızca bu kullanıcı için kurar (sudo gerekmez).
#   sh kur.sh        kur
#   sh kur.sh kaldir kaldır
set -e
cd "$(dirname "$0")"
BIN="$HOME/.local/bin/eksi-universe"
APP="$HOME/.local/share/applications/eksi-universe.desktop"
if [ "$1" = kaldir ]; then
  rm -f "$BIN" "$APP"
  echo "Kaldırıldı. ~/.xscreensaver içindeki 'eksi-universe -root' satırını elle silebilirsin."
  exit 0
fi
[ -f eksi-universe ] || sh derle.sh
mkdir -p "$(dirname "$BIN")" "$(dirname "$APP")"
install -m 755 eksi-universe "$BIN"
cat > "$APP" <<DESKTOP
[Desktop Entry]
Type=Application
Name=ekşi universe
Comment=2002 bkz evreni ekran koruyucusu
Exec=$BIN
Icon=preferences-desktop-screensaver
Categories=Settings;Screensaver;
DESKTOP
echo "Kuruldu: $BIN"
echo "xscreensaver kullanıyorsan ~/.xscreensaver dosyasındaki 'programs:' listesine şu satırı ekle:"
printf '    %s -root    \\n\\\n' "$BIN"
