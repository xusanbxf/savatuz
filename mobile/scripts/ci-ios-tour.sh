#!/usr/bin/env bash
# CI: iPhone simulyatorida ilovani ochib rasmga oladi.
set -u
APP="$1"; OUT="$2"
mkdir -p "$OUT"
DEV=$(xcrun simctl list devices available | grep -E "iPhone 1[5-9] \(" | head -1 | sed -E 's/.*\(([0-9A-F-]{36})\).*/\1/')
echo "device $DEV"
xcrun simctl boot "$DEV" || true
xcrun simctl bootstatus "$DEV" -b
xcrun simctl install "$DEV" "$APP"
BID=$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$APP/Info.plist")
xcrun simctl launch "$DEV" "$BID"
sleep 30
xcrun simctl io "$DEV" screenshot "$OUT/01-home.png"
sleep 10
xcrun simctl io "$DEV" screenshot "$OUT/02-home-later.png"
xcrun simctl spawn "$DEV" log show --last 2m --predicate "process CONTAINS \"$(basename "$APP" .app)\"" > "$OUT/log.txt" 2>/dev/null || true
if xcrun simctl spawn "$DEV" launchctl list | grep -q "$BID"; then echo "APP ALIVE" | tee "$OUT/status.txt"; else echo "APP NOT RUNNING" | tee "$OUT/status.txt"; fi
exit 0
