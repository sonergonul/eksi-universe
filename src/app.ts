/**
 * Uygulamanın merkezi: durumu (tema, seçili ve üzerine gelinen başlık) tutar, bileşenleri
 * birbirine bağlar ve her kareyi çizdirir. Bileşenler birbirini tanımaz; hepsi App üzerinden konuşur.
 */
import type { Graph, GraphNode } from "./data/graph.js";
import { decodeText } from "./matrix/glyphs.js";
import { MatrixFx } from "./matrix/matrix-fx.js";
import { BottomSheet } from "./ui/bottom-sheet.js";
import { prefersReducedMotion, requireElement, storage } from "./ui/dom.js";
import { formatCount } from "./ui/format.js";
import { attachMapControls, type Point } from "./ui/map-controls.js";
import { Panel, type PanelAction } from "./ui/panel.js";
import { HashRouter } from "./ui/router.js";
import { SearchBox } from "./ui/search-box.js";
import { bindShortcuts } from "./ui/shortcuts.js";
import { ThemeSwitcher } from "./ui/theme-switcher.js";
import { Tooltip } from "./ui/tooltip.js";
import { Camera } from "./view/camera.js";
import { FrameLoop } from "./view/frame-loop.js";
import { Renderer } from "./view/renderer.js";
import { SpatialGrid } from "./view/spatial-grid.js";
import { isThemeName, THEMES, type Theme, type ThemeName } from "./view/themes.js";

const STORAGE_THEME = "eu-theme";
const STORAGE_STARS = "eu-stars";

const FIT_PADDING_PX = 24;
const ZOOM_STEP = 1.6;
const ZOOM_BUTTON_FLIGHT_MS = 280;
/** Bir başlığa uçarken en az bu ölçeğe yaklaş: isimliler için yazılar okunur olsun. */
const FOCUS_SCALE_TITLED = 0.5;
const FOCUS_SCALE_UNTITLED = 0.9;
const MAX_FOCUS_SCALE = 2.2;
const FLIGHT_MS = 650;

/** Matrix'e girerken yazıların soldan sağa çözülme dalgası. */
const DECODE_WAVE_MS = 900;
const DECODE_WAVE_JITTER_MS = 150;
const BKZ_RAIN_DELAY_MS = 700;
const LOGO_SCRAMBLE_MS = 900;
/** Ara sıra yağan adlar, ekrandaki en önemli bu kadar başlık arasından seçilir. */
const AMBIENT_CANDIDATES = 80;

const PAGE_TITLE = "ekşi universe · 2002 bkz evreni";

