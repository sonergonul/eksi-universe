/*
 * ekşi universe — Windows ekran koruyucusu (.scr)
 *
 *   /s            tam ekran çalış (her monitörde kendi çözünürlüğünde)
 *   /p <pencere>  Ayarlar'daki küçük önizleme
 *   /c            ayar penceresi
 *
 * Video değildir; harita her açılışta anlık çizilir. Bu yüzden tek dosya HD'den 8K'ya, dikey ve
 * ultra geniş ekranlara uyar.
 *   - Prizde 60, pilde 30 fps. Pil tasarrufu açıksa ya da Windows'ta "Animasyon efektleri"
 *     kapalıysa hareketsiz görüntüye geçer.
 *   - Görüntü OLED yanmasına karşı dakikalar içinde birkaç piksel kayar (göz fark etmez).
 */
#define WIN32_LEAN_AND_MEAN
#ifndef UNICODE
#define UNICODE
#define _UNICODE
#endif
#include <windows.h>
#include <shellapi.h>
#include <mmsystem.h>
#include <math.h>
#include <stdlib.h>

#include "../../uretim/cekirdek/evren.h"
#include "resource.h"

#define MAX_SCREENS 8
#define LOOP_SECONDS 96.0    /* videodakinden uzun döngü: daha çok başlık sırayla öne çıkar */
#define LOOK_SECONDS 240.0   /* "karışık"ta görünüm değiştirme aralığı */
#define FADE_SECONDS 1.6
#define MAX_PIXELS 8847360   /* 4K'nın üstünde yarı çözünürlükte çizilip büyütülür */
static const wchar_t *const REGISTRY = L"Software\\eksi-universe";

typedef struct { DWORD look, fps, respect_motion; } Settings; /* look: 0 karışık, 1… EvLook+1; fps: 0 otomatik */

typedef struct {
  HWND window;
  int width, height, render_width, render_height, order;
  Evren *evren;
  int look;
  uint8_t *faded;
} Screen;

static Settings settings = { 0, 0, 1 };
static Screen screens[MAX_SCREENS];
static int screen_count, preview;
static POINT first_mouse = { -1, -1 };
static const EvLook MIX[] = { EV_MATRIX, EV_EKSI_GECE, EV_2002 }; /* gündüz görünümü karanlık odada parlamasın */

/* ----- ayarlar -------------------------------------------------------------- */

static DWORD read_value(const wchar_t *name, DWORD fallback) {
  DWORD value, size = sizeof value;
  return RegGetValueW(HKEY_CURRENT_USER, REGISTRY, name, RRF_RT_REG_DWORD, NULL, &value, &size) == ERROR_SUCCESS ? value : fallback;
}

static void load_settings(void) {
  settings.look = read_value(L"Gorunum", 0);
  settings.fps = read_value(L"KareHizi", 0);
  settings.respect_motion = read_value(L"HareketAzaltmayaUy", 1);
  if (settings.look > EV_LOOKS) settings.look = 0;
}

static void save_settings(void) {
  RegSetKeyValueW(HKEY_CURRENT_USER, REGISTRY, L"Gorunum", REG_DWORD, &settings.look, sizeof(DWORD));
  RegSetKeyValueW(HKEY_CURRENT_USER, REGISTRY, L"KareHizi", REG_DWORD, &settings.fps, sizeof(DWORD));
  RegSetKeyValueW(HKEY_CURRENT_USER, REGISTRY, L"HareketAzaltmayaUy", REG_DWORD, &settings.respect_motion, sizeof(DWORD));
}

