/**
 * Harita üzerindeki fare, dokunmatik ve tekerlek etkileşimleri. Ne olduğunu çağırana bildirir;
 * kamerayı ya da durumu kendisi değiştirmez.
 *
 * - sürükle: kaydır · iki parmak: yakınlaştır · tekerlek / trackpad: yakınlaştır
 * - tıkla / dokun: seç · çift tıkla: 2 kat yakınlaştır
 */

export interface Point {
  x: number;
  y: number;
}

export interface MapControlHandlers {
  pan(dx: number, dy: number): void;
  zoomAt(point: Point, factor: number): void;
  /** Fare (dokunmatik değil) harita üzerinde hareket etti. */
  hover(point: Point): void;
  leave(): void;
  click(point: Point): void;
}

const DRAG_THRESHOLD_PX = 4;
const WHEEL_ZOOM_RATE = 0.0016;
const PINCH_WHEEL_ZOOM_RATE = 0.01; // trackpad ile iki parmak (ctrlKey ile gelir)
const WHEEL_LINE_PX = 16;
const WHEEL_PAGE_PX = 400;
const DOUBLE_CLICK_ZOOM = 2;

export function attachMapControls(canvas: HTMLCanvasElement, handlers: MapControlHandlers): void {
  const pointers = new Map<number, Point>();
  let downAt: Point = { x: 0, y: 0 };
  let dragging = false;
  let pinchDistance = 0;

  const toLocal = (event: MouseEvent): Point => {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const setDragging = (value: boolean) => {
    dragging = value;
    canvas.toggleAttribute("data-dragging", value && pointers.size > 0);
  };

  canvas.addEventListener("pointerdown", (event) => {
    canvas.setPointerCapture(event.pointerId);
    const point = toLocal(event);
    pointers.set(event.pointerId, point);
    downAt = point;
    setDragging(false);
    if (pointers.size === 2) pinchDistance = distanceBetween(...twoPointers(pointers));
  });

  canvas.addEventListener("pointermove", (event) => {
    const point = toLocal(event);
    const previous = pointers.get(event.pointerId);
    if (!previous) {
      if (event.pointerType === "mouse") handlers.hover(point);
      return;
    }
    pointers.set(event.pointerId, point);
    if (pointers.size === 1) {
      if (!dragging && distanceBetween(point, downAt) > DRAG_THRESHOLD_PX) setDragging(true);
      if (dragging) handlers.pan(point.x - previous.x, point.y - previous.y);
    } else if (pointers.size === 2) {
      const [a, b] = twoPointers(pointers);
      const distance = distanceBetween(a, b);
      if (pinchDistance) handlers.zoomAt(midpoint(a, b), distance / pinchDistance);
      pinchDistance = distance;
      setDragging(true);
    }
  });

  const release = (event: PointerEvent) => {
    const wasTracked = pointers.delete(event.pointerId);
    if (pointers.size < 2) pinchDistance = 0;
    const isTap = wasTracked && !dragging && pointers.size === 0 && event.type !== "pointercancel";
    if (pointers.size === 0) setDragging(false);
    if (isTap) handlers.click(toLocal(event));
  };
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "mouse" && pointers.size === 0) handlers.leave();
  });

  canvas.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      const unit =
        event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? WHEEL_LINE_PX
          : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? WHEEL_PAGE_PX
            : 1;
      const rate = event.ctrlKey ? PINCH_WHEEL_ZOOM_RATE : WHEEL_ZOOM_RATE;
      handlers.zoomAt(toLocal(event), Math.exp(-event.deltaY * unit * rate));
    },
    { passive: false },
  );
  canvas.addEventListener("dblclick", (event) => handlers.zoomAt(toLocal(event), DOUBLE_CLICK_ZOOM));
}

function twoPointers(pointers: ReadonlyMap<number, Point>): [Point, Point] {
  const [a, b] = [...pointers.values()];
  return [a!, b!];
}

function distanceBetween(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
