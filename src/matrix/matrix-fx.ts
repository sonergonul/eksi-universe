/**
 * "matrix gözlüğü": kod yağmuru, düşen başlık adları, bkz paketleri ve çözülen yazılar.
 *
 * Fikir: yağmur rastgele harflerden değil, 2002'deki başlık adlarından yağar. Ara sıra bir
 * başlığın adı okunur halde düşer ve kendi düğümünün üstüne iner. Bir başlık seçilince bkz
 * verdiği başlıkların adları yağar; bkz'ler de kaynaktan hedefe akan veri paketleri olarak görünür.
 *
 * Bu sınıf parçaları bir araya getirir ve çizicinin (Renderer) kullandığı yardımcıları sunar.
 */
import type { Graph, GraphNode } from "../data/graph.js";
import type { Camera } from "../view/camera.js";
import { MONO } from "../view/themes.js";
import { CodeRain } from "./code-rain.js";
import { decodeText, glyphFromSeed, hashInt, KATAKANA } from "./glyphs.js";
import { NameDrops, type DropOptions } from "./name-drops.js";

const EXIT_DURATION_MS = 650;
const DECODE_DURATION_MS = 650;
const LANDING_DECODE_HEAD_START_MS = 300;
const FLASH_DURATION_MS = 900;
const MAX_BKZ_DROPS = 24;

const GLYPH_TICK_MS = 140;
const GLYPH_GLITCH_ODDS = 53; // başlık harfi ortalama 53 tikte bir anlığına bozulur
const UNTITLED_GLYPH_PERIOD_MS = 1900;

const PACKET_SPEED = 55; // px/sn
const FOCUS_PACKET_SPEED = 120;
const MIN_PACKET_EDGE_PX = 10;
const COMET_LENGTH = 5;
const COMET_SPACING_PX = 11;
const COMET_GLYPH_RATE = 12; // kuyruklu yıldız harfleri saniyede kaç kez değişsin

type State = "off" | "running" | "exiting";

export class MatrixFx {
  readonly reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  private state: State = "off";
  private exitStartedAt = 0;
  private width = 0;
  private height = 0;
  private readonly rain: CodeRain;
  private readonly drops = new NameDrops();
  private readonly flashStarts = new Map<number, number>();
  private readonly decodeStarts = new Map<number, number>();
  /** Her bkz paketinin çizgi üzerindeki başlangıç konumu (0–1). */
  private readonly packetPhases: Float32Array;

  constructor(
    rainCanvas: HTMLCanvasElement,
    private readonly graph: Graph,
  ) {
    const words = graph.titled.map((n) => n.title!.replaceAll(" ", ""));
    this.rain = new CodeRain(rainCanvas, words, this.reducedMotion);
    this.packetPhases = Float32Array.from({ length: graph.edgePairs.length / 2 }, () => Math.random());
  }

  /** Açık ya da kapanmakta. */
  get active(): boolean {
    return this.state !== "off";
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.rain.resize(width, height);
    this.drops.setHeight(height);
  }

  start(now: number): void {
    this.state = "running";
    this.drops.reset(now);
    this.rain.start();
  }

  stop(now: number): void {
    if (this.state !== "running") return;
    this.state = "exiting";
    this.exitStartedAt = now;
    this.rain.beginExit();
  }

  /** Bir kare ilerletir; efekt kapandıysa `false` döner. */
  tick(now: number, dtMs: number): boolean {
    if (this.state === "off") return false;
    if (this.state === "exiting" && now - this.exitStartedAt > EXIT_DURATION_MS) {
      this.state = "off";
      this.rain.stop();
      return false;
    }
    this.rain.step(dtMs);
    this.drops.step(now, dtMs);
    return true;
  }

  // ----- düşen adlar ----------------------------------------------------------

  dropName(node: GraphNode, options?: DropOptions): void {
    if (this.state === "running") this.drops.add(node, options);
  }

  /** Seçilen başlığın adı ve ekranda görünen bkz hedeflerinin adları yağar. */
  rainBkz(node: GraphNode, camera: Camera): void {
    this.dropName(node, { bright: true });
    let order = 0;
    for (const id of node.outgoing) {
      if (order >= MAX_BKZ_DROPS) break;
      const target = this.graph.nodes[id]!;
      if (target.title && this.isOnScreen(camera.toScreenX(target.x), camera.toScreenY(target.y))) {
        this.dropName(target, { bright: true, order: ++order });
      }
    }
  }

  wantsAmbient(now: number): boolean {
    return this.state === "running" && this.drops.wantsAmbient(now);
  }

  drawDrops(
    ctx: CanvasRenderingContext2D,
    camera: Camera,
    radiusOf: (node: GraphNode) => number,
    now: number,
  ): void {
    this.drops.draw(ctx, camera, radiusOf, now, (node) => {
      this.flashStarts.set(node.id, now);
      this.decodeStarts.set(node.id, now - LANDING_DECODE_HEAD_START_MS);
    });
  }

  hitDrop(px: number, py: number, camera: Camera): GraphNode | null {
    return this.drops.hitTest(px, py, camera);
  }

  // ----- yazılar ve düğümler ----------------------------------------------------

