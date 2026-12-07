/**
 * Arka plandaki kod yağmuru. Her sütun yukarıdan aşağı akan bir "damla"dır; harflerin çoğu
 * 2002'deki başlık adlarından gelir, kalanı rastgele katakana ve rakamdır.
 *
 * İz efekti klasik yöntemle yapılır: her karede tuval yarı saydam siyahla örtülür, eski
 * harfler böylece yavaşça söner. Bu yüzden katman tam çözünürlükte değil 1x çizilir.
 */
import { MONO } from "../view/themes.js";
import { randomGlyph } from "./glyphs.js";

const CELL_PX = 16;
const FONT_PX = CELL_PX - 3;
const MIN_SPEED = 7; // satır/sn
const SPEED_RANGE = 15;
const WORD_GLYPH_RATIO = 0.62; // harflerin ne kadarı başlık adından gelsin
const FADE_RATE = 3.4; // izlerin sönme hızı (1/sn)
const EXIT_FADE_RATE = 9;
const EXIT_SPEEDUP = 2.6;
const RESPAWN_CHANCE = 0.08; // ekrandan çıkan sütunun her karede yeniden başlama olasılığı
const FLICKER_RATIO = 0.06; // her karede titreyen sütun oranı
const FLICKER_DEPTH_ROWS = 14;
const MAX_STEP_MS = 80; // sekme arka plandan dönünce dev bir adım atılmasın

const HEAD_COLOR = "#d4ffd9";
const TRAIL_COLOR = "#00e83b";
const FLICKER_COLOR = "rgba(0, 200, 55, 0.55)";

interface Column {
  /** Başın konumu, satır cinsinden (kesirli). */
  head: number;
  /** En son çizilen satır. */
  drawnRow: number;
  speed: number;
  word: string;
  wordIndex: number;
  lastGlyph: string;
}

export class CodeRain {
  private readonly ctx: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private columns: Column[] = [];
  private running = false;
  private exiting = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly words: readonly string[],
    private readonly reducedMotion: boolean,
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas 2d desteklenmiyor");
    this.ctx = ctx;
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.canvas.width = Math.round(width);
    this.canvas.height = Math.round(height);
    const count = Math.ceil(width / CELL_PX);
    while (this.columns.length < count) this.columns.push(this.newColumn(true));
    this.columns.length = count;
    this.fillBlack();
    if (this.running && this.reducedMotion) this.paintStill();
  }

  /** Bütün sütunlar ekranın hemen üstünden aynı anda başlar. */
  start(): void {
    this.running = true;
    this.exiting = false;
    this.columns = this.columns.map(() => {
      const column = this.newColumn(false);
      column.head = -Math.random() * 8;
      column.drawnRow = Math.floor(column.head);
      return column;
    });
    this.fillBlack();
    if (this.reducedMotion) this.paintStill();
  }

  /** Çıkış: sütunlar hızlanıp akıp gider, izler çabuk söner. */
  beginExit(): void {
    this.exiting = true;
    for (const column of this.columns) column.speed *= EXIT_SPEEDUP;
  }

  stop(): void {
    this.running = false;
    this.exiting = false;
    this.ctx.clearRect(0, 0, this.width, this.height);
  }

  step(dtMs: number): void {
    if (!this.running || this.reducedMotion) return;
    const dt = Math.min(dtMs, MAX_STEP_MS) / 1000;
    const ctx = this.ctx;
    ctx.fillStyle = `rgba(0, 0, 0, ${1 - Math.exp(-dt * (this.exiting ? EXIT_FADE_RATE : FADE_RATE))})`;
    ctx.fillRect(0, 0, this.width, this.height);
    this.setFont();
    const lastRow = this.height / CELL_PX;
    this.columns.forEach((column, index) => {
      column.head += column.speed * dt;
      this.drawNewRows(column, index);
      const offscreen = column.drawnRow > lastRow + 2;
      if (offscreen && !this.exiting && Math.random() < RESPAWN_CHANCE) {
        this.columns[index] = this.newColumn(false);
      }
    });
    this.flicker();
  }

  private drawNewRows(column: Column, index: number): void {
    const ctx = this.ctx;
    const x = index * CELL_PX + CELL_PX / 2;
    const target = Math.floor(column.head);
    while (column.drawnRow < target) {
      column.drawnRow++;
      if (column.drawnRow < 0) continue;
      // Bir önceki baş harfi beyazdan yeşile çevir
      if (column.lastGlyph) {
        const y = (column.drawnRow - 1) * CELL_PX;
        ctx.fillStyle = "#000";
        ctx.fillRect(x - CELL_PX / 2, y, CELL_PX, CELL_PX);
        ctx.fillStyle = TRAIL_COLOR;
        ctx.fillText(column.lastGlyph, x, y);
      }
      const glyph = this.nextGlyph(column);
      ctx.fillStyle = HEAD_COLOR;
      ctx.fillText(glyph, x, column.drawnRow * CELL_PX);
      column.lastGlyph = glyph;
    }
  }

  private nextGlyph(column: Column): string {
    if (column.word && Math.random() < WORD_GLYPH_RATIO) {
      return column.word[column.wordIndex++ % column.word.length]!;
    }
    return randomGlyph();
  }

  /** İzlerin içinde rastgele birkaç harf değişir. */
  private flicker(): void {
    const ctx = this.ctx;
    const count = Math.ceil(this.columns.length * FLICKER_RATIO);
    for (let k = 0; k < count; k++) {
      const index = Math.floor(Math.random() * this.columns.length);
      const row = this.columns[index]!.drawnRow - 1 - Math.floor(Math.random() * FLICKER_DEPTH_ROWS);
      if (row < 0) continue;
      ctx.fillStyle = "#000";
      ctx.fillRect(index * CELL_PX, row * CELL_PX, CELL_PX, CELL_PX);
      ctx.fillStyle = FLICKER_COLOR;
      ctx.fillText(randomGlyph(), index * CELL_PX + CELL_PX / 2, row * CELL_PX);
    }
  }

  /** Hareket azaltma tercihi olanlar için durağan bir yağmur görüntüsü. */
  private paintStill(): void {
    const ctx = this.ctx;
    this.fillBlack();
    this.setFont();
    const rows = this.height / CELL_PX;
    for (let index = 0; index < this.columns.length; index++) {
      const length = 4 + Math.floor(Math.random() * 18);
      const top = Math.random() * rows;
      for (let k = 0; k < length; k++) {
        ctx.fillStyle = `rgba(0, 255, 65, ${0.08 + (0.4 * k) / length})`;
        ctx.fillText(randomGlyph(), index * CELL_PX + CELL_PX / 2, (top + k) * CELL_PX);
      }
    }
  }

  private newColumn(scattered: boolean): Column {
    const head = scattered ? -Math.random() * (this.height / CELL_PX) : -Math.random() * 12;
    return {
      head,
      drawnRow: Math.floor(head),
      speed: MIN_SPEED + Math.random() * SPEED_RANGE,
      word: this.words[Math.floor(Math.random() * this.words.length)] ?? "",
      wordIndex: 0,
      lastGlyph: "",
    };
  }

  private setFont(): void {
    this.ctx.font = `${FONT_PX}px ${MONO}`;
    this.ctx.textAlign = "center";
    this.ctx.textBaseline = "top";
  }

  private fillBlack(): void {
    this.ctx.fillStyle = "#000";
    this.ctx.fillRect(0, 0, this.width, this.height);
  }
}
