/**
 * Dünya (PostScript birimi) ile ekran (CSS pikseli) arasındaki dönüşüm:
 *
 *     ekran = dünya × scale + offset
 *
 * Yakınlaştırma, kaydırma ve yumuşak "uçuş" geçişlerini yönetir. Haritanın altı bir panelle
 * örtülüyorsa (`insetBottom`, mobil alt sayfa), "orta" ve "sığdır" görünür kalan alana göre hesaplanır.
 */
import type { Bounds } from "../data/graph.js";

const DEFAULT_MIN_SCALE = 0.03;
const MAX_SCALE = 6;
const DEFAULT_FLIGHT_MS = 650;

interface View {
  centerX: number;
  centerY: number;
  scale: number;
}

interface Flight {
  from: View;
  to: View;
  startedAt: number;
  durationMs: number;
}

export class Camera {
  scale = 0.1;
  offsetX = 0;
  offsetY = 0;
  width = 1;
  height = 1;
  /** Görüntü alanının alttan örtülen kısmı (CSS pikseli). Değişmesi haritayı kaydırmaz. */
  insetBottom = 0;
  private minScale = DEFAULT_MIN_SCALE;
  private flight: Flight | null = null;

  toScreenX(x: number): number {
    return x * this.scale + this.offsetX;
  }
  toScreenY(y: number): number {
    return y * this.scale + this.offsetY;
  }
  toWorldX(px: number): number {
    return (px - this.offsetX) / this.scale;
  }
  toWorldY(py: number): number {
    return (py - this.offsetY) / this.scale;
  }

  /** Görünür alanın (alttaki örtü hariç) yüksekliği. */
  get visibleHeight(): number {
    return Math.max(1, this.height - this.insetBottom);
  }

  /** Görünür alanın ortasına denk gelen dünya noktası. */
  get centerX(): number {
    return this.toWorldX(this.width / 2);
  }
  get centerY(): number {
    return this.toWorldY(this.visibleHeight / 2);
  }

  get isFlying(): boolean {
    return this.flight !== null;
  }

  /** Görüntü alanı boyutu değişti: ortadaki nokta yerinde kalsın. */
  setViewport(width: number, height: number): void {
    const { centerX, centerY } = this;
    this.width = width;
    this.height = height;
    this.lookAt(centerX, centerY, this.scale);
  }

  lookAt(centerX: number, centerY: number, scale: number): void {
    this.scale = clamp(scale, this.minScale, MAX_SCALE);
    this.offsetX = this.width / 2 - centerX * this.scale;
    this.offsetY = this.visibleHeight / 2 - centerY * this.scale;
  }

  /** Dikdörtgeni kenar boşluğuyla görünür alana sığdıran ölçek. */
  fitScale(bounds: Bounds, padding = 32): number {
    return Math.min(
      (this.width - padding * 2) / (bounds.x1 - bounds.x0),
      (this.visibleHeight - padding * 2) / (bounds.y1 - bounds.y0),
    );
  }

  /** Dikdörtgeni ekrana sığdırır; en fazla bunun yarısı kadar uzaklaşmaya izin verir. */
  fit(bounds: Bounds, padding = 32): void {
    const scale = this.fitScale(bounds, padding);
    this.flight = null;
    this.minScale = Math.min(DEFAULT_MIN_SCALE, scale / 2);
    this.lookAt((bounds.x0 + bounds.x1) / 2, (bounds.y0 + bounds.y1) / 2, scale);
  }

  /** Ekrandaki (px, py) noktası sabit kalacak şekilde yakınlaştırır. */
  zoomAt(px: number, py: number, factor: number): void {
    this.flight = null;
    const next = clamp(this.scale * factor, this.minScale, MAX_SCALE);
    this.offsetX = px - (px - this.offsetX) * (next / this.scale);
    this.offsetY = py - (py - this.offsetY) * (next / this.scale);
    this.scale = next;
  }

  panBy(dx: number, dy: number): void {
    this.flight = null;
    this.offsetX += dx;
    this.offsetY += dy;
  }

  flyTo(centerX: number, centerY: number, scale: number, now: number, durationMs = DEFAULT_FLIGHT_MS): void {
    this.flight = {
      from: { centerX: this.centerX, centerY: this.centerY, scale: this.scale },
      to: { centerX, centerY, scale: clamp(scale, this.minScale, MAX_SCALE) },
      startedAt: now,
      durationMs,
    };
  }

  /** Uçuş sürüyorsa kamerayı ilerletir; hareket olduysa `true` döner. */
  update(now: number): boolean {
    const flight = this.flight;
    if (!flight) return false;
    const t = Math.min(1, (now - flight.startedAt) / flight.durationMs);
    const k = easeInOutCubic(t);
    const { from, to } = flight;
    // Ölçek logaritmik uzayda ilerler: uzaklaşıp yakınlaşma doğal görünür.
    const scale = Math.exp(Math.log(from.scale) + (Math.log(to.scale) - Math.log(from.scale)) * k);
    this.lookAt(
      from.centerX + (to.centerX - from.centerX) * k,
      from.centerY + (to.centerY - from.centerY) * k,
      scale,
    );
    if (t >= 1) this.flight = null;
    return true;
  }

  /** Ekranda görünen dünya dikdörtgeni, `marginPx` kadar taşmalı. */
  visibleWorld(marginPx = 40): Bounds {
    return {
      x0: this.toWorldX(-marginPx),
      y0: this.toWorldY(-marginPx),
      x1: this.toWorldX(this.width + marginPx),
      y1: this.toWorldY(this.height + marginPx),
    };
  }
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