export class App {
  private readonly stage = requireElement("#stage");
  private readonly canvas = requireElement<HTMLCanvasElement>("#graph");
  private readonly logo = requireElement(".brand");
  private readonly modeButtons = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-mode]"));
  private readonly themeColorMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  private readonly reducedMotion = prefersReducedMotion();

  private readonly camera = new Camera();
  private readonly grid: SpatialGrid;
  private readonly renderer: Renderer;
  private readonly matrix: MatrixFx;
  private readonly loop: FrameLoop;
  private readonly panel: Panel;
  private readonly sheet: BottomSheet;
  private readonly tooltip = new Tooltip(requireElement("#tip"));
  private readonly router: HashRouter;
  private readonly themes: ThemeSwitcher;

  private theme: Theme;
  private selectedId = -1;
  private hoverId = -1;
  private showStars = storage.get(STORAGE_STARS) !== "0";
  private tookBluePill = false;
  private glitch = { startedAt: 0, endsAt: 0 };
  private sized = false;

  constructor(private readonly graph: Graph) {
    const storedTheme = storage.get(STORAGE_THEME);
    this.theme = THEMES[isThemeName(storedTheme) ? storedTheme : "eksi"];
    this.grid = new SpatialGrid(graph.nodes);
    this.renderer = new Renderer(this.canvas, graph, this.camera, this.grid);
    this.matrix = new MatrixFx(requireElement<HTMLCanvasElement>("#rain"), graph);
    this.loop = new FrameLoop(
      (now, dt) => this.renderFrame(now, dt),
      (ratio) => this.renderer.resize(this.camera.width, this.camera.height, ratio),
    );
    this.panel = new Panel(requireElement("#panel"), graph, (action) => this.onPanelAction(action));
    this.sheet = new BottomSheet(
      requireElement("#panel-shell"),
      requireElement<HTMLButtonElement>("#sheet-handle"),
      requireElement(".layout"),
      (coveredPx, modeChanged) => {
        const { centerX, centerY, scale } = this.camera;
        this.camera.insetBottom = coveredPx;
        // Telefon döndürülüp panel yer değiştirince görünür alanın ortasındaki nokta yerinde kalsın;
        // panel yalnızca açılıp kapanırken harita kıpırdamaz.
        if (modeChanged && this.sized) this.camera.lookAt(centerX, centerY, scale);
        this.loop.request();
      },
    );
    this.router = new HashRouter(graph, (node) => this.select(node?.id ?? -1, { fly: true }));
    this.themes = new ThemeSwitcher(
      {
        current: () => this.theme.name,
        apply: (name) => this.applyTheme(name),
        stopMatrix: () => {
          this.matrix.stop(performance.now());
          this.loop.request();
        },
        glitch: (ms) => this.startGlitch(ms),
      },
      this.reducedMotion,
    );
  }

  start(): void {
    this.showStats();
    this.bindControls();
    new ResizeObserver(() => this.resize()).observe(this.stage);
    this.resize();

    document.body.dataset["theme"] = this.theme.name;
    this.syncThemeColor();
    this.markModeButtons();
    const initial = this.router.current();
    this.select(initial?.id ?? -1, { fly: false });
    if (initial) {
      const scale = initial.title ? FOCUS_SCALE_TITLED : FOCUS_SCALE_UNTITLED;
      this.camera.lookAt(initial.x, initial.y, Math.max(this.camera.scale, scale));
    }
    if (this.theme.name === "matrix") this.applyTheme("matrix");
    void document.fonts?.ready.then(() => this.loop.request());
    this.exposeDebugHandle();
  }

  // ----- çizim --------------------------------------------------------------------

  /** Bir kare çizer; bir şey hâlâ hareket ediyorsa `true` döner. */
  private renderFrame(now: number, dtMs: number): boolean {
    const cameraMoving = this.camera.update(now);
    const matrixOn = this.theme.name === "matrix";
    const matrixRunning = this.matrix.tick(now, dtMs);
    if (matrixRunning && matrixOn && this.matrix.wantsAmbient(now)) this.dropRandomVisibleName();

    this.renderer.draw(
      {
        focusId: this.hoverId >= 0 ? this.hoverId : this.selectedId,
        selectedId: this.selectedId,
        showStars: this.showStars,
        now,
      },
      this.theme,
      matrixOn && this.matrix.active ? this.matrix : null,
    );

    const glitching = this.glitch.endsAt > now;
    if (glitching) {
      const { startedAt, endsAt } = this.glitch;
      this.renderer.glitch(Math.sin((Math.PI * (now - startedAt)) / (endsAt - startedAt)));
    }
    return cameraMoving || matrixRunning || glitching;
  }

  private resize(): void {
    const { width, height } = this.stage.getBoundingClientRect();
    if (width < 2 || height < 2) return;
    this.renderer.resize(width, height, this.loop.pixelRatio);
    this.matrix.resize(width, height);
    if (this.sized) {
      this.camera.setViewport(width, height);
    } else {
      this.camera.width = width;
      this.camera.height = height;
      this.camera.fit(this.graph.core, FIT_PADDING_PX);
      this.sized = true;
    }
    this.loop.request();
  }

  // ----- seçim ----------------------------------------------------------------------

  private select(id: number, { fly }: { fly: boolean }): void {
    this.selectedId = id;
    this.tookBluePill = false;
    const node = id >= 0 ? this.graph.nodes[id]! : null;
    if (node) {
      // Önce paneli aç: uçuş, haritanın panelin üstünde kalan kısmını hedeflesin
      this.sheet.reveal();
      if (fly) this.flyTo(node);
      if (this.theme.name === "matrix" && this.matrix.active) {
        this.matrix.scheduleDecode(node.id, performance.now());
        setTimeout(() => this.matrix.rainBkz(node, this.camera), fly ? FLIGHT_MS : 0);
      }
    }
    const name = node ? (node.title ?? "isimsiz başlık") : null;
    document.title = name ? `${name} · ekşi universe` : PAGE_TITLE;
    this.canvas.setAttribute(
      "aria-label",
      name ? `bkz evreni haritası, seçili başlık: ${name}` : "bkz evreni haritası",
    );
    this.renderPanel();
    this.loop.request();
  }

  private flyTo(node: GraphNode): void {
    const minScale = node.title ? FOCUS_SCALE_TITLED : FOCUS_SCALE_UNTITLED;
    const scale = Math.min(MAX_FOCUS_SCALE, Math.max(this.camera.scale, minScale));
    this.camera.flyTo(node.x, node.y, scale, performance.now(), FLIGHT_MS);
  }

  private deselect(): void {
    if (this.selectedId >= 0) this.router.navigate(null);
  }

  private goToRandomTitle(): void {
    const pool = this.graph.titled.filter((n) => n.degree > 0 && n.id !== this.selectedId);
    this.router.navigate(pool[Math.floor(Math.random() * pool.length)]!);
  }

  private setHover(id: number, point?: Point): void {
    if (id !== this.hoverId) {
      this.hoverId = id;
      const node = id >= 0 ? this.graph.nodes[id]! : null;
      if (node?.title && this.theme.name === "matrix" && this.matrix.active) {
        this.matrix.scheduleDecode(id, performance.now());
      }
      this.loop.request();
    }
    this.canvas.toggleAttribute("data-hovering", id >= 0);
    if (id >= 0 && point) {
      this.tooltip.show(this.graph.nodes[id]!, point.x, point.y, this.camera.width, this.camera.height);
    } else {
      this.tooltip.hide();
    }
  }

  // ----- temalar ----------------------------------------------------------------------

  private applyTheme(name: ThemeName): void {
    this.theme = THEMES[name];
    document.body.dataset["theme"] = name;
    this.syncThemeColor();
    storage.set(STORAGE_THEME, name);
    this.markModeButtons();
    if (name === "matrix") this.enterMatrix();
    this.renderPanel();
    this.loop.request();
  }

  /** Mobil tarayıcı çubuğunun rengi temanın zeminiyle aynı olsun. */
  private syncThemeColor(): void {
    const background = getComputedStyle(document.body).getPropertyValue("--bg").trim();
    if (background) this.themeColorMeta?.setAttribute("content", background);
  }

  private enterMatrix(): void {
    const now = performance.now();
    this.matrix.start(now);
    // Çözülme dalgası: ekrandaki başlıklar soldan sağa okunur hale gelir
    for (const id of this.renderer.visibleLabelIds) {
      const x = this.camera.toScreenX(this.graph.nodes[id]!.x);
      const delay = (x / this.camera.width) * DECODE_WAVE_MS + Math.random() * DECODE_WAVE_JITTER_MS;
      this.matrix.scheduleDecode(id, now + delay);
    }
    const selected = this.selectedId >= 0 ? this.graph.nodes[this.selectedId]! : null;
    if (selected) setTimeout(() => this.matrix.rainBkz(selected, this.camera), BKZ_RAIN_DELAY_MS);
    this.scrambleLogo();
  }

  private startGlitch(durationMs: number): void {
    if (this.reducedMotion) return;
    const now = performance.now();
    this.glitch = { startedAt: now, endsAt: now + durationMs };
    this.loop.request();
  }

  private scrambleLogo(): void {
    if (this.reducedMotion) return;
    const text = "ekşi universe";
    const startedAt = performance.now();
    const step = (now: number) => {
      const progress = (now - startedAt) / LOGO_SCRAMBLE_MS;
      if (progress < 1) {
        this.logo.textContent = decodeText(text, progress, now);
        requestAnimationFrame(step);
      } else {
        this.logo.innerHTML = "ekşi <span>universe</span>";
      }
    };
    requestAnimationFrame(step);
  }

  private dropRandomVisibleName(): void {
    const ids = this.renderer.visibleLabelIds;
    if (!ids.length) return;
    const pick = ids[Math.floor(Math.random() * Math.min(ids.length, AMBIENT_CANDIDATES))]!;
    this.matrix.dropName(this.graph.nodes[pick]!);
  }

  // ----- arayüz -----------------------------------------------------------------------

  private renderPanel(): void {
    this.panel.render({
      selectedId: this.selectedId,
      theme: this.theme.name,
      tookBluePill: this.tookBluePill,
    });
  }

  private onPanelAction(action: PanelAction): void {
    switch (action) {
      case "random":
        this.goToRandomTitle();
        break;
      case "red-pill":
        this.themes.switchTo("matrix");
        break;
      case "blue-pill":
        this.tookBluePill = true;
        this.renderPanel();
        break;
      case "matrix-off":
        this.themes.switchTo("eksi");
        break;
    }
  }

  private markModeButtons(): void {
    for (const button of this.modeButtons) {
      button.setAttribute("aria-pressed", String(button.dataset["mode"] === this.theme.name));
    }
  }

  private toggleMatrix(): void {
    this.themes.switchTo(this.theme.name === "matrix" ? "eksi" : "matrix");
  }

  private showStats(): void {
    const { stats } = this.graph.meta;
    requireElement("#stats").textContent =
      `${formatCount(stats.circles)} başlık · ${formatCount(stats.titled_nodes)} isimli · ` +
      `${formatCount(stats.edges)} bkz`;
  }

  private zoomFromCenter(factor: number): void {
    const { camera } = this;
    camera.flyTo(
      camera.centerX,
      camera.centerY,
      camera.scale * factor,
      performance.now(),
      ZOOM_BUTTON_FLIGHT_MS,
    );
    this.loop.request();
  }

  private fitAll(): void {
    const { core } = this.graph;
    const scale = this.camera.fitScale(core, FIT_PADDING_PX);
    this.camera.flyTo((core.x0 + core.x1) / 2, (core.y0 + core.y1) / 2, scale, performance.now(), FLIGHT_MS);
    this.loop.request();
  }

  private bindControls(): void {
    attachMapControls(this.canvas, {
      pan: (dx, dy) => {
        this.camera.panBy(dx, dy);
        this.setHover(-1);
        this.loop.request();
      },
      zoomAt: ({ x, y }, factor) => {
        this.camera.zoomAt(x, y, factor);
        this.setHover(-1);
        this.loop.request();
      },
      hover: (point) => {
        const id = this.renderer.pick(point.x, point.y, this.showStars);
        this.setHover(id, point);
        if (id < 0 && this.matrix.active && this.matrix.hitDrop(point.x, point.y, this.camera)) {
          this.canvas.toggleAttribute("data-hovering", true);
        }
      },
      leave: () => this.setHover(-1),
      click: ({ x, y }) => {
        const id = this.renderer.pick(x, y, this.showStars);
        const node =
          id >= 0
            ? this.graph.nodes[id]!
            : this.matrix.active
              ? this.matrix.hitDrop(x, y, this.camera)
              : null;
        if (node) {
          this.router.navigate(node);
        } else {
          // Boşluğa dokunmak: seçimi bırak, mobilde haritayı açığa çıkar
          this.deselect();
          this.sheet.collapse();
        }
      },
    });

    requireElement("#zoom-in").addEventListener("click", () => this.zoomFromCenter(ZOOM_STEP));
    requireElement("#zoom-out").addEventListener("click", () => this.zoomFromCenter(1 / ZOOM_STEP));
    requireElement("#zoom-fit").addEventListener("click", () => this.fitAll());

    const starsToggle = requireElement<HTMLInputElement>("#stars");
    starsToggle.checked = this.showStars;
    starsToggle.addEventListener("change", () => {
      this.showStars = starsToggle.checked;
      storage.set(STORAGE_STARS, this.showStars ? "1" : "0");
      this.loop.request();
    });

    for (const button of this.modeButtons) {
      button.addEventListener("click", () => {
        const mode = button.dataset["mode"];
        if (!isThemeName(mode)) return;
        // Matrix açıkken düğmesine tekrar basmak gözlüğü çıkarır
        this.themes.switchTo(mode === "matrix" && this.theme.name === "matrix" ? "eksi" : mode);
      });
    }

    const search = new SearchBox(
      requireElement<HTMLFormElement>("#search"),
      requireElement<HTMLInputElement>("#q"),
      requireElement<HTMLUListElement>("#suggest"),
      this.graph,
      {
        onPick: (node) => this.router.navigate(node),
        onWearGlasses: () => this.themes.switchTo("matrix"),
        canSuggestGlasses: () => this.theme.name !== "matrix",
      },
    );

    bindShortcuts({
      focusSearch: () => search.focus(),
      toggleMatrix: () => this.toggleMatrix(),
      random: () => this.goToRandomTitle(),
      deselect: () => this.deselect(),
      zoomIn: () => this.zoomFromCenter(ZOOM_STEP),
      zoomOut: () => this.zoomFromCenter(1 / ZOOM_STEP),
      fit: () => this.fitAll(),
    });
  }

  /** Tarayıcı konsolundan ve otomatik testlerden erişim için: `window.eksiUniverse`. */
  private exposeDebugHandle(): void {
    window.eksiUniverse = {
      graph: this.graph,
      camera: this.camera,
      renderer: this.renderer,
      matrix: this.matrix,
      setTheme: (name) => this.themes.switchTo(name),
      select: (id) => this.router.navigate(this.graph.nodes[id] ?? null),
    };
  }
}

declare global {
  interface Window {
    eksiUniverse?: {
      graph: Graph;
      camera: Camera;
      renderer: Renderer;
      matrix: MatrixFx;
      setTheme(name: ThemeName): void;
      select(id: number): void;
    };
  }
}
