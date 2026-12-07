/**
 * requestAnimationFrame zamanlayıcısı: bir şey hareket ettiği sürece kare ister, durunca uyur.
 *
 * Uyarlanabilir çözünürlük: animasyon sırasında kareler yavaşlarsa piksel yoğunluğunu adım adım
 * düşürür; hareket bitince keskin çizime geri döner.
 */

const MAX_PIXEL_RATIO = 2;
const SLOW_FRAME_MS = 34;
const SLOW_FRAMES_BEFORE_DOWNSCALE = 12;
const PIXEL_RATIO_STEP = 0.5;
const ASSUMED_FIRST_FRAME_MS = 16;

/** Bir kareyi çizer; animasyon devam ediyorsa `true` döner. */
export type RenderFrame = (now: number, dtMs: number) => boolean;

export class FrameLoop {
  private handle = 0;
  private lastTime = 0;
  private slowFrames = 0;
  private ratio = FrameLoop.fullPixelRatio();

  constructor(
    private readonly render: RenderFrame,
    private readonly onPixelRatioChange: (pixelRatio: number) => void,
  ) {}

  static fullPixelRatio(): number {
    return Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
  }

  get pixelRatio(): number {
    return Math.min(this.ratio, FrameLoop.fullPixelRatio());
  }

  /** Bir sonraki karede çizim ister (zaten istenmişse bir şey yapmaz). */
  request(): void {
    if (!this.handle) this.handle = requestAnimationFrame(this.tick);
  }

  private readonly tick = (now: number): void => {
    this.handle = 0;
    const dt = this.lastTime ? now - this.lastTime : ASSUMED_FIRST_FRAME_MS;
    this.lastTime = now;
    if (this.render(now, dt)) {
      this.request();
      this.downscaleIfSlow(dt);
    } else {
      this.lastTime = 0;
      this.slowFrames = 0;
      this.restoreFullResolution();
    }
  };

  private downscaleIfSlow(dt: number): void {
    this.slowFrames = dt > SLOW_FRAME_MS ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 1);
    if (this.slowFrames > SLOW_FRAMES_BEFORE_DOWNSCALE && this.ratio > 1) {
      this.ratio = Math.max(1, this.ratio - PIXEL_RATIO_STEP);
      this.slowFrames = 0;
      this.onPixelRatioChange(this.ratio);
    }
  }

  private restoreFullResolution(): void {
    const full = FrameLoop.fullPixelRatio();
    if (this.ratio < full) {
      this.ratio = full;
      this.onPixelRatioChange(full);
      this.request();
    }
  }
}
