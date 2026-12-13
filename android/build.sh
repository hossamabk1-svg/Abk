#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
SDK="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
: "${SDK:?Set ANDROID_SDK_ROOT to an Android SDK with platform 35 and build-tools 35.0.0}"
TOOLS="$SDK/build-tools/35.0.0"
JAR="$SDK/platforms/android-35/android.jar"
ROLE="${ABK_ROLE:-offline}"
HOST="${ABK_HOST:-}"
case "$ROLE" in
  offline) LABEL="مشوار · تجربة"; SUFFIX="Demo";;
  rider) LABEL="Mashwar Rider"; SUFFIX="Rider";;
  driver) LABEL="Mashwar Driver"; SUFFIX="Driver";;
  admin) LABEL="Mashwar Admin"; SUFFIX="Admin";;
  *) echo "Invalid ABK_ROLE" >&2; exit 1;;
esac
OUT="$PWD/build"
if [[ "$ROLE" != offline ]]; then
  [[ "$HOST" =~ ^[a-z0-9-]+\.onrender\.com$ ]] || { echo "Set ABK_HOST to the private pilot host" >&2; exit 1; }
  OUT="$OUT/$ROLE"
fi

mkdir -p "$OUT/res" "$OUT/classes" "$OUT/dex" "$OUT/assets"
node prepare.cjs "$OUT/assets/web"
cp ota.pub "$OUT/assets/ota.pub"
if [[ "$ROLE" == offline ]]; then
  cp AndroidManifest.xml "$OUT/AndroidManifest.xml"
else
  printf '%s\n%s\n' "$ROLE" "$HOST" >"$OUT/assets/connected.txt"
  sed -e "s/package=\"com.abk.mashwar.demo\"/package=\"com.abk.mashwar.$ROLE\"/" -e "s/android:label=\"مشوار · تجربة\"/android:label=\"$LABEL\"/" -e "s|android:icon=\"@drawable/ic_mashwar\"|android:icon=\"@mipmap/ic_mashwar_$ROLE\" android:roundIcon=\"@mipmap/ic_mashwar_$ROLE\"|" AndroidManifest.xml >"$OUT/AndroidManifest.xml"
fi
if [[ "$ROLE" == driver ]]; then
  sed -i '/android.permission.INTERNET/a\  <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION"/>\n  <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION"/>' "$OUT/AndroidManifest.xml"
fi
"$TOOLS/aapt2" compile --dir res -o "$OUT/res/compiled.zip"
"$TOOLS/aapt2" link -I "$JAR" --manifest "$OUT/AndroidManifest.xml" -A "$OUT/assets" -o "$OUT/base.apk" "$OUT/res/compiled.zip"
javac --release 8 -encoding UTF-8 -cp "$JAR" -d "$OUT/classes" $(find src -name '*.java')
"$TOOLS/d8" --release --min-api 26 --lib "$JAR" --output "$OUT/dex" $(find "$OUT/classes" -name '*.class')
(cd "$OUT/dex" && zip -q "$OUT/base.apk" classes.dex)
"$TOOLS/zipalign" -f 4 "$OUT/base.apk" "$OUT/aligned.apk"
KEY="${ABK_DEMO_KEYSTORE:-$PWD/build/demo-preview.p12}"
if [[ ! -e "$KEY" ]]; then
  keytool -genkeypair -noprompt -keystore "$KEY" -storetype PKCS12 -storepass android -keypass android -alias demo -keyalg RSA -keysize 2048 -validity 3650 -dname "CN=ABK Mashwar Demo"
fi
"$TOOLS/apksigner" sign --ks "$KEY" --ks-pass pass:android --ks-key-alias demo --out "$OUT/ABK-Mashwar-$SUFFIX.apk" "$OUT/aligned.apk"
"$TOOLS/apksigner" verify --verbose "$OUT/ABK-Mashwar-$SUFFIX.apk"
