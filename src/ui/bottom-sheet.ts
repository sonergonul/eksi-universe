/**
 * Dar, dikey ekranlarda (telefon) paneli haritanın üstüne alttan kayan bir sayfaya çevirir.
 *
 * Üç durak vardır: kapalı (yalnızca başlık satırı görünür), yarım ve tam. Tutamaç sürüklenebilir,
 * hızlıca fırlatılabilir ya da dokunarak/klavyeyle açılıp kapatılabilir. Panel haritanın ne kadarını
 * örttüğünü `onChange` ile bildirir; kamera "ekranın ortası"nı bu alanın üstüne göre hesaplar.
 *
 * Geniş ekranlarda hiçbir şey yapmaz: panel CSS ile yan sütunda durur.
 */
import { clamp } from "../view/camera.js";

/** styles.css'teki alt sayfa kırılımıyla aynı olmalı. */
export const SHEET_MEDIA_QUERY = "(max-width: 699px) and (orientation: portrait)";

export type SheetState = "collapsed" | "half" | "full";

export type SheetStops = Readonly<Record<SheetState, number>>;

const COLLAPSED_PX = 88;
const HALF_RATIO = 0.42;
const HALF_MIN_PX = 220;
/** Tam açıkken üstte görünür kalan harita şeridi. */
const FULL_GAP_PX = 56;
const DRAG_THRESHOLD_PX = 6;
/** Bu hızdan (px/ms) hızlı fırlatmalar bir sonraki durağa geçer. */
const FLICK_SPEED = 0.45;

const ORDER: readonly SheetState[] = ["collapsed", "half", "full"];

/** Kapsayıcı yüksekliğine göre üç durağın piksel yükseklikleri. */
export function sheetStops(containerHeight: number): SheetStops {
  const full = Math.max(COLLAPSED_PX, containerHeight - FULL_GAP_PX);
  const half = clamp(Math.round(containerHeight * HALF_RATIO), Math.min(HALF_MIN_PX, full), full);
  return { collapsed: Math.min(COLLAPSED_PX, full), half, full };
}

/**
 * Sürükleme bırakıldığında gidilecek durak. Hız negatifse (yukarı) bir üst, pozitifse bir alt
 * durağa geçilir; yavaş bırakmalarda en yakın durak seçilir.
 */
export function snapTarget(height: number, velocityPxPerMs: number, stops: SheetStops): SheetState {
  if (Math.abs(velocityPxPerMs) >= FLICK_SPEED) {
    const goingUp = velocityPxPerMs < 0;
    const candidates = goingUp
      ? ORDER.filter((state) => stops[state] > height)
      : ORDER.filter((state) => stops[state] < height).reverse();
    if (candidates.length) return candidates[0]!;
  }
  let best: SheetState = "collapsed";
  for (const state of ORDER) {
    if (Math.abs(stops[state] - height) < Math.abs(stops[best] - height)) best = state;
  }
  return best;
}

interface Drag {
  pointerId: number;
  startY: number;
  startHeight: number;
  lastY: number;
  lastTime: number;
  velocity: number;
  moved: boolean;
}

export class BottomSheet {
  private readonly media = matchMedia(SHEET_MEDIA_QUERY);
  private state: SheetState = "collapsed";
  private drag: Drag | null = null;
  private suppressClick = false;
  private lastCovered = -1;
  private wasActive: boolean | null = null;

  constructor(
    private readonly shell: HTMLElement,
    private readonly handle: HTMLButtonElement,
    private readonly container: HTMLElement,
    /** `modeChanged`: panel yan sütun ile alt sayfa arasında geçti (ör. telefon döndürüldü). */
    private readonly onChange: (coveredPx: number, modeChanged: boolean) => void,
  ) {
    this.media.addEventListener("change", () => this.layout());
    new ResizeObserver(() => this.layout()).observe(container);
    handle.addEventListener("pointerdown", (event) => this.onPointerDown(event));
    handle.addEventListener("pointermove", (event) => this.onPointerMove(event));
    handle.addEventListener("pointerup", (event) => this.onPointerUp(event));
    handle.addEventListener("pointercancel", (event) => this.onPointerUp(event));
    handle.addEventListener("click", () => this.onClick());
    this.layout();
  }