static INT_PTR CALLBACK settings_dialog(HWND dialog, UINT message, WPARAM wp, LPARAM lp) {
  static const wchar_t *const looks[] = { L"Karışık (4 dakikada bir değişir)", L"Ekşi (gece)", L"Ekşi (gündüz)", L"2002", L"Matrix gözlüğü" };
  static const wchar_t *const rates[] = { L"Otomatik (prizde 60, pilde 30 fps)", L"60 fps (akıcı)", L"30 fps (pil tasarrufu)" };
  (void)lp;
  switch (message) {
    case WM_INITDIALOG:
      for (int i = 0; i < 5; i++) SendDlgItemMessageW(dialog, IDC_LOOK, CB_ADDSTRING, 0, (LPARAM)looks[i]);
      for (int i = 0; i < 3; i++) SendDlgItemMessageW(dialog, IDC_FPS, CB_ADDSTRING, 0, (LPARAM)rates[i]);
      SendDlgItemMessageW(dialog, IDC_LOOK, CB_SETCURSEL, settings.look, 0);
      SendDlgItemMessageW(dialog, IDC_FPS, CB_SETCURSEL, settings.fps == 60 ? 1 : settings.fps == 30 ? 2 : 0, 0);
      CheckDlgButton(dialog, IDC_MOTION, settings.respect_motion ? BST_CHECKED : BST_UNCHECKED);
      return TRUE;
    case WM_COMMAND:
      if (LOWORD(wp) == IDOK) {
        LRESULT rate = SendDlgItemMessageW(dialog, IDC_FPS, CB_GETCURSEL, 0, 0);
        settings.look = (DWORD)SendDlgItemMessageW(dialog, IDC_LOOK, CB_GETCURSEL, 0, 0);
        settings.fps = rate == 1 ? 60 : rate == 2 ? 30 : 0;
        settings.respect_motion = IsDlgButtonChecked(dialog, IDC_MOTION) == BST_CHECKED;
        save_settings();
      }
      if (LOWORD(wp) == IDOK || LOWORD(wp) == IDCANCEL) { EndDialog(dialog, 0); return TRUE; }
      break;
  }
  return FALSE;
}

/* 0: hareketsiz */
static int current_fps(void) {
  BOOL animations = TRUE;
  if (settings.respect_motion && SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION, 0, &animations, 0) && !animations) return 0;
  SYSTEM_POWER_STATUS power;
  int battery = GetSystemPowerStatus(&power) && power.ACLineStatus == 0;
  if (battery && power.SystemStatusFlag == 1) return 0; /* pil tasarrufu modu */
  if (settings.fps) return (int)settings.fps;
  return battery || preview ? 30 : 60;
}

/* ----- çizim ---------------------------------------------------------------- */

static void prepare(Screen *s, int look) {
  if (s->evren && s->look == look) return;
  ev_destroy(s->evren);
  int least = s->render_width < s->render_height ? s->render_width : s->render_height;
  float dpr = least / 1080.0f * 1.1f;
  if (!preview && dpr < 0.85f) dpr = 0.85f;
  EvConfig config = { s->render_width, s->render_height, dpr, (EvLook)look, EV_QUIET_NONE, LOOP_SECONDS, 2002u + s->order };
  s->evren = ev_create(&config);
  s->look = look;
}

static void present(Screen *s, HDC dc, float level, double now) {
  if (!s->evren) return;
  const uint8_t *pixels = ev_pixels(s->evren);
  size_t size = (size_t)s->render_width * s->render_height * 4;
  if (level < 0.999f) { /* görünümler siyaha sönerek değişir */
    int k = (int)(level * 256);
    if (!s->faded) s->faded = malloc(size);
    if (s->faded) {
      for (size_t i = 0; i < size; i++) s->faded[i] = (uint8_t)(pixels[i] * k >> 8);
      pixels = s->faded;
    }
  } else if (s->faded) {
    free(s->faded);
    s->faded = NULL;
  }
  BITMAPINFO info = { 0 };
  info.bmiHeader.biSize = sizeof(BITMAPINFOHEADER);
  info.bmiHeader.biWidth = s->render_width;
  info.bmiHeader.biHeight = -s->render_height;
  info.bmiHeader.biPlanes = 1;
  info.bmiHeader.biBitCount = 32;
  int dx = preview ? 0 : (int)lround(4 * sin(now / 71)), dy = preview ? 0 : (int)lround(4 * cos(now / 97)) - 4;
  if (s->render_width == s->width)
    SetDIBitsToDevice(dc, dx, dy, s->width, s->height, 0, 0, 0, s->height, pixels, &info, DIB_RGB_COLORS);
  else {
    SetStretchBltMode(dc, COLORONCOLOR);
    StretchDIBits(dc, dx, dy, s->width, s->height, 0, 0, s->render_width, s->render_height, pixels, &info, DIB_RGB_COLORS, SRCCOPY);
  }
}