  /** Başlığın o anki yazısı: çözülme animasyonu sürüyorsa kısmen karışık. */
  decode(node: GraphNode, now: number): string {
    const title = node.title!;
    const startedAt = this.decodeStarts.get(node.id);
    if (startedAt === undefined) return title;
    const progress = (now - startedAt) / DECODE_DURATION_MS;
    if (progress >= 1) {
      this.decodeStarts.delete(node.id);
      return title;
    }
    return decodeText(title, Math.max(0, progress), now, node.id);
  }

  /** `at` anında başlığın yazısı karışıktan okunura dönmeye başlasın. */
  scheduleDecode(id: number, at: number): void {
    this.decodeStarts.set(id, at);
  }

  /** Düğümün parlama düzeyi: bir ad üstüne indiğinde 1'den 0'a söner. */
  flashLevel(id: number, now: number): number {
    const startedAt = this.flashStarts.get(id);
    if (startedAt === undefined) return 0;
    const level = 1 - (now - startedAt) / FLASH_DURATION_MS;
    if (level <= 0) {
      this.flashStarts.delete(id);
      return 0;
    }
    return level;
  }

  /** Düğümün harfi: başlığın ilk harfi (ara sıra titrer); adsızlar için yavaşça değişen katakana. */
  glyphFor(node: GraphNode, now: number): string {
    if (node.title) {
      const tick = Math.floor(now / GLYPH_TICK_MS);
      const glitching = hashInt(node.id * 7 + tick) % GLYPH_GLITCH_ODDS === 0;
      return glitching ? glyphFromSeed(node.id + tick) : node.title[0]!;
    }
    const period = Math.floor((now + node.id * 97) / UNTITLED_GLYPH_PERIOD_MS);
    return KATAKANA[hashInt(node.id * 13 + period) % KATAKANA.length]!;
  }

  // ----- bkz paketleri ----------------------------------------------------------

  /**
   * Her bkz çizgisinde kaynaktan hedefe akan küçük bir paket. Bir başlık seçiliyse onun
   * çizgilerinde paketler parlak "kuyruklu yıldız" olur, diğerleri soluklaşır.
   */
  drawPackets(ctx: CanvasRenderingContext2D, camera: Camera, focusId: number, now: number): void {
    const { edgePairs, nodes } = this.graph;
    const seconds = now / 1000;
    const hasFocus = focusId >= 0;
    const comets: Segment[] = [];
    ctx.fillStyle = hasFocus ? "rgba(0, 255, 65, 0.22)" : "rgba(120, 255, 140, 0.8)";

    for (let i = 0; i < edgePairs.length; i += 2) {
      const source = nodes[edgePairs[i]!]!;
      const target = nodes[edgePairs[i + 1]!]!;
      const segment: Segment = {
        ax: camera.toScreenX(source.x),
        ay: camera.toScreenY(source.y),
        bx: camera.toScreenX(target.x),
        by: camera.toScreenY(target.y),
        t: 0,
      };
      if (this.isSegmentOffscreen(segment)) continue;
      const length = Math.hypot(segment.bx - segment.ax, segment.by - segment.ay);
      if (length < MIN_PACKET_EDGE_PX) continue;
      const isFocus = hasFocus && (source.id === focusId || target.id === focusId);
      const speed = isFocus ? FOCUS_PACKET_SPEED : PACKET_SPEED;
      const phase = this.packetPhases[i / 2]!;
      segment.t = this.reducedMotion ? phase : ((seconds * speed) / length + phase) % 1;
      if (isFocus) {
        comets.push(segment);
      } else {
        const { x, y } = pointOn(segment, segment.t);
        ctx.fillRect(x - 1, y - 1, 2, 2);
      }
    }
    this.drawComets(ctx, comets, seconds);
  }

  private drawComets(ctx: CanvasRenderingContext2D, comets: readonly Segment[], seconds: number): void {
    if (!comets.length) return;
    ctx.font = `bold 12px ${MONO}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const glyphTick = Math.floor(seconds * COMET_GLYPH_RATE);
    for (const segment of comets) {
      const length = Math.hypot(segment.bx - segment.ax, segment.by - segment.ay);
      for (let j = 0; j < COMET_LENGTH; j++) {
        const t = segment.t - (j * COMET_SPACING_PX) / length;
        if (t < 0) break;
        const { x, y } = pointOn(segment, t);
        ctx.fillStyle = j === 0 ? "rgba(235, 255, 238, 0.95)" : `rgba(0, 255, 65, ${0.8 - j * 0.15})`;
        ctx.fillText(glyphFromSeed(j + glyphTick + Math.trunc(segment.ax)), x, y);
      }
    }
  }

  private isOnScreen(x: number, y: number): boolean {
    return x > 0 && x < this.width && y > 0 && y < this.height;
  }

  private isSegmentOffscreen({ ax, ay, bx, by }: Segment): boolean {
    const { width: w, height: h } = this;
    return (ax < 0 && bx < 0) || (ax > w && bx > w) || (ay < 0 && by < 0) || (ay > h && by > h);
  }
}

/** Ekrandaki bir bkz çizgisi ve üzerindeki paketin konumu (`t`: 0 kaynak, 1 hedef). */
interface Segment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  t: number;
}

function pointOn(segment: Segment, t: number): { x: number; y: number } {
  return { x: segment.ax + (segment.bx - segment.ax) * t, y: segment.ay + (segment.by - segment.ay) * t };
}
