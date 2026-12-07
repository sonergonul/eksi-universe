/** Fare bir düğümün üstündeyken imlecin yanında beliren küçük bilgi kutusu. */
import type { GraphNode } from "../data/graph.js";
import { formatRange } from "./format.js";

const CURSOR_OFFSET_X = 14;
const CURSOR_OFFSET_Y = 18;
const EDGE_MARGIN = 6;

export class Tooltip {
  constructor(private readonly element: HTMLElement) {}

  /** (x, y) imlecin taşıyıcıya göre konumu; kutu taşıyıcının dışına taşmaz. */
  show(node: GraphNode, x: number, y: number, containerWidth: number, containerHeight: number): void {
    const title = document.createElement("b");
    title.textContent = node.title ?? "isimsiz başlık";
    const lines = [title];
    if (node.bkzReceived2002) {
      lines.push(textLine(`2002'de ${formatRange(node.bkzReceived2002)} kez bkz almış`));
    }
    lines.push(textLine(`haritada ${node.outgoing.length} veriyor · ${node.incoming.length} alıyor`));
    this.element.replaceChildren(...lines);
    this.element.hidden = false;

    const { offsetWidth: width, offsetHeight: height } = this.element;
    const left = Math.min(x + CURSOR_OFFSET_X, containerWidth - width - EDGE_MARGIN);
    const below = y + CURSOR_OFFSET_Y;
    const top = below + height > containerHeight ? y - height - EDGE_MARGIN - 4 : below;
    this.element.style.left = `${left}px`;
    this.element.style.top = `${top}px`;
  }

  hide(): void {
    this.element.hidden = true;
  }
}

function textLine(text: string): HTMLSpanElement {
  const span = document.createElement("span");
  span.textContent = text;
  return span;
}
