#!/usr/bin/env bash
# Install Claudes on Linux: the desktop app, a launcher entry and the `claudes` CLI.
set -euo pipefail
SRC="$(cd "$(dirname "$0")" && pwd)"
DIR="$HOME/.local/share/claudes-app"
BIN="$HOME/.local/bin"

command -v npm >/dev/null || { echo "npm not found. Install Node.js 20+ (e.g. via nvm) and rerun."; exit 1; }
for t in make g++ python3; do
  command -v "$t" >/dev/null || { echo "Missing build tools. Run: sudo apt install -y build-essential python3"; exit 1; }
done

mkdir -p "$DIR" "$BIN" "$HOME/.local/share/applications"
cp "$SRC"/{package.json,main.js,preload.js,index.html,renderer.js,themes.js,icon.png} "$DIR"/
install -m 755 "$SRC/bin/claudes" "$BIN/claudes"

echo "Installing dependencies (Electron + terminal engine)…"
(cd "$DIR" && npm install --no-audit --no-fund)
[[ -x "$DIR/node_modules/electron/dist/electron" ]] || (cd "$DIR" && node node_modules/electron/install.js)

cat > "$BIN/claudes-app" <<LAUNCH
#!/usr/bin/env bash
"$DIR/node_modules/electron/dist/electron" "$DIR" --no-sandbox "\$@" >/dev/null 2>&1 &
LAUNCH
chmod +x "$BIN/claudes-app"

cat > "$HOME/.local/share/applications/claudes.desktop" <<DESK
[Desktop Entry]
Type=Application
Name=Claudes
Comment=Several Claude Code accounts in one terminal
Exec=$BIN/claudes-app
Icon=$DIR/icon.png
Terminal=false
Categories=Development;TerminalEmulator;
DESK
update-desktop-database "$HOME/.local/share/applications" >/dev/null 2>&1 || true

case ":$PATH:" in
  *":$BIN:"*) ;;
  *) echo; echo "Add ~/.local/bin to your PATH:  echo 'export PATH=\"\$HOME/.local/bin:\$PATH\"' >> ~/.zshrc" ;;
esac
echo
echo "Done. Open 'Claudes' from your app launcher, or run: claudes-app"
