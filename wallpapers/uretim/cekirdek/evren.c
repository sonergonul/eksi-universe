#include "evren.h"

#include <math.h>
#include <stdlib.h>
#include <string.h>

#include "evren_veri.h"

#define STB_TRUETYPE_IMPLEMENTATION
#define STBTT_STATIC
#if defined(__GNUC__)
#pragma GCC diagnostic push
#pragma GCC diagnostic ignored "-Wunused-function"
#endif
#include "stb_truetype.h"
#if defined(__GNUC__)
#pragma GCC diagnostic pop
#endif

#ifndef M_PI
#define M_PI 3.14159265358979323846
#endif

/* ----- renkler -------------------------------------------------------------- */

typedef struct { uint8_t b, g, r; } Color;
#define RGB(hex) { (hex) & 255, ((hex) >> 8) & 255, ((hex) >> 16) & 255 }

typedef struct {
  const char *name;
  Color background, star, linked, titled, edge, label;
  Color active_edge, active_label, packet, ring;
  float star_alpha, edge_alpha, label_alpha, active_edge_alpha, glow_alpha;
} Palette;

/* Her görünümde zemin → çizgi → düğüm → yazı → hareketli ışık sırası parlaklıkça ayrıktır; renkler
 * tamamen kaldırılsa bile okunur (denetle.py bunu ölçer). */
static const Palette PALETTES[EV_LOOKS] = {
  [EV_EKSI_GECE] = { "eksi-gece", RGB(0x0d100e), RGB(0x8d9689), RGB(0x6fa63f), RGB(0x81c14b), RGB(0x81c14b), RGB(0xcfd6c8),
                     RGB(0x9ddb63), RGB(0xffffff), RGB(0xf4ffe4), RGB(0xb7ec86), 0.34f, 0.21f, 0.74f, 0.80f, 0.50f },
  [EV_EKSI_GUNDUZ] = { "eksi-gunduz", RGB(0xe6eadf), RGB(0x8b9484), RGB(0x6f9f4c), RGB(0x4b8a2c), RGB(0x4b8a2c), RGB(0x3a4435),
                       RGB(0x2f7a1c), RGB(0x10190b), RGB(0x174d0a), RGB(0x2f7a1c), 0.42f, 0.26f, 0.86f, 0.85f, 0.22f },
  [EV_2002] = { "2002", RGB(0x000000), RGB(0xd8d8d8), RGB(0xbdbdbd), RGB(0xe8e8e8), RGB(0x008a00), RGB(0xe8d800),
                RGB(0x35f04a), RGB(0xfff64a), RGB(0xffffff), RGB(0xffffff), 0.36f, 0.62f, 0.72f, 1.00f, 0.42f },
  [EV_MATRIX] = { "matrix", RGB(0x000000), RGB(0x2f8f52), RGB(0x2fb562), RGB(0x46d67d), RGB(0x1f9c50), RGB(0x9af0b8),
                  RGB(0x4fe88a), RGB(0xeafff1), RGB(0xf2fff6), RGB(0x9dffc2), 0.34f, 0.25f, 0.70f, 0.75f, 0.46f },
};

const char *ev_look_name(EvLook look) { return PALETTES[look].name; }

int ev_look_from_name(const char *name) {
  for (int i = 0; i < EV_LOOKS; i++)
    if (!strcmp(PALETTES[i].name, name)) return i;
  return -1;
}

/* ----- yapılar -------------------------------------------------------------- */

typedef struct { float x, y, r; int visible; } Spot; /* ekrandaki düğüm */

typedef struct {
  int node, x, y, w, h; /* yazının ekrandaki kutusu */
  float size;
  uint8_t *mask;
  int is_static; /* sürekli görünür mü, yoksa yalnızca bir sahnede mi? */
} Label;

typedef struct { int edge; float start, duration; } Flight; /* bkz çizgisi boyunca giden ışık */

typedef struct {
  int node, first, count; /* scene_edges içindeki aralık */
  float start, duration, strength; /* çok bkz veren başlıkların çizgi demeti ekranı boğmasın */
  int label;
} Scene;

typedef struct { int column; float offset, tail, level; int laps, text; } Stream;

typedef struct { stbtt_fontinfo info; float scale; int ascent; } Face;

typedef struct { int w, h, dx, dy; uint8_t *mask; } Glyph;

struct Evren {
  EvConfig cfg;
  const Palette *pal;
  uint8_t *base, *frame, *protect; /* sabit katman, kare, etiketlerin arkasında kalması gereken alan */
  uint8_t *tiles, *previous, *report;
  int columns, rows;
  float zoom, cx, cy; /* piksel / harita birimi, ortadaki harita noktası */
  Spot *spots;
  Face face, mono;
  Label *labels;
  int label_count, *label_of; /* düğüm → etiket, yoksa -1 */
  Flight *flights;
  int flight_count;
  Scene *scenes;
  int scene_count, *scene_edges, scene_edge_count;
  Stream *streams;
  int stream_count, rain_rows, rain_columns;
  float cell_w, cell_h;
  uint8_t *rain_quiet;
  Glyph rain_glyph[128], name_glyph[128];
  float name_advance, name_size;
};

/* ----- yardımcılar ---------------------------------------------------------- */

static float clampf(float v, float lo, float hi) { return v < lo ? lo : v > hi ? hi : v; }
static float smooth(float v) { v = clampf(v, 0, 1); return v * v * (3 - 2 * v); }
static float fractf(double v) { return (float)(v - floor(v)); }

static uint32_t hash(uint32_t v) {
  v ^= v >> 16; v *= 0x7feb352dU; v ^= v >> 15; v *= 0x846ca68bU; v ^= v >> 16;
  return v;
}
static float random01(uint32_t a, uint32_t b) { return (float)(hash(a * 0x9e3779b9U ^ hash(b)) >> 8) / 16777216.0f; }

/* 0…1: ekranın bu yüksekliğinde harita ne kadar görünür olsun? */
static float quiet_level(const Evren *ev, float x, float y) {
  float v = y / ev->cfg.height;
  switch (ev->cfg.quiet) {
    case EV_QUIET_PHONE: return 1 - 0.62f * smooth((v - 0.04f) / 0.05f) * smooth((0.33f - v) / 0.09f);
    case EV_QUIET_TABLET: return 1 - 0.55f * smooth((v - 0.03f) / 0.05f) * smooth((0.30f - v) / 0.09f);
    case EV_QUIET_WATCH: {
      float dx = x / ev->cfg.width - 0.5f, dy = v - 0.5f;
      return 0.30f + 0.70f * smooth((sqrtf(dx * dx + dy * dy) - 0.20f) / 0.22f);
    }
    default: return 1;
  }
}