static LRESULT CALLBACK window_proc(HWND window, UINT message, WPARAM wp, LPARAM lp) {
  switch (message) {
    case WM_SETCURSOR:
      if (!preview) { SetCursor(NULL); return TRUE; }
      break;
    case WM_ERASEBKGND: return 1;
    case WM_DESTROY: PostQuitMessage(0); return 0;
    case WM_SYSCOMMAND:
      if ((wp & 0xfff0) == SC_SCREENSAVE || (wp & 0xfff0) == SC_CLOSE) return 0;
      break;
    case WM_MOUSEMOVE:
      if (!preview) {
        POINT p;
        GetCursorPos(&p);
        if (first_mouse.x < 0) first_mouse = p;
        else if (abs(p.x - first_mouse.x) > 8 || abs(p.y - first_mouse.y) > 8) PostQuitMessage(0);
      }
      return 0;
    case WM_KEYDOWN: case WM_SYSKEYDOWN: case WM_LBUTTONDOWN: case WM_RBUTTONDOWN: case WM_MBUTTONDOWN: case WM_MOUSEWHEEL: case WM_POINTERDOWN:
      if (!preview) PostQuitMessage(0);
      return 0;
    case WM_ACTIVATEAPP:
      if (!preview && !wp) PostQuitMessage(0);
      return 0;
  }
  return DefWindowProcW(window, message, wp, lp);
}

static void add_screen(HWND window, int width, int height) {
  Screen *s = &screens[screen_count];
  int shrink = (long long)width * height > MAX_PIXELS ? 2 : 1;
  s->window = window;
  s->width = width;
  s->height = height;
  s->render_width = width / shrink;
  s->render_height = height / shrink;
  s->order = screen_count++;
}

static BOOL CALLBACK open_monitor(HMONITOR monitor, HDC dc, LPRECT area, LPARAM instance) {
  (void)monitor; (void)dc;
  if (screen_count == MAX_SCREENS) return FALSE;
  int w = area->right - area->left, h = area->bottom - area->top;
  HWND window = CreateWindowExW(WS_EX_TOPMOST | WS_EX_TOOLWINDOW, L"EksiUniverse", L"ekşi universe", WS_POPUP | WS_VISIBLE, area->left, area->top, w, h, NULL, NULL,
                                (HINSTANCE)instance, NULL);
  if (window) add_screen(window, w, h);
  return TRUE;
}

static int look_at(double now) {
  if (settings.look) return (int)settings.look - 1;
  return MIX[(int)(now / LOOK_SECONDS) % (int)(sizeof MIX / sizeof *MIX)];
}

static float fade_at(double now) {
  double left = LOOK_SECONDS - fmod(now, LOOK_SECONDS), passed = settings.look ? now : fmod(now, LOOK_SECONDS);
  double level = passed < FADE_SECONDS ? passed / FADE_SECONDS : 1;
  if (!settings.look && left < FADE_SECONDS) level = left / FADE_SECONDS;
  return (float)(level * level * (3 - 2 * level));
}

