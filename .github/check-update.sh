#!/usr/bin/env bash
# Installs an app that calls itself version 1 and checks that it updates itself
# to the build just published. $1 is that build's number.
set -u
APP=io.github.kushalb420.inbit
WANT=$1

wait_for() {
  for _ in $(seq 1 40); do
    sleep 3
    adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
    adb shell cat /sdcard/ui.xml >ui.xml 2>/dev/null
    grep -q "$1" ui.xml && return 0
  done
  return 1
}

fail() {
  echo "Update check failed: $1"
  grep -o 'text="[^"]\+"' ui.xml | head -40
  adb exec-out screencap -p >screen.png
  adb logcat -d | grep -E "AndroidRuntime|Capacitor|CapgoUpdater|chromium" | tail -80
  echo "--- crash, if any ---"
  adb logcat -d | grep -A 30 "FATAL EXCEPTION" | head -60
  exit 1
}

adb install stale/stale.apk || fail "it did not install"
adb shell am start -W -n "$APP/.MainActivity" || fail "it did not start"
wait_for "A new version is ready" || fail "the new build was never downloaded"

# Starting again must open the new build.
adb shell am force-stop "$APP"
adb shell am start -W -n "$APP/.MainActivity" || fail "it did not restart"
for _ in 1 2 3 4 5 6; do
  wait_for "Continue without an account" || fail "the sign-in screen never appeared"
  # The version is at the foot of the screen.
  grep -q "Version $WANT\. " ui.xml && { echo "Updated itself to version $WANT"; exit 0; }
  adb shell input swipe 500 1500 500 600 300
done
fail "version $WANT is not running"