/* ----- çizim ---------------------------------------------------------------- */

/* Çizim hedefi: sabit katmana (tiles = NULL) ya da kareye (dokunulan karolar işaretlenir). */
typedef struct { uint8_t *px; uint8_t *tiles; const uint8_t *protect; int w, h, columns; } Canvas;

static inline void blend(uint8_t *p, Color c, int a) {
  p[0] += ((c.b - p[0]) * a + 127) / 255;
  p[1] += ((c.g - p[1]) * a + 127) / 255;
  p[2] += ((c.r - p[2]) * a + 127) / 255;
}

static inline void put(const Canvas *cv, int x, int y, Color c, float alpha) {
  size_t i = (size_t)y * cv->w + x;
  int a = (int)(alpha * 255 + 0.5f);
  if (cv->protect) a = a * (255 - cv->protect[i]) / 255;
  if (a <= 0) return;
  blend(cv->px + i * 4, c, a);
  if (cv->tiles) cv->tiles[(y / EV_TILE) * cv->columns + x / EV_TILE] = 1;
}

/* Kenarı yumuşatılmış doğru parçası; saydamlık başından sonuna a0 → a1 değişir. */
static void draw_line(const Canvas *cv, float x0, float y0, float x1, float y1, float width, Color c, float a0, float a1) {
  float dx = x1 - x0, dy = y1 - y0, length = sqrtf(dx * dx + dy * dy);
  if (length < 0.01f) return;
  int steep = fabsf(dy) > fabsf(dx);
  if (steep) { float t = x0; x0 = y0; y0 = t; t = x1; x1 = y1; y1 = t; }
  if (x0 > x1) { float t = x0; x0 = x1; x1 = t; t = y0; y0 = y1; y1 = t; t = a0; a0 = a1; a1 = t; }
  float slope = (y1 - y0) / (x1 - x0), cosine = 1 / sqrtf(1 + slope * slope);
  float half = width * 0.5f, reach = (half + 0.5f) / cosine;
  int major = steep ? cv->h : cv->w, minor = steep ? cv->w : cv->h;
  int from = (int)floorf(x0), to = (int)ceilf(x1);
  if (from < 0) from = 0;
  if (to > major) to = major;
  for (int m = from; m < to; m++) {
    float along = m + 0.5f, center = y0 + (along - x0) * slope;
    float cap = clampf(along - x0 + 0.5f, 0, 1) * clampf(x1 - along + 0.5f, 0, 1);
    float alpha = a0 + (a1 - a0) * clampf((along - x0) / (x1 - x0), 0, 1);
    if (alpha * cap < 0.004f) continue;
    int lo = (int)floorf(center - reach), hi = (int)ceilf(center + reach);
    if (lo < 0) lo = 0;
    if (hi > minor) hi = minor;
    for (int n = lo; n < hi; n++) {
      float cover = clampf(half + 0.5f - fabsf(n + 0.5f - center) * cosine, 0, 1) * (width < 1 ? width : 1);
      if (cover <= 0) continue;
      if (steep) put(cv, n, m, c, cover * alpha * cap);
      else put(cv, m, n, c, cover * alpha * cap);
    }
  }
}

/* inner = 0 ise dolu daire, değilse halka. */
static void draw_disc(const Canvas *cv, float cx, float cy, float outer, float inner, Color c, float alpha) {
  if (alpha < 0.004f) return;
  int x0 = (int)floorf(cx - outer - 1), x1 = (int)ceilf(cx + outer + 1), y0 = (int)floorf(cy - outer - 1), y1 = (int)ceilf(cy + outer + 1);
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > cv->w) x1 = cv->w;
  if (y1 > cv->h) y1 = cv->h;
  float tiny = outer < 0.5f ? outer * outer * 4 : 1; /* yarım pikselden küçük noktalar soluklaşır */
  float radius = outer < 0.5f ? 0.5f : outer;
  for (int y = y0; y < y1; y++)
    for (int x = x0; x < x1; x++) {
      float dx = x + 0.5f - cx, dy = y + 0.5f - cy, d = sqrtf(dx * dx + dy * dy);
      float cover = clampf(radius + 0.5f - d, 0, 1);
      if (inner > 0) cover *= clampf(d - inner + 0.5f, 0, 1);
      if (cover > 0) put(cv, x, y, c, cover * alpha * tiny);
    }
}

static void draw_glow(const Canvas *cv, float cx, float cy, float radius, Color c, float alpha) {
  int x0 = (int)floorf(cx - radius), x1 = (int)ceilf(cx + radius), y0 = (int)floorf(cy - radius), y1 = (int)ceilf(cy + radius);
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > cv->w) x1 = cv->w;
  if (y1 > cv->h) y1 = cv->h;
  float inverse = 1 / (radius * radius);
  for (int y = y0; y < y1; y++)
    for (int x = x0; x < x1; x++) {
      float dx = x + 0.5f - cx, dy = y + 0.5f - cy, u = 1 - (dx * dx + dy * dy) * inverse;
      if (u > 0) put(cv, x, y, c, alpha * u * u * u);
    }
}

static void draw_mask(const Canvas *cv, const uint8_t *mask, int mw, int mh, int x, int y, Color c, float alpha) {
  int a = (int)(alpha * 256);
  if (a <= 0) return;
  for (int j = 0; j < mh; j++) {
    int py = y + j;
    if (py < 0 || py >= cv->h) continue;
    for (int i = 0; i < mw; i++) {
      int px = x + i, m = mask[j * mw + i];
      if (!m || px < 0 || px >= cv->w) continue;
      size_t at = (size_t)py * cv->w + px;
      int value = m * a >> 8;
      if (cv->protect) value = value * (255 - cv->protect[at]) / 255;
      blend(cv->px + at * 4, c, value);
      if (cv->tiles) cv->tiles[(py / EV_TILE) * cv->columns + px / EV_TILE] = 1;
    }
  }
}

/* ----- yazı ----------------------------------------------------------------- */

static void face_init(Face *face, const unsigned char *data, float px) {
  int descent, gap;
  stbtt_InitFont(&face->info, data, 0);
  face->scale = stbtt_ScaleForMappingEmToPixels(&face->info, px);
  stbtt_GetFontVMetrics(&face->info, &face->ascent, &descent, &gap);
}

