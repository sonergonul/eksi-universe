"""site/data/universe.json ve yazı tiplerini C çekirdeğinin gömeceği tek başlık dosyasına çevirir.

    python wallpapers/uretim/veri_uret.py

Çıktı: cekirdek/evren_veri.h (düğümler, bkz'ler, başlıklar, alt kümelenmiş yazı tipleri).
"""

from __future__ import annotations

import io
import json
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
OUT = HERE / "cekirdek" / "evren_veri.h"
MONO = Path("/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf")
SANS_2002 = Path("/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf")

# Duvar kağıdı iş yerinde, toplu taşımada, çocukların yanında da görünür: argo, cinsel, hakaret
# içeren ya da inançla ilgili başlıkların adı yazılmaz. Düğümleri ve bkz çizgileri yerinde kalır.
HIDDEN_WORDS = frozenset(
    [
        "am",
        "bok",
        "boklu",
        "bokunu",
        "got",
        "ibne",
        "sex",
        "seks",
        "sikiim",
        "sikimden",
        "sittir",
        "vajina",
        "pipi",
        "orgazmik",
        "ereksiyonu",
        "masturbasyon",
        "prezervatif",
        "fetisizm",
        "fantazi",
        "aganigi",
        "naganigi",
        "agzina",
        "yalamak",
        "yalarim",
        "yalaka",
        "gogus",
        "horni",
        "mal",
        "mallar",
        "salak",
        "salaklari",
        "salaklik",
        "salakligi",
        "idealizm",
        "enayi",
        "hiyar",
        "okuz",
        "lamer",
        "lamerlar",
        "moronlari",
        "kopek",
        "satanist",
        "intihar",
        "olum",
        "adet",
        "anoreksik",
        "allah",
        "allahin",
        "tanri",
        "tanrilari",
        "misin",
        "gay",
        "dallama",
        "defol",
        "fasizm",
        "kizim",
        "kiz",
        "kiz",
        "hatunlar",
        "kadinlar",
        "sehadet",
        "kusmuk",
        "kusmuque",
        "kusmak",
        "ishal",
        "igrenc",
        "iirenc",
        "sapiksal",
        "terlikler",
        "imam",
        "sosyalizm",
        "kapitalizm",
        "materyalizm",
        "bra",
        "bacak",
        "estetigi",
        "disisi",
        "erkegi",
        "kadin",
        "raki",
        "vodka",
        "sarap",
        "sigara",
        "camel",
        "tekel",
        "sarhosken",
        "kufur",
        "bayan",
        "yakisikli",
        "sucks",
        "kasimpasa",
        "ebe",
        "japonlar",
        "yamultulmus",
        "piskopatlasmayin",
        "fransizlar",
        "ego",
        "sinir",
        "hastalik",
        "hastasiyim",
        "bozuk",
        "virusu",
        "zoban",
        "armagedda",
        "clairvoyant",
        "mahir",
        "erdener",
        "orcun",
        "disqfobi",
        "kafayi",
        "kafa",
        "guzin",
        "kodum",
        "sokma",
        "opeyim",
    ]
)


def printable(title: str) -> bool:
    return HIDDEN_WORDS.isdisjoint(title.split())


def font_bytes(path: Path, text: str, weight: int | None = None) -> bytes:
    font = TTFont(path)
    if weight is not None and "fvar" in font:
        font = instantiateVariableFont(font, {"wght": weight})
    options = subset.Options()
    options.hinting = False
    options.layout_features = ["kern"]
    options.name_IDs = [0, 1, 2, 13, 14]  # telif ve lisans kayıtları kalsın
    subsetter = subset.Subsetter(options)
    subsetter.populate(text=text)
    subsetter.subset(font)
    font.flavor = None
    buffer = io.BytesIO()
    font.save(buffer)
    return buffer.getvalue()


def c_bytes(name: str, data: bytes) -> str:
    rows = [",".join(str(b) for b in data[i : i + 32]) for i in range(0, len(data), 32)]
    return f"static const unsigned char {name}[{len(data)}] = {{\n" + ",\n".join(rows) + "\n};\n"


def main() -> None:
    universe = json.loads((ROOT / "site/data/universe.json").read_text(encoding="utf-8"))
    nodes, edges = universe["nodes"], universe["edges"]
    index = {node["id"]: i for i, node in enumerate(nodes)}
    titles: list[str] = []
    rows: list[str] = []
    for node in nodes:
        title = node.get("title")
        slot = -1
        if title and printable(title):
            slot = len(titles)
            titles.append(title)
        radius = 0 if node.get("ghost") else round(node["r"] * 2)
        rows.append(
            f"{{{round(node['x'] * 2)},{round(node['y'] * 2)},{radius},{slot},{int(bool(title))}}}"
        )
    links = [f"{{{index[s]},{index[t]}}}" for s, t in edges if s != t]
    charset = "".join(
        sorted(set("".join(titles)) | set("abcdefghijklmnopqrstuvwxyz0123456789 ()[]:;.,*+-=<>/|#"))
    )

    parts = [
        "/* Bu dosya uretim/veri_uret.py tarafından üretildi; elle değiştirmeyin. */\n#pragma once\n",
        "typedef struct { short x2, y2, r2, title; unsigned char titled; } EvNode; /* x2 = 2·x (PostScript birimi) */\n",
        "typedef struct { unsigned short a, b; } EvEdge;\n",
        f"#define EV_NODES {len(nodes)}\n#define EV_EDGES {len(links)}\n#define EV_TITLES {len(titles)}\n",
        "static const EvNode ev_nodes[EV_NODES] = {\n"
        + ",\n".join(", ".join(rows[i : i + 8]) for i in range(0, len(rows), 8))
        + "\n};\n",
        "static const EvEdge ev_edges[EV_EDGES] = {\n"
        + ",\n".join(", ".join(links[i : i + 12]) for i in range(0, len(links), 12))
        + "\n};\n",
        "static const char *const ev_titles[EV_TITLES] = {\n"
        + ",\n".join(json.dumps(t, ensure_ascii=True) for t in titles)
        + "\n};\n",
        c_bytes("ev_font_sans", font_bytes(ROOT / "site/fonts/source-sans-3.woff", charset, 600)),
        c_bytes("ev_font_2002", font_bytes(SANS_2002, charset)),
        c_bytes("ev_font_mono", font_bytes(MONO, charset)),
    ]
    OUT.write_text("\n".join(parts), encoding="utf-8")
    hidden = sum(1 for n in nodes if n.get("title")) - len(titles)
    print(
        f"{OUT.name}: {len(nodes)} düğüm, {len(links)} bkz, {len(titles)} başlık ({hidden} başlığın adı gizlendi), {OUT.stat().st_size // 1024} KB"
    )


if __name__ == "__main__":
    main()
