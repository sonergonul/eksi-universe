#!/usr/bin/env python3
"""``universe.json`` dosyasını Sedat Kapanoğlu'nun 8K duvar kağıdına karşı doğrular.

8K görsel, aynı PostScript dosyasının 4 kat ölçekte çizilip ortadan kırpılmış halidir.
Betik şu adımları izler:

1. Görseldeki beyaz daireleri bulur ve JSON'daki düğümlerle hizalar
   (ölçek + kaydırma, en küçük kareler).
2. Kırpılan bölgedeki her düğümün görselde, görseldeki her dairenin JSON'da
   karşılığı olduğunu kontrol eder.
3. Görseldeki her sarı yazının JSON'daki bir başlığa ait olduğunu, JSON'daki her
   başlığın da görselde göründüğünü kontrol eder.

Gerekenler: numpy, Pillow, scipy (``pip install -e ".[verify]"`` ya da tek tek)::

    python tools/verify_8k.py site/data/universe.json docs/eksisozluk-99-wallpaper-8k.png
"""

import argparse
import json
import sys
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
import numpy.typing as npt
from PIL import Image
from scipy import ndimage
from scipy.spatial import cKDTree

Image.MAX_IMAGE_PIXELS = None  # 8K görsel Pillow'un varsayılan sınırını aşıyor

type BoolImage = npt.NDArray[np.bool_]
type FloatArray = npt.NDArray[np.float64]

# Renk eşikleri (0–255)
WHITE_MIN = 200
YELLOW_MIN_RG = 180
YELLOW_MAX_B = 100

ALIGN_ITERATIONS = 3
ALIGN_MATCH_PX = 8.0
NODE_MIN_WHITE_PIXELS = 3
NODE_MIN_RADIUS_PX = 4.0
BLOB_SEARCH_PX = 200.0
BLOB_RADIUS_SLACK_PX = 6.0
LABEL_MIN_YELLOW_PIXELS = 50
STRAY_YELLOW_MIN_PIXELS = 40
STRAY_YELLOW_DILATION = 30
# Başlık kutusu, PostScript birimiyle taban çizgisine göre
LABEL_BOX_LEFT = -2.0
LABEL_BOX_TOP = -13.0
LABEL_BOX_RIGHT_PAD = 8.0
LABEL_BOX_BOTTOM = 5.0


@dataclass(frozen=True, slots=True)
class Blob:
    """Bir renk maskesindeki bağlı bileşen (piksel koordinatı)."""

    cx: float
    cy: float
    left: int
    top: int
    width: int
    height: int
    area: int

    def touches_border(self, image_width: int, image_height: int) -> bool:
        right, bottom = self.left + self.width, self.top + self.height
        return (
            self.left <= 1
            or self.top <= 1
            or right >= image_width - 1
            or bottom >= image_height - 1
        )


@dataclass(frozen=True, slots=True)
class Transform:
    """PostScript biriminden görsel pikseline: ``px = x * sx + tx``."""

    sx: float
    sy: float
    tx: float
    ty: float

    def apply(self, points: FloatArray) -> FloatArray:
        return np.column_stack((points[:, 0] * self.sx + self.tx, points[:, 1] * self.sy + self.ty))

    def point(self, x: float, y: float) -> tuple[float, float]:
        return x * self.sx + self.tx, y * self.sy + self.ty


def find_blobs(mask: BoolImage) -> list[Blob]:
    labels, _count = ndimage.label(mask, structure=np.ones((3, 3)))
    blobs = []
    for index, region in enumerate(ndimage.find_objects(labels), start=1):
        if region is None:
            continue
        ys, xs = np.nonzero(labels[region] == index)
        rows, cols = region
        blobs.append(
            Blob(
                cx=float(xs.mean() + cols.start),
                cy=float(ys.mean() + rows.start),
                left=int(cols.start),
                top=int(rows.start),
                width=int(cols.stop - cols.start),
                height=int(rows.stop - rows.start),
                area=len(xs),
            )
        )
    return blobs


