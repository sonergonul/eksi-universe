#!/usr/bin/env python3
"""ekşi universe — PostScript çıkarıcı.

2002'de Sedat Kapanoğlu'nun (ssg) ekşi sözlük "bkz" ağından ürettiği PostScript
dosyasını okur ve etkileşimli görselleştirmenin kullandığı JSON verisini üretir.

Dosya, Windows PScript5 sürücüsüyle "dosyaya yazdır" denerek üretilmiş bir yazıcı
işidir. Sayfa yalnızca birkaç basit çizim komutundan oluşur:

* düğüm (başlık): beyaz içi dolu, siyah kenarlı daire (eğrilerden oluşan bir yol)
* bkz bağlantısı: yeşil düz çizgi; ilk nokta bkz veren, ikinci nokta bkz verilen başlık
* başlık adı: sarı yazı (altında iki kez siyah gölge), dairenin altına ortalanmış;
  taban çizgisi yaklaşık ``merkez_y + yarıçap + 13`` biriminde

Koordinatlar PostScript cihaz birimindedir (1/600 inç, y aşağı doğru artar).
Yalnızca Python standart kütüphanesini kullanır (3.12+).

Kullanım::

    python tools/extract.py source/eksi-universe-2002.ps -o site/data/universe.json
    python tools/extract.py source/eksi-universe-2002.ps --svg onizleme.svg
"""

import argparse
import json
import math
import re
import sys
from collections import Counter, defaultdict
from collections.abc import Callable, Iterator, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal, NotRequired, TypedDict

# ---------------------------------------------------------------------------
# Sabitler
# ---------------------------------------------------------------------------

type Color = tuple[float, float, float]

BLACK: Color = (0.0, 0.0, 0.0)
YELLOW: Color = (1.0, 1.0, 0.0)  # başlık adları
GREEN: Color = (0.0, 0.5, 0.0)  # bkz çizgileri

LABEL_GAP = 13.0
"""Başlık yazısının taban çizgisi ile dairenin alt kenarı arasındaki boşluk."""

AVG_CHAR_WIDTH = 7.0
"""Genişlik dizisinde son harfin genişliği 0 yazılıyor; yerine ortalama bir harf genişliği."""

EDGE_SNAP_DISTANCE = 4.0
"""Bir çizginin ucu, merkezi en fazla bu kadar uzaktaki daireye bağlanır."""

# Yazı ile daire eşleştirme: yazının ortası dairenin merkezine yatayda yakın olmalı ve
# daire yazının üstünde kalmalı. Puan küçüldükçe eşleşme iyileşir.
LABEL_MAX_DX = 40.0
LABEL_MAX_RISE = 150.0
LABEL_SEARCH_CENTER_RISE = 75.0
LABEL_SEARCH_RADIUS = 110.0
LABEL_MAX_SCORE = 16.0
TINY_CIRCLE_RADIUS = 3.0
TINY_CIRCLE_PENALTY = 4.0
"""İç içe duran minik nokta ile gerçek düğüm arasında kalınırsa büyük olan seçilsin."""

LARGE_NODE_RADIUS = 3.5
"""Raporda "isimsiz büyük düğüm" sayılacak en küçük yarıçap."""

GRID_CELL = 64.0
OUTPUT_PRECISION = 1  # koordinatlar için ondalık basamak

SOURCE_PATH = "source/eksi-universe-2002.ps"

# ---------------------------------------------------------------------------
# PostScript sözcük ayırıcı
# ---------------------------------------------------------------------------

type Operand = float | str | list[float]
TokenKind = Literal["number", "string", "array", "operator"]


@dataclass(frozen=True, slots=True)
class Token:
    kind: TokenKind
    value: Operand


_WHITESPACE = " \t\r\n\f\0"
_DELIMITERS = _WHITESPACE + "()[]{}<>/%"
_ESCAPES = {"n": "\n", "r": "\r", "t": "\t", "b": "\b", "f": "\f"}
_OCTAL = re.compile(r"[0-7]{1,3}")


