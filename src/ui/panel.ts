/**
 * Sağdaki panel: ekşi'nin başlık sayfası düzeninde. Matrix temasında aynı HTML, CSS ile
 * terminale dönüşür; her satırın `--i` değeri yazılma animasyonunun sırasını belirler.
 */
import type { Graph, GraphNode } from "../data/graph.js";
import { topTitles } from "../data/search.js";
import type { ThemeName } from "../view/themes.js";
import { escapeHtml } from "./dom.js";
import { formatCount, formatRange } from "./format.js";

/** 2002 haritasında gerçekten var olan başlıklar: açınca kırmızı hap / mavi hap seçimi çıkar. */
export const MATRIX_TITLES: ReadonlySet<string> = new Set([
  "matrix",
  "matrix gozlugu",
  "matrix the sub jungle",
]);

const TOP_LIST_LENGTH = 10;
const CREDIT_URL = "https://bsky.app/profile/ssg.dev";
const SOURCE_URL = "https://github.com/sonergonul/eksi-universe";
const COPIED_LABEL = "kopyalandı";
const COPY_FAILED_LABEL = "kopyalanamadı";

export type PanelAction = "random" | "red-pill" | "blue-pill" | "matrix-off";

export interface PanelState {
  selectedId: number;
  theme: ThemeName;
  tookBluePill: boolean;
}

export class Panel {
  constructor(
    private readonly element: HTMLElement,
    private readonly graph: Graph,
    onAction: (action: PanelAction) => void,
  ) {
    element.addEventListener("click", (event) => {
      const button = (event.target as HTMLElement).closest<HTMLElement>("[data-action]");
      const action = button?.dataset["action"];
      if (!button || !action) return;
      if (action === "copy-link") copyCurrentLink(button);
      else onAction(action as PanelAction);
    });
  }

  render(state: PanelState): void {
    if (state.selectedId < 0) {
      this.element.innerHTML = overviewHtml(this.graph);
      return;
    }
    this.element.innerHTML = topicHtml(this.graph, this.graph.nodes[state.selectedId]!, state);
    this.element.scrollTop = 0;
  }
}

/** Satırlara sıra numarası veren yardımcı (terminal yazılma animasyonu için). */
function lineWriter() {
  let index = 0;
  return (html: string, tag = "div", className = "") =>
    `<${tag} class="ln ${className}" style="--i:${index++}">${html}</${tag}>`;
}

function overviewHtml(graph: Graph): string {
  const line = lineWriter();
  const stats = graph.meta.stats;
  const topList = (metric: (node: GraphNode) => number, label: (node: GraphNode) => string) =>
    `<ol class="topic-list">${topTitles(graph, metric, TOP_LIST_LENGTH)
      .map((node) => line(`${nodeLink(node, "")} <small>${label(node)}</small>`, "li"))
      .join("")}</ol>`;
  const outgoing = (node: GraphNode) => node.outgoing.length;
  const received = (node: GraphNode) => node.bkzReceived2002?.min ?? 0;

  return [
    `<div class="term" aria-hidden="true">ekşi@universe:~$ ./evren --tarih 2002-09-15</div>`,
    line("ekşi universe", "h1"),
    line(
      `15 eylül 2002 gecesi ekşi sözlük'teki başlıkların birbirine verdiği <span class="nowrap">(bkz: ...)</span>'ların haritası. her nokta bir başlık, her çizgi bir bkz.`,
      "p",
      "lede",
    ),
    line(
      `<span><b>${formatCount(stats.circles)}</b> başlık</span>` +
        `<span><b>${formatCount(stats.titled_nodes)}</b> isimli</span>` +
        `<span><b>${formatCount(stats.edges)}</b> bkz</span>`,
      "div",
      "figures",
    ),
    line("en çok bkz veren", "h2"),
    line("haritada çizilen bkz'lere göre", "p", "caption"),
    topList(outgoing, (node) => String(outgoing(node))),
    line("en çok bkz alan", "h2"),
    line("2002 veritabanına göre, dairelerin boyutundan", "p", "caption"),
    topList(received, (node) => formatRange(node.bkzReceived2002)),
    line(`<button type="button" data-action="random">rastgele başlık</button>`, "div", "actions"),
    line(
      "sürükle, tekerlekle yakınlaştır · <kbd>/</kbd> ara · <kbd>r</kbd> rastgele · <kbd>m</kbd> matrix gözlüğü",
      "p",
      "hint hint-mouse",
    ),
    line("parmağınla kaydır, iki parmakla yakınlaştır, bir başlığa dokun.", "p", "hint hint-touch"),
    line(
      `veri ve 2002 çizimi: <a href="${CREDIT_URL}" rel="noopener">sedat kapanoğlu (ssg)</a> · ` +
        `<a href="${SOURCE_URL}" rel="noopener">kaynak kodu</a> · resmi bir ekşi sözlük ürünü değildir`,
      "p",
      "credits",
    ),
  ].join("");
}

