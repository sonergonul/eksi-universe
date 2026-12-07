/** Matrix efektinde kullanılan harfler ve "çözülme" (karışık harflerin yerine oturması) animasyonu. */

/** Filmdeki koda benzeyen yarım genişlikli katakana. */
export const KATAKANA = "ｦｱｳｴｵｶｷｹｺｻｼｽｾｿﾀﾂﾃﾅﾆﾇﾈﾊﾋﾎﾏﾐﾑﾒﾓﾔﾕﾗﾘﾜ";
export const GLYPHS = `${KATAKANA}0123456789çğıöşü:.=*+<>¦`;

/** Karışık harflerin değişme hızı. */
const SCRAMBLE_TICK_MS = 55;

export function randomGlyph(): string {
  return GLYPHS[Math.floor(Math.random() * GLYPHS.length)]!;
}

/** Tamsayı karıştırma (her çağrıda aynı girdiye aynı sonuç): titreşimleri tekrarlanabilir kılar. */
export function hashInt(n: number): number {
  let h = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return (h ^ (h >>> 16)) >>> 0;
}

export function glyphFromSeed(seed: number): string {
  return GLYPHS[hashInt(seed) % GLYPHS.length]!;
}

/**
 * Metni kısmen karışık gösterir: `progress` 0'da tamamen karışık, 1'de tamamen okunur.
 * Harfler soldan sağa yerine oturur; boşluklar korunur.
 */
export function decodeText(text: string, progress: number, now: number, seed = 0): string {
  if (progress >= 1) return text;
  const tick = Math.floor(now / SCRAMBLE_TICK_MS);
  let result = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    const resolved = ch === " " || progress > (i + 1) / (text.length + 1);
    result += resolved ? ch : glyphFromSeed(seed * 131 + i * 17 + tick);
  }
  return result;
}
