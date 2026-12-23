"""Çözünürlükten bağımsız (vektörel) sürümler: wallpapers/vektorel/*.svg

    python wallpapers/uretim/svg_uret.py

Yerleşim C çekirdeğinden gelir, yani videolarla aynıdır. Animasyon saf CSS'tir: betik yoktur ve
işletim sisteminde "hareketi azalt" seçiliyse (prefers-reduced-motion) bütünüyle durur.
"""

from __future__ import annotations

import base64
import io
import json
import random
import subprocess
from xml.sax.saxutils import escape

import uret
from fontTools.ttLib import TTFont
from veri_uret import MONO, ROOT, SANS_2002, font_bytes

OUT = uret.WALLPAPERS / "vektorel"
SHAPES = {"yatay": (1920, 1080, 1.1, 0), "dikey": (440, 956, 1.0, 1)}
CYCLE = 24  # saniye: videodan yavaş, daha az pil

STYLE = {
    "eksi-gece": {
        "bg": "#0d100e",
        "star": "#8d9689",
        "node": "#81c14b",
        "edge": "#81c14b",
        "ea": 0.21,
        "label": "#cfd6c8",
        "la": 0.74,
        "hot": "#9ddb63",
        "text": "#ffffff",
        "dot": "#f4ffe4",
    },
    "eksi-gunduz": {
        "bg": "#e6eadf",
        "star": "#8b9484",
        "node": "#4b8a2c",
        "edge": "#4b8a2c",
        "ea": 0.26,
        "label": "#3a4435",
        "la": 0.86,
        "hot": "#2f7a1c",
        "text": "#10190b",
        "dot": "#174d0a",
    },
    "2002": {
        "bg": "#000000",
        "star": "#d8d8d8",
        "node": "#e8e8e8",
        "edge": "#008a00",
        "ea": 0.62,
        "label": "#e8d800",
        "la": 0.72,
        "hot": "#35f04a",
        "text": "#fff64a",
        "dot": "#ffffff",
    },
    "matrix": {
        "bg": "#000000",
        "star": "#2f8f52",
        "node": "#46d67d",
        "edge": "#1f9c50",
        "ea": 0.25,
        "label": "#9af0b8",
        "la": 0.70,
        "hot": "#4fe88a",
        "text": "#eafff1",
        "dot": "#f2fff6",
    },
}


def embedded_font(look: str, text: str) -> tuple[str, str]:
    chars = "".join(sorted(set(text)))
    if look == "matrix":
        data = font_bytes(MONO, chars)
    elif look == "2002":
        data = font_bytes(SANS_2002, chars)
    else:
        data = font_bytes(ROOT / "site/fonts/source-sans-3.woff", chars, 600)
    font = TTFont(io.BytesIO(data))
    font.flavor = "woff2"
    buffer = io.BytesIO()
    font.save(buffer)
    fallback = "monospace" if look == "matrix" else "sans-serif"
    return base64.b64encode(buffer.getvalue()).decode(), fallback


def num(value: float) -> str:
    return f"{value:.1f}".rstrip("0").rstrip(".")


def dots(nodes: list, color: str, opacity: float) -> str:
    """Daireler: uzunluğu sıfır, ucu yuvarlak çizgiler. Binlerce <circle> yerine birkaç <path>."""
    groups: dict[str, list[str]] = {}
    for _, x, y, r, _ in nodes:
        groups.setdefault(num(max(r, 0.6) * 2), []).append(f"M{num(x)} {num(y)}h0")
    return "".join(
        f'<path d="{"".join(d)}" stroke="{color}" stroke-width="{w}" stroke-linecap="round" opacity="{opacity}"/>'
        for w, d in groups.items()
    )


def rain(layout: dict, style: dict) -> tuple[str, str, str]:
    """Kod yağmuru: harfler sabittir, üstlerinde zemin renginde bir perde aşağı kayar."""
    rng, width, height, dpr = random.Random(2002), layout["w"], layout["h"], layout["dpr"]
    words = [label["t"] for label in layout["labels"]]
    column, row, parts = 23 * dpr, 17 * dpr, []
    for i in range(int(width / column) + 1):
        text = ""
        while len(text) * row < height:
            text += rng.choice(words) + " "
        letters = [(c, j) for j, c in enumerate(text) if c != " " and j * row < height + row]
        x = i * column + 2 * dpr
        ys = " ".join(num(13 * dpr + j * row) for _, j in letters)
        glyphs = escape("".join(c for c, _ in letters))
        xs = " ".join([num(x)] * len(letters))
        span, delay = rng.uniform(9, 17), rng.uniform(0, 17)
        parts.append(
            f'<text x="{xs}" y="{ys}" opacity="{rng.uniform(0.35, 0.8):.2f}">{glyphs}</text>'
            f'<rect class="r" x="{num(x - 2 * dpr)}" y="{num(-2 * height)}" width="{num(column)}" height="{num(3 * height)}" style="animation-duration:{span:.1f}s;animation-delay:-{delay:.1f}s"/>'
        )
    gradient = (
        f'<linearGradient id="p" x2="0" y2="1"><stop offset="0" stop-color="{style["bg"]}"/><stop offset=".45" stop-color="{style["bg"]}"/>'
        f'<stop offset=".63" stop-color="{style["bg"]}" stop-opacity="0"/><stop offset=".635" stop-color="{style["bg"]}"/><stop offset="1" stop-color="{style["bg"]}"/></linearGradient>'
    )
    css = f".r{{fill:url(#p);animation:r linear infinite}}@keyframes r{{from{{transform:translateY({num(-0.35 * height)}px)}}to{{transform:translateY({num(1.75 * height)}px)}}}}"
    return (
        gradient,
        f'<g font-size="{num(14 * dpr)}" fill="{style["hot"]}">{"".join(parts)}</g>',
        css,
    )