def read_string(src: str, start: int) -> tuple[str, int]:
    """``(`` ile başlayan bir PostScript dizgesini okur; kaçışları ve iç içe parantezleri çözer.

    Dizgenin değerini ve kapanış parantezinden sonraki konumu döndürür.
    """
    if src[start] != "(":
        raise ValueError("dizge '(' ile başlamalı")
    i, depth, out = start + 1, 1, []
    while i < len(src):
        ch = src[i]
        if ch == "\\":
            octal = _OCTAL.match(src, i + 1)
            if octal:
                out.append(chr(int(octal.group(), 8)))
                i = octal.end()
            else:
                escaped = src[i + 1] if i + 1 < len(src) else ""
                out.append(_ESCAPES.get(escaped, escaped))
                i += 2
            continue
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
            if depth == 0:
                return "".join(out), i + 1
        out.append(ch)
        i += 1
    raise ValueError("kapanmamış PostScript dizgesi")


def _skip_procedure(src: str, start: int) -> int:
    """``{ ... }`` bloğunun (iç içe olabilir) sonrasındaki konumu döndürür."""
    i, depth = start, 0
    while i < len(src):
        ch = src[i]
        if ch == "(":
            _, i = read_string(src, i)
            continue
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                return i + 1
        i += 1
    return i


def _parse_array(body: str) -> list[float]:
    numbers = []
    for part in body.split():
        try:
            numbers.append(float(part))
        except ValueError:
            continue
    return numbers


def tokenize(src: str) -> Iterator[Token]:
    """Sayfa gövdesindeki sözcükleri üretir. Prosedür blokları ve yorumlar tek bir işleç sayılır."""
    i, n = 0, len(src)
    while i < n:
        ch = src[i]
        if ch in _WHITESPACE:
            i += 1
        elif ch == "%":
            end = src.find("\n", i)
            i = n if end < 0 else end + 1
        elif ch == "(":
            text, i = read_string(src, i)
            yield Token("string", text)
        elif ch == "[":
            end = src.find("]", i)
            end = n if end < 0 else end
            yield Token("array", _parse_array(src[i + 1 : end]))
            i = end + 1
        elif ch == "{":
            i = _skip_procedure(src, i)
            yield Token("operator", "{proc}")
        elif ch == "<":
            end = src.find(">", i)
            i = n if end < 0 else end + 1
            yield Token("operator", "<hex>")
        elif ch in "]}>":
            i += 1
        else:
            end = i + 1
            while end < n and src[end] not in _DELIMITERS:
                end += 1
            word = src[i:end]
            i = end
            try:
                yield Token("number", float(word))
            except ValueError:
                yield Token("operator", word)


# ---------------------------------------------------------------------------
# Çizim komutlarını yorumlama
# ---------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class MoveTo:
    x: float
    y: float


@dataclass(frozen=True, slots=True)
class LineTo:
    x: float
    y: float


@dataclass(frozen=True, slots=True)
class CurveTo:
    x1: float
    y1: float
    x2: float
    y2: float
    x: float
    y: float


@dataclass(frozen=True, slots=True)
class Rect:
    x: float
    y: float
    width: float
    height: float


type PathSegment = MoveTo | LineTo | CurveTo | Rect


@dataclass(frozen=True, slots=True)
class Circle:
    x: float
    y: float
    r: float


@dataclass(frozen=True, slots=True)
class Line:
    x1: float
    y1: float
    x2: float
    y2: float
    color: Color


@dataclass(frozen=True, slots=True)
class Text:
    x: float
    y: float
    text: str
    widths: list[float]
    color: Color

    @property
    def width(self) -> float:
        """Yazının tahmini genişliği (son harfin genişliği dosyada 0 yazılı)."""
        if not self.widths:
            return AVG_CHAR_WIDTH * max(len(self.text), 1)
        return sum(self.widths[:-1]) + AVG_CHAR_WIDTH


