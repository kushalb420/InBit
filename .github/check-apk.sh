#!/usr/bin/env bash
# Installs the APK on an emulator, opens it, and taps into a sample week.
set -u
APP=io.github.kushalb420.inbit

# Waits for text to appear on screen; leaves the screen layout in ui.xml.
wait_for() {
  for _ in $(seq 1 20); do
    sleep 3
    adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
    adb shell cat /sdcard/ui.xml >ui.xml 2>/dev/null
    grep -q "$1" ui.xml && return 0
  done
  return 1
}

fail() {
  echo "APK check failed: $1"
  adb exec-out screencap -p >screen.png
  adb logcat -d | grep -E "AndroidRuntime|Capacitor|chromium" | tail -80
  exit 1
}

adb install apk/InBit.apk || fail "it did not install"
adb logcat -c
adb shell am start -W -n "$APP/.MainActivity" || fail "it did not start"
wait_for "Try it with a sample week" || fail "the welcome screen never appeared"

# Tap the middle of the button, using its bounds "[x1,y1][x2,y2]".
read -r x1 y1 x2 y2 < <(grep -o 'Try it with a sample week"[^>]*bounds="[^"]*"' ui.xml | head -1 | grep -o 'bounds="[^"]*"' | grep -o '[0-9]\+' | tr '\n' ' ')
[ -n "${y2:-}" ] || fail "could not locate the sample week button"
adb shell input tap $(((x1 + x2) / 2)) $(((y1 + y2) / 2))
wait_for "What should I do now" || fail "the day plan never appeared"

adb exec-out screencap -p >screen.png
adb shell pidof "$APP" >/dev/null || fail "it is no longer running"
adb logcat -d >logcat.txt
if grep -E "FATAL EXCEPTION|Uncaught (Type|Reference|Syntax)?Error" logcat.txt; then fail "errors in the log"; fi
echo "APK check passed"
