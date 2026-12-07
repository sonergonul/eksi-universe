/**
 * Görünüm temaları. "eksi" renkleri eksisozluk.com'un hesaplanmış stillerinden ölçüldü
 * (aralık 2026); "2002" orijinal yazıcı çıktısının renkleridir.
 */

export const THEME_NAMES = ["eksi", "2002", "matrix"] as const;
export type ThemeName = (typeof THEME_NAMES)[number];

export function isThemeName(value: unknown): value is ThemeName {
  return THEME_NAMES.includes(value as ThemeName);
}

export interface Theme {
  readonly name: ThemeName;
  /** Tuval zemini; `null` ise saydam (matrix'te arkada kod yağmuru var). */
  readonly background: string | null;
  readonly edge: string;
  readonly edgeDimmed: string;
  readonly edgeOutgoing: string;
  readonly edgeIncoming: string;
  readonly edgeWidth: number;
  readonly titledNode: string;
  readonly linkedNode: string;
  readonly starNode: string;
  readonly nodeStroke: string | null;
  readonly ring: string;
  readonly label: string;
  readonly labelHalo: string | null;
  readonly labelShadow: string | null;
  readonly labelFont: (px: number, strong: boolean) => string;
  readonly labelSize: number;
  /** Seçili başlıkla ilgisi olmayan öğelerin saydamlığı. */
  readonly dimAlpha: number;
}

const SANS = '"Source Sans 3", "Source Sans Pro", system-ui, sans-serif';
export const MONO = 'ui-monospace, "Cascadia Mono", Consolas, "DejaVu Sans Mono", "Courier New", monospace';

export const THEMES: Readonly<Record<ThemeName, Theme>> = {
  eksi: {
    name: "eksi",
    background: "#fbfbf9",
    edge: "rgba(83, 162, 69, 0.26)",
    edgeDimmed: "rgba(83, 162, 69, 0.07)",
    edgeOutgoing: "#53a245",
    edgeIncoming: "#888888",
    edgeWidth: 1,
    titledNode: "#81c14b",
    linkedNode: "#a8cf8a",
    starNode: "#c9cec4",
    nodeStroke: "#ffffff",
    ring: "#53a245",
    label: "#333333",
    labelHalo: "rgba(251, 251, 249, 0.92)",
    labelShadow: null,
    labelFont: (px, strong) => `${strong ? 700 : 600} ${px}px ${SANS}`,
    labelSize: 13,
    dimAlpha: 0.22,
  },
  "2002": {
    name: "2002",
    background: "#000000",
    edge: "rgba(0, 128, 0, 0.85)",
    edgeDimmed: "rgba(0, 128, 0, 0.22)",
    edgeOutgoing: "#00e000",
    edgeIncoming: "#d8d800",
    edgeWidth: 1,
    titledNode: "#ffffff",
    linkedNode: "#ffffff",
    starNode: "#ffffff",
    nodeStroke: "#000000",
    ring: "#ffff00",
    label: "#ffff00",
    labelHalo: null,
    labelShadow: "#000000",
    labelFont: (px) => `bold ${px}px Arial, Helvetica, sans-serif`,
    labelSize: 12,
    dimAlpha: 0.3,
  },
  matrix: {
    name: "matrix",
    background: null,
    edge: "rgba(0, 255, 65, 0.13)",
    edgeDimmed: "rgba(0, 255, 65, 0.04)",
    edgeOutgoing: "rgba(200, 255, 210, 0.85)",
    edgeIncoming: "rgba(0, 210, 70, 0.75)",
    edgeWidth: 1,
    titledNode: "#00ff41",
    linkedNode: "#00b830",
    starNode: "#008f22",
    nodeStroke: null,
    ring: "#c8ffd2",
    label: "#00ff41",
    labelHalo: "rgba(0, 0, 0, 0.85)",
    labelShadow: null,
    labelFont: (px, strong) => `${strong ? 700 : 400} ${px}px ${MONO}`,
    labelSize: 12,
    dimAlpha: 0.25,
  },
};