function topicHtml(graph: Graph, node: GraphNode, state: PanelState): string {
  const line = lineWriter();
  const name = node.title ?? "isimsiz başlık";
  const parts = [
    `<div class="term" aria-hidden="true">ekşi@universe:~$ cat "${escapeHtml(name)}"</div>`,
    line(`<a href="#/">← evren</a>`, "nav", "back"),
    line(escapeHtml(name), "h1"),
  ];
  if (node.bkzReceived2002) {
    parts.push(line(`2002'de <b>${formatRange(node.bkzReceived2002)}</b> kez bkz almış`, "p", "received"));
  }
  parts.push(
    line(
      `haritada ${node.outgoing.length} bkz veriyor · ${node.incoming.length} bkz alıyor` +
        (node.title ? "" : ` · #${node.id}`),
      "p",
      "meta",
    ),
  );
  if (!node.title) {
    parts.push(
      line(
        "bu başlığın adı 2002 haritasına yazılmamış; yalnızca yeri ve bağlantıları biliniyor.",
        "p",
        "muted",
      ),
    );
  }
  if (node.title && MATRIX_TITLES.has(node.title)) parts.push(pillsHtml(line, state));

  parts.push(line("bu başlıktaki bkz'ler", "h2"));
  parts.push(
    node.outgoing.length
      ? `<ul class="bkz">${node.outgoing.map((id) => line(`(bkz: ${nodeLink(graph.nodes[id]!)})`, "li")).join("")}</ul>`
      : line("bu başlık kimseye bkz vermiyor.", "p", "muted"),
  );
  parts.push(line("bu başlığa bkz verenler", "h2"));
  parts.push(incomingHtml(graph, node, line));

  const actions = [`<button type="button" data-action="copy-link">linki kopyala</button>`];
  if (node.title) {
    const searchUrl = `https://eksisozluk.com/?q=${encodeURIComponent(node.title)}`;
    actions.unshift(
      `<a class="btn" href="${searchUrl}" target="_blank" rel="noopener noreferrer">ekşi sözlük'te ara ↗</a>`,
    );
  }
  parts.push(line(actions.join(""), "div", "actions"));
  return parts.join("");
}

/**
 * Haritada çizili gelen bkz'ler. Haritadaki çizgiler 2002'deki bkz'lerin yalnızca bir kısmı
 * olduğundan, eksik kalanlar kısa bir notla belirtilir.
 */
function incomingHtml(graph: Graph, node: GraphNode, line: ReturnType<typeof lineWriter>): string {
  const drawn = node.incoming.length;
  const received = node.bkzReceived2002;
  const notAllDrawn = received !== null && received.min > drawn;
  if (!drawn) {
    return notAllDrawn
      ? line(`2002'deki ${formatRange(received)} bkz'nin hiçbiri haritada çizili değil.`, "p", "muted")
      : line("haritada bu başlığa gelen bkz çizgisi yok.", "p", "muted");
  }
  const list = `<ul class="topic-list">${node.incoming
    .map((id) => line(nodeLink(graph.nodes[id]!, ""), "li"))
    .join("")}</ul>`;
  const note = notAllDrawn
    ? line(
        `2002'deki ${formatRange(received)} bkz'nin yalnızca ${drawn} tanesi haritada çizili.`,
        "p",
        "caption",
      )
    : "";
  return list + note;
}

function pillsHtml(line: ReturnType<typeof lineWriter>, state: PanelState): string {
  if (state.theme === "matrix") {
    return line(
      `zaten içindesin. <button type="button" data-action="matrix-off">gözlüğü çıkar</button>`,
      "div",
      "pills",
    );
  }
  if (state.tookBluePill) {
    return line("hiçbir şey olmamış gibi devam ediyorsun. sözlük hep böyleydi.", "p", "pills muted");
  }
  return line(
    `<p>bu başlığa bakan herkes aynı soruyu sorar: hangi hap?</p>
     <button type="button" class="pill red" data-action="red-pill">kırmızı hap</button>
     <button type="button" class="pill blue" data-action="blue-pill">mavi hap</button>`,
    "div",
    "pills",
  );
}

function nodeLink(node: GraphNode, className = "b"): string {
  return node.title
    ? `<a class="${className}" href="#/${node.slug}">${escapeHtml(node.title)}</a>`
    : `<a class="${className} untitled" href="#/${node.slug}">isimsiz #${node.id}</a>`;
}

function copyCurrentLink(button: HTMLElement): void {
  navigator.clipboard?.writeText(location.href).then(
    () => (button.textContent = COPIED_LABEL),
    () => (button.textContent = COPY_FAILED_LABEL),
  );
}
