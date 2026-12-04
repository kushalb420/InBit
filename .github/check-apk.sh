#!/usr/bin/env bash
# Installs the APK on an emulator, skips sign-in, and taps into a sample week.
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
  echo "Text on screen:"
  grep -o 'text="[^"]\+"' ui.xml | head -40
  adb shell wm size
  adb exec-out screencap -p >screen.png
  adb logcat -d | grep -E "AndroidRuntime|Capacitor|chromium" | tail -80
  echo "--- crash, if any ---"
  adb logcat -d | grep -A 30 "FATAL EXCEPTION" | head -60
  exit 1
}

adb install apk/InBit.apk || fail "it did not install"
adb logcat -c
adb shell am start -W -n "$APP/.MainActivity" || fail "it did not start"
wait_for "Continue without an account\|Create my account" || fail "the sign-in screen never appeared"

# Taps the middle of an element, using its bounds "[x1,y1][x2,y2]".
tap() {
  read -r x1 y1 x2 y2 < <(grep -o "text=\"$1\"[^>]*bounds=\"[^\"]*\"" ui.xml | head -1 | grep -o 'bounds="[^"]*"' | grep -o '[0-9]\+' | tr '\n' ' ')
  [ -n "${y2:-}" ] || return 1
  echo "Tapping '$1' at [$x1,$y1][$x2,$y2]"
  adb shell input tap $(((x1 + x2) / 2)) $(((y1 + y2) / 2))
}

# Buttons can start below the fold, so scroll up to one before tapping it.
# open "button to tap" "text that should then appear"
open() {
  for _ in 1 2 3 4 5 6; do
    adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
    adb shell cat /sdcard/ui.xml >ui.xml 2>/dev/null
    if tap "$1" && wait_for "$2"; then return 0; fi
    adb shell input swipe 500 1500 500 900 300
    sleep 2
  done
  return 1
}

grep -q "Continue with Google" ui.xml || fail "Google sign-in is not offered"

# A sign-in link from the website must reach the app.
adb shell "am start -W -a android.intent.action.VIEW -d 'inbit://auth?state=app.none&error=access_denied' $APP" | grep -q "Status: ok" || fail "the sign-in link does not open the app"
wait_for "Continue without an account" || fail "the app was lost after the sign-in link"

open "Continue without an account" "Try it with a sample week" || fail "the welcome screen never appeared"
open "Try it with a sample week" "What should I do now" || fail "the day plan never appeared"

adb exec-out screencap -p >screen.png
adb shell pidof "$APP" >/dev/null || fail "it is no longer running"
adb logcat -d >logcat.txt
if grep -E "FATAL EXCEPTION|Uncaught (Type|Reference|Syntax)?Error" logcat.txt; then fail "errors in the log"; fi
echo "APK check passed"
