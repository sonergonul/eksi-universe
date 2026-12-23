/*
 * Döngünün karelerini standart çıktıya YUV 4:2:0 (BT.709, sınırlı aralık) olarak yazar.
 *
 *   video <görünüm> <en> <boy> <dpr> <sessiz-bölge> <süre> <fps>  > kareler.yuv
 *   video … kare <t>       tek kareyi PPM olarak yazar
 *   video … hareketsiz     hareketsiz sürümü PPM olarak yazar
 *   video … yerlesim       yerleşimi JSON olarak yazar
 */
#include <math.h>
#include <stdlib.h>
#include <string.h>

#include "evren.h"

#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif

static void write_ppm(const Evren *ev, int w, int h) {
  const uint8_t *p = ev_pixels(ev);
  uint8_t *row = malloc((size_t)w * 3);
  printf("P6\n%d %d\n255\n", w, h);
  for (int y = 0; y < h; y++) {
    for (int x = 0; x < w; x++, p += 4) { row[x * 3] = p[2]; row[x * 3 + 1] = p[1]; row[x * 3 + 2] = p[0]; }
    fwrite(row, 3, w, stdout);
  }
  free(row);
}

static void convert_tile(const uint8_t *px, uint8_t *yuv, int w, int h, int x0, int y0) {
  int x1 = x0 + EV_TILE > w ? w : x0 + EV_TILE, y1 = y0 + EV_TILE > h ? h : y0 + EV_TILE;
  uint8_t *u = yuv + (size_t)w * h, *v = u + (size_t)(w / 2) * (h / 2);
  for (int y = y0; y < y1; y++) {
    const uint8_t *p = px + ((size_t)y * w + x0) * 4;
    uint8_t *out = yuv + (size_t)y * w + x0;
    for (int x = x0; x < x1; x++, p += 4) *out++ = (uint8_t)((4064 * p[0] + 40256 * p[1] + 11966 * p[2] + (16 << 16) + 32768) >> 16);
  }
  for (int y = y0; y < y1; y += 2)
    for (int x = x0; x < x1; x += 2) {
      const uint8_t *a = px + ((size_t)y * w + x) * 4, *c = a + (size_t)w * 4;
      int b = a[0] + a[4] + c[0] + c[4], g = a[1] + a[5] + c[1] + c[5], r = a[2] + a[6] + c[2] + c[6];
      size_t at = (size_t)(y / 2) * (w / 2) + x / 2;
      u[at] = (uint8_t)((28784 * b - 22189 * g - 6596 * r + (512 << 16) + 131072) >> 18);
      v[at] = (uint8_t)((28784 * r - 26145 * g - 2639 * b + (512 << 16) + 131072) >> 18);
    }
}

int main(int argc, char **argv) {
  if (argc < 9) { fprintf(stderr, "kullanım: video <görünüm> <en> <boy> <dpr> <sessiz 0-3> <süre> <fps|kare|hareketsiz|yerlesim> <0|t>\n"); return 2; }
#ifdef _WIN32
  _setmode(_fileno(stdout), _O_BINARY);
#endif
  int look = ev_look_from_name(argv[1]);
  if (look < 0) { fprintf(stderr, "bilinmeyen görünüm: %s\n", argv[1]); return 2; }
  EvConfig cfg = { atoi(argv[2]), atoi(argv[3]), (float)atof(argv[4]), (EvLook)look, (EvQuiet)atoi(argv[5]), atof(argv[6]), 2002 };
  int w = cfg.width, h = cfg.height;
  Evren *ev = ev_create(&cfg);
  if (!ev) { fprintf(stderr, "bellek yetmedi\n"); return 1; }
  if (!strcmp(argv[7], "kare")) { ev_render(ev, atof(argv[8])); write_ppm(ev, w, h); }
  else if (!strcmp(argv[7], "hareketsiz")) { ev_render_still(ev); write_ppm(ev, w, h); }
  else if (!strcmp(argv[7], "yerlesim")) ev_dump_layout(ev, stdout);
  else {
    int fps = atoi(argv[7]), frames = (int)lround(cfg.period * fps), columns, rows;
    size_t size = (size_t)w * h * 3 / 2;
    uint8_t *yuv = malloc(size);
    setvbuf(stdout, NULL, _IOFBF, 1 << 20);
    for (int f = 0; f < frames; f++) {
      ev_render(ev, (double)f / fps);
      const uint8_t *dirty = ev_dirty(ev, &columns, &rows);
      for (int ty = 0; ty < rows; ty++)
        for (int tx = 0; tx < columns; tx++)
          if (f == 0 || dirty[ty * columns + tx]) convert_tile(ev_pixels(ev), yuv, w, h, tx * EV_TILE, ty * EV_TILE);
      if (fwrite(yuv, 1, size, stdout) != size) return 1;
    }
    free(yuv);
  }
  ev_destroy(ev);
  return 0;
}
