/*
 * ekşi universe — macOS ekran koruyucusu (.saver)
 *
 * Harita anlık çizilir: Retina, 5K ve harici ekranların hepsine kendi çözünürlüğünde uyar.
 *   - Prizde 60, pilde 30 fps. Düşük Güç Modu açıksa ya da Erişilebilirlik → "Hareketi azalt"
 *     seçiliyse hareketsiz görüntü gösterir.
 *   - Kurulum: eksi-universe.saver dosyasına çift tıkla.
 */
#import <AppKit/AppKit.h>
#import <IOKit/ps/IOPowerSources.h>
#import <QuartzCore/QuartzCore.h>
#import <ScreenSaver/ScreenSaver.h>

#include <stdbool.h>

#include "../../uretim/cekirdek/evren.h"

static const double kLoopSeconds = 96, kLookSeconds = 240, kFadeSeconds = 1.6;
static const CGFloat kMaxPixels = 8847360; /* üstünde yarı çözünürlükte çizilir */
static const EvLook kMix[] = { EV_MATRIX, EV_EKSI_GECE, EV_2002 };

@interface EksiUniverseView : ScreenSaverView
@end

@implementation EksiUniverseView {
  Evren *_evren;
  int _width, _height, _look, _fps, _stillLook;
  CFTimeInterval _start, _checked;
  NSInteger _lookChoice, _fpsChoice; /* 0: karışık / otomatik */
  CALayer *_canvas; /* harita buraya çizilir; görünümün kendi katmanının içeriğini macOS yönetiyor ve üstüne yazabiliyor */
  NSWindow *_sheet;
  NSPopUpButton *_lookMenu, *_fpsMenu;
}

+ (BOOL)performGammaFade { return YES; }

- (ScreenSaverDefaults *)settings {
  return [ScreenSaverDefaults defaultsForModuleWithName:@"com.github.sonergonul.eksi-universe"];
}

- (instancetype)initWithFrame:(NSRect)frame isPreview:(BOOL)isPreview {
  self = [super initWithFrame:frame isPreview:isPreview];
  if (self) {
    _look = _stillLook = -1;
    _checked = -10;
    _fps = 60;
    _start = CACurrentMediaTime();
    _lookChoice = [[self settings] integerForKey:@"gorunum"];
    _fpsChoice = [[self settings] integerForKey:@"kareHizi"];
    self.wantsLayer = YES;
    self.layer.backgroundColor = CGColorGetConstantColor(kCGColorBlack);
    _canvas = [CALayer layer];
    _canvas.contentsGravity = kCAGravityResize;
    self.animationTimeInterval = 1.0 / 60;
    /* macOS 14'ten beri ekran koruyucu süreci kapanmayıp bellekte kalabiliyor; kapanış bildirimini
     * alınca kendimiz bırakıyoruz. */
    [[NSDistributedNotificationCenter defaultCenter] addObserver:self selector:@selector(willStop:) name:@"com.apple.screensaver.willstop" object:nil];
  }
  return self;
}

- (void)dealloc {
  [[NSDistributedNotificationCenter defaultCenter] removeObserver:self];
  ev_destroy(_evren);
#if !__has_feature(objc_arc)
  [super dealloc];
#endif
}

- (void)willStop:(NSNotification *)notification {
  if (self.isPreview) return;
  [self stopAnimation];
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 2 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{ exit(0); });
}

- (void)stopAnimation {
  [super stopAnimation];
  ev_destroy(_evren);
  _evren = NULL;
  _look = _stillLook = -1;
}

/* 0: hareketsiz */
- (int)currentFps {
  if ([NSWorkspace sharedWorkspace].accessibilityDisplayShouldReduceMotion) return 0;
  if (@available(macOS 12.0, *))
    if ([NSProcessInfo processInfo].lowPowerModeEnabled) return 0;
  if (_fpsChoice) return (int)_fpsChoice;
  BOOL battery = NO;
  CFTypeRef power = IOPSCopyPowerSourcesInfo();
  if (power) {
    CFStringRef source = IOPSGetProvidingPowerSourceType(power);
    battery = source && CFStringCompare(source, CFSTR("Battery Power"), 0) == kCFCompareEqualTo;
    CFRelease(power);
  }
  return battery || self.isPreview ? 30 : 60;
}

- (BOOL)prepareLook:(int)look {
  CGFloat scale = self.window ? self.window.backingScaleFactor : 2;
  CGFloat w = floor(self.bounds.size.width * scale), h = floor(self.bounds.size.height * scale);
  if (w < 8 || h < 8) return NO;
  if (w * h > kMaxPixels) { w = floor(w / 2); h = floor(h / 2); }
  int width = (int)w & ~1, height = (int)h & ~1;
  if (_evren && width == _width && height == _height && look == _look) return YES;
  ev_destroy(_evren);
  float dpr = (float)(MIN(width, height) / 1080.0 * 1.1);
  if (!self.isPreview && dpr < 0.85f) dpr = 0.85f;
  EvConfig config = { width, height, dpr, (EvLook)look, EV_QUIET_NONE, kLoopSeconds, 2002 };
  _evren = ev_create(&config);
  _width = width; _height = height; _look = look; _stillLook = -1;
  return _evren != NULL;
}

