/** Düğümleri dünya koordinatında hücrelere ayırır: görünür alan ve fare sorguları hızlı olsun. */
import type { Bounds, GraphNode } from "../data/graph.js";

const DEFAULT_CELL_SIZE = 96;
// Hücre koordinatını tek bir sayıya paketlemek için (negatif hücreler de olabilir).
const KEY_OFFSET = 1024;
const KEY_STRIDE = 4096;

export class SpatialGrid {
  private readonly cells = new Map<number, number[]>();

  constructor(
    private readonly nodes: readonly GraphNode[],
    private readonly cellSize = DEFAULT_CELL_SIZE,
  ) {
    for (const node of nodes) {
      const key = this.key(this.cellOf(node.x), this.cellOf(node.y));
      const cell = this.cells.get(key);
      if (cell) cell.push(node.id);
      else this.cells.set(key, [node.id]);
    }
  }

  /** Dikdörtgenle kesişen hücrelerdeki düğümleri gezer (hücre sınırından taşanlar dahil olabilir). */
  forEachIn(bounds: Bounds, visit: (node: GraphNode) => void): void {
    for (let cx = this.cellOf(bounds.x0); cx <= this.cellOf(bounds.x1); cx++) {
      for (let cy = this.cellOf(bounds.y0); cy <= this.cellOf(bounds.y1); cy++) {
        const cell = this.cells.get(this.key(cx, cy));
        if (cell) for (const id of cell) visit(this.nodes[id]!);
      }
    }
  }

  private cellOf(coordinate: number): number {
    return Math.floor(coordinate / this.cellSize);
  }

  private key(cx: number, cy: number): number {
    return (cx + KEY_OFFSET) * KEY_STRIDE + (cy + KEY_OFFSET);
  }
}
