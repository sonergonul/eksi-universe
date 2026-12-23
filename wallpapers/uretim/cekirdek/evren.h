/*
 * ekşi universe duvar kağıdı çekirdeği
 *
 * 2002 haritasını (site/data/universe.json) dört görünümde, dikişsiz döngüyle çizer. Bağımlılığı
 * yoktur: aynı dosya hem videoları üreten araca (video.c) hem de Windows, macOS ve Linux ekran
 * koruyucularına derlenir.
 *
 * Hareket kuralları (baş dönmesi ve ışığa duyarlılık için):
 *   - Kamera hiç hareket etmez, dönmez, yakınlaşmaz. Hareket eden yalnızca küçük ışık noktaları,
 *     çizilen bkz çizgileri ve yerinde sönüp yanan harflerdir.
 *   - Hiçbir öğe saniyede üçten fazla yanıp sönmez; bütün geçişler yumuşaktır.
 *   - Anlam yalnızca renkle değil parlaklık ve hareketle de verilir (renk körlüğü).
 */
#ifndef EVREN_H
#define EVREN_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef enum { EV_EKSI_GECE, EV_EKSI_GUNDUZ, EV_2002, EV_MATRIX, EV_LOOKS } EvLook;

/* Saat, bildirim gibi öğelerin geldiği yerlerde haritayı kısar. */
typedef enum { EV_QUIET_NONE, EV_QUIET_PHONE, EV_QUIET_TABLET, EV_QUIET_WATCH } EvQuiet;

typedef struct {
  int width, height;
  float dpr;     /* 1 dp kaç piksel (4K'da 2 civarı) */
  EvLook look;
  EvQuiet quiet;
  double period; /* döngü süresi, saniye; t ile t + period aynı kareyi verir */
  uint32_t seed;
} EvConfig;

typedef struct Evren Evren;

Evren *ev_create(const EvConfig *config);
void ev_destroy(Evren *ev);

/* t anındaki kareyi çizer. */
void ev_render(Evren *ev, double t);

/* Hareketsiz sürüm (hareket azaltma tercihi, 0 fps): birkaç başlığın bkz'leri yanık, sabit kare. */
void ev_render_still(Evren *ev);

/* Üstten alta BGRX, satır genişliği width * 4 bayt. */
const uint8_t *ev_pixels(const Evren *ev);

/* Son iki karede değişen 32×32'lik karolar (satır satır, 1 = değişti). */
const uint8_t *ev_dirty(const Evren *ev, int *columns, int *rows);
#define EV_TILE 32

const char *ev_look_name(EvLook look);
int ev_look_from_name(const char *name); /* bilinmiyorsa -1 */

/* SVG üretimi için görünür düğüm/bkz/etiket yerleşimini JSON olarak yazar. */
#include <stdio.h>
void ev_dump_layout(const Evren *ev, FILE *out);

#ifdef __cplusplus
}
#endif
#endif