def align(nodes: FloatArray, blobs: Sequence[Blob]) -> tuple[Transform, int, float]:
    """Düğümleri dairelere hizalar. (dönüşüm, eşleşme sayısı, ortalama hata px) döndürür."""
    centers = np.array([(b.cx, b.cy) for b in blobs])
    # Kaba başlangıç: en büyük iki daire, en büyük iki düğüme denk gelir
    biggest_blobs = np.argsort([-b.area for b in blobs])[:2]
    biggest_nodes = np.argsort(-nodes[:, 2])[:2]
    p1, p2 = centers[biggest_blobs[0]], centers[biggest_blobs[1]]
    q1, q2 = nodes[biggest_nodes[0], :2], nodes[biggest_nodes[1], :2]
    scale = float(np.linalg.norm(p1 - p2) / np.linalg.norm(q1 - q2))
    transform = Transform(scale, scale, float(p1[0] - scale * q1[0]), float(p1[1] - scale * q1[1]))

    # İnce ayar: en yakın komşu eşleşmeleriyle x ve y için ayrı doğrusal uydurma
    tree = cKDTree(centers)
    for _ in range(ALIGN_ITERATIONS):
        distances, nearest = tree.query(transform.apply(nodes[:, :2]))
        matched = distances < ALIGN_MATCH_PX
        sx, tx = np.polyfit(nodes[matched, 0], centers[nearest[matched], 0], 1)
        sy, ty = np.polyfit(nodes[matched, 1], centers[nearest[matched], 1], 1)
        transform = Transform(float(sx), float(sy), float(tx), float(ty))

    distances, nearest = tree.query(transform.apply(nodes[:, :2]))
    matched = distances < ALIGN_MATCH_PX
    return transform, int(matched.sum()), float(np.sqrt((distances[matched] ** 2).mean()))


def label_boxes(
    titled: Sequence[dict[str, Any]], t: Transform
) -> list[tuple[str, int, int, int, int]]:
    """Başlık yazılarının görseldeki kutuları: (başlık, sol, üst, sağ, alt)."""
    boxes = []
    for node in titled:
        left, top = t.point(node["lx"] + LABEL_BOX_LEFT, node["ly"] + LABEL_BOX_TOP)
        right, bottom = t.point(
            node["lx"] + node["lw"] + LABEL_BOX_RIGHT_PAD, node["ly"] + LABEL_BOX_BOTTOM
        )
        boxes.append((node["title"], int(left), int(top), int(right) + 1, int(bottom) + 1))
    return boxes


@dataclass(frozen=True, slots=True)
class Scene:
    """Hizalanmış veri ve görsel: kontrollerin ortak girdisi."""

    nodes: list[dict[str, Any]]
    node_array: FloatArray
    screen: FloatArray
    transform: Transform
    white: BoolImage
    yellow: BoolImage
    blobs: list[Blob]
    boxes: list[tuple[str, int, int, int, int]]

    @property
    def size(self) -> tuple[int, int]:
        height, width = self.white.shape
        return width, height


def check_nodes(scene: Scene) -> tuple[int, int, list[int]]:
    """JSON → görsel. (bölgedeki düğüm, başlık altında kalan, kayıp düğüm kimlikleri)."""
    width, height = scene.size
    inside, hidden, missing = 0, 0, []
    for k, (px, py) in enumerate(scene.screen):
        radius = max(scene.node_array[k, 2] * scene.transform.sx, NODE_MIN_RADIUS_PX)
        if not (radius < px < width - radius and radius < py < height - radius):
            continue
        inside += 1
        rows = slice(int(py - radius), int(py + radius) + 1)
        cols = slice(int(px - radius), int(px + radius) + 1)
        if scene.white[rows, cols].sum() >= NODE_MIN_WHITE_PIXELS:
            continue
        if any(
            left <= px <= right and top <= py <= bottom
            for _, left, top, right, bottom in scene.boxes
        ):
            hidden += 1
        else:
            missing.append(scene.nodes[k]["id"])
    return inside, hidden, missing


def find_extra_blobs(scene: Scene) -> list[tuple[int, int, int]]:
    """Görsel → JSON: hiçbir düğüm dairesine düşmeyen beyaz lekeler (kenarda kesilenler hariç)."""
    width, height = scene.size
    tree = cKDTree(scene.screen)
    extra = []
    for blob in scene.blobs:
        nearby = tree.query_ball_point([blob.cx, blob.cy], BLOB_SEARCH_PX)
        covered = any(
            np.hypot(scene.screen[i, 0] - blob.cx, scene.screen[i, 1] - blob.cy)
            <= scene.node_array[i, 2] * scene.transform.sx + BLOB_RADIUS_SLACK_PX
            for i in nearby
        )
        if not covered and not blob.touches_border(width, height):
            extra.append((round(blob.cx), round(blob.cy), blob.area))
    return extra


