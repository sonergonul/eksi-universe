/**
 * Veri modeli: `universe.json` dosyasını gezilebilir bir grafa dönüştürür.
 *
 * Koordinatlar PostScript cihaz birimindedir (1/600 inç, y aşağı doğru artar).
 * Her bağlantı `[kaynak, hedef]` biçimindedir: kaynak başlıkta `(bkz: hedef)` geçer.
 */
import { normalizeTitle } from "./search.js";

// ----- universe.json biçimi ---------------------------------------------------

export interface UniverseNode {
  id: number;
  x: number;
  y: number;
  /** Dairenin yarıçapı (cihaz birimi). Sayfa dışı uçlarda 0. */
  r: number;
  title?: string;
  /** Başlık yazısının 2002 çizimindeki sol taban noktası ve genişliği. */
  lx?: number;
  ly?: number;
  lw?: number;
  /** Sayfa dışında kalan, yalnızca bir çizginin ucu olarak bilinen düğüm. */
  ghost?: boolean;
}

export interface UniverseStats {
  nodes: number;
  circles: number;
  ghost_nodes: number;
  titled_nodes: number;
  untitled_linked_nodes: number;
  isolated_nodes: number;
  offpage_nodes: number;
  edges: number;
  source_nodes: number;
  mutual_pairs: number;
}

export interface UniverseMeta {
  name: string;
  description: string;
  author: string;
  created: string;
  creator: string;
  source: string;
  page: { width: number; height: number };
  units: string;
  edge_direction: string;
  stats: UniverseStats;
}

export interface UniverseFile {
  meta: UniverseMeta;
  nodes: UniverseNode[];
  edges: [source: number, target: number][];
}

// ----- uygulamanın kullandığı graf --------------------------------------------

/**
 * - `titled`: adı 2002 haritasında yazan başlık
 * - `linked`: adı yazmayan ama bkz bağlantısı olan başlık
 * - `star`: hiçbir bkz çizgisi olmayan nokta
 * - `ghost`: sayfa dışında kalan, yalnızca çizgi ucu olarak bilinen düğüm
 */
export type NodeKind = "titled" | "linked" | "star" | "ghost";

export interface GraphNode {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly title: string | null;
  readonly kind: NodeKind;
  /** Aramada kullanılan, Türkçe karakterleri sadeleştirilmiş başlık. */
  readonly searchKey: string;
  /** Adres çubuğundaki yolu: `b/quake` ya da adsızlar için `n/1234`. */
  readonly slug: string;
  /** Bu başlığın bkz verdiği düğümler, önem sırasıyla. */
  readonly outgoing: readonly number[];
  /** Bu başlığa bkz veren düğümler, önem sırasıyla. */
  readonly incoming: readonly number[];
  /** Haritada çizilen bkz sayısı (veren + alan). */
  readonly degree: number;
  /** 2002 veritabanında bu başlığın aldığı bkz sayısı, dairenin boyutundan (sayfa dışı uçlarda `null`). */
  readonly bkzReceived2002: CountRange | null;
}

/** Kesin bilinmeyen bir sayı: `min` ile `max` arasında (ikisi dahil). */
export interface CountRange {
  min: number;
  max: number;
}

export interface Bounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Graph {
  readonly meta: UniverseMeta;
  readonly nodes: readonly GraphNode[];
  /**
   * Bağlantılar düz bir dizide: `[kaynak0, hedef0, kaynak1, hedef1, ...]`.
   * Çizim döngüsünde her karede nesne oluşturmamak için böyle tutulur.
   */
  readonly edgePairs: Int32Array;
  /** Adı yazan başlıklar, önem sırasıyla (en çok bkz'si olan önce). */
  readonly titled: readonly GraphNode[];
  readonly bySlug: ReadonlyMap<string, GraphNode>;
  /** İsimli başlıkların toplandığı bölge (uç değerler hariç); açılış görünümü. */
  readonly core: Bounds;
}

/** Açılış görünümünde dışarıda bırakılan uç değerlerin oranı (her kenardan). */
const CORE_TRIM_RATIO = 0.03;

