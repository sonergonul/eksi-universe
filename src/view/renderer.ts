/**
 * Tuval çizici: bkz çizgileri, düğümler ve birbirine binmeyen başlık yazıları.
 * Matrix modunda düğümler harf olarak çizilir, üstüne bkz paketleri ve düşen adlar eklenir.
 */
import type { Graph, GraphNode, NodeKind } from "../data/graph.js";
import type { MatrixFx } from "../matrix/matrix-fx.js";
import type { Camera } from "./camera.js";
import { LabelLayout, type Box } from "./label-layout.js";
import type { SpatialGrid } from "./spatial-grid.js";
import { MONO, type Theme } from "./themes.js";

export interface DrawState {
  /** Vurgulanan düğüm: fare üzerindeyse o, değilse seçili düğüm (yoksa -1). */
  focusId: number;
  selectedId: number;
  showStars: boolean;
  now: number;
}

/** Uzaklaştırınca da görünür kalsınlar diye düğüm türüne göre en küçük ekran yarıçapı. */
const MIN_SCREEN_RADIUS: Readonly<Record<NodeKind, number>> = {
  titled: 2.4,
  linked: 1.5,
  star: 0.85,
  ghost: 0,
};
const MAX_SCREEN_RADIUS = 80;
/** Bu yarıçapın altındaki düğümler daire yerine (daha ucuz) kare çizilir. */
const SQUARE_DOT_BELOW_PX = 1.3;

const PICK_TOLERANCE_PX = 7;
const PICK_REACH_PX = 14;
/** Arama alanına eklenen dünya payı: en büyük dairenin yarıçapından (~44 birim) büyük olmalı. */
const PICK_WORLD_MARGIN = 100;
/** Fareyle seçerken minik noktalar yerine başlıklar tercih edilsin. */
const PICK_PENALTY_PX: Readonly<Record<NodeKind, number>> = { titled: 0, linked: 1, star: 3, ghost: 0 };

const FOCUS_EDGE_WIDTH = 2;
const INCOMING_DASH = [5, 4];
const ARROW_LENGTH_PX = 8;
const ARROW_HALF_WIDTH_PX = 4;
const MIN_ARROW_EDGE_PX = 24;
const RING_GAP_PX = 4;

const LABEL_GAP_PX = 3;
const LABEL_BASELINE_RATIO = 0.82;
const LABEL_ASCENT_RATIO = 0.85;
/** Aynı anda yazılabilecek başlık sayısı ekran alanına göre: her 7000 px² için bir başlık. */
const LABEL_AREA_PX2 = 7000;
const MIN_LABEL_BUDGET = 16;
const MAX_LABEL_BUDGET = 320;
const LABEL_MARGIN_X = 60;
const LABEL_MARGIN_Y = 30;
const DIMMED_LABEL_MIN_ALPHA = 0.35;