static const unsigned char *look_font(EvLook look) {
  return look == EV_2002 ? ev_font_2002 : look == EV_MATRIX ? ev_font_mono : ev_font_sans;
}

static float text_width(const Face *face, const char *text) {
  float width = 0;
  for (const char *p = text; *p; p++) {
    int advance, bearing;
    stbtt_GetCodepointHMetrics(&face->info, *p, &advance, &bearing);
    width += advance * face->scale;
    if (p[1]) width += face->scale * stbtt_GetCodepointKernAdvance(&face->info, *p, p[1]);
  }
  return width;
}

/* Yazıyı tek bir saydamlık maskesine döker; yerleşim yarım piksel hassasiyetindedir. */
static uint8_t *text_mask(const Face *face, const char *text, int w, int h, float baseline) {
  uint8_t *mask = calloc((size_t)w * h, 1);
  float x = 1;
  for (const char *p = text; *p; p++) {
    int advance, bearing, x0, y0, x1, y1;
    float shift = x - floorf(x);
    stbtt_GetCodepointHMetrics(&face->info, *p, &advance, &bearing);
    stbtt_GetCodepointBitmapBoxSubpixel(&face->info, *p, face->scale, face->scale, shift, 0, &x0, &y0, &x1, &y1);
    int gw = x1 - x0, gh = y1 - y0;
    if (gw > 0 && gh > 0) {
      uint8_t *glyph = malloc((size_t)gw * gh);
      stbtt_MakeCodepointBitmapSubpixel(&face->info, glyph, gw, gh, gw, face->scale, face->scale, shift, 0, *p);
      int ox = (int)floorf(x) + x0, oy = (int)lroundf(baseline) + y0;
      for (int j = 0; j < gh; j++)
        for (int i = 0; i < gw; i++) {
          int px = ox + i, py = oy + j;
          if (px < 0 || py < 0 || px >= w || py >= h) continue;
          int sum = mask[py * w + px] + glyph[j * gw + i];
          mask[py * w + px] = sum > 255 ? 255 : sum;
        }
      free(glyph);
    }
    x += advance * face->scale;
    if (p[1]) x += face->scale * stbtt_GetCodepointKernAdvance(&face->info, *p, p[1]);
  }
  return mask;
}

static void bake_glyphs(Glyph *out, const unsigned char *font, float px) {
  Face face;
  face_init(&face, font, px);
  for (int c = 33; c < 127; c++) {
    int x0, y0, x1, y1;
    if (!stbtt_FindGlyphIndex(&face.info, c)) continue;
    stbtt_GetCodepointBitmapBox(&face.info, c, face.scale, face.scale, &x0, &y0, &x1, &y1);
    Glyph *g = &out[c];
    g->w = x1 - x0; g->h = y1 - y0; g->dx = x0; g->dy = y0;
    if (g->w <= 0 || g->h <= 0) continue;
    g->mask = malloc((size_t)g->w * g->h);
    stbtt_MakeCodepointBitmap(&face.info, g->mask, g->w, g->h, g->w, face.scale, face.scale, c);
  }
}

/* ----- yerleşim ------------------------------------------------------------- */

static const char *title_of(int node) { return ev_nodes[node].title < 0 ? NULL : ev_titles[ev_nodes[node].title]; }

/* Kameranın sabit duracağı yer: bkz çizgisi ve başlık yönünden en dolu pencere. */
static void choose_view(Evren *ev) {
  const float page_w = 10196, page_h = 7018;
  float w = ev->cfg.width / ev->cfg.dpr, h = ev->cfg.height / ev->cfg.dpr;
  float dp_per_unit = 0.27f;
  if (w / 9700 > dp_per_unit) dp_per_unit = w / 9700;
  if (h / 6700 > dp_per_unit) dp_per_unit = h / 6700;
  if (ev->cfg.quiet == EV_QUIET_WATCH) dp_per_unit = 0.30f;
  ev->zoom = dp_per_unit * ev->cfg.dpr;
  float half_w = ev->cfg.width / ev->zoom / 2, half_h = ev->cfg.height / ev->zoom / 2;
  float best = -1;
  for (int iy = 0; iy <= 16; iy++)
    for (int ix = 0; ix <= 24; ix++) {
      float cx = half_w * 2 >= page_w ? page_w / 2 : half_w + (page_w - 2 * half_w) * ix / 24;
      float cy = half_h * 2 >= page_h ? page_h / 2 : half_h + (page_h - 2 * half_h) * iy / 16;
      float score = 0;
      for (int i = 0; i < EV_NODES; i++) {
        const EvNode *n = &ev_nodes[i];
        float dx = fabsf(n->x2 * 0.5f - cx) / half_w, dy = fabsf(n->y2 * 0.5f - cy) / half_h;
        if (n->titled && dx < 0.92f && dy < 0.92f) score += (1 + n->r2 * 0.03f) * (1.25f - 0.5f * (dx > dy ? dx : dy));
      }
      if (score > best) { best = score; ev->cx = cx; ev->cy = cy; }
    }
  for (int i = 0; i < EV_NODES; i++) {
    Spot *s = &ev->spots[i];
    s->x = ev->cfg.width * 0.5f + (ev_nodes[i].x2 * 0.5f - ev->cx) * ev->zoom;
    s->y = ev->cfg.height * 0.5f + (ev_nodes[i].y2 * 0.5f - ev->cy) * ev->zoom;
    float r = ev_nodes[i].r2 * 0.5f * ev->zoom, least = (ev_nodes[i].titled ? 1.5f : 0.75f) * ev->cfg.dpr;
    s->r = r > least ? r : least;
    float m = 4 * ev->cfg.dpr;
    s->visible = s->x > -m && s->y > -m && s->x < ev->cfg.width + m && s->y < ev->cfg.height + m;
  }
}

static int edge_visible(const Evren *ev, int e) { return ev->spots[ev_edges[e].a].visible && ev->spots[ev_edges[e].b].visible; }

static int overlaps(const Evren *ev, float x, float y, float w, float h, float pad) {
  for (int i = 0; i < ev->label_count; i++) {
    const Label *l = &ev->labels[i];
    if (x < l->x + l->w + pad && x + w + pad > l->x && y < l->y + l->h + pad * 0.5f && y + h + pad * 0.5f > l->y) return 1;
  }
  return 0;
}

