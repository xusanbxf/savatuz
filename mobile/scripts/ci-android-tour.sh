#!/usr/bin/env bash
# CI: APK ni emulyatorga o'rnatib, asosiy sahifalarni ochib, rasmga oladi va xatolarni yig'adi.
set -u
APK="$1"; OUT="$2"; PKG=uz.savatmarket.app
mkdir -p "$OUT"
adb install -r "$APK" || { echo "INSTALL FAILED"; exit 1; }
adb logcat -c
adb shell am start -n $PKG/.MainActivity
sleep 25

shot() { adb exec-out screencap -p > "$OUT/$1.png"; echo "shot $1"; }
dump() { adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb shell cat /sdcard/ui.xml > "$OUT/ui.xml" 2>/dev/null; }
# Matn (yoki content-desc) bo'yicha elementni topib bosadi
tap_text() {
  dump
  python3 - "$1" "$OUT/ui.xml" <<'PY' > /tmp/xy.txt
import re, sys
want, path = sys.argv[1], sys.argv[2]
try: xml = open(path, encoding='utf-8', errors='ignore').read()
except Exception: sys.exit(0)
nodes = []
for m in re.finditer(r'<node [^>]*>', xml):
    n = m.group(0)
    t = re.search(r' text="([^"]*)"', n); d = re.search(r'content-desc="([^"]*)"', n)
    b = re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', n)
    if b: nodes.append(((t.group(1) if t else ''), (d.group(1) if d else ''), tuple(map(int, b.groups()))))
hit = [x for x in nodes if want in (x[0], x[1])] or [x for x in nodes if want in x[0] or want in x[1]]
if hit:
    x1, y1, x2, y2 = hit[0][2]; print((x1 + x2) // 2, (y1 + y2) // 2)
PY
  if [ -s /tmp/xy.txt ]; then adb shell input tap $(cat /tmp/xy.txt); echo "tap '$1'"; return 0; fi
  echo "NOT FOUND '$1'"; return 1
}

shot 01-home
adb shell input swipe 540 1800 540 1100 400; sleep 2; shot 02a-home-cats
adb shell input swipe 540 1800 540 1300 400; sleep 2; shot 02-home-scrolled
tap_text "Katalog"; sleep 3; shot 03-catalog
tap_text "Kiyim"; sleep 3; shot 03b-catalog-kiyim
tap_text "Hammasi"; sleep 2
# birinchi mahsulot kartasi (2 ustunli ro'yxatning chap-yuqorisi)
adb shell input tap 280 1150; sleep 5; shot 04-product
adb shell input swipe 540 1700 540 700 400; sleep 2; shot 05-product-scrolled
tap_text "Savatga" || tap_text "Buyurtma berish"; sleep 2; shot 06-after-add
adb shell input keyevent KEYCODE_BACK; sleep 2
tap_text "Savat"; sleep 3; shot 07-cart
tap_text "Rasmiylashtirish"; sleep 3; shot 08-checkout
adb shell input keyevent KEYCODE_BACK; sleep 2
tap_text "Buyurtmalar"; sleep 3; shot 09-orders
tap_text "Yordam"; sleep 3; shot 10-help
tap_text "Bosh sahifa"; sleep 2
tap_text "Mahsulot qidirish" ; sleep 3; shot 11-search
adb shell input text "futbolka"; sleep 3; shot 12-search-results
adb shell input keyevent KEYCODE_BACK; sleep 1; adb shell input keyevent KEYCODE_BACK; sleep 2
shot 13-final

adb logcat -d > "$OUT/logcat-full.txt"
grep -E "ReactNativeJS|AndroidRuntime|FATAL|ReactNative" "$OUT/logcat-full.txt" > "$OUT/logcat-app.txt" || true
if adb shell pidof $PKG >/dev/null; then echo "APP ALIVE" | tee "$OUT/status.txt"; else echo "APP DIED" | tee "$OUT/status.txt"; fi
grep -c "FATAL EXCEPTION" "$OUT/logcat-full.txt" || true
exit 0
