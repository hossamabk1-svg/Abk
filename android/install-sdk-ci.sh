#!/usr/bin/env bash
set -euo pipefail
: "${ANDROID_SDK_ROOT:?Set a writable SDK directory}"
mkdir -p "$ANDROID_SDK_ROOT/platforms" "$ANDROID_SDK_ROOT/build-tools"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
base='https://dl.google.com/android/repository'
cd "$tmp"
curl --fail --silent --show-error --location --retry 2 "$base/platform-35_r02.zip" -o platform.zip
curl --fail --silent --show-error --location --retry 2 "$base/build-tools_r35_linux.zip" -o tools.zip
printf '%s\n' '0bb560a90a7a2cbd0dd8348224d518b638fe7949  platform.zip' '2cfaa0bbb2336e9ec18ed3ecea84fa2e2af607bc  tools.zip' | sha1sum -c
unzip -qo platform.zip -d "$ANDROID_SDK_ROOT/platforms"
unzip -qo tools.zip -d "$ANDROID_SDK_ROOT/build-tools"
if [[ ! -e "$ANDROID_SDK_ROOT/build-tools/35.0.0" ]]; then
  mv "$ANDROID_SDK_ROOT/build-tools/android-15" "$ANDROID_SDK_ROOT/build-tools/35.0.0"
fi
