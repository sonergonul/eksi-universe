/**
 * Düşen başlık adları: bir başlığın adı dikey olarak yağar ve tam kendi düğümünün üstüne iner.
 * Düşerken harfler karışıktır, inişe yaklaştıkça okunur hale gelir. Kamera kaydıkça damla da
 * düğümüyle birlikte kayar; düşmekte olan bir ada tıklanabilir.
 */
import type { GraphNode } from "../data/graph.js";
import type { Camera } from "../view/camera.js";
import { MONO } from "../view/themes.js";
import { decodeText } from "./glyphs.js";

const CELL_PX = 16;
const FONT = `bold ${CELL_PX - 2}px ${MONO}`;
const MIN_FALL_SPEED = 260; // px/sn
const FALL_SPEED_RANGE = 160;
const STAGGER_PX = 42; // art arda yağan adlar arasındaki dikey boşluk
const LANDING_GAP_PX = 4; // dairenin üstünde durulacak mesafe
const FADE_AFTER_LANDING_MS = 700;
const DECODE_OVERSHOOT = 1.15; // inişten biraz önce tamamen okunur olsun
const MAX_DROPS_FOR_AMBIENT = 7;
const FIRST_AMBIENT_DELAY_MS = 900;
const AMBIENT_MIN_GAP_MS = 1300;
const AMBIENT_GAP_RANGE_MS = 1500;
const HIT_HALF_WIDTH_PX = CELL_PX * 0.8;
const MAX_STEP_MS = 80;

interface Drop {
  readonly node: GraphNode;
  readonly startY: number;
  readonly speed: number;
  readonly bright: boolean;
  /** Son harfin (başın) ekrandaki y'si. */
  y: number;
  landedAt: number | null;
}

export interface DropOptions {
  /** Seçili başlık ve bkz'leri için daha parlak renk. */
  bright?: boolean;
  /** Art arda yağanlar için sıra numarası: her biri bir öncekinin biraz üstünden başlar. */
  order?: number;
}

export class NameDrops {
  private drops: Drop[] = [];
  private nextAmbientAt = 0;
  private height = 0;

  setHeight(height: number): void {
    this.height = height;
  }

  reset(now: number): void {
    this.drops = [];
    this.nextAmbientAt = now + FIRST_AMBIENT_DELAY_MS;
  }

  /** Başlığın adını yağdırır; aynı başlık zaten düşüyorsa bir şey yapmaz. */
  add(node: GraphNode, { bright = false, order = 0 }: DropOptions = {}): void {
    if (!node.title || this.drops.some((d) => d.node === node && d.landedAt === null)) return;
    const startY = -CELL_PX * (1 + Math.random() * 3) - order * STAGGER_PX;
    this.drops.push({
      node,
      startY,
      y: startY,
      speed: MIN_FALL_SPEED + Math.random() * FALL_SPEED_RANGE,
      bright,
      landedAt: null,
    });
  }

  step(now: number, dtMs: number): void {
    const dt = Math.min(dtMs, MAX_STEP_MS) / 1000;
    for (const drop of this.drops) {
      if (drop.landedAt === null) drop.y += drop.speed * dt;
    }
    this.drops = this.drops.filter((d) => d.landedAt === null || now - d.landedAt < FADE_AFTER_LANDING_MS);
  }

  /** Ara sıra rastgele bir başlığın adı yağsın mı? Evet derse bir sonraki zamanı da ayarlar. */
  wantsAmbient(now: number): boolean {
    if (now < this.nextAmbientAt || this.drops.length >= MAX_DROPS_FOR_AMBIENT) return false;
    this.nextAmbientAt = now + AMBIENT_MIN_GAP_MS + Math.random() * AMBIENT_GAP_RANGE_MS;
    return true;
  }

  /** Adları çizer; bir ad düğümüne indiğinde `onLand` çağrılır. */
  draw(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    radiusOf: (node: GraphNode) => number,
    now: number,
    onLand: (node: GraphNode) => void,
  ): void {
    if (!this.drops.length) return;
    ctx.font = FONT;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    for (const drop of this.drops) {
      const { node } = drop;
      const x = camera.toScreenX(node.x);
      const landingY = camera.toScreenY(node.y) - radiusOf(node) - LANDING_GAP_PX;
      if (drop.landedAt === null && drop.y >= landingY) {
        drop.landedAt = now;
        onLand(node);
      }
      if (drop.landedAt !== null) drop.y = landingY;
      this.drawDrop(ctx, drop, x, landingY, now);
    }
  }

  private drawDrop(
    ctx: CanvasRenderingContext2D,
    drop: Drop,
    x: number,
    landingY: number,
    now: number,
  ): void {
    const opacity =
      drop.landedAt === null ? 1 : Math.max(0, 1 - (now - drop.landedAt) / FADE_AFTER_LANDING_MS);
    const progress = clamp01((drop.y - drop.startY) / Math.max(1, landingY - drop.startY));
    const glyphs = Array.from(
      decodeText(drop.node.title!, progress * DECODE_OVERSHOOT, now, drop.node.id),
    ).filter((ch) => ch !== " ");
    // İlk harf en üstte, son harf (baş) en altta
    glyphs.forEach((glyph, k) => {
      const y = drop.y - (glyphs.length - 1 - k) * CELL_PX;
      if (y < -CELL_PX || y > this.height + CELL_PX) return;
      const isHead = k === glyphs.length - 1;
      const alpha = opacity * (0.35 + (0.65 * (k + 1)) / glyphs.length);
      ctx.fillStyle = isHead
        ? `rgba(235, 255, 238, ${opacity})`
        : drop.bright
          ? `rgba(160, 255, 175, ${alpha})`
          : `rgba(0, 255, 65, ${alpha})`;
      ctx.fillText(glyph, x, y);
    });
  }

  /** Tıklanan noktada hâlâ düşmekte olan bir ad varsa onun düğümü. */
  hitTest(px: number, py: number, camera: Camera): GraphNode | null {
    for (const drop of this.drops) {
      if (drop.landedAt !== null) continue;
      const x = camera.toScreenX(drop.node.x);
      const height = drop.node.title!.replaceAll(" ", "").length * CELL_PX;
      if (Math.abs(px - x) <= HIT_HALF_WIDTH_PX && py <= drop.y + LANDING_GAP_PX && py >= drop.y - height) {
        return drop.node;
      }
    }
    return null;
  }
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}
