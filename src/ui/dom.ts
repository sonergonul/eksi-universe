/** Küçük DOM ve tarayıcı yardımcıları. */

/** Seçiciye uyan öğeyi döndürür; yoksa hata fırlatır (sayfa yapısı bozulmuşsa erken fark edilsin). */
export function requireElement<T extends HTMLElement = HTMLElement>(
  selector: string,
  root: ParentNode = document,
): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`öğe bulunamadı: ${selector}`);
  return element;
}

const HTML_ESCAPES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch] ?? ch);
}

/** localStorage; gizli pencere gibi erişimin yasak olduğu durumlarda sessizce hiçbir şey yapmaz. */
export const storage = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      // kalıcı olmayan tercih: yok sayılabilir
    }
  },
};

export function prefersReducedMotion(): boolean {
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}