- (void)animateOneFrame {
  CFTimeInterval now = CACurrentMediaTime() - _start;
  if (now - _checked > 5) { /* fiş çekilirse birkaç saniyede uyar */
    _fps = [self currentFps];
    _checked = now;
    self.animationTimeInterval = 1.0 / (_fps ? _fps : 30);
  }
  int look = _lookChoice ? (int)_lookChoice - 1 : (int)kMix[(int)(now / kLookSeconds) % 3];
  if (look < 0 || look >= EV_LOOKS || ![self prepareLook:look]) return;
  if (_fps) ev_render(_evren, now);
  else if (_stillLook == look) { [self updateFade:now]; return; }
  else { ev_render_still(_evren); _stillLook = look; }

  CFDataRef copy = CFDataCreate(NULL, ev_pixels(_evren), (CFIndex)_width * _height * 4);
  CGDataProviderRef provider = CGDataProviderCreateWithCFData(copy);
  CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
  CGImageRef image = CGImageCreate(_width, _height, 8, 32, (size_t)_width * 4, space, kCGBitmapByteOrder32Little | (CGBitmapInfo)kCGImageAlphaNoneSkipFirst, provider,
                                   NULL, false, kCGRenderingIntentDefault);
  [CATransaction begin];
  [CATransaction setDisableActions:YES];
  if (_canvas.superlayer != self.layer) [self.layer addSublayer:_canvas];
  _canvas.frame = self.layer.bounds;
  _canvas.contents = (__bridge id)image;
  [CATransaction commit];
  [self updateFade:now];
  CGImageRelease(image);
  CGColorSpaceRelease(space);
  CGDataProviderRelease(provider);
  CFRelease(copy);
}

/* Görünümler siyaha sönerek değişir. */
- (void)updateFade:(CFTimeInterval)now {
  double part = _lookChoice ? now : fmod(now, kLookSeconds), left = kLookSeconds - part, level = MIN(1, part / kFadeSeconds);
  if (!_lookChoice && left < kFadeSeconds) level = left / kFadeSeconds;
  [CATransaction begin];
  [CATransaction setDisableActions:YES];
  _canvas.opacity = (float)(level * level * (3 - 2 * level));
  [CATransaction commit];
}

/* ----- ayar penceresi ------------------------------------------------------- */

- (BOOL)hasConfigureSheet { return YES; }

- (NSTextField *)label:(NSString *)text frame:(NSRect)frame {
  NSTextField *field = [NSTextField labelWithString:text];
  field.frame = frame;
  return field;
}

- (NSWindow *)configureSheet {
  if (!_sheet) {
    _sheet = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 420, 170) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:YES];
    NSView *content = _sheet.contentView;
    [content addSubview:[self label:@"Görünüm" frame:NSMakeRect(20, 122, 90, 20)]];
    [content addSubview:[self label:@"Kare hızı" frame:NSMakeRect(20, 88, 90, 20)]];
    [content addSubview:[self label:@"Kişisel kullanım içindir. 2002 verisi: Sedat Kapanoğlu (ssg)" frame:NSMakeRect(20, 54, 390, 20)]];
    _lookMenu = [[NSPopUpButton alloc] initWithFrame:NSMakeRect(110, 118, 290, 26) pullsDown:NO];
    [_lookMenu addItemsWithTitles:@[ @"Karışık (4 dakikada bir değişir)", @"Ekşi (gece)", @"Ekşi (gündüz)", @"2002", @"Matrix gözlüğü" ]];
    _fpsMenu = [[NSPopUpButton alloc] initWithFrame:NSMakeRect(110, 84, 290, 26) pullsDown:NO];
    [_fpsMenu addItemsWithTitles:@[ @"Otomatik (prizde 60, pilde 30 fps)", @"60 fps (akıcı)", @"30 fps (pil tasarrufu)" ]];
    NSButton *done = [NSButton buttonWithTitle:@"Tamam" target:self action:@selector(closeSheet:)];
    done.frame = NSMakeRect(310, 14, 94, 30);
    done.keyEquivalent = @"\r";
    [content addSubview:_lookMenu];
    [content addSubview:_fpsMenu];
    [content addSubview:done];
  }
  [_lookMenu selectItemAtIndex:_lookChoice];
  [_fpsMenu selectItemAtIndex:_fpsChoice == 60 ? 1 : _fpsChoice == 30 ? 2 : 0];
  return _sheet;
}

- (void)closeSheet:(id)sender {
  NSInteger rate = _fpsMenu.indexOfSelectedItem;
  _lookChoice = _lookMenu.indexOfSelectedItem;
  _fpsChoice = rate == 1 ? 60 : rate == 2 ? 30 : 0;
  _checked = -10;
  ScreenSaverDefaults *settings = [self settings];
  [settings setInteger:_lookChoice forKey:@"gorunum"];
  [settings setInteger:_fpsChoice forKey:@"kareHizi"];
  [settings synchronize];
  [NSApp endSheet:_sheet];
}

@end
