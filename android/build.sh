#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
SDK="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
: "${SDK:?Set ANDROID_SDK_ROOT to an Android SDK with platform 35 and build-tools 35.0.0}"
TOOLS="$SDK/build-tools/35.0.0"
JAR="$SDK/platforms/android-35/android.jar"
OUT="$PWD/build"
mkdir -p "$OUT/res" "$OUT/classes" "$OUT/dex" "$OUT/assets"
node prepare.cjs "$OUT/assets/web"
cp ota.pub "$OUT/assets/ota.pub"
"$TOOLS/aapt2" compile --dir res -o "$OUT/res/compiled.zip"
"$TOOLS/aapt2" link -I "$JAR" --manifest AndroidManifest.xml -A "$OUT/assets" -o "$OUT/base.apk" "$OUT/res/compiled.zip"
javac --release 8 -encoding UTF-8 -cp "$JAR" -d "$OUT/classes" $(find src -name '*.java')
"$TOOLS/d8" --release --min-api 26 --lib "$JAR" --output "$OUT/dex" $(find "$OUT/classes" -name '*.class')
(cd "$OUT/dex" && zip -q "$OUT/base.apk" classes.dex)
"$TOOLS/zipalign" -f 4 "$OUT/base.apk" "$OUT/aligned.apk"
KEY="${ABK_DEMO_KEYSTORE:-$OUT/demo-preview.p12}"
if [[ ! -e "$KEY" ]]; then
  keytool -genkeypair -noprompt -keystore "$KEY" -storetype PKCS12 -storepass android -keypass android -alias demo -keyalg RSA -keysize 2048 -validity 3650 -dname "CN=ABK Mashwar Demo"
fi
"$TOOLS/apksigner" sign --ks "$KEY" --ks-pass pass:android --ks-key-alias demo --out "$OUT/ABK-Mashwar-Demo.apk" "$OUT/aligned.apk"
"$TOOLS/apksigner" verify --verbose "$OUT/ABK-Mashwar-Demo.apk"