/* Etiketi düğümün altına, olmazsa üstüne, sağına, soluna yerleştirmeyi dener. */
static int place_label(Evren *ev, int node, float pad, int is_static) {
  const char *title = title_of(node);
  const Spot *s = &ev->spots[node];
  float dpr = ev->cfg.dpr;
  if (!title || !s->visible || ev->label_of[node] >= 0) return 0;
  float size = (11.5f + clampf(ev_nodes[node].r2 * 0.11f, 0, 7)) * dpr;
  Face face;
  face_init(&face, look_font(ev->cfg.look), size);
  float width = text_width(&face, title), height = size * 1.25f, edge = 10 * dpr, gap = 3 * dpr;
  if (width > ev->cfg.width * 0.62f) return 0;
  float spots[4][2] = {
    { s->x - width / 2, s->y + s->r + gap },
    { s->x - width / 2, s->y - s->r - gap - height },
    { s->x + s->r + gap * 1.6f, s->y - height / 2 },
    { s->x - s->r - gap * 1.6f - width, s->y - height / 2 },
  };
  for (int i = 0; i < 4; i++) {
    float x = spots[i][0], y = spots[i][1];
    if (x < edge || y < edge || x + width > ev->cfg.width - edge || y + height > ev->cfg.height - edge) continue;
    if (overlaps(ev, x, y, width, height, pad)) continue;
    Label *l = &ev->labels[ev->label_count];
    l->node = node; l->size = size; l->is_static = is_static;
    l->x = (int)lroundf(x) - 1; l->y = (int)lroundf(y); l->w = (int)ceilf(width) + 3; l->h = (int)ceilf(height) + 1;
    l->mask = text_mask(&face, title, l->w, l->h, size * 0.95f);
    ev->label_of[node] = ev->label_count++;
    return 1;
  }
  return 0;
}

static const Evren *sort_ev; /* qsort bağlam alamadığı için; ev_create tek iş parçacığında çağrılır */
static int by_radius(const void *a, const void *b) {
  int i = *(const int *)a, j = *(const int *)b;
  return ev_nodes[j].r2 != ev_nodes[i].r2 ? ev_nodes[j].r2 - ev_nodes[i].r2 : i - j;
}
static int *sort_weight;
static int by_weight(const void *a, const void *b) {
  int i = *(const int *)a, j = *(const int *)b;
  return sort_weight[j] != sort_weight[i] ? sort_weight[j] - sort_weight[i] : i - j;
}

static void layout_labels(Evren *ev) {
  int *order = malloc(sizeof(int) * EV_NODES), count = 0;
  for (int i = 0; i < EV_NODES; i++) {
    ev->label_of[i] = -1;
    if (ev->spots[i].visible && title_of(i)) order[count++] = i;
  }
  qsort(order, count, sizeof(int), by_radius);
  float dpr = ev->cfg.dpr, area = ev->cfg.width / dpr * (ev->cfg.height / dpr);
  int limit = (int)(area / (ev->cfg.quiet == EV_QUIET_WATCH ? 12000 : 19000));
  for (int i = 0; i < count && ev->label_count < limit; i++) place_label(ev, order[i], 13 * dpr, 1);
  free(order);
}

/* Sahneler: sırayla öne çıkan başlıklar ve verdikleri bkz'ler. */
static void layout_scenes(Evren *ev) {
  int *weight = calloc(EV_NODES, sizeof(int)), *order = malloc(sizeof(int) * EV_NODES), count = 0;
  for (int e = 0; e < EV_EDGES; e++)
    if (edge_visible(ev, e)) weight[ev_edges[e].a]++;
  for (int i = 0; i < EV_NODES; i++)
    if (weight[i] >= 2 && title_of(i)) order[count++] = i;
  sort_weight = weight;
  qsort(order, count, sizeof(int), by_weight);

  float dpr = ev->cfg.dpr, w = ev->cfg.width / dpr, h = ev->cfg.height / dpr;
  double per_loop = clampf(sqrtf(w * h) / 300, 2, 6) * ev->cfg.period / 12;
  int wanted = (int)lround(per_loop);
  if (wanted < 2) wanted = 2;
  ev->scenes = calloc(wanted, sizeof(Scene));
  ev->scene_edges = malloc(sizeof(int) * EV_EDGES);
  float spacing = 0.34f * (ev->cfg.width < ev->cfg.height ? ev->cfg.width : ev->cfg.height);
  for (; ev->scene_count < wanted && spacing > dpr; spacing *= 0.6f)
    for (int i = 0; i < count && ev->scene_count < wanted; i++) {
      int node = order[i], ok = 1;
      for (int k = 0; k < ev->scene_count; k++) {
        const Spot *a = &ev->spots[node], *b = &ev->spots[ev->scenes[k].node];
        if (hypotf(a->x - b->x, a->y - b->y) < spacing) ok = 0;
      }
      if (!ok) continue;
      if (ev->label_of[node] < 0 && !place_label(ev, node, 6 * dpr, 0)) continue;
      Scene *s = &ev->scenes[ev->scene_count++];
      s->node = node; s->label = ev->label_of[node]; s->first = ev->scene_edge_count;
      for (int e = 0; e < EV_EDGES; e++)
        if (ev_edges[e].a == node && edge_visible(ev, e)) {
          ev->scene_edges[ev->scene_edge_count++] = e;
          place_label(ev, ev_edges[e].b, 6 * dpr, 0); /* hedefin adı yalnızca bu sahnede görünür */
        }
      s->count = ev->scene_edge_count - s->first;
      s->strength = clampf(1.15f - 0.012f * s->count, 0.42f, 1);
    }
  /* Art arda gelen sahneler ekranın farklı yerlerinde olsun */
  for (int i = 0; i < ev->scene_count; i++) {
    int slot = (i * 2 + (i * 2 >= ev->scene_count && ev->scene_count % 2 == 0)) % ev->scene_count;
    ev->scenes[i].start = (slot + 0.15f) / ev->scene_count;
    float share = (float)(ev->cfg.period * 1.45 / ev->scene_count);
    ev->scenes[i].duration = clampf(share, 5.0f, (float)ev->cfg.period * 0.8f);
  }
  free(weight);
  free(order);
}

static float edge_length(const Evren *ev, int e) {
  const Spot *a = &ev->spots[ev_edges[e].a], *b = &ev->spots[ev_edges[e].b];
  return hypotf(b->x - a->x, b->y - a->y) / ev->cfg.dpr;
}