  /** Panel şu anda alt sayfa olarak mı gösteriliyor? */
  get active(): boolean {
    return this.media.matches;
  }

  /**
   * Haritanın alttan örtülen yüksekliği. Tam açıkken yarım yükseklik sayılır: kullanıcı paneli
   * okuyup kapattığında seçili başlık yine görünür alanın ortasında olsun.
   */
  get coveredHeight(): number {
    if (!this.active) return 0;
    return this.stops()[this.state === "full" ? "half" : this.state];
  }

  /** Bir başlık seçildi: kapalıysa yarıya kadar aç. */
  reveal(): void {
    if (this.active && this.state === "collapsed") this.setState("half");
  }

  collapse(): void {
    if (this.active && this.state !== "collapsed") this.setState("collapsed");
  }

  private stops(): SheetStops {
    return sheetStops(this.container.clientHeight);
  }

  private setState(state: SheetState): void {
    this.state = state;
    this.layout();
  }

  private layout(): void {
    if (this.active) {
      this.setHeight(this.stops()[this.state]);
      this.shell.dataset["sheet"] = this.state;
      const expanded = this.state === "full";
      this.handle.setAttribute("aria-expanded", String(expanded));
      this.handle.setAttribute("aria-label", expanded ? "paneli küçült" : "paneli büyüt");
    } else {
      this.shell.style.removeProperty("--sheet-height");
      delete this.shell.dataset["sheet"];
    }
    const covered = this.coveredHeight;
    const modeChanged = this.wasActive !== null && this.wasActive !== this.active;
    this.wasActive = this.active;
    if (covered !== this.lastCovered || modeChanged) {
      this.lastCovered = covered;
      this.onChange(covered, modeChanged);
    }
  }

  private setHeight(px: number): void {
    this.shell.style.setProperty("--sheet-height", `${Math.round(px)}px`);
  }

  private onClick(): void {
    if (this.suppressClick) {
      this.suppressClick = false;
      return;
    }
    if (!this.active) return;
    // kapalı → yarım → tam → yarım
    this.setState(this.state === "half" ? "full" : "half");
  }

  private onPointerDown(event: PointerEvent): void {
    if (!this.active || event.button !== 0) return;
    this.suppressClick = false;
    this.handle.setPointerCapture(event.pointerId);
    this.drag = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startHeight: this.stops()[this.state],
      lastY: event.clientY,
      lastTime: event.timeStamp,
      velocity: 0,
      moved: false,
    };
  }

  private onPointerMove(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dy = event.clientY - drag.startY;
    if (!drag.moved) {
      if (Math.abs(dy) < DRAG_THRESHOLD_PX) return;
      drag.moved = true;
      this.shell.classList.add("dragging");
    }
    const stops = this.stops();
    this.setHeight(clamp(drag.startHeight - dy, stops.collapsed, stops.full));
    const dt = event.timeStamp - drag.lastTime;
    if (dt > 0) drag.velocity = (event.clientY - drag.lastY) / dt;
    drag.lastY = event.clientY;
    drag.lastTime = event.timeStamp;
  }

  private onPointerUp(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    this.drag = null;
    if (!drag.moved) return;
    // Sürükleme bitti: ardından gelecek "click" paneli yeniden açıp kapatmasın
    this.suppressClick = event.type === "pointerup";
    this.shell.classList.remove("dragging");
    const stops = this.stops();
    const height = clamp(drag.startHeight - (drag.lastY - drag.startY), stops.collapsed, stops.full);
    this.setState(snapTarget(height, drag.velocity, stops));
  }
}
