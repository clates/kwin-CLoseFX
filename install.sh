#!/usr/bin/env bash
# Usage: ./install.sh <effect-dir>
# Example: ./install.sh effects/window-magic

set -e

EFFECT_DIR="${1:?Usage: $0 <effect-dir>}"
EFFECT_ID=$(jq -r '.KPlugin.Id' "$EFFECT_DIR/metadata.json")

echo "Installing '$EFFECT_ID' from $EFFECT_DIR..."

# Install via kpackagetool6 (type is case-sensitive: KWin/Effect)
if kpackagetool6 --list --type KWin/Effect 2>/dev/null | grep -q "^${EFFECT_ID}$"; then
    kpackagetool6 --upgrade "$(realpath "$EFFECT_DIR")" --type KWin/Effect
else
    kpackagetool6 --install "$(realpath "$EFFECT_DIR")" --type KWin/Effect
fi

# Tell KWin to reload
qdbus6 org.kde.KWin /KWin reconfigure 2>/dev/null || true

echo "Done. Enable '$EFFECT_ID' in System Settings > Desktop Effects > Appearance if not already visible."
echo ""
echo "To watch for errors:  journalctl --user -f | grep -i 'kwin\|effect\|shader\|error'"
echo "To reload after edits: qdbus6 org.kde.KWin /KWin unloadEffect $EFFECT_ID && qdbus6 org.kde.KWin /KWin loadEffect $EFFECT_ID"
echo "To uninstall:          rm -rf ~/.local/share/kwin/effects/$EFFECT_ID && qdbus6 org.kde.KWin /KWin reconfigure"