static void layout_flights(Evren *ev) {
  int *pool = malloc(sizeof(int) * EV_EDGES), count = 0;
  for (int e = 0; e < EV_EDGES; e++) {
    float length = edge_length(ev, e);
    if (edge_visible(ev, e) && length > 26 && length < 900) pool[count++] = e;
  }
  float area = ev->cfg.width / ev->cfg.dpr * (ev->cfg.height / ev->cfg.dpr);
  float per_second = area / (ev->cfg.look == EV_2002 ? 190000 : 230000);
  int wanted = (int)(per_second * ev->cfg.period);
  if (ev->cfg.look == EV_MATRIX) wanted = wanted * 2 / 3;
  if (wanted < 3) wanted = 3;
  if (!count) wanted = 0;
  ev->flights = calloc(wanted ? wanted : 1, sizeof(Flight));
  for (int i = 0; i < wanted; i++) {
    Flight *f = &ev->flights[ev->flight_count++];
    f->edge = pool[(int)(random01(i, ev->cfg.seed + 11) * count) % count];
    f->start = fractf((i + random01(i, ev->cfg.seed + 12) * 0.9) / wanted); /* döngüye eşit yayılır */
    f->duration = clampf(edge_length(ev, f->edge) / 62, 1.6f, (float)ev->cfg.period * 0.45f);
  }
  free(pool);
}

static void layout_rain(Evren *ev) {
  float dpr = ev->cfg.dpr;
  ev->cell_w = 11.5f * dpr;
  ev->cell_h = 17 * dpr;
  ev->rain_columns = (int)(ev->cfg.width / ev->cell_w) + 1;
  ev->rain_rows = (int)(ev->cfg.height / ev->cell_h) + 1;
  bake_glyphs(ev->rain_glyph, ev_font_mono, 14 * dpr);
  ev->rain_quiet = malloc((size_t)ev->rain_columns * ev->rain_rows);
  for (int r = 0; r < ev->rain_rows; r++)
    for (int c = 0; c < ev->rain_columns; c++) {
      float x = c * ev->cell_w, y = r * ev->cell_h, level = quiet_level(ev, x, y);
      for (int i = 0; i < ev->label_count; i++) {
        const Label *l = &ev->labels[i];
        if (!l->is_static) continue;
        if (x + ev->cell_w > l->x && x < l->x + l->w && y + ev->cell_h > l->y && y < l->y + l->h) level *= 0;
      }
      ev->rain_quiet[r * ev->rain_columns + c] = (uint8_t)(level * 255);
    }
  ev->streams = calloc((size_t)ev->rain_columns * 2, sizeof(Stream));
  for (int i = 0; i < ev->rain_columns * 2; i++) { /* sütun başına arkada soluk, önde parlak iki akıntı */
    int front = i & 1, c = i * 7919;
    if (random01(c, ev->cfg.seed + 21) > (front ? 0.62f : 0.92f)) continue;
    Stream *s = &ev->streams[ev->stream_count++];
    s->column = i / 2;
    s->tail = 12 + random01(c, ev->cfg.seed + 22) * 24;
    s->offset = random01(c, ev->cfg.seed + 23);
    float depth = random01(c, ev->cfg.seed + 24);
    s->level = front ? 0.50f + 0.34f * depth : 0.16f + 0.20f * depth;
    float speed = front ? 7.0f + 5.0f * depth : 4.0f + 3.0f * depth, span = ev->rain_rows + s->tail + 6;
    s->laps = (int)lroundf((float)(speed * ev->cfg.period) / span);
    if (s->laps < 1) s->laps = 1;
    s->text = (int)(random01(i / 2, ev->cfg.seed + 25) * EV_TITLES); /* iki akıntı da aynı harfleri aydınlatır */
  }
}

/* ----- sabit katman --------------------------------------------------------- */

static void protect_label(Evren *ev, const Label *l) {
  int pad = (int)ceilf(3.2f * ev->cfg.dpr), w = l->w + 2 * pad, h = l->h + 2 * pad;
  uint8_t *halo = calloc((size_t)w * h, 1);
  int *near_row = malloc(sizeof(int) * w);
  for (int y = 0; y < l->h; y++) { /* yazının çevresini pad kadar büyüt, dışa doğru yumuşat */
    for (int x = 0; x < l->w; x++) {
      if (l->mask[y * l->w + x] < 96) continue;
      if (x > 0 && x < l->w - 1 && y > 0 && y < l->h - 1 && l->mask[y * l->w + x - 1] > 95 && l->mask[y * l->w + x + 1] > 95 &&
          l->mask[(y - 1) * l->w + x] > 95 && l->mask[(y + 1) * l->w + x] > 95) continue;
      for (int j = -pad; j <= pad; j++)
        for (int i = -pad; i <= pad; i++) {
          float d = sqrtf((float)(i * i + j * j)) / pad;
          int v = d >= 1 ? 0 : (int)(255 * smooth((1 - d) * 1.8f));
          uint8_t *p = &halo[(y + pad + j) * w + x + pad + i];
          if (v > *p) *p = v;
        }
    }
  }
  free(near_row);
  for (int y = 0; y < h; y++)
    for (int x = 0; x < w; x++) {
      int px = l->x - pad + x, py = l->y - pad + y;
      if (px < 0 || py < 0 || px >= ev->cfg.width || py >= ev->cfg.height) continue;
      size_t at = (size_t)py * ev->cfg.width + px;
      int v = halo[y * w + x] * 230 / 255;
      if (v > ev->protect[at]) ev->protect[at] = v;
    }
  free(halo);
}

