#!/usr/bin/env bash
# Removes the app, launcher and CLI. Your accounts in ~/.claude-profiles are kept.
rm -rf "$HOME/.local/share/claudes-app" \
       "$HOME/.local/bin/claudes-app" \
       "$HOME/.local/bin/claudes" \
       "$HOME/.local/share/applications/claudes.desktop"
echo "Claudes removed. Profiles are kept in ~/.claude-profiles (delete that folder to remove all sign-ins)."