def build(look: str, shape: str) -> str:
    width, height, dpr, quiet = SHAPES[shape]
    command = [
        str(uret.RENDERER),
        look,
        str(width),
        str(height),
        str(dpr),
        str(quiet),
        "12",
        "yerlesim",
        "0",
    ]
    layout = json.loads(subprocess.run(command, capture_output=True, check=True, text=True).stdout)
    style, labels = STYLE[look], {label["n"]: label for label in layout["labels"]}
    place = {n[0]: n for n in layout["nodes"]}
    linked = {i for a, b, *_ in layout["edges"] for i in (a, b)}
    stars = [n for n in layout["nodes"] if n[0] not in linked and not n[4]]
    others = [n for n in layout["nodes"] if n[0] in linked or n[4]]
    edges = "".join(
        f"M{num(x0)} {num(y0)}L{num(x1)} {num(y1)}" for _, _, x0, y0, x1, y1 in layout["edges"]
    )
    font, fallback = embedded_font(look, "".join(label["t"] for label in layout["labels"]) + " ")

    def text(label: dict, css: str = "") -> str:
        return f'<text x="{label["x"] + 1}" y="{num(label["y"] + label["s"] * 0.95)}" font-size="{num(label["s"])}"{css}>{escape(label["t"])}</text>'

    still = "".join(text(label) for label in layout["labels"] if label["k"])
    scenes = []
    count = len(layout["scenes"])
    for i, scene in enumerate(layout["scenes"]):
        source = place.get(scene["n"])
        if not source:
            continue
        targets = [place[t] for t in scene["to"] if t in place][:40]
        delay = -CYCLE + i * CYCLE / count
        lines = "".join(
            f"M{num(source[1])} {num(source[2])}L{num(t[1])} {num(t[2])}" for t in targets
        )
        packets = "".join(
            f'<circle class="k" cx="{num(source[1])}" cy="{num(source[2])}" r="{num(2.2 * dpr)}" style="--x:{num(t[1] - source[1])}px;--y:{num(t[2] - source[2])}px;animation-delay:{delay + j % 5 * 0.12:.2f}s"/>'
            for j, t in enumerate(targets[:16])
        )
        names = "".join(
            text(labels[n]) for n in [scene["n"], *(t[0] for t in targets)] if n in labels
        )
        strength = max(0.4, min(0.85, 1.0 - 0.012 * len(targets)))
        scenes.append(
            f'<g class="s{" f" if i == 0 else ""}" style="animation-delay:{delay:.2f}s"><path d="{lines}" stroke="{style["hot"]}" stroke-width="{num(1.4 * dpr)}" opacity="{strength:.2f}"/>'
            f'<circle cx="{num(source[1])}" cy="{num(source[2])}" r="{num(source[3] + dpr)}" fill="{style["hot"]}"/><g fill="{style["text"]}" class="h">{names}</g></g>{packets}'
        )
    gradient = falling = rain_css = ""
    if look == "matrix":
        gradient, falling, rain_css = rain(layout, style)
    on = 100 * min(0.9, 1.5 / count)
    css = (
        f"@font-face{{font-family:u;src:url(data:font/woff2;base64,{font})}}text{{font-family:u,{fallback}}}"
        f".h{{paint-order:stroke;stroke:{style['bg']};stroke-width:{num(4 * dpr)}px;stroke-linejoin:round;stroke-opacity:.85}}"
        f".s{{opacity:0;animation:s {CYCLE}s linear infinite}}.k{{opacity:0;fill:{style['dot']};animation:k {CYCLE}s linear infinite}}"
        f"@keyframes s{{0%{{opacity:0}}{on * 0.22:.1f}%{{opacity:1}}{on * 0.75:.1f}%{{opacity:1}}{on:.1f}%,100%{{opacity:0}}}}"
        f"@keyframes k{{0%,{on * 0.12:.1f}%{{opacity:0;transform:none}}{on * 0.18:.1f}%{{opacity:1}}{on * 0.55:.1f}%{{opacity:1}}{on * 0.6:.1f}%{{opacity:0;transform:translate(var(--x),var(--y))}}100%{{opacity:0;transform:translate(var(--x),var(--y))}}}}"
        f"{rain_css}"
        "@media(prefers-reduced-motion:reduce){.s,.k,.r{animation:none}.s.f{opacity:1}}"
    )
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" preserveAspectRatio="xMidYMid slice" fill="none">'
        f"<title>ekşi universe · {look}</title><desc>2002 bkz evreni. Kişisel kullanım içindir. Veri: Sedat Kapanoğlu (ssg).</desc>"
        f'<style>{css}</style><defs>{gradient}</defs><rect width="{width}" height="{height}" fill="{style["bg"]}"/>{falling}'
        f'<path d="{edges}" stroke="{style["edge"]}" stroke-width="{num(dpr)}" opacity="{style["ea"]}"/>'
        f"{dots(stars, style['star'], 0.3)}{dots(others, style['node'], 0.9)}"
        f'<g fill="{style["label"]}" opacity="{style["la"]}" class="h">{still}</g>{"".join(scenes)}</svg>\n'
    )


def main() -> None:
    uret.build()
    OUT.mkdir(exist_ok=True)
    for look in STYLE:
        for shape in SHAPES:
            path = OUT / f"{look}-{shape}.svg"
            path.write_text(build(look, shape), encoding="utf-8")
            print(f"{path.name}: {path.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