@dataclass(slots=True)
class Page:
    width: float = 0.0
    height: float = 0.0
    circles: list[Circle] = field(default_factory=list)
    lines: list[Line] = field(default_factory=list)
    texts: list[Text] = field(default_factory=list)


class PageInterpreter:
    """Sayfada kullanılan birkaç işleci yorumlar; geri kalan her şeyi (yazı tipi tanımları vb.)
    yok sayar. İşleç adları PScript5 sürücüsünün prolog kısaltmalarıdır."""

    def __init__(self) -> None:
        self.page = Page()
        self._stack: list[Operand] = []
        self._path: list[PathSegment] = []
        self._color: Color = BLACK
        self._saved: list[tuple[Color, list[PathSegment]]] = []
        self._current_point = (0.0, 0.0)
        self._handlers: dict[str, Callable[[], None]] = {
            "N": self._new_path,
            "M": self._move_to,
            "I": self._line_to,
            "-c": self._curve_to,
            "rp": self._rect_path,
            "scol": self._set_color,
            ":": self._save,
            ";": self._restore,
            "K": self._stroke,
            "xS": self._show_spaced_text,
            "S": self._show_text,
        }

    def run(self, tokens: Iterator[Token]) -> Page:
        for token in tokens:
            if token.kind != "operator":
                self._stack.append(token.value)
                continue
            handler = self._handlers.get(str(token.value))
            if handler is None:
                self._stack.clear()
                continue
            try:
                handler()
            except (IndexError, ValueError):
                # Sayfa gövdesine gömülü yazı tipi kodu gibi çizim dışı komutlar.
                self._stack.clear()
        return self.page

    # --- yığın yardımcıları -------------------------------------------------

    def _pop_numbers(self, count: int) -> list[float]:
        if len(self._stack) < count:
            raise IndexError("yığında yeterli sayı yok")
        values = self._stack[-count:]
        del self._stack[-count:]
        numbers = [v for v in values if isinstance(v, float)]
        if len(numbers) != count:
            raise ValueError("sayı bekleniyordu")
        return numbers

    def _pop_string(self) -> str:
        value = self._stack.pop()
        if not isinstance(value, str):
            raise ValueError("dizge bekleniyordu")
        return value

    def _pop_array(self) -> list[float]:
        value = self._stack.pop()
        if not isinstance(value, list):
            raise ValueError("dizi bekleniyordu")
        return value

    # --- işleçler -------------------------------------------------------------

    def _new_path(self) -> None:
        self._path = []

    def _move_to(self) -> None:
        x, y = self._pop_numbers(2)
        self._path.append(MoveTo(x, y))
        self._current_point = (x, y)

    def _line_to(self) -> None:
        x, y = self._pop_numbers(2)
        self._path.append(LineTo(x, y))

    def _curve_to(self) -> None:
        self._path.append(CurveTo(*self._pop_numbers(6)))

    def _rect_path(self) -> None:
        x, y, width, height = self._pop_numbers(4)
        self._path.append(Rect(x, y, width, height))
        # Sayfanın ilk tam boy dikdörtgeni siyah zemindir: sayfa boyutunu verir.
        if x == 0 and y == 0 and not self.page.width:
            self.page.width, self.page.height = width, height

    def _set_color(self) -> None:
        red, green, blue, _alpha = self._pop_numbers(4)
        self._color = (red, green, blue)

    def _save(self) -> None:
        self._saved.append((self._color, list(self._path)))

    def _restore(self) -> None:
        if self._saved:
            self._color, self._path = self._saved.pop()

    def _stroke(self) -> None:
        match self._path:
            case [MoveTo() as start, LineTo() as end]:
                self.page.lines.append(Line(start.x, start.y, end.x, end.y, self._color))
            case path if any(isinstance(segment, CurveTo) for segment in path):
                self.page.circles.append(_circle_from_path(path))

    def _show_spaced_text(self) -> None:
        widths = self._pop_array()
        self._add_text(self._pop_string(), widths)

    def _show_text(self) -> None:
        self._add_text(self._pop_string(), [])

    def _add_text(self, text: str, widths: list[float]) -> None:
        x, y = self._current_point
        self.page.texts.append(Text(x, y, text, widths, self._color))


