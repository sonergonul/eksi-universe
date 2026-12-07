/**
 * Başlık arama kutusu: yazdıkça öneri listesi, ok tuşlarıyla gezinme, Enter ile seçim.
 * "matrix" yazınca listenin başına gözlüğü takma önerisi eklenir.
 */
import type { Graph, GraphNode } from "../data/graph.js";
import { normalizeTitle, searchTitles } from "../data/search.js";

const SUGGESTION_LIMIT = 8;
const MATRIX_HINT_MIN_CHARS = 3;
/** Listeye tıklamak blur'dan sonra gelirse kaybolmasın diye kısa bir bekleme. */
const CLOSE_DELAY_MS = 120;

type Suggestion = { kind: "node"; node: GraphNode } | { kind: "glasses" };

export interface SearchBoxOptions {
  onPick(node: GraphNode): void;
  onWearGlasses(): void;
  /** Gözlük önerisi gösterilsin mi (zaten takılıysa hayır). */
  canSuggestGlasses(): boolean;
}

export class SearchBox {
  private suggestions: Suggestion[] = [];
  private activeIndex = -1;

  constructor(
    form: HTMLFormElement,
    private readonly input: HTMLInputElement,
    private readonly list: HTMLUListElement,
    private readonly graph: Graph,
    private readonly options: SearchBoxOptions,
  ) {
    input.addEventListener("input", () => this.update());
    input.addEventListener("focus", () => input.value.trim() && this.update());
    input.addEventListener("blur", () => setTimeout(() => this.close(), CLOSE_DELAY_MS));
    input.addEventListener("keydown", (event) => this.onKeyDown(event));
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      this.choose(Math.max(0, this.activeIndex));
    });
  }

  focus(): void {
    this.input.focus();
    this.input.select();
  }

  private update(): void {
    const query = normalizeTitle(this.input.value);
    this.suggestions = searchTitles(this.graph.titled, query, SUGGESTION_LIMIT).map((node) => ({
      kind: "node" as const,
      node,
    }));
    const mentionsMatrix = "matrix".startsWith(query) || query.startsWith("matrix");
    if (query.length >= MATRIX_HINT_MIN_CHARS && mentionsMatrix && this.options.canSuggestGlasses()) {
      this.suggestions.unshift({ kind: "glasses" });
    }
    this.activeIndex = this.suggestions.length ? 0 : -1;
    this.render();
  }

  private render(): void {
    const items = this.suggestions.map((suggestion, index) => this.renderItem(suggestion, index));
    if (!items.length && this.input.value.trim()) {
      const empty = document.createElement("li");
      empty.className = "empty";
      empty.textContent = "bu başlık 2002 haritasında yok";
      items.push(empty);
    }
    this.list.replaceChildren(...items);
    this.list.hidden = !this.input.value.trim();
    this.input.setAttribute("aria-expanded", String(!this.list.hidden));
    if (this.activeIndex >= 0) this.input.setAttribute("aria-activedescendant", `sg-${this.activeIndex}`);
    else this.input.removeAttribute("aria-activedescendant");
  }

  private renderItem(suggestion: Suggestion, index: number): HTMLLIElement {
    const item = document.createElement("li");
    item.id = `sg-${index}`;
    item.setAttribute("role", "option");
    item.setAttribute("aria-selected", String(index === this.activeIndex));
    if (suggestion.kind === "glasses") {
      item.className = "special";
      item.textContent = "(bkz: matrix gözlüğü) gözlüğü tak";
    } else {
      item.textContent = suggestion.node.title;
      const degree = document.createElement("small");
      degree.textContent = String(suggestion.node.degree);
      item.append(degree);
    }
    // mousedown: input'un blur'undan önce çalışsın
    item.addEventListener("mousedown", (event) => {
      event.preventDefault();
      this.choose(index);
    });
    return item;
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const count = this.suggestions.length;
      if (!count) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      this.activeIndex = (this.activeIndex + step + count) % count;
      this.render();
    } else if (event.key === "Escape") {
      this.close();
      this.input.blur();
    }
  }

  private choose(index: number): void {
    const suggestion = this.suggestions[index];
    if (!suggestion) return;
    this.close();
    this.input.blur();
    if (suggestion.kind === "glasses") {
      this.input.value = "";
      this.options.onWearGlasses();
    } else {
      this.input.value = suggestion.node.title ?? "";
      this.options.onPick(suggestion.node);
    }
  }

  private close(): void {
    this.list.hidden = true;
    this.input.setAttribute("aria-expanded", "false");
    this.input.removeAttribute("aria-activedescendant");
    this.activeIndex = -1;
  }
}
