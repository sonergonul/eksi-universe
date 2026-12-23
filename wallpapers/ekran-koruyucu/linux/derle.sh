#!/bin/sh
# sudo apt install gcc libx11-dev libxext-dev      (Fedora: gcc libX11-devel libXext-devel)
set -e
cd "$(dirname "$0")"
gcc -std=c11 -D_DEFAULT_SOURCE -O3 -ffast-math -msse4.1 -Wall -Wextra -Wno-unused-parameter eksi-universe.c ../../uretim/cekirdek/evren.c \
  -lX11 -lXext -lm -s -o eksi-universe
ls -l eksi-universe
