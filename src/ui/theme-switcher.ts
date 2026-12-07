/**
 * Tema geçişlerinin koreografisi:
 *
 * - matrix'e giriş: kısa bir parazit, ardından yağmur başlar ve yazılar soldan sağa çözülür
 * - matrix'ten çıkış: önce yağmur hızlanıp akıp gider, sonra parazitle eski dünyaya dönülür
 * - diğer geçişler: anında
 *
 * Geçiş sürerken gelen yeni istekler yok sayılır.
 */
import type { ThemeName } from "../view/themes.js";

const ENTER_GLITCH_MS = 480;
const ENTER_DELAY_MS = 240;
const EXIT_DELAY_MS = 600;
const EXIT_GLITCH_MS = 420;

export interface ThemeTransitionHooks {
  current(): ThemeName;
  apply(name: ThemeName): void;
  stopMatrix(): void;
  glitch(durationMs: number): void;
}

export class ThemeSwitcher {
  private busy = false;

  constructor(
    private readonly hooks: ThemeTransitionHooks,
    private readonly reducedMotion: boolean,
  ) {}

  switchTo(name: ThemeName): void {
    const from = this.hooks.current();
    if (name === from || this.busy) return;

    if (this.reducedMotion) {
      if (from === "matrix") this.hooks.stopMatrix();
      this.hooks.apply(name);
    } else if (from === "matrix") {
      this.hooks.stopMatrix();
      this.after(EXIT_DELAY_MS, () => {
        this.hooks.glitch(EXIT_GLITCH_MS);
        this.hooks.apply(name);
      });
    } else if (name === "matrix") {
      this.hooks.glitch(ENTER_GLITCH_MS);
      this.after(ENTER_DELAY_MS, () => this.hooks.apply(name));
    } else {
      this.hooks.apply(name);
    }
  }

  private after(delayMs: number, action: () => void): void {
    this.busy = true;
    setTimeout(() => {
      action();
      this.busy = false;
    }, delayMs);
  }
}
