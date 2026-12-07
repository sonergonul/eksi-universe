/**
 * Adres çubuğundaki `#/...` kısmı ile seçili başlığı eşler:
 *
 * - `#/`           → seçim yok (evrenin tamamı)
 * - `#/b/quake`    → isimli başlık (boşluklar `-`)
 * - `#/n/1234`     → isimsiz düğüm
 *
 * Böylece her başlığın paylaşılabilir bir linki olur ve tarayıcının geri tuşu çalışır.
 */
import type { Graph, GraphNode } from "../data/graph.js";

export class HashRouter {
  constructor(
    private readonly graph: Graph,
    private readonly onNavigate: (node: GraphNode | null) => void,
  ) {
    window.addEventListener("hashchange", () => this.onNavigate(this.current()));
  }

  /** Adres çubuğundaki düğüm (yoksa ya da tanınmıyorsa `null`). */
  current(): GraphNode | null {
    const path = location.hash.replace(/^#\/?/, "");
    if (!path) return null;
    return this.graph.bySlug.get(path) ?? this.lookupDecoded(path);
  }

  /** Bir düğüme gider. Zaten oradaysak (ör. aynı başlığa tekrar tıklandı) yine bildirir. */
  navigate(node: GraphNode | null): void {
    const target = node ? `#/${node.slug}` : "#/";
    if (location.hash === target || (!node && !location.hash)) this.onNavigate(node);
    else location.hash = target;
  }

  /** Elle yazılmış, kodlanmamış adresler: `#/b/commodore 64` gibi. */
  private lookupDecoded(path: string): GraphNode | null {
    if (!path.startsWith("b/")) return null;
    try {
      const title = decodeURIComponent(path.slice(2)).replaceAll(" ", "-");
      return this.graph.bySlug.get(`b/${encodeURIComponent(title)}`) ?? null;
    } catch {
      return null; // bozuk yüzde kodlaması
    }
  }
}
