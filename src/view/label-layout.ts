/** Ekrana yazılan başlıkların birbirinin üstüne binmesini önleyen basit çakışma ızgarası. */

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const DEFAULT_CELL_PX = 64;
// Ekran hücre koordinatını tek sayıya paketlemek için (bir satırdaki hücre sayısından büyük asal).
const KEY_STRIDE = 10007;

export class LabelLayout {
  private readonly boxes: Box[] = [];
  private readonly cells = new Map<number, number[]>();

  constructor(private readonly cellPx = DEFAULT_CELL_PX) {}

  overlaps(box: Box): boolean {
    for (const key of this.keysFor(box)) {
      for (const index of this.cells.get(key) ?? []) {
        const other = this.boxes[index]!;
        if (
          box.left < other.right &&
          box.right > other.left &&
          box.top < other.bottom &&
          box.bottom > other.top
        ) {
          return true;
        }
      }
    }
    return false;
  }

  add(box: Box): void {
    const index = this.boxes.push(box) - 1;
    for (const key of this.keysFor(box)) {
      const cell = this.cells.get(key);
      if (cell) cell.push(index);
      else this.cells.set(key, [index]);
    }
  }

  private *keysFor(box: Box): Generator<number> {
    const c = this.cellPx;
    for (let cx = Math.floor(box.left / c); cx <= Math.floor(box.right / c); cx++) {
      for (let cy = Math.floor(box.top / c); cy <= Math.floor(box.bottom / c); cy++) {
        yield cx * KEY_STRIDE + cy;
      }
    }
  }
}
