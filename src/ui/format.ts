/** Sayıları arayüzde göstermek için biçimlendirme. */
import type { CountRange } from "../data/graph.js";

/** Türkçe binlik ayırıcıyla: 9.741 */
export function formatCount(value: number): string {
  return value.toLocaleString("tr-TR");
}

/** Kesin bilinmeyen sayı: "84–85"; uçlar eşitse tek sayı, aralık yoksa "–". */
export function formatRange(range: CountRange | null): string {
  if (!range) return "–";
  return range.min === range.max
    ? formatCount(range.min)
    : `${formatCount(range.min)}–${formatCount(range.max)}`;
}