static void draw_base(Evren *ev) {
  const Palette *pal = ev->pal;
  Canvas cv = { ev->base, NULL, NULL, ev->cfg.width, ev->cfg.height, ev->columns };
  size_t pixels = (size_t)ev->cfg.width * ev->cfg.height;
  for (size_t i = 0; i < pixels; i++) {
    ev->base[i * 4] = pal->background.b; ev->base[i * 4 + 1] = pal->background.g;
    ev->base[i * 4 + 2] = pal->background.r; ev->base[i * 4 + 3] = 255;
  }
  for (int i = 0; i < ev->label_count; i++)
    if (ev->labels[i].is_static) protect_label(ev, &ev->labels[i]);
  cv.protect = ev->protect;
  float dpr = ev->cfg.dpr, sparse = ev->cfg.quiet == EV_QUIET_WATCH ? 0.5f : 1; /* küçük ekranda daha seyrek */
  for (int e = 0; e < EV_EDGES; e++) {
    const Spot *a = &ev->spots[ev_edges[e].a], *b = &ev->spots[ev_edges[e].b];
    float fade = sparse / (1 + edge_length(ev, e) / 1400); /* çok uzun çizgiler ekranı boğmasın */
    draw_line(&cv, a->x, a->y, b->x, b->y, 1.0f * dpr, pal->edge, pal->edge_alpha * fade * quiet_level(ev, a->x, a->y),
              pal->edge_alpha * fade * quiet_level(ev, b->x, b->y));
  }
  uint8_t *linked = calloc(EV_NODES, 1);
  for (int e = 0; e < EV_EDGES; e++) linked[ev_edges[e].a] = linked[ev_edges[e].b] = 1;
  for (int pass = 0; pass < 2; pass++)
    for (int i = 0; i < EV_NODES; i++) {
      const Spot *s = &ev->spots[i];
      int plain = !linked[i] && !ev_nodes[i].titled;
      if (!s->visible || !ev_nodes[i].r2 || plain == pass) continue;
      float q = quiet_level(ev, s->x, s->y);
      if (plain) {
        float twinkle = 0.55f + 0.45f * random01(i, 5);
        draw_disc(&cv, s->x, s->y, s->r, 0, pal->star, pal->star_alpha * twinkle * q);
      } else if (ev->cfg.look == EV_2002) { /* orijinal çizimdeki gibi içi boş daire */
        draw_disc(&cv, s->x, s->y, s->r + 0.6f * dpr, 0, pal->background, 1);
        draw_disc(&cv, s->x, s->y, s->r + 0.6f * dpr, s->r - 0.6f * dpr, ev_nodes[i].titled ? pal->titled : pal->linked, 0.85f * q);
      } else {
        draw_disc(&cv, s->x, s->y, s->r + 1.2f * dpr, 0, pal->background, 0.9f);
        draw_disc(&cv, s->x, s->y, s->r, 0, ev_nodes[i].titled ? pal->titled : pal->linked, (ev_nodes[i].titled ? 0.95f : 0.7f) * q);
      }
    }
  free(linked);
  cv.protect = NULL;
  for (int i = 0; i < ev->label_count; i++) {
    const Label *l = &ev->labels[i];
    if (l->is_static) draw_mask(&cv, l->mask, l->w, l->h, l->x, l->y, pal->label, pal->label_alpha * quiet_level(ev, l->x + l->w / 2.0f, l->y));
  }
}

/* ----- hareketli katman ----------------------------------------------------- */

static void draw_active_label(Evren *ev, const Canvas *cv, int index, float level) {
  if (index < 0 || level < 0.004f) return;
  const Label *l = &ev->labels[index];
  Canvas plain = *cv;
  plain.protect = NULL;
  float q = 0.5f + 0.5f * quiet_level(ev, l->x + l->w / 2.0f, l->y);
  draw_mask(&plain, l->mask, l->w, l->h, l->x, l->y, ev->pal->active_label, level * q);
}

/* Matrix: ad, harfleri soldan sağa çözülerek okunur hale gelir. */
static void draw_decoding_label(Evren *ev, const Canvas *cv, int index, float progress, float level, double t) {
  if (index < 0 || level < 0.004f) return;
  if (progress >= 1) { draw_active_label(ev, cv, index, level); return; }
  const Label *l = &ev->labels[index];
  const char *title = title_of(l->node);
  int length = (int)strlen(title), tick = (int)floor(t * 10 + 1e-6);
  float step = (float)(l->w - 3) / length;
  Canvas plain = *cv;
  plain.protect = NULL;
  float q = 0.5f + 0.5f * quiet_level(ev, l->x + l->w / 2.0f, l->y);
  for (int i = 0; i < length; i++) {
    float solved = clampf(progress * (length + 3) - i, 0, 1);
    int x = l->x + (int)(i * step), w = (int)ceilf(step) + 1;
    if (solved > 0.5f) { /* maskenin bu harfe düşen dilimi */
      for (int j = 0; j < l->h; j++) {
        if (l->y + j < 0 || l->y + j >= cv->h) continue;
        for (int k = 0; k < w && x - l->x + k < l->w; k++) {
          int m = l->mask[j * l->w + x - l->x + k];
          if (m && x + k >= 0 && x + k < cv->w) put(&plain, x + k, l->y + j, ev->pal->active_label, m / 255.0f * level * q);
        }
      }
    } else if (title[i] != ' ') {
      const Glyph *g = &ev->rain_glyph[33 + hash(i * 131 + (tick / 2) * 7 + index) % 90];
      if (g->mask) draw_mask(&plain, g->mask, g->w, g->h, x + g->dx, l->y + (int)(l->size * 0.95f) + g->dy, ev->pal->label, level * 0.45f * q);
    }
  }
}

static void draw_packet(Evren *ev, const Canvas *cv, int edge, float where, float level) {
  const Palette *pal = ev->pal;
  const Spot *a = &ev->spots[ev_edges[edge].a], *b = &ev->spots[ev_edges[edge].b];
  float dpr = ev->cfg.dpr, dx = b->x - a->x, dy = b->y - a->y, length = hypotf(dx, dy);
  if (length < 1) return;
  float x = a->x + dx * where, y = a->y + dy * where, tail = clampf(30 * dpr / length, 0, where);
  level *= quiet_level(ev, x, y);
  draw_line(cv, a->x + dx * (where - tail), a->y + dy * (where - tail), x, y, 1.9f * dpr, pal->packet, 0, 0.85f * level);
  draw_glow(cv, x, y, 9 * dpr, pal->ring, pal->glow_alpha * level);
  draw_disc(cv, x, y, 2.1f * dpr, 0, pal->packet, level);
}

/* Bkz hedefe vardığında bir kez genişleyip sönen halka. */
static void draw_arrival(Evren *ev, const Canvas *cv, int node, float seconds) {
  float p = seconds / 1.5f, dpr = ev->cfg.dpr;
  if (p <= 0 || p >= 1) return;
  const Spot *s = &ev->spots[node];
  float r = s->r + (3 + 15 * (1 - (1 - p) * (1 - p))) * dpr;
  draw_disc(cv, s->x, s->y, r, r - 1.4f * dpr, ev->pal->ring, 0.62f * (1 - p) * (1 - p) * quiet_level(ev, s->x, s->y));
}

