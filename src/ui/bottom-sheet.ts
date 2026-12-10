/**
 * Dar, dikey ekranlarda (telefon) paneli haritanın üstüne alttan kayan bir sayfaya çevirir.
 *
 * Üç durak vardır: kapalı (yalnızca başlık satırı görünür), yarım ve tam. Panel görünen herhangi bir
 * yerinden sürüklenebilir ya da hızlıca fırlatılabilir; tutamaca dokunmak (ya da klavyeyle basmak)
 * paneli açıp kapatır. Tam açıkken içerik normal kaydırılır; en üstteyken aşağı çekmek paneli indirir.
 * Panel haritanın ne kadarını örttüğünü `onChange` ile bildirir; kamera "ekranın ortası"nı bu alanın
 * üstüne göre hesaplar.
 *
 * Dokunmatik ekranlar için Touch Events kullanılır: içerik kaydırılırken bile ilk `touchmove`
 * engellenebildiği için iOS Safari'de paneli sürüklemek ile içeriği kaydırmak birbirine karışmaz.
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
/** Parmak bırakılmadan önce bu kadar durduysa fırlatma sayılmaz. */
const FLICK_MAX_PAUSE_MS = 80;
/** Sürüklemeden hemen sonra gelen "click" bu süre içinde yutulur. */
const CLICK_SUPPRESS_MS = 400;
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

export type DragMode = "sheet" | "scroll";

export interface GestureStart {
  /** Sürükleme tutamaçta mı başladı? */
  onHandle: boolean;
  /** Parmağın ilk hareketi: artı aşağı, eksi yukarı. */
  dy: number;
  /** Panel içeriğinin o anki kaydırma konumu. */
  scrollTop: number;
  /** Panel içeriği kaydırılabilecek kadar uzun mu? */
  scrollable: boolean;
}

/**
 * Panelde başlayan dikey bir sürüklemeyi kim karşılar: panelin kendisi mi, içeriğin kaydırılması mı?
 * Panel tam açık değilken her sürükleme paneli taşır. Tam açıkken tutamaçtan ya da en üste kaydırılmış
 * içerikte aşağı çekmek paneli indirir; geri kalan hareketler içeriği kaydırır.
 */
export function dragMode(state: SheetState, gesture: GestureStart): DragMode {
  if (state !== "full" || gesture.onHandle || !gesture.scrollable) return "sheet";
  return gesture.dy > 0 && gesture.scrollTop <= 0 ? "sheet" : "scroll";
}

interface Gesture {
  source: "touch" | "mouse";
  /** Dokunuşun `identifier` değeri ya da farenin `pointerId` değeri. */
  id: number;
  onHandle: boolean;
  startY: number;
  startHeight: number;
  lastY: number;
  lastTime: number;
  velocity: number;
  /** İlk hareketle belirlenir; o zamana kadar null. */
  mode: DragMode | null;
  /** Panel gerçekten kıpırdadı mı? (eşik aşılmadıysa dokunuş hâlâ bir "tıklama"dır) */
  moved: boolean;
}

const INTERACTIVE = "a, button, input, select, textarea, label, summary";

export class BottomSheet {
  private readonly media = matchMedia(SHEET_MEDIA_QUERY);
  private readonly body: HTMLElement;
  private state: SheetState = "collapsed";
  private gesture: Gesture | null = null;
  private suppressClickUntil = 0;
  private lastCovered = -1;
  private wasActive: boolean | null = null;

