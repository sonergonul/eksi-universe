#!/bin/sh
# Linux'ta ya da WSL'de derler: sudo apt install gcc-mingw-w64-x86-64
set -e
cd "$(dirname "$0")"
x86_64-w64-mingw32-windres --codepage=65001 eksi-universe.rc -O coff -o /tmp/eksi-universe.res
x86_64-w64-mingw32-gcc -std=c11 -O3 -ffast-math -msse4.1 -Wall -Wextra -Wno-unused-parameter -municode -mwindows -static -s \
  eksi-universe.c ../../uretim/cekirdek/evren.c /tmp/eksi-universe.res -lshell32 -lwinmm -lgdi32 -luser32 -ladvapi32 -o eksi-universe.scr
ls -l eksi-universe.scr