/** 2002 programında hiç bkz almamış bir başlığın dairesinin yarıçapı. */
const BASE_RADIUS_2002 = 2;
/** GDI'nin elipsi sınır kutusunun bir piksel içine çizmesi yüzünden ölçülen yarıçap bu kadar küçük çıkar. */
const GDI_ELLIPSE_INSET = 0.5;

export async function fetchGraph(url: string): Promise<Graph> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`veri yüklenemedi (${response.status})`);
  return buildGraph((await response.json()) as UniverseFile);
}

export function buildGraph(file: UniverseFile): Graph {
  const outgoing: number[][] = file.nodes.map(() => []);
  const incoming: number[][] = file.nodes.map(() => []);
  const edgePairs = new Int32Array(file.edges.length * 2);
  file.edges.forEach(([source, target], i) => {
    edgePairs[i * 2] = source;
    edgePairs[i * 2 + 1] = target;
    outgoing[source]!.push(target);
    incoming[target]!.push(source);
  });

  const nodes: GraphNode[] = file.nodes.map((raw) => {
    const title = raw.title ?? null;
    const out = outgoing[raw.id]!;
    const inc = incoming[raw.id]!;
    const degree = out.length + inc.length;
    return {
      id: raw.id,
      x: raw.x,
      y: raw.y,
      r: raw.r,
      title,
      kind: classify(raw, degree),
      searchKey: title ? normalizeTitle(title) : "",
      slug: slugFor(raw.id, title),
      outgoing: out,
      incoming: inc,
      degree,
      bkzReceived2002: raw.ghost ? null : bkzReceivedFromRadius(raw.r),
    };
  });

  const byNodeImportance = (a: number, b: number) => compareImportance(nodes[a]!, nodes[b]!);
  for (const list of [...outgoing, ...incoming]) list.sort(byNodeImportance);

  const titled = nodes.filter((n) => n.title !== null).sort(compareImportance);
  return {
    meta: file.meta,
    nodes,
    edgePairs,
    titled,
    bySlug: new Map(nodes.map((n) => [n.slug, n])),
    core: trimmedBounds(titled, CORE_TRIM_RATIO),
  };
}

/** Önce çok bkz'si olan, sonra büyük daire, eşitlikte küçük kimlik. */
export function compareImportance(a: GraphNode, b: GraphNode): number {
  return b.degree - a.degree || b.r - a.r || a.id - b.id;
}

/**
 * 2002 programı (bkz. NOTICE.md'deki gist) her başlığı `R = alınan_bkz div 2 + 2` yarıçaplı bir
 * elips olarak çiziyordu. PostScript'te ölçülen yarıçap tam olarak `R − 0,5` çıkar; tam sayı
 * bölmesi bir basamak kaybettirdiği için alınan bkz sayısı iki komşu değerden biridir.
 */
export function bkzReceivedFromRadius(r: number): CountRange {
  const radius2002 = Math.round(r + GDI_ELLIPSE_INSET);
  const min = Math.max(0, 2 * (radius2002 - BASE_RADIUS_2002));
  return { min, max: min + 1 };
}

export function slugFor(id: number, title: string | null): string {
  return title ? `b/${encodeURIComponent(title.replaceAll(" ", "-"))}` : `n/${id}`;
}

function classify(raw: UniverseNode, degree: number): NodeKind {
  if (raw.ghost) return "ghost";
  if (raw.title) return "titled";
  return degree > 0 ? "linked" : "star";
}

/** Düğümlerin kapladığı alan; her kenardan `ratio` kadar uç değer atılır. */
function trimmedBounds(nodes: readonly GraphNode[], ratio: number): Bounds {
  const xs = nodes.map((n) => n.x).sort((a, b) => a - b);
  const ys = nodes.map((n) => n.y).sort((a, b) => a - b);
  const lo = Math.floor(nodes.length * ratio);
  const hi = Math.ceil(nodes.length * (1 - ratio)) - 1;
  return { x0: xs[lo]!, y0: ys[lo]!, x1: xs[hi]!, y1: ys[hi]! };
}
