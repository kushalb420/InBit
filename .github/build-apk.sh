#!/usr/bin/env bash
# Builds the web app and wraps it in an APK. VITE_BUILD numbers the build.
set -eu

npm run build
npx cap sync android

# Leave out what the app does not need.
(
  cd android/app/src/main/assets/public
  # The picture reader is large, so the app fetches it from the site when first used.
  rm -rf tessdata assets/tesseract-core*
  # Web-only files, and fonts for alphabets the app does not use.
  rm -f sw.js manifest.webmanifest icon-*.png assets/*.woff assets/*vietnamese* assets/*cyrillic* assets/*greek*
)

(cd android && ./gradlew assembleRelease --no-daemon)