static void draw_highlight(Evren *ev, const Canvas *cv, int edge, float grown, float level) {
  const Spot *a = &ev->spots[ev_edges[edge].a], *b = &ev->spots[ev_edges[edge].b];
  float alpha = ev->pal->active_edge_alpha * level;
  draw_line(cv, a->x, a->y, a->x + (b->x - a->x) * grown, a->y + (b->y - a->y) * grown, 1.5f * ev->cfg.dpr, ev->pal->active_edge,
            alpha * quiet_level(ev, a->x, a->y), alpha * 0.8f * quiet_level(ev, b->x, b->y));
}

static void draw_node_lit(Evren *ev, const Canvas *cv, int node, float level) {
  const Spot *s = &ev->spots[node];
  float dpr = ev->cfg.dpr, q = quiet_level(ev, s->x, s->y) * level;
  draw_glow(cv, s->x, s->y, s->r + 13 * dpr, ev->pal->active_edge, 0.34f * q);
  if (ev->cfg.look == EV_2002) draw_disc(cv, s->x, s->y, s->r + 0.9f * dpr, s->r - 0.9f * dpr, ev->pal->packet, q);
  else draw_disc(cv, s->x, s->y, s->r, 0, ev->pal->active_edge, q);
}

static void draw_scenes(Evren *ev, const Canvas *cv, double t) {
  double period = ev->cfg.period;
  int matrix = ev->cfg.look == EV_MATRIX;
  for (int i = 0; i < ev->scene_count; i++) {
    const Scene *s = &ev->scenes[i];
    float now = fractf(t / period - s->start) * (float)period;
    if (now >= s->duration) continue;
    float level = smooth(now / 1.1f) * smooth((s->duration - now) / 1.5f);
    float flight = clampf(s->duration * 0.34f, 1.6f, 3.2f);
    for (int k = 0; k < s->count; k++) {
      int e = ev->scene_edges[s->first + k];
      float begin = 0.35f + 0.9f * random01(e, ev->cfg.seed + 31), progress = smooth((now - begin) / flight);
      draw_highlight(ev, cv, e, progress, level * s->strength);
    }
    draw_node_lit(ev, cv, s->node, level);
    for (int k = 0; k < s->count; k++) {
      int e = ev->scene_edges[s->first + k], target = ev_edges[e].b;
      float begin = 0.35f + 0.9f * random01(e, ev->cfg.seed + 31), raw = (now - begin) / flight, progress = smooth(raw);
      if (raw > 0 && raw < 1) draw_packet(ev, cv, e, progress, clampf(raw * 8, 0, 1) * clampf((1 - raw) * 10, 0, 1) * level);
      float after = now - begin - flight * 0.94f;
      draw_arrival(ev, cv, target, after);
      float lit = smooth(after / 0.7f) * level;
      if (matrix) draw_decoding_label(ev, cv, ev->label_of[target], clampf(after / 1.1f, 0, 1), smooth(after / 0.3f) * level * 0.9f, t);
      else draw_active_label(ev, cv, ev->label_of[target], lit * 0.9f);
    }
    if (matrix) draw_decoding_label(ev, cv, s->label, clampf(now / 1.3f, 0, 1), level, t);
    else draw_active_label(ev, cv, s->label, level);
  }
}

static void draw_flights(Evren *ev, const Canvas *cv, double t) {
  double period = ev->cfg.period;
  int retro = ev->cfg.look == EV_2002; /* 2002: çizgi yeniden çizilir ve yavaşça söner */
  for (int i = 0; i < ev->flight_count; i++) {
    const Flight *f = &ev->flights[i];
    float now = fractf(t / period - f->start) * (float)period, raw = now / f->duration;
    int target = ev_edges[f->edge].b;
    if (retro) {
      float rest = now - f->duration, hold = raw < 1 ? 1 : 1 - smooth(rest / 3.2f);
      if (hold > 0) draw_highlight(ev, cv, f->edge, smooth(raw), 0.75f * hold);
    }
    if (raw < 1) draw_packet(ev, cv, f->edge, smooth(raw), 0.85f * clampf(raw * 8, 0, 1) * clampf((1 - raw) * 10, 0, 1));
    draw_arrival(ev, cv, target, now - f->duration * 0.94f);
  }
}

static void draw_rain(Evren *ev, const Canvas *cv, double t) {
  float baseline = 13.4f * ev->cfg.dpr;
  for (int i = 0; i < ev->stream_count; i++) {
    const Stream *s = &ev->streams[i];
    float span = ev->rain_rows + s->tail + 6;
    float head = fractf(t / ev->cfg.period * s->laps + s->offset) * span;
    int x = (int)(s->column * ev->cell_w), text = s->text;
    const char *p = ev_titles[text];
    for (int r = 0; r < ev->rain_rows; r++) {
      if (!*p) { text = (text + 1) % EV_TITLES; p = ev_titles[text]; continue; } /* başlıklar arasında bir boşluk */
      int c = *p++;
      float behind = head - r;
      if (behind <= 0 || behind >= s->tail || c == ' ') continue;
      const Glyph *g = &ev->rain_glyph[c & 127];
      if (!g->mask) continue;
      float body = 1 - behind / s->tail, level = s->level * body * sqrtf(body) * smooth(behind);
      float hot = behind < 2.2f ? smooth(behind / 0.8f) * smooth((2.2f - behind) / 1.4f) : 0;
      float q = ev->rain_quiet[r * ev->rain_columns + s->column] / 255.0f;
      if (q <= 0) continue;
      int y = (int)(r * ev->cell_h + baseline) + g->dy;
      Color c0 = RGB(0x22c062);
      draw_mask(cv, g->mask, g->w, g->h, x + g->dx, y, c0, level * q);
      if (hot > 0.01f) draw_mask(cv, g->mask, g->w, g->h, x + g->dx, y, ev->pal->label, hot * (0.25f + s->level * 0.8f) * q);
    }
  }
}

static void begin_frame(Evren *ev) {
  int w = ev->cfg.width, h = ev->cfg.height;
  uint8_t *swap = ev->previous;
  ev->previous = ev->tiles;
  ev->tiles = swap;
  for (int ty = 0; ty < ev->rows; ty++)
    for (int tx = 0; tx < ev->columns; tx++) {
      if (!ev->previous[ty * ev->columns + tx]) continue;
      int x = tx * EV_TILE, width = x + EV_TILE > w ? w - x : EV_TILE, bottom = (ty + 1) * EV_TILE > h ? h : (ty + 1) * EV_TILE;
      for (int y = ty * EV_TILE; y < bottom; y++) {
        size_t at = ((size_t)y * w + x) * 4;
        memcpy(ev->frame + at, ev->base + at, (size_t)width * 4);
      }
    }
  memset(ev->tiles, 0, (size_t)ev->columns * ev->rows);
}