def _circle_from_path(path: Sequence[PathSegment]) -> Circle:
    """Eğrilerden oluşan kapalı yolun sınır kutusundan daire."""
    points = [(s.x, s.y) for s in path if isinstance(s, MoveTo | CurveTo)]
    xs = [p[0] for p in points]
    ys = [p[1] for p in points]
    return Circle((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, (max(xs) - min(xs)) / 2)


# ---------------------------------------------------------------------------
# Dosyadan sayfa gövdesini ayıklama
# ---------------------------------------------------------------------------

_HEADER_KEYS = ("Title", "Creator", "CreationDate", "For")


def read_document(path: Path) -> tuple[dict[str, str], str]:
    """Başlık yorumlarını ve tek sayfanın gövdesini döndürür."""
    raw = path.read_bytes().decode("latin-1").replace("\r", "")
    # Baştaki HP yazıcı komutlarını (PJL) atla
    start = raw.find("%!PS-Adobe")
    if start < 0:
        raise SystemExit("PostScript başlangıcı (%!PS-Adobe) bulunamadı")
    raw = raw[start:]

    header = {}
    for key in _HEADER_KEYS:
        match = re.search(rf"^%%{key}:[ \t]*(.*)$", raw, re.MULTILINE)
        if match:
            header[key] = match.group(1).strip()

    page_start = raw.find("%%Page:")
    if page_start < 0:
        raise SystemExit("%%Page: bulunamadı")
    page_end = re.search(r"\nLH\b", raw[page_start:])
    body = raw[page_start : page_start + page_end.start() if page_end else len(raw)]
    # Sayfa içine gömülmüş kaynakları (yazı tipi, Euro glifi vb.) çıkar
    body = re.sub(r"%%BeginResource.*?%%EndResource", "", body, flags=re.DOTALL)
    return header, body


# ---------------------------------------------------------------------------
# Graf kurma
# ---------------------------------------------------------------------------


class NodeRecord(TypedDict):
    id: int
    x: float
    y: float
    r: float
    title: NotRequired[str]
    lx: NotRequired[float]
    ly: NotRequired[float]
    lw: NotRequired[float]
    ghost: NotRequired[bool]


class CircleGrid:
    """Daire merkezleri için uzaysal ızgara: yakındaki daireleri hızlı bulmak için."""

    def __init__(self, circles: Sequence[Circle], cell: float = GRID_CELL) -> None:
        self._cell = cell
        self._circles = circles
        self._cells: defaultdict[tuple[int, int], list[int]] = defaultdict(list)
        for index, circle in enumerate(circles):
            self._cells[self._cell_of(circle.x, circle.y)].append(index)

    def _cell_of(self, x: float, y: float) -> tuple[int, int]:
        return int(x // self._cell), int(y // self._cell)

    def near(self, x: float, y: float, radius: float) -> Iterator[int]:
        """Noktanın ``radius`` çevresindeki hücrelerde bulunan dairelerin indisleri."""
        x0, y0 = self._cell_of(x - radius, y - radius)
        x1, y1 = self._cell_of(x + radius, y + radius)
        for gx in range(x0, x1 + 1):
            for gy in range(y0, y1 + 1):
                yield from self._cells.get((gx, gy), ())

    def snap(self, x: float, y: float, tolerance: float) -> int | None:
        """Merkezi noktaya ``tolerance`` kadar yakın olan en yakın daire."""
        best, best_distance = None, tolerance
        for index in self.near(x, y, tolerance):
            circle = self._circles[index]
            distance = math.hypot(circle.x - x, circle.y - y)
            if distance <= best_distance:
                best, best_distance = index, distance
        return best


def label_score(label: Text, circle: Circle) -> float | None:
    """Yazının bu daireye ait olma puanı (küçük daha iyi); uygun değilse ``None``."""
    center_x = label.x + label.width / 2
    if (
        abs(circle.x - center_x) >= LABEL_MAX_DX
        or not label.y - LABEL_MAX_RISE < circle.y < label.y
    ):
        return None
    score = abs(center_x - circle.x) + abs(label.y - (circle.y + circle.r + LABEL_GAP))
    if circle.r < TINY_CIRCLE_RADIUS:
        score += TINY_CIRCLE_PENALTY
    return score


def match_labels(
    circles: Sequence[Circle], labels: Sequence[Text], grid: CircleGrid
) -> dict[int, tuple[int, float]]:
    """Her yazıyı en uygun daireye bağlar: bütün adaylar puana göre sıralanır, en iyi
    eşleşmeden başlayarak her yazı ve her daire en fazla bir kez kullanılır.

    ``{yazı_indisi: (daire_indisi, puan)}`` döndürür.
    """
    candidates: list[tuple[float, int, int]] = []
    for label_index, label in enumerate(labels):
        center_x = label.x + label.width / 2
        center_y = label.y - LABEL_SEARCH_CENTER_RISE
        for circle_index in grid.near(center_x, center_y, LABEL_SEARCH_RADIUS):
            score = label_score(label, circles[circle_index])
            if score is not None:
                candidates.append((score, label_index, circle_index))
    candidates.sort()

    used_labels: set[int] = set()
    used_circles: set[int] = set()
    matches: dict[int, tuple[int, float]] = {}
    for score, label_index, circle_index in candidates:
        if label_index in used_labels or circle_index in used_circles or score > LABEL_MAX_SCORE:
            continue
        used_labels.add(label_index)
        used_circles.add(circle_index)
        matches[label_index] = (circle_index, score)
    return matches


@dataclass(slots=True)
class EdgeResult:
    edges: list[list[int]]
    pairs: set[tuple[int, int]]
    ghost_count: int
    duplicates: int
    self_loops: int


def connect_edges(nodes: list[NodeRecord], lines: Sequence[Line], grid: CircleGrid) -> EdgeResult:
    """Çizgileri düğüm çiftlerine çevirir. Ucunda daire olmayan noktalar (sayfa dışında kalan
    başlıklar) için "hayalet" düğüm eklenir; aynı noktaya düşen uçlar aynı hayaleti paylaşır."""
    ghosts: dict[tuple[int, int], int] = {}

    def endpoint(x: float, y: float) -> int:
        index = grid.snap(x, y, EDGE_SNAP_DISTANCE)
        if index is not None:
            return index
        key = (round(x), round(y))
        if key not in ghosts:
            ghosts[key] = len(nodes)
            nodes.append(
                {"id": len(nodes), "x": float(key[0]), "y": float(key[1]), "r": 0, "ghost": True}
            )
        return ghosts[key]

    result = EdgeResult(edges=[], pairs=set(), ghost_count=0, duplicates=0, self_loops=0)
    for line in lines:
        source, target = endpoint(line.x1, line.y1), endpoint(line.x2, line.y2)
        if source == target:
            result.self_loops += 1
        elif (source, target) in result.pairs:
            result.duplicates += 1
        else:
            result.pairs.add((source, target))
            result.edges.append([source, target])
    result.ghost_count = len(ghosts)
    return result


def iso_date(creation_date: str) -> str:
    """``9/15/2002 ...`` biçimindeki tarihi ``2002-09-15`` yapar; tanınmazsa olduğu gibi bırakır."""
    match = re.match(r"(\d+)/(\d+)/(\d{4})", creation_date)
    if not match:
        return creation_date
    month, day, year = match.groups()
    return f"{year}-{int(month):02d}-{int(day):02d}"


def build_universe(
    page: Page, header: dict[str, str]
) -> tuple[dict[str, object], dict[str, object]]:
    """Sayfadan ``universe.json`` verisini ve bir doğrulama raporunu üretir."""
    circles = page.circles
    grid = CircleGrid(circles)
    labels = [text for text in page.texts if text.color == YELLOW]
    bkz_lines = [line for line in page.lines if line.color == GREEN]

    def rounded(value: float) -> float:
        return round(value, OUTPUT_PRECISION)

    nodes: list[NodeRecord] = [
        {"id": i, "x": rounded(c.x), "y": rounded(c.y), "r": rounded(c.r)}
        for i, c in enumerate(circles)
    ]

    matches = match_labels(circles, labels, grid)
    for label_index, (circle_index, _score) in matches.items():
        label = labels[label_index]
        node = nodes[circle_index]
        node["title"] = label.text
        node["lx"] = rounded(label.x)
        node["ly"] = rounded(label.y)
        node["lw"] = rounded(label.width)

    linked = connect_edges(nodes, bkz_lines, grid)
    degree: Counter[int] = Counter()
    for source, target in linked.edges:
        degree[source] += 1
        degree[target] += 1

    width, height = page.width, page.height
    stats = {
        "nodes": len(nodes),
        "circles": len(circles),
        "ghost_nodes": linked.ghost_count,
        "titled_nodes": sum(1 for n in nodes if "title" in n),
        "untitled_linked_nodes": sum(1 for n in nodes if "title" not in n and degree[n["id"]]),
        "isolated_nodes": sum(1 for n in nodes if not degree[n["id"]]),
        "offpage_nodes": sum(
            1 for n in nodes if not (0 <= n["x"] <= width and 0 <= n["y"] <= height)
        ),
        "edges": len(linked.edges),
        "source_nodes": len({source for source, _ in linked.edges}),
        "mutual_pairs": sum(1 for a, b in linked.edges if (b, a) in linked.pairs) // 2,
    }
    report: dict[str, object] = {
        "yellow_labels": len(labels),
        "unmatched_labels": [labels[i].text for i in range(len(labels)) if i not in matches],
        "worst_label_score": round(max((score for _, score in matches.values()), default=0), 1),
        "duplicate_edges": linked.duplicates,
        "self_loops": linked.self_loops,
        "untitled_large_nodes": [
            n["id"] for n in nodes if "title" not in n and n["r"] >= LARGE_NODE_RADIUS
        ],
    }
    universe: dict[str, object] = {
        "meta": {
            "name": "ekşi universe",
            "description": "ekşi sözlük başlıkları arasındaki (bkz: ...) bağlantıları, 2002",
            "author": "Sedat Kapanoğlu (ssg)",
            "created": iso_date(header.get("CreationDate", "")),
            "creator": header.get("Creator", ""),
            "source": SOURCE_PATH,
            "page": {"width": width, "height": height},
            "units": "PostScript cihaz birimi (1/600 inç), y aşağı doğru artar",
            "edge_direction": "[kaynak, hedef]: kaynak başlıkta (bkz: hedef) geçiyor",
            "stats": stats,
        },
        "nodes": nodes,
        "edges": linked.edges,
    }
    return universe, report


# ---------------------------------------------------------------------------
# Çıktı
# ---------------------------------------------------------------------------


def _compact(value: object) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def _json_rows(items: Sequence[object]) -> list[str]:
    last = len(items) - 1
    return [_compact(item) + ("," if k < last else "") for k, item in enumerate(items)]


def render_json(universe: dict[str, object]) -> str:
    """Satır başına bir düğüm ya da bağlantı: git farkları okunaklı kalsın."""
    nodes = universe["nodes"]
    edges = universe["edges"]
    assert isinstance(nodes, list)
    assert isinstance(edges, list)
    lines = [
        "{",
        f'"meta":{json.dumps(universe["meta"], ensure_ascii=False, indent=1)},',
        '"nodes":[',
        *_json_rows(nodes),
        "],",
        '"edges":[',
        *_json_rows(edges),
        "]",
        "}",
    ]
    return "\n".join(lines) + "\n"


def render_svg(universe: dict[str, object]) -> str:
    """2002 renkleriyle hızlı bir önizleme (doğrulama için)."""
    meta = universe["meta"]
    nodes = universe["nodes"]
    edges = universe["edges"]
    assert isinstance(meta, dict)
    assert isinstance(nodes, list)
    assert isinstance(edges, list)
    width, height = meta["page"]["width"], meta["page"]["height"]
    out = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width:g} {height:g}" '
        f'width="{width:g}" height="{height:g}"><rect width="100%" height="100%" fill="#000"/>',
        '<g stroke="#008000" stroke-width="1.2">',
    ]
    for source, target in edges:
        a, b = nodes[source], nodes[target]
        out.append(f'<line x1="{a["x"]}" y1="{a["y"]}" x2="{b["x"]}" y2="{b["y"]}"/>')
    out.append('</g><g fill="#fff" stroke="#000">')
    out += [f'<circle cx="{n["x"]}" cy="{n["y"]}" r="{n["r"]}"/>' for n in nodes if n["r"]]
    out.append('</g><g fill="#ff0" font-family="Arial" font-weight="bold" font-size="13.4">')
    for n in nodes:
        if "title" in n:
            title = n["title"].replace("&", "&amp;").replace("<", "&lt;")
            out.append(f'<text x="{n["lx"]}" y="{n["ly"]}">{title}</text>')
    out.append("</g></svg>")
    return "\n".join(out)


