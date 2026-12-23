#!/bin/sh
# Mac'te derler (Xcode Command Line Tools yeterli): Intel ve Apple Silicon için tek paket.
set -e
cd "$(dirname "$0")"
rm -rf eksi-universe.saver
mkdir -p eksi-universe.saver/Contents/MacOS
cp Info.plist eksi-universe.saver/Contents/
clang -arch arm64 -arch x86_64 -mmacosx-version-min=12.0 -O3 -ffast-math -fobjc-arc -Wall -bundle \
  EksiUniverseView.m ../../uretim/cekirdek/evren.c \
  -framework AppKit -framework QuartzCore -framework ScreenSaver -framework IOKit \
  -o eksi-universe.saver/Contents/MacOS/eksi-universe
codesign --force --sign - eksi-universe.saver
clang -fobjc-arc -mmacosx-version-min=12.0 dene.m -framework AppKit -framework QuartzCore -framework ScreenSaver -o dene
echo "Hazır: $(pwd)/eksi-universe.saver"
