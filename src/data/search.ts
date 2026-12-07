/** Başlık arama ve sıralama. 2002 haritasındaki başlıklar ASCII yazılmıştır ("ekşi" → "eksi"). */
import type { Graph, GraphNode } from "./graph.js";

const TURKISH_TO_ASCII: Readonly<Record<string, string>> = {
  ı: "i",
  ş: "s",
  ğ: "g",
  ü: "u",
  ö: "o",
  ç: "c",
  â: "a",
  î: "i",
  û: "u",
};

/** Küçük harfe çevirir, Türkçe karakterleri sadeleştirir, boşlukları tekler. */
export function normalizeTitle(text: string): string {
  return text
    .toLocaleLowerCase("tr")
    .replace(/[ışğüöçâîû]/g, (ch) => TURKISH_TO_ASCII[ch] ?? ch)
    .replace(/\s+/g, " ")
    .trim();
}

/** Eşleşmenin kalitesi: küçük değer önce gelir. */
const MatchRank = { Prefix: 0, WordStart: 1, Inside: 2 } as const;
type MatchRank = (typeof MatchRank)[keyof typeof MatchRank];

/**
 * Başlıkları arar. Sıralama: önce baştan eşleşenler, sonra bir kelimenin başından
 * eşleşenler, sonra içinde geçenler; her grupta çok bkz'si olan ve kısa olan önce.
 */
export function searchTitles(titled: readonly GraphNode[], query: string, limit = 8): GraphNode[] {
  const needle = normalizeTitle(query);
  if (!needle) return [];

  const hits: { node: GraphNode; rank: MatchRank }[] = [];
  for (const node of titled) {
    const at = node.searchKey.indexOf(needle);
    if (at < 0) continue;
    const rank =
      at === 0 ? MatchRank.Prefix : node.searchKey[at - 1] === " " ? MatchRank.WordStart : MatchRank.Inside;
    hits.push({ node, rank });
  }
  hits.sort(
    (a, b) =>
      a.rank - b.rank || b.node.degree - a.node.degree || a.node.searchKey.length - b.node.searchKey.length,
  );
  return hits.slice(0, limit).map((hit) => hit.node);
}

/** Bir ölçüte göre en yüksek `count` başlık; eşitlikte toplam bkz sayısı. */
export function topTitles(graph: Graph, metric: (node: GraphNode) => number, count: number): GraphNode[] {
  return [...graph.titled].sort((a, b) => metric(b) - metric(a) || b.degree - a.degree).slice(0, count);
}