static void run(void) {
  LARGE_INTEGER frequency, start, tick;
  QueryPerformanceFrequency(&frequency);
  QueryPerformanceCounter(&start);
  double next = 0, checked = -10;
  int fps = 60, still_look = -1;
  timeBeginPeriod(1);
  for (;;) {
    MSG message;
    while (PeekMessageW(&message, NULL, 0, 0, PM_REMOVE)) {
      if (message.message == WM_QUIT) goto done;
      TranslateMessage(&message);
      DispatchMessageW(&message);
    }
    if (preview && !IsWindow(screens[0].window)) break;
    QueryPerformanceCounter(&tick);
    double now = (double)(tick.QuadPart - start.QuadPart) / frequency.QuadPart;
    if (now < next) {
      DWORD wait = (DWORD)((next - now) * 1000);
      if (wait > 0) MsgWaitForMultipleObjects(0, NULL, FALSE, wait, QS_ALLINPUT);
      continue;
    }
    if (now - checked > 5) { /* fiş çekilirse ya da ayar değişirse birkaç saniyede uyar */
      fps = current_fps();
      checked = now;
    }
    int look = look_at(now), still = fps == 0;
    float level = fade_at(now);
    for (int i = 0; i < screen_count; i++) {
      Screen *s = &screens[i];
      prepare(s, look);
      if (!s->evren) continue;
      if (!still) ev_render(s->evren, now);
      else if (still_look != look || i > 0) ev_render_still(s->evren);
      HDC dc = GetDC(s->window);
      present(s, dc, level, now);
      ReleaseDC(s->window, dc);
    }
    still_look = still ? look : -1;
    double step = still ? (level < 0.999f ? 1.0 / 30 : 1.0) : 1.0 / fps;
    next = next + step > now ? next + step : now + step * 0.5;
  }
done:
  timeEndPeriod(1);
  for (int i = 0; i < screen_count; i++) { ev_destroy(screens[i].evren); free(screens[i].faded); }
}

int WINAPI wWinMain(HINSTANCE instance, HINSTANCE unused, LPWSTR line, int show) {
  (void)unused; (void)line; (void)show;
  int argc;
  wchar_t **argv = CommandLineToArgvW(GetCommandLineW(), &argc), mode = L'c';
  HWND parent = NULL;
  if (argc > 1 && (argv[1][0] == L'/' || argv[1][0] == L'-')) {
    const wchar_t *digits = argv[1][2] == L':' ? argv[1] + 3 : argc > 2 ? argv[2] : L"0";
    mode = (wchar_t)towlower(argv[1][1]);
    parent = (HWND)(UINT_PTR)_wcstoui64(digits, NULL, 10);
  }
  LocalFree(argv);
  load_settings();
  if (mode == L'c') { DialogBoxW(instance, MAKEINTRESOURCEW(IDD_SETTINGS), parent, settings_dialog); return 0; }

  WNDCLASSW wc = { 0 };
  wc.lpfnWndProc = window_proc;
  wc.hInstance = instance;
  wc.hbrBackground = (HBRUSH)GetStockObject(BLACK_BRUSH);
  wc.hIcon = LoadIconW(instance, MAKEINTRESOURCEW(IDI_APP));
  wc.lpszClassName = L"EksiUniverse";
  RegisterClassW(&wc);
  if (mode == L'p') {
    RECT area;
    if (!GetClientRect(parent, &area)) return 1;
    preview = 1;
    HWND window = CreateWindowExW(0, wc.lpszClassName, L"", WS_CHILD | WS_VISIBLE, 0, 0, area.right, area.bottom, parent, NULL, instance, NULL);
    if (window) add_screen(window, area.right, area.bottom);
  } else if (mode == L's') {
    HANDLE single = CreateMutexW(NULL, TRUE, L"Local\\eksi-universe-ekran-koruyucu");
    if (GetLastError() == ERROR_ALREADY_EXISTS) return 0;
    (void)single;
    EnumDisplayMonitors(NULL, NULL, open_monitor, (LPARAM)instance);
    if (screen_count) SetForegroundWindow(screens[0].window);
    SetThreadExecutionState(ES_CONTINUOUS); /* ekranı açık tutmaz: güç ayarları geçerli kalır */
  }
  if (!screen_count) return 1;
  run();
  return 0;
}
