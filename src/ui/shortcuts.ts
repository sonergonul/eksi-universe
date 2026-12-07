/** Klavye kısayolları. Bir yazı alanındayken ya da Ctrl/⌘/Alt basılıyken devreye girmez. */

export interface ShortcutHandlers {
  focusSearch(): void;
  toggleMatrix(): void;
  random(): void;
  deselect(): void;
  zoomIn(): void;
  zoomOut(): void;
  fit(): void;
}

export function bindShortcuts(handlers: ShortcutHandlers): void {
  const keymap: Readonly<Record<string, () => void>> = {
    "/": handlers.focusSearch,
    m: handlers.toggleMatrix,
    r: handlers.random,
    Escape: handlers.deselect,
    "+": handlers.zoomIn,
    "=": handlers.zoomIn,
    "-": handlers.zoomOut,
    "0": handlers.fit,
  };

  document.addEventListener("keydown", (event) => {
    const target = event.target as HTMLElement;
    if (target.closest("input, textarea, select") || event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const action = keymap[key];
    if (!action) return;
    event.preventDefault();
    action();
  });
}