  constructor(
    private readonly shell: HTMLElement,
    private readonly handle: HTMLButtonElement,
    private readonly container: HTMLElement,
    /** `modeChanged`: panel yan sütun ile alt sayfa arasında geçti (ör. telefon döndürüldü). */
    private readonly onChange: (coveredPx: number, modeChanged: boolean) => void,
  ) {
    this.body = shell.querySelector<HTMLElement>(".panel-body") ?? shell;
    this.media.addEventListener("change", () => this.layout());
    new ResizeObserver(() => this.layout()).observe(container);
    this.bindTouch();
    this.bindMouse();
    // Sürüklemenin ardından gelen tıklama bir linki ya da düğmeyi tetiklemesin
    shell.addEventListener("click", (event) => this.swallowClickAfterDrag(event), { capture: true });
    shell.addEventListener("click", (event) => this.onShellClick(event));
    handle.addEventListener("click", () => this.onHandleClick());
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

  // ----- tıklamalar --------------------------------------------------------

  private onHandleClick(): void {
    if (!this.active) return;
    // kapalı → yarım → tam → yarım
    this.setState(this.state === "half" ? "full" : "half");
  }

  /** Kapalı panelde başlık satırına dokunmak paneli açar. */
  private onShellClick(event: MouseEvent): void {
    if (!this.active || this.state !== "collapsed") return;
    const target = event.target as Element | null;
    if (target?.closest(INTERACTIVE)) return;
    this.setState("half");
  }

  private swallowClickAfterDrag(event: MouseEvent): void {
    if (event.timeStamp > this.suppressClickUntil) return;
    this.suppressClickUntil = 0;
    event.preventDefault();
    event.stopPropagation();
  }

  // ----- girdi kaynakları ---------------------------------------------------

  private bindTouch(): void {
    const find = (list: TouchList, id: number): Touch | undefined =>
      Array.from(list).find((touch) => touch.identifier === id);

    this.shell.addEventListener(
      "touchstart",
      (event) => {
        if (event.touches.length !== 1) {
          // İkinci parmak: sürüklemeyi bırak
          this.finish();
          return;
        }
        const touch = event.touches[0]!;
        this.begin("touch", touch.identifier, touch.clientY, event.timeStamp, event.target);
      },
      { passive: true },
    );
    // passive: false — paneli taşırken tarayıcının sayfayı ya da içeriği kaydırmasını engellemek için
    this.shell.addEventListener(
      "touchmove",
      (event) => {
        const gesture = this.gesture;
        if (gesture?.source !== "touch") return;
        const touch = find(event.changedTouches, gesture.id);
        if (touch && this.move(touch.clientY, event.timeStamp) && event.cancelable) event.preventDefault();
      },
      { passive: false },
    );
    const end = (event: TouchEvent): void => {
      const gesture = this.gesture;
      if (gesture?.source === "touch" && find(event.changedTouches, gesture.id)) this.finish(event.timeStamp);
    };
    this.shell.addEventListener("touchend", end);
    this.shell.addEventListener("touchcancel", end);
  }

  private bindMouse(): void {
    this.shell.addEventListener("pointerdown", (event) => {
      if (event.pointerType !== "mouse" || event.button !== 0) return;
      // Fareyle tam açık panelde yalnızca tutamaç sürüklenir; içerikte metin seçilebilsin
      if (this.state === "full" && !this.handle.contains(event.target as Node)) return;
      this.begin("mouse", event.pointerId, event.clientY, event.timeStamp, event.target);
    });
    window.addEventListener("pointermove", (event) => {
      const gesture = this.gesture;
      if (gesture?.source === "mouse" && gesture.id === event.pointerId) {
        this.move(event.clientY, event.timeStamp);
      }
    });
    const end = (event: PointerEvent): void => {
      const gesture = this.gesture;
      if (gesture?.source === "mouse" && gesture.id === event.pointerId) this.finish(event.timeStamp);
    };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  }

  // ----- sürükleme ----------------------------------------------------------

  private begin(
    source: Gesture["source"],
    id: number,
    y: number,
    time: number,
    target: EventTarget | null,
  ): void {
    if (!this.active) return;
    this.gesture = {
      source,
      id,
      onHandle: target instanceof Node && this.handle.contains(target),
      startY: y,
      startHeight: this.stops()[this.state],
      lastY: y,
      lastTime: time,
      velocity: 0,
      mode: null,
      moved: false,
    };
  }

  /** Hareketi işler; panel taşınıyorsa true döner (tarayıcının kaydırması engellenmeli). */
  private move(y: number, time: number): boolean {
    const gesture = this.gesture;
    if (!gesture) return false;
    const dy = y - gesture.startY;
    if (gesture.mode === null) {
      if (dy === 0) return false;
      gesture.mode = dragMode(this.state, {
        onHandle: gesture.onHandle,
        dy,
        scrollTop: this.body.scrollTop,
        scrollable: this.body.scrollHeight > this.body.clientHeight + 1,
      });
    }
    if (gesture.mode === "scroll") return false;
    if (!gesture.moved) {
      // Eşiğe kadar panel kıpırdamaz (dokunuş bir tıklama olabilir) ama tarayıcı da kaydırmaz
      if (Math.abs(dy) < DRAG_THRESHOLD_PX) return true;
      gesture.moved = true;
      this.shell.classList.add("dragging");
      window.getSelection()?.removeAllRanges();
    }
    const stops = this.stops();
    this.setHeight(clamp(gesture.startHeight - dy, stops.collapsed, stops.full));
    const dt = time - gesture.lastTime;
    if (dt > 0) gesture.velocity = (y - gesture.lastY) / dt;
    gesture.lastY = y;
    gesture.lastTime = time;
    return true;
  }

  private finish(time = Number.NaN): void {
    const gesture = this.gesture;
    this.gesture = null;
    if (!gesture?.moved) return;
    this.shell.classList.remove("dragging");
    const endTime = Number.isNaN(time) ? gesture.lastTime : time;
    this.suppressClickUntil = endTime + CLICK_SUPPRESS_MS;
    // Parmak bir süre durup öyle kalktıysa son hız artık geçerli değil
    const velocity = endTime - gesture.lastTime > FLICK_MAX_PAUSE_MS ? 0 : gesture.velocity;
    const stops = this.stops();
    const height = clamp(gesture.startHeight - (gesture.lastY - gesture.startY), stops.collapsed, stops.full);
    this.setState(snapTarget(height, velocity, stops));
  }
}
