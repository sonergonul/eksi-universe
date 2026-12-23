/*
 * ekşi universe — Linux ekran koruyucusu
 *
 *   eksi-universe                    kendi tam ekran penceresini açar (X11 ya da XWayland); tuş/fare kapatır
 *   eksi-universe -root              xscreensaver'ın verdiği pencereye çizer
 *   eksi-universe -window-id 0x…     xscreensaver ayarlarındaki önizleme
 *
 *   --gorunum karisik|eksi-gece|eksi-gunduz|2002|matrix   (varsayılan karisik)
 *   --fps 0|30|60                                          (varsayılan: prizde 60, pilde 30)
 *   --hareketsiz                                           (GNOME'da animasyonlar kapalıysa kendiliğinden)
 */
#include <X11/Xatom.h>
#include <X11/Xlib.h>
#include <X11/Xutil.h>
#include <X11/extensions/XShm.h>
#include <X11/keysym.h>
#include <dirent.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/ipc.h>
#include <sys/shm.h>
#include <time.h>

#include "../../uretim/cekirdek/evren.h"

#define LOOP_SECONDS 96.0
#define LOOK_SECONDS 240.0
#define FADE_SECONDS 1.6
#define MAX_PIXELS 8847360L

static const EvLook MIX[] = { EV_MATRIX, EV_EKSI_GECE, EV_2002 };

static double seconds(void) {
  struct timespec now;
  clock_gettime(CLOCK_MONOTONIC, &now);
  return now.tv_sec + now.tv_nsec / 1e9;
}

/* Fişe takılı bir güç kaynağı "0" diyorsa pildeyiz. */
static int on_battery(void) {
  DIR *dir = opendir("/sys/class/power_supply");
  int battery = 0;
  if (!dir) return 0;
  for (struct dirent *entry; (entry = readdir(dir));) {
    char path[512];
    snprintf(path, sizeof path, "/sys/class/power_supply/%s/online", entry->d_name);
    FILE *file = entry->d_name[0] == '.' ? NULL : fopen(path, "r");
    if (!file) continue;
    int state = fgetc(file);
    fclose(file);
    if (state == '1') { battery = 0; break; }
    if (state == '0') battery = 1;
  }
  closedir(dir);
  return battery;
}

static int reduced_motion(void) {
  char answer[16] = "";
  FILE *pipe = popen("gsettings get org.gnome.desktop.interface enable-animations 2>/dev/null", "r");
  if (!pipe) return 0;
  if (!fgets(answer, sizeof answer, pipe)) answer[0] = 0;
  pclose(pipe);
  return !strncmp(answer, "false", 5);
}

static Window open_fullscreen(Display *display, int screen) {
  XSetWindowAttributes attributes = { 0 };
  attributes.background_pixel = BlackPixel(display, screen);
  attributes.event_mask = KeyPressMask | ButtonPressMask | PointerMotionMask | StructureNotifyMask;
  Window window = XCreateWindow(display, RootWindow(display, screen), 0, 0, DisplayWidth(display, screen), DisplayHeight(display, screen), 0, CopyFromParent,
                                InputOutput, CopyFromParent, CWBackPixel | CWEventMask, &attributes);
  Atom state = XInternAtom(display, "_NET_WM_STATE", False), full = XInternAtom(display, "_NET_WM_STATE_FULLSCREEN", False);
  XChangeProperty(display, window, state, XA_ATOM, 32, PropModeReplace, (unsigned char *)&full, 1);
  XStoreName(display, window, "ekşi universe");
  Pixmap empty = XCreateBitmapFromData(display, window, "\0", 1, 1);
  XColor black = { 0 };
  XDefineCursor(display, window, XCreatePixmapCursor(display, empty, empty, &black, &black, 0, 0));
  XMapRaised(display, window);
  return window;
}