def check_labels(scene: Scene) -> tuple[int, list[str], int]:
    """Başlıklar: (görselde görünen, görünmesi gerekirken görünmeyen, açıklanamayan sarı leke)."""
    width, height = scene.size
    cover: BoolImage = np.zeros_like(scene.yellow)
    seen, unseen = 0, []
    for title, left, top, right, bottom in scene.boxes:
        x0, y0, x1, y1 = max(left, 0), max(top, 0), min(right, width), min(bottom, height)
        if x1 <= x0 or y1 <= y0:
            continue
        cover[y0:y1, x0:x1] = True
        fully_inside = left >= 0 and top >= 0 and right <= width and bottom <= height
        if scene.yellow[y0:y1, x0:x1].sum() >= LABEL_MIN_YELLOW_PIXELS:
            seen += 1
        elif fully_inside:
            unseen.append(title)
    stray_mask = scene.yellow & ~ndimage.binary_dilation(cover, iterations=STRAY_YELLOW_DILATION)
    stray = [b for b in find_blobs(stray_mask) if b.area >= STRAY_YELLOW_MIN_PIXELS]
    return seen, unseen, len(stray)


def load_scene(json_path: Path, png_path: Path) -> tuple[Scene, int, float, dict[str, float]]:
    data = json.loads(json_path.read_text(encoding="utf-8"))
    nodes = [n for n in data["nodes"] if not n.get("ghost")]
    node_array = np.array([[n["x"], n["y"], n["r"]] for n in nodes], dtype=np.float64)

    pixels = np.asarray(Image.open(png_path).convert("RGB")).astype(np.int16)
    red, green, blue = pixels[..., 0], pixels[..., 1], pixels[..., 2]
    white: BoolImage = (red > WHITE_MIN) & (green > WHITE_MIN) & (blue > WHITE_MIN)
    yellow: BoolImage = (red > YELLOW_MIN_RG) & (green > YELLOW_MIN_RG) & (blue < YELLOW_MAX_B)

    blobs = find_blobs(white)
    transform, matched, error = align(node_array, blobs)
    scene = Scene(
        nodes=nodes,
        node_array=node_array,
        screen=transform.apply(node_array[:, :2]),
        transform=transform,
        white=white,
        yellow=yellow,
        blobs=blobs,
        boxes=label_boxes([n for n in nodes if "title" in n], transform),
    )
    return scene, matched, error, data["meta"]["page"]


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="universe.json'u 8K görsele karşı doğrular")
    parser.add_argument("json", type=Path)
    parser.add_argument("png", type=Path)
    args = parser.parse_args(argv)

    scene, matched, error, page = load_scene(args.json, args.png)
    t = scene.transform
    width, height = scene.size
    print(
        f"hizalama   : ölçek {t.sx:.4f} x {t.sy:.4f}, kaydırma ({t.tx:.1f}, {t.ty:.1f}),"
        f" {matched} eşleşme, ortalama uzaklık {error:.2f} px"
    )
    print(
        f"8K bölgesi : x {-t.tx / t.sx:.0f}-{(width - t.tx) / t.sx:.0f},"
        f" y {-t.ty / t.sy:.0f}-{(height - t.ty) / t.sy:.0f}"
        f" (sayfa {page['width']:g} x {page['height']:g})"
    )

    inside, hidden, missing = check_nodes(scene)
    print(
        f"düğümler   : bölgede {inside}; görünmeyen {hidden} (hepsi başlık yazısı altında);"
        f" kayıp {len(missing)}"
    )
    extra = find_extra_blobs(scene)
    print(f"fazla leke : {len(extra)} (logo ve imza dahil) {extra[:12]}")
    seen, unseen, stray = check_labels(scene)
    print(
        f"başlıklar  : görselde görünen {seen}; görselde olmayan {unseen};"
        f" açıklanamayan sarı leke {stray}"
    )

    consistent = not missing and not unseen and not stray
    print("SONUÇ      :", "veri 8K görselle birebir uyumlu" if consistent else "farklar var")
    return 0 if consistent else 1


if __name__ == "__main__":
    sys.exit(main())