def print_summary(universe: dict[str, object], report: dict[str, object], page: Page) -> None:
    meta = universe["meta"]
    assert isinstance(meta, dict)
    s = meta["stats"]
    print(f"sayfa                : {page.width:g} x {page.height:g}")
    print(f"düğüm (daire)        : {s['circles']}  (+{s['ghost_nodes']} sayfa dışı uç)")
    print(
        f"isimli başlık        : {s['titled_nodes']} / {report['yellow_labels']} sarı yazı"
        f"  (en kötü eşleşme puanı {report['worst_label_score']})"
    )
    print(
        f"bkz bağlantısı       : {s['edges']}  (yinelenen {report['duplicate_edges']},"
        f" kendine {report['self_loops']}, karşılıklı çift {s['mutual_pairs']})"
    )
    print(f"bkz veren başlık     : {s['source_nodes']}")
    print(f"isimsiz bağlantılı   : {s['untitled_linked_nodes']}")
    print(f"bağlantısız düğüm    : {s['isolated_nodes']}")
    print(f"isimsiz büyük düğüm  : {report['untitled_large_nodes']}")


def extract(ps_path: Path) -> tuple[dict[str, object], dict[str, object], Page]:
    header, body = read_document(ps_path)
    page = PageInterpreter().run(tokenize(body))
    if not page.width:
        raise SystemExit("sayfa boyutu bulunamadı")
    universe, report = build_universe(page, header)
    return universe, report, page


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="ekşi universe PostScript dosyasından JSON üretir")
    parser.add_argument("ps", type=Path, help="PostScript dosyası")
    parser.add_argument(
        "-o", "--out", type=Path, default=Path("site/data/universe.json"), help="JSON çıktı yolu"
    )
    parser.add_argument("--svg", type=Path, help="isteğe bağlı SVG önizleme çıktısı")
    args = parser.parse_args(argv)

    universe, report, page = extract(args.ps)
    args.out.write_text(render_json(universe), encoding="utf-8", newline="\n")
    if args.svg:
        args.svg.write_text(render_svg(universe), encoding="utf-8")

    print_summary(universe, report, page)
    unmatched = report["unmatched_labels"]
    if unmatched:
        print("EŞLEŞMEYEN BAŞLIKLAR :", unmatched, file=sys.stderr)
        return 1
    print(f"yazıldı              : {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