export class Renderer {
  private readonly ctx: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private pixelRatio = 1;
  private readonly textWidths = new Map<string, number>();
  private labelIds: number[] = [];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly graph: Graph,
    private readonly camera: Camera,
    private readonly grid: SpatialGrid,
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas 2d desteklenmiyor");
    this.ctx = ctx;
  }

  /** Son karede adı ekrana yazılan düğümler. */
  get visibleLabelIds(): readonly number[] {
    return this.labelIds;
  }

  resize(width: number, height: number, pixelRatio: number): void {
    this.width = width;
    this.height = height;
    this.pixelRatio = pixelRatio;
    this.canvas.width = Math.round(width * pixelRatio);
    this.canvas.height = Math.round(height * pixelRatio);
  }

  radiusOf(node: GraphNode): number {
    return Math.min(MAX_SCREEN_RADIUS, Math.max(node.r * this.camera.scale, MIN_SCREEN_RADIUS[node.kind]));
  }

  /** Ekran noktasına en yakın düğüm; yakında düğüm yoksa -1. */
  pick(px: number, py: number, showStars: boolean): number {
    const { camera } = this;
    const reach = PICK_REACH_PX / camera.scale + PICK_WORLD_MARGIN;
    const wx = camera.toWorldX(px);
    const wy = camera.toWorldY(py);
    let bestId = -1;
    let bestDistance = PICK_TOLERANCE_PX;
    this.grid.forEachIn({ x0: wx - reach, y0: wy - reach, x1: wx + reach, y1: wy + reach }, (node) => {
      if (node.kind === "ghost" || (node.kind === "star" && !showStars)) return;
      const distance =
        Math.hypot(camera.toScreenX(node.x) - px, camera.toScreenY(node.y) - py) -
        this.radiusOf(node) +
        PICK_PENALTY_PX[node.kind];
      if (distance < bestDistance) {
        bestDistance = distance;
        bestId = node.id;
      }
    });
    return bestId;
  }

  draw(state: DrawState, theme: Theme, matrix: MatrixFx | null): void {
    const { ctx, graph } = this;
    ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
    if (theme.background) {
      ctx.fillStyle = theme.background;
      ctx.fillRect(0, 0, this.width, this.height);
    } else {
      ctx.clearRect(0, 0, this.width, this.height);
    }

    const focus = state.focusId >= 0 ? graph.nodes[state.focusId]! : null;
    const highlighted = focus ? neighborhood(focus) : new Set<number>();
    const visible = this.visibleNodes(state.showStars);

    this.drawEdges(theme, focus);
    if (focus) this.drawFocusEdges(theme, focus);
    matrix?.drawPackets(ctx, this.camera, state.focusId, state.now);

    if (matrix) this.drawGlyphNodes(visible, theme, highlighted, focus !== null, state.now, matrix);
    else this.drawCircleNodes(visible, theme, highlighted, focus !== null);

    if (state.selectedId >= 0 && state.selectedId !== state.focusId) {
      this.drawRing(graph.nodes[state.selectedId]!, theme, 1.5);
    }
    if (focus) this.drawRing(focus, theme, 2);

    this.drawLabels(theme, highlighted, focus, state, matrix);
    matrix?.drawDrops(ctx, this.camera, (node) => this.radiusOf(node), state.now);
  }

  /** Tema geçişlerindeki "parazit": yatay şeritleri kaydırır, yeşil harfler serpiştirir. */
  glitch(amount: number): void {
    const { ctx, canvas } = this;
    const width = canvas.width;
    const height = canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const bands = 6 + Math.floor(amount * 10);
    for (let i = 0; i < bands; i++) {
      const y = Math.random() * height;
      const bandHeight = (4 + Math.random() * 28) * this.pixelRatio;
      const shift = (Math.random() - 0.5) * 80 * amount * this.pixelRatio;
      ctx.drawImage(canvas, 0, y, width, bandHeight, shift, y, width, bandHeight);
    }
    ctx.fillStyle = `rgba(0, 255, 65, ${0.08 * amount})`;
    ctx.fillRect(0, 0, width, height);
    ctx.font = `${14 * this.pixelRatio}px ${MONO}`;
    ctx.fillStyle = `rgba(0, 255, 65, ${0.6 * amount})`;
    const katakanaStart = 0xff66;
    for (let i = 0; i < 20 * amount; i++) {
      const glyph = String.fromCharCode(katakanaStart + Math.floor(Math.random() * 40));
      ctx.fillText(glyph, Math.random() * width, Math.random() * height);
    }
    ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
  }

  // ----- çizgiler ---------------------------------------------------------------

  private drawEdges(theme: Theme, focus: GraphNode | null): void {
    const { ctx, camera } = this;
    const { edgePairs, nodes } = this.graph;
    ctx.lineWidth = theme.edgeWidth;
    ctx.strokeStyle = focus ? theme.edgeDimmed : theme.edge;
    ctx.beginPath();
    for (let i = 0; i < edgePairs.length; i += 2) {
      const source = nodes[edgePairs[i]!]!;
      const target = nodes[edgePairs[i + 1]!]!;
      const ax = camera.toScreenX(source.x);
      const ay = camera.toScreenY(source.y);
      const bx = camera.toScreenX(target.x);
      const by = camera.toScreenY(target.y);
      if (this.isSegmentOffscreen(ax, ay, bx, by)) continue;
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
    }
    ctx.stroke();
  }

  /** Seçili başlığın bkz'leri: verdikleri düz, aldıkları kesikli çizgi; ok başı hedefi gösterir. */
  private drawFocusEdges(theme: Theme, focus: GraphNode): void {
    const { ctx, camera } = this;
    const { nodes } = this.graph;
    const fx = camera.toScreenX(focus.x);
    const fy = camera.toScreenY(focus.y);
    ctx.lineWidth = FOCUS_EDGE_WIDTH;

    ctx.strokeStyle = theme.edgeOutgoing;
    ctx.fillStyle = theme.edgeOutgoing;
    ctx.beginPath();
    for (const id of focus.outgoing) {
      ctx.moveTo(fx, fy);
      ctx.lineTo(camera.toScreenX(nodes[id]!.x), camera.toScreenY(nodes[id]!.y));
    }
    ctx.stroke();
    for (const id of focus.outgoing) this.drawArrow(fx, fy, nodes[id]!);

    ctx.strokeStyle = theme.edgeIncoming;
    ctx.fillStyle = theme.edgeIncoming;
    ctx.setLineDash(INCOMING_DASH);
    ctx.beginPath();
    for (const id of focus.incoming) {
      ctx.moveTo(camera.toScreenX(nodes[id]!.x), camera.toScreenY(nodes[id]!.y));
      ctx.lineTo(fx, fy);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    for (const id of focus.incoming) {
      this.drawArrow(camera.toScreenX(nodes[id]!.x), camera.toScreenY(nodes[id]!.y), focus);
    }
  }

  /** (fromX, fromY)'den gelen çizginin hedef dairesine değdiği yere ok başı. */
  private drawArrow(fromX: number, fromY: number, target: GraphNode): void {
    const { ctx, camera } = this;
    const tx = camera.toScreenX(target.x);
    const ty = camera.toScreenY(target.y);
    const length = Math.hypot(tx - fromX, ty - fromY);
    if (length < MIN_ARROW_EDGE_PX) return;
    const ux = (tx - fromX) / length;
    const uy = (ty - fromY) / length;
    const inset = this.radiusOf(target) + 2;
    const tipX = tx - ux * inset;
    const tipY = ty - uy * inset;
    const baseX = tipX - ux * ARROW_LENGTH_PX;
    const baseY = tipY - uy * ARROW_LENGTH_PX;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(baseX - uy * ARROW_HALF_WIDTH_PX, baseY + ux * ARROW_HALF_WIDTH_PX);
    ctx.lineTo(baseX + uy * ARROW_HALF_WIDTH_PX, baseY - ux * ARROW_HALF_WIDTH_PX);
    ctx.closePath();
    ctx.fill();
  }

  private isSegmentOffscreen(ax: number, ay: number, bx: number, by: number): boolean {
    const { width: w, height: h } = this;
    return (ax < 0 && bx < 0) || (ax > w && bx > w) || (ay < 0 && by < 0) || (ay > h && by > h);
  }

  // ----- düğümler ---------------------------------------------------------------

  private visibleNodes(showStars: boolean): GraphNode[] {
    const view = this.camera.visibleWorld(30);
    const visible: GraphNode[] = [];
    this.grid.forEachIn(view, (node) => {
      if (node.kind === "ghost" || (node.kind === "star" && !showStars)) return;
      if (node.x < view.x0 || node.x > view.x1 || node.y < view.y0 || node.y > view.y1) return;
      visible.push(node);
    });
    return visible;
  }

  /** 2002 ve ekşi temaları: daireler. Seçim varken ilgisiz düğümler soluk çizilir. */
  private drawCircleNodes(
    visible: readonly GraphNode[],
    theme: Theme,
    highlighted: ReadonlySet<number>,
    hasFocus: boolean,
  ): void {
    const { ctx, camera } = this;
    const layers: [readonly GraphNode[], number][] = hasFocus
      ? [
          [visible.filter((n) => !highlighted.has(n.id)), theme.dimAlpha],
          [visible.filter((n) => highlighted.has(n.id)), 1],
        ]
      : [[visible, 1]];
    const fills: Readonly<Record<Exclude<NodeKind, "ghost">, string>> = {
      star: theme.starNode,
      linked: theme.linkedNode,
      titled: theme.titledNode,
    };

    for (const [nodes, alpha] of layers) {
      ctx.globalAlpha = alpha;
      // Küçükler önce: büyük daireler üstte kalsın
      for (const kind of ["star", "linked", "titled"] as const) {
        const squares = new Path2D();
        const discs = new Path2D();
        let hasSquares = false;
        let hasDiscs = false;
        for (const node of nodes) {
          if (node.kind !== kind) continue;
          const r = this.radiusOf(node);
          const x = camera.toScreenX(node.x);
          const y = camera.toScreenY(node.y);
          if (r < SQUARE_DOT_BELOW_PX) {
            squares.rect(x - r, y - r, r * 2, r * 2);
            hasSquares = true;
          } else {
            discs.moveTo(x + r, y);
            discs.arc(x, y, r, 0, Math.PI * 2);
            hasDiscs = true;
          }
        }
        ctx.fillStyle = fills[kind];
        if (hasSquares) ctx.fill(squares);
        if (hasDiscs) {
          ctx.fill(discs);
          if (theme.nodeStroke) {
            ctx.strokeStyle = theme.nodeStroke;
            ctx.lineWidth = 1;
            ctx.stroke(discs);
          }
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Matrix: başlıklar ilk harfleriyle, adsızlar katakana ile, bağlantısızlar kıpırdayan toz olarak. */
  private drawGlyphNodes(
    visible: readonly GraphNode[],
    theme: Theme,
    highlighted: ReadonlySet<number>,
    hasFocus: boolean,
    now: number,
    matrix: MatrixFx,
  ): void {
    const { ctx, camera } = this;
    this.drawCodeDust(visible, hasFocus, now);

    // Aynı yazı tipi/renk/saydamlıktaki harfler birlikte çizilir: ctx.font ataması pahalıdır.
    const groups = new Map<string, { kind: NodeKind; size: number; lit: boolean; nodes: GraphNode[] }>();
    const flashing: GraphNode[] = [];
    for (const node of visible) {
      if (node.kind === "star") continue;
      if (matrix.flashLevel(node.id, now) > 0) {
        flashing.push(node);
        continue;
      }
      const minSize = node.kind === "titled" ? 11 : 8;
      const size = Math.round(Math.max(minSize, Math.min(30, node.r * camera.scale * 2.3)));
      const lit = !hasFocus || highlighted.has(node.id);
      const key = `${node.kind}|${size}|${lit}`;
      const group = groups.get(key);
      if (group) group.nodes.push(node);
      else groups.set(key, { kind: node.kind, size, lit, nodes: [node] });
    }

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const { kind, size, lit, nodes } of groups.values()) {
      ctx.font = `${kind === "titled" ? "bold " : ""}${size}px ${MONO}`;
      ctx.fillStyle = kind === "titled" ? theme.titledNode : theme.linkedNode;
      ctx.globalAlpha = lit ? 1 : theme.dimAlpha;
      for (const node of nodes) {
        ctx.fillText(matrix.glyphFor(node, now), camera.toScreenX(node.x), camera.toScreenY(node.y));
      }
    }
    ctx.globalAlpha = 1;

    // Üstüne bir ad yeni inmiş düğümler parlar
    for (const node of flashing) {
      const size = Math.round(Math.max(13, Math.min(32, node.r * camera.scale * 2.6)));
      ctx.font = `bold ${size}px ${MONO}`;
      ctx.fillStyle = `rgba(230, 255, 235, ${0.4 + matrix.flashLevel(node.id, now) * 0.6})`;
      ctx.fillText(matrix.glyphFor(node, now), camera.toScreenX(node.x), camera.toScreenY(node.y));
    }
  }

  /** Bağlantısız noktalar: üç parlaklık kademesi arasında yavaşça yer değiştiren kod tozu. */
  private drawCodeDust(visible: readonly GraphNode[], hasFocus: boolean, now: number): void {
    const { ctx, camera } = this;
    const levels = 3;
    for (let level = 0; level < levels; level++) {
      ctx.fillStyle = `rgba(0, 200, 55, ${(hasFocus ? 0.12 : 0.25) + level * 0.2})`;
      ctx.beginPath();
      for (const node of visible) {
        if (node.kind !== "star") continue;
        if ((node.id * 7 + Math.floor(now / 700 + node.id * 0.37)) % levels !== level) continue;
        const r = Math.max(0.8, Math.min(2.5, node.r * camera.scale));
        ctx.rect(camera.toScreenX(node.x) - r, camera.toScreenY(node.y) - r, r * 2, r * 2);
      }
      ctx.fill();
    }
  }

  private drawRing(node: GraphNode, theme: Theme, lineWidth: number): void {
    const { ctx, camera } = this;
    ctx.beginPath();
    ctx.arc(
      camera.toScreenX(node.x),
      camera.toScreenY(node.y),
      this.radiusOf(node) + RING_GAP_PX,
      0,
      Math.PI * 2,
    );
    ctx.strokeStyle = theme.ring;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }

  // ----- başlık yazıları ----------------------------------------------------------

  /**
   * Yazılar önem sırasıyla yerleştirilir: önce seçili başlık ve bkz komşuları (her zaman),
   * sonra en çok bkz'si olanlardan başlayarak, çakışmayan ve bütçeye sığan diğerleri.
   */
  private drawLabels(
    theme: Theme,
    highlighted: ReadonlySet<number>,
    focus: GraphNode | null,
    state: DrawState,
    matrix: MatrixFx | null,
  ): void {
    const { ctx, camera } = this;
    const layout = new LabelLayout();
    const budget = clampInt(
      Math.floor((this.width * this.height) / LABEL_AREA_PX2),
      MIN_LABEL_BUDGET,
      MAX_LABEL_BUDGET,
    );
    let regularCount = 0;
    this.labelIds = [];

    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.lineJoin = "round";
    for (const node of this.labelOrder(focus, state)) {
      const strong = node === focus || node.id === state.selectedId;
      const important = strong || highlighted.has(node.id);
      if (!important && regularCount >= budget) continue;

      const x = camera.toScreenX(node.x);
      const y = camera.toScreenY(node.y);
      if (x < -LABEL_MARGIN_X || x > this.width + LABEL_MARGIN_X) continue;
      if (y < -LABEL_MARGIN_Y || y > this.height + LABEL_MARGIN_Y) continue;

      const size = theme.labelSize + (strong ? 2 : 0);
      const font = theme.labelFont(size, strong);
      const textWidth = this.measureText(font, node.title!);
      const baseline = y + this.radiusOf(node) + LABEL_GAP_PX + size * LABEL_BASELINE_RATIO;
      const box: Box = {
        left: x - textWidth / 2 - 2,
        top: baseline - size * LABEL_ASCENT_RATIO,
        right: x + textWidth / 2 + 2,
        bottom: baseline + 3,
      };
      if (!important && layout.overlaps(box)) continue;
      layout.add(box);
      if (!important) regularCount++;
      this.labelIds.push(node.id);

      const dimmed = focus !== null && !highlighted.has(node.id) && node.id !== state.selectedId;
      ctx.globalAlpha = dimmed ? Math.max(theme.dimAlpha, DIMMED_LABEL_MIN_ALPHA) : 1;
      ctx.font = font;
      const text = matrix ? matrix.decode(node, state.now) : node.title!;
      const flash = matrix ? matrix.flashLevel(node.id, state.now) : 0;
      const color = flash > 0 ? "#e8ffe8" : strong && matrix ? "#c8ffd2" : theme.label;
      this.drawLabelText(text, x, baseline, theme, color, matrix !== null);
    }
    ctx.globalAlpha = 1;
  }

  /** Yazı sırası: odak, bkz verdikleri, bkz alanlar, seçili; sonra bütün başlıklar önem sırasıyla. */
  private *labelOrder(focus: GraphNode | null, state: DrawState): Generator<GraphNode> {
    const { nodes, titled } = this.graph;
    const seen = new Set<number>();
    const candidates: Iterable<GraphNode>[] = [];
    if (focus) {
      candidates.push(
        [focus],
        focus.outgoing.map((id) => nodes[id]!),
        focus.incoming.map((id) => nodes[id]!),
      );
    }
    if (state.selectedId >= 0 && state.selectedId !== state.focusId)
      candidates.push([nodes[state.selectedId]!]);
    candidates.push(titled);
    for (const group of candidates) {
      for (const node of group) {
        if (!node.title || seen.has(node.id)) continue;
        seen.add(node.id);
        yield node;
      }
    }
  }

  private drawLabelText(
    text: string,
    x: number,
    baseline: number,
    theme: Theme,
    color: string,
    wideHalo: boolean,
  ): void {
    const { ctx } = this;
    if (theme.labelHalo) {
      ctx.strokeStyle = theme.labelHalo;
      ctx.lineWidth = wideHalo ? 4 : 3;
      ctx.strokeText(text, x, baseline);
    }
    if (theme.labelShadow) {
      // 2002 çizimindeki gibi: iki yana kaydırılmış siyah gölge
      ctx.fillStyle = theme.labelShadow;
      ctx.fillText(text, x + 1, baseline + 1);
      ctx.fillText(text, x - 1, baseline - 1);
    }
    ctx.fillStyle = color;
    ctx.fillText(text, x, baseline);
  }

  private measureText(font: string, text: string): number {
    const key = `${font}|${text}`;
    let width = this.textWidths.get(key);
    if (width === undefined) {
      this.ctx.font = font;
      width = this.ctx.measureText(text).width;
      this.textWidths.set(key, width);
    }
    return width;
  }
}

/** Düğüm, bkz verdikleri ve bkz alanlar. */
function neighborhood(node: GraphNode): Set<number> {
  return new Set([node.id, ...node.outgoing, ...node.incoming]);
}

function clampInt(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
