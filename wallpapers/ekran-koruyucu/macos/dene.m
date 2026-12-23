/*
 * .saver paketini gerçek macOS'ta yükleyip birkaç kare çizdirir (GitHub Actions'taki macOS makinesinde
 * ve isteyenin Mac'inde çalışır). Kare boş ya da tek renkse hata verir.
 *
 *   ./dene eksi-universe.saver onizleme.png
 */
#import <AppKit/AppKit.h>
#import <QuartzCore/QuartzCore.h>
#import <ScreenSaver/ScreenSaver.h>

int main(int argc, const char **argv) {
  @autoreleasepool {
    if (argc < 3) return 2;
    [NSApplication sharedApplication];
    NSBundle *bundle = [NSBundle bundleWithPath:@(argv[1])];
    NSError *error = nil;
    if (![bundle loadAndReturnError:&error]) { NSLog(@"paket yüklenemedi: %@", error); return 1; }
    Class view = bundle.principalClass;
    if (![view isSubclassOfClass:[ScreenSaverView class]]) { NSLog(@"ana sınıf ScreenSaverView değil: %@", view); return 1; }
    NSRect frame = NSMakeRect(0, 0, 1512, 993); /* MacBook Pro 14" */
    ScreenSaverView *saver = [[view alloc] initWithFrame:frame isPreview:NO];
    NSWindow *window = [[NSWindow alloc] initWithContentRect:frame styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
    window.contentView = saver;
    [saver startAnimation];
    NSDate *start = [NSDate date];
    int frames = 0;
    while (-start.timeIntervalSinceNow < 4) {
      @autoreleasepool { [saver animateOneFrame]; }
      frames++;
      [[NSRunLoop currentRunLoop] runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.001]];
    }
    /* Ekranda görünen sonucu al: görünümün bütün katmanları üst üste, sönme dahil */
    NSBitmapImageRep *bitmap = [[NSBitmapImageRep alloc] initWithBitmapDataPlanes:NULL pixelsWide:(NSInteger)frame.size.width pixelsHigh:(NSInteger)frame.size.height bitsPerSample:8
                                                                 samplesPerPixel:4 hasAlpha:YES isPlanar:NO colorSpaceName:NSDeviceRGBColorSpace bytesPerRow:0 bitsPerPixel:0];
    NSGraphicsContext *context = [NSGraphicsContext graphicsContextWithBitmapImageRep:bitmap];
    if (!context) { NSLog(@"çizim alanı açılamadı"); return 1; }
    [saver.layer renderInContext:context.CGContext];
    [context flushGraphics];
    NSUInteger lit = 0;
    for (NSInteger y = 0; y < bitmap.pixelsHigh; y += 7)
      for (NSInteger x = 0; x < bitmap.pixelsWide; x += 7) lit += [bitmap colorAtX:x y:y].greenComponent > 0.2;
    [[bitmap representationUsingType:NSBitmapImageFileTypePNG properties:@{}] writeToFile:@(argv[2]) atomically:YES];
    NSWindow *sheet = saver.hasConfigureSheet ? saver.configureSheet : nil;
    [saver stopAnimation];
    printf("%ldx%ld, %.0f fps, parlak örnek %lu, ayar penceresi %s\n", (long)bitmap.pixelsWide, (long)bitmap.pixelsHigh, frames / 4.0, (unsigned long)lit, sheet ? "var" : "yok");
    return lit > 200 && sheet ? 0 : 1;
  }
}