static void end_frame(Evren *ev) {
  for (int i = 0; i < ev->columns * ev->rows; i++) ev->report[i] = ev->tiles[i] | ev->previous[i];
}

void ev_render(Evren *ev, double t) {
  begin_frame(ev);
  Canvas cv = { ev->frame, ev->tiles, ev->protect, ev->cfg.width, ev->cfg.height, ev->columns };
  if (ev->cfg.look == EV_MATRIX) draw_rain(ev, &cv, t);
  draw_flights(ev, &cv, t);
  draw_scenes(ev, &cv, t);
  end_frame(ev);
}

void ev_render_still(Evren *ev) {
  begin_frame(ev);
  Canvas cv = { ev->frame, ev->tiles, ev->protect, ev->cfg.width, ev->cfg.height, ev->columns };
  if (ev->cfg.look == EV_MATRIX) draw_rain(ev, &cv, ev->cfg.period * 0.4);
  int lit = ev->scene_count < 3 ? ev->scene_count : 3;
  for (int i = 0; i < lit; i++) {
    const Scene *s = &ev->scenes[i];
    for (int k = 0; k < s->count; k++) draw_highlight(ev, &cv, ev->scene_edges[s->first + k], 1, 0.85f * s->strength);
    draw_node_lit(ev, &cv, s->node, 1);
    for (int k = 0; k < s->count; k++) draw_active_label(ev, &cv, ev->label_of[ev_edges[ev->scene_edges[s->first + k]].b], 0.85f);
    draw_active_label(ev, &cv, s->label, 1);
  }
  end_frame(ev);
}

/* ----- yaşam döngüsü -------------------------------------------------------- */

Evren *ev_create(const EvConfig *config) {
  Evren *ev = calloc(1, sizeof(Evren));
  ev->cfg = *config;
  ev->pal = &PALETTES[config->look];
  size_t pixels = (size_t)config->width * config->height;
  ev->columns = (config->width + EV_TILE - 1) / EV_TILE;
  ev->rows = (config->height + EV_TILE - 1) / EV_TILE;
  size_t tiles = (size_t)ev->columns * ev->rows;
  ev->base = malloc(pixels * 4);
  ev->frame = malloc(pixels * 4);
  ev->protect = calloc(pixels, 1);
  ev->tiles = malloc(tiles);
  ev->previous = malloc(tiles);
  ev->report = malloc(tiles);
  ev->spots = malloc(sizeof(Spot) * EV_NODES);
  ev->labels = calloc(EV_TITLES, sizeof(Label));
  ev->label_of = malloc(sizeof(int) * EV_NODES);
  if (!ev->base || !ev->frame || !ev->protect || !ev->tiles || !ev->previous || !ev->report || !ev->spots || !ev->labels || !ev->label_of) {
    ev_destroy(ev);
    return NULL;
  }
  memset(ev->tiles, 1, tiles); /* ilk karede her şey yenidir */
  memset(ev->previous, 1, tiles);
  sort_ev = ev;
  choose_view(ev);
  layout_labels(ev);
  layout_scenes(ev);
  layout_flights(ev);
  if (config->look == EV_MATRIX) layout_rain(ev);
  draw_base(ev);
  memcpy(ev->frame, ev->base, pixels * 4);
  return ev;
}

void ev_destroy(Evren *ev) {
  if (!ev) return;
  for (int i = 0; i < ev->label_count; i++) free(ev->labels[i].mask);
  for (int i = 0; i < 128; i++) free(ev->rain_glyph[i].mask);
  free(ev->base); free(ev->frame); free(ev->protect); free(ev->tiles); free(ev->previous); free(ev->report);
  free(ev->spots); free(ev->labels); free(ev->label_of); free(ev->flights); free(ev->scenes); free(ev->scene_edges);
  free(ev->streams); free(ev->rain_quiet); free(ev);
}

const uint8_t *ev_pixels(const Evren *ev) { return ev->frame; }

const uint8_t *ev_dirty(const Evren *ev, int *columns, int *rows) {
  *columns = ev->columns;
  *rows = ev->rows;
  return ev->report;
}

void ev_dump_layout(const Evren *ev, FILE *out) {
  fprintf(out, "{\"w\":%d,\"h\":%d,\"dpr\":%g,\"look\":\"%s\",\"nodes\":[", ev->cfg.width, ev->cfg.height, ev->cfg.dpr, ev->pal->name);
  for (int i = 0, first = 1; i < EV_NODES; i++) {
    const Spot *s = &ev->spots[i];
    if (!s->visible || !ev_nodes[i].r2) continue;
    fprintf(out, "%s[%d,%.1f,%.1f,%.2f,%d]", first ? "" : ",", i, s->x, s->y, s->r, ev_nodes[i].titled);
    first = 0;
  }
  fprintf(out, "],\"edges\":[");
  for (int e = 0, first = 1; e < EV_EDGES; e++) {
    const Spot *a = &ev->spots[ev_edges[e].a], *b = &ev->spots[ev_edges[e].b];
    if (!a->visible && !b->visible) continue;
    fprintf(out, "%s[%d,%d,%.1f,%.1f,%.1f,%.1f]", first ? "" : ",", ev_edges[e].a, ev_edges[e].b, a->x, a->y, b->x, b->y);
    first = 0;
  }
  fprintf(out, "],\"labels\":[");
  for (int i = 0; i < ev->label_count; i++) {
    const Label *l = &ev->labels[i];
    fprintf(out, "%s{\"n\":%d,\"t\":\"%s\",\"x\":%d,\"y\":%d,\"w\":%d,\"s\":%.1f,\"k\":%d}", i ? "," : "", l->node, title_of(l->node), l->x, l->y, l->w, l->size, l->is_static);
  }
  fprintf(out, "],\"scenes\":[");
  for (int i = 0; i < ev->scene_count; i++) {
    const Scene *s = &ev->scenes[i];
    fprintf(out, "%s{\"n\":%d,\"start\":%.4f,\"d\":%.2f,\"to\":[", i ? "," : "", s->node, s->start, s->duration);
    for (int k = 0; k < s->count; k++) fprintf(out, "%s%d", k ? "," : "", ev_edges[ev->scene_edges[s->first + k]].b);
    fprintf(out, "]}");
  }
  fprintf(out, "]}\n");
}