int main(int argc, char **argv) {
  int look_choice = -1, fps_choice = -1, still = 0, own = 0, frames_limit = 0;
  Window window = 0;
  Display *display = XOpenDisplay(NULL);
  if (!display) { fprintf(stderr, "eksi-universe: X11 ekranına bağlanılamadı\n"); return 1; }
  int screen = DefaultScreen(display);
  const char *given = getenv("XSCREENSAVER_WINDOW");
  for (int i = 1; i < argc; i++) {
    const char *arg = argv[i][0] == '-' && argv[i][1] == '-' ? argv[i] + 1 : argv[i], *next = i + 1 < argc ? argv[i + 1] : NULL;
    if (!strcmp(arg, "-root")) window = given ? strtoul(given, NULL, 0) : RootWindow(display, screen);
    else if (!strcmp(arg, "-window-id") && next) window = strtoul(argv[++i], NULL, 0);
    else if (!strcmp(arg, "-gorunum") && next) look_choice = ev_look_from_name(argv[++i]); /* "karisik" → -1 */
    else if (!strcmp(arg, "-fps") && next) fps_choice = atoi(argv[++i]);
    else if (!strcmp(arg, "-hareketsiz")) still = 1;
    else if (!strcmp(arg, "-kare") && next) frames_limit = atoi(argv[++i]); /* test: bu kadar kareden sonra çık */
    else if (strcmp(arg, "-window")) { fprintf(stderr, "eksi-universe: bilinmeyen seçenek: %s\n", argv[i]); return 2; }
  }
  if (!window) { window = open_fullscreen(display, screen); own = 1; }
  if (!still) still = reduced_motion();

  XWindowAttributes area;
  XGetWindowAttributes(display, window, &area);
  if (area.depth < 24) { fprintf(stderr, "eksi-universe: 24 bit renk gerekiyor\n"); return 1; }
  GC gc = XCreateGC(display, window, 0, NULL);
  Evren *evren = NULL;
  XImage *image = NULL;
  XShmSegmentInfo shared = { 0 };
  int use_shared = XShmQueryExtension(display), width = 0, height = 0, shrink = 1, current = -1, fps = 60, drawn_still = 0;
  int start_x = -1, start_y = -1;
  double start = seconds(), next_frame = 0, checked = -10;
  long frames = 0;

  for (;;) {
    while (XPending(display)) {
      XEvent event;
      XNextEvent(display, &event);
      if (!own) continue;
      if (event.type == KeyPress || event.type == ButtonPress) goto done;
      if (event.type == MotionNotify) {
        if (start_x < 0) { start_x = event.xmotion.x_root; start_y = event.xmotion.y_root; }
        else if (abs(event.xmotion.x_root - start_x) > 8 || abs(event.xmotion.y_root - start_y) > 8) goto done;
      }
    }
    double now = seconds() - start;
    if (now < next_frame) {
      struct timespec rest = { 0, (long)((next_frame - now) * 1e9) };
      if (rest.tv_nsec > 200000000) rest.tv_nsec = 200000000;
      nanosleep(&rest, NULL);
      continue;
    }
    if (now - checked > 5) {
      fps = still ? 0 : fps_choice > 0 ? fps_choice : on_battery() ? 30 : 60;
      checked = now;
    }
    XGetWindowAttributes(display, window, &area);
    int look = look_choice >= 0 ? look_choice : (int)MIX[(int)(now / LOOK_SECONDS) % 3];
    if (area.width != width || area.height != height || look != current) {
      ev_destroy(evren);
      width = area.width; height = area.height; current = look; drawn_still = 0;
      shrink = (long)width * height > MAX_PIXELS ? 2 : 1;
      int w = width / shrink, h = height / shrink, least = w < h ? w : h;
      float dpr = least / 1080.0f * 1.1f;
      if (own && dpr < 0.85f) dpr = 0.85f;
      EvConfig config = { w, h, dpr, (EvLook)look, EV_QUIET_NONE, LOOP_SECONDS, 2002 };
      evren = ev_create(&config);
      if (!evren) return 1;
      if (image) {
        if (use_shared) { XShmDetach(display, &shared); shmdt(shared.shmaddr); image->data = NULL; }
        XDestroyImage(image);
      }
      if (use_shared) {
        image = XShmCreateImage(display, area.visual, area.depth, ZPixmap, NULL, &shared, width, height);
        shared.shmid = shmget(IPC_PRIVATE, (size_t)image->bytes_per_line * height, IPC_CREAT | 0600);
        shared.shmaddr = image->data = shmat(shared.shmid, NULL, 0);
        shared.readOnly = False;
        XShmAttach(display, &shared);
        XSync(display, False);
        shmctl(shared.shmid, IPC_RMID, NULL); /* program kapanınca kendiliğinden silinsin */
      } else
        image = XCreateImage(display, area.visual, area.depth, ZPixmap, 0, malloc((size_t)width * height * 4), width, height, 32, width * 4);
    }
    double part = look_choice >= 0 ? now : fmod(now, LOOK_SECONDS), left = LOOK_SECONDS - part;
    float level = (float)fmin(1, part / FADE_SECONDS);
    if (look_choice < 0 && left < FADE_SECONDS) level = (float)(left / FADE_SECONDS);
    if (fps) ev_render(evren, now);
    else if (!drawn_still) { ev_render_still(evren); drawn_still = 1; }

    const uint8_t *pixels = ev_pixels(evren);
    int w = width / shrink, k = (int)(level * level * (3 - 2 * level) * 256);
    for (int y = 0; y < height; y++) {
      int sy = y / shrink < height / shrink ? y / shrink : height / shrink - 1;
      const uint8_t *from = pixels + (size_t)sy * w * 4;
      uint8_t *to = (uint8_t *)image->data + (size_t)y * image->bytes_per_line;
      if (shrink == 1 && k == 256) { memcpy(to, from, (size_t)width * 4); continue; }
      for (int x = 0; x < width; x++) {
        const uint8_t *p = from + (size_t)(x / shrink < w ? x / shrink : w - 1) * 4;
        to[x * 4] = (uint8_t)(p[0] * k >> 8); to[x * 4 + 1] = (uint8_t)(p[1] * k >> 8); to[x * 4 + 2] = (uint8_t)(p[2] * k >> 8);
      }
    }
    int dx = (int)lround(4 * sin(now / 71)), dy = (int)lround(4 * cos(now / 97)) - 4; /* OLED yanmasına karşı */
    if (use_shared) XShmPutImage(display, window, gc, image, 0, 0, dx, dy, width, height, False);
    else XPutImage(display, window, gc, image, 0, 0, dx, dy, width, height);
    XSync(display, False);
    if (frames_limit && ++frames >= frames_limit) {
      printf("%ld kare, %.1f fps\n", frames, frames / (seconds() - start));
      break;
    }
    double step = fps ? 1.0 / fps : level < 1 ? 1.0 / 30 : 1.0;
    next_frame = next_frame + step > now ? next_frame + step : now + step * 0.5;
  }
done:
  ev_destroy(evren);
  XCloseDisplay(display);
  return 0;
}
