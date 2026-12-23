"""Üretilen her dosyayı ölçer; sonuçları wallpapers/denetim-raporu.md ve .json olarak yazar.

    python wallpapers/uretim/denetle.py
    python wallpapers/uretim/denetle.py --yalniz studio   (yalnızca bu dosyalar; rapor güncellenir)

Her video için: ölçü, fps, kodek, süre, sessizlik, Samsung sınırları (15 sn, 100 MB), hızlı başlangıç.
Her görünüm ve ölçü için bir kez tam çözülerek: döngü dikişi, kamera hareketi, parlama (WCAG 2.3.1),
aşırı parlak alan, renk körlüğü benzetimi ve kod çözme yükü.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
from collections.abc import Iterator
from pathlib import Path

import numpy as np
import uret

CODECS = {"h264": "h264", "hevc": "hevc", "av1": "av1"}
# Machado ve ark. (2009), tam şiddet; doğrusal RGB üzerinde
DEFICIENCIES = {
    "protanopi": [
        [0.152286, 1.052583, -0.204868],
        [0.114503, 0.786281, 0.099216],
        [-0.003882, -0.048116, 1.051998],
    ],
    "döteranopi": [
        [0.367322, 0.860646, -0.227968],
        [0.280085, 0.672501, 0.047413],
        [-0.011820, 0.042940, 0.968881],
    ],
    "tritanopi": [
        [1.255528, -0.076749, -0.178779],
        [-0.078411, 0.930809, 0.147602],
        [0.004733, 0.691367, 0.303900],
    ],
    "tam renk körlüğü": [[0.2126, 0.7152, 0.0722]] * 3,
}
DARK = {"eksi-gece", "2002", "matrix"}


def linear(rgb: np.ndarray) -> np.ndarray:
    c = np.asarray(rgb, dtype=np.float32) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def luminance(rgb: np.ndarray) -> np.ndarray:
    return linear(rgb) @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)


def probe(path: Path) -> dict:
    fields = "stream=codec_type,codec_name,width,height,r_frame_rate,pix_fmt,nb_read_packets:format=duration,size"
    command = [
        "ffprobe",
        "-v",
        "error",
        "-count_packets",
        "-show_entries",
        fields,
        "-of",
        "json",
        str(path),
    ]
    return json.loads(subprocess.run(command, capture_output=True, check=True, text=True).stdout)


def check_header(profile: uret.Profile, look: str, fps: int, seconds: int) -> dict:
    path = profile.video(look, fps)
    data = probe(path)
    video = data["streams"][0]
    size, duration = int(data["format"]["size"]), float(data["format"]["duration"])
    problems = []
    if len(data["streams"]) != 1:
        problems.append("ses ya da fazladan akış var")
    if (video["width"], video["height"]) != (profile.width, profile.height):
        problems.append(f"ölçü {video['width']}x{video['height']}")
    if video["r_frame_rate"] != f"{fps}/1":
        problems.append(f"fps {video['r_frame_rate']}")
    if video["codec_name"] != CODECS[profile.codec]:
        problems.append(f"kodek {video['codec_name']}")
    if int(video["nb_read_packets"]) != fps * seconds:
        problems.append(f"{video['nb_read_packets']} kare")
    if video["pix_fmt"] != "yuv420p":
        problems.append(video["pix_fmt"])
    if abs(duration - seconds) > 0.05 or duration >= 15 or size >= 100_000_000:
        problems.append("Samsung sınırı ya da süre")
    if path.suffix == ".mp4":
        head = path.read_bytes()[:200_000]
        if b"moov" not in head:
            problems.append("moov başta değil")
    seam, usual = (0.0, 0.0) if problems else seam_error(path, profile, fps * seconds)
    # Küçük ekranda olağan hareket zaten %1'i geçebilir; o zaman ölçü sıradan karelerdir
    if seam >= max(1.0, usual):
        problems.append("döngü dikişi")
    return {
        "dosya": str(path.relative_to(uret.WALLPAPERS)),
        "boyut": size,
        "gorunum": look,
        "fps": fps,
        "dikis": seam,
        "olagan_degisim": usual,
        "sorunlar": problems,
    }


def frames(path: Path, width: int, height: int, step: int = 1) -> Iterator[np.ndarray]:
    """Kareleri küçültülmüş gri/renkli olarak okur."""
    select = f"framestep={step}," if step > 1 else ""
    command = [
        "ffmpeg",
        "-v",
        "error",
        "-i",
        str(path),
        "-vf",
        f"{select}scale={width}:{height}:flags=area",
        "-pix_fmt",
        "rgb24",
        "-f",
        "rawvideo",
        "-",
    ]
    with subprocess.Popen(command, stdout=subprocess.PIPE, bufsize=1 << 22) as process:
        assert process.stdout is not None
        while len(raw := process.stdout.read(width * height * 3)) == width * height * 3:
            yield np.frombuffer(raw, np.uint8).reshape(height, width, 3)


def count_flashes(series: np.ndarray, fps: int, height: int, width: int) -> tuple[int, float]:
    """Saniyede en çok kaç yanıp sönme var; üçten çok yanıp sönen noktalar ne kadar yer kaplıyor?

    WCAG 2.3.1: %10'dan fazla bağıl parlaklık değişiminde karşıt çift bir "parlama"dır. Saniyede üçten
    çok parlama ancak görüş alanının (ekranın üçte biri × üçte biri) dörtte birinden küçükse güvenlidir.
    """
    count, cells = series.shape
    turns = np.zeros((count, cells), dtype=bool)
    anchor, direction = series[0].copy(), np.zeros(cells, dtype=np.int8)
    for i in range(1, count):
        delta = series[i] - anchor
        up, down = delta >= 0.1, delta <= -0.1
        turns[i] = (up & (direction < 0)) | (down & (direction > 0))
        moved = up | down
        direction = np.where(up, 1, np.where(down, -1, direction)).astype(np.int8)
        extend = ((direction > 0) & (series[i] > anchor)) | ((direction < 0) & (series[i] < anchor))
        anchor = np.where(moved | extend, series[i], anchor)
    rolling = np.cumsum(turns, axis=0)
    window = rolling.copy()
    window[fps:] -= rolling[:-fps]
    pairs = window // 2
    risky = (pairs > 3).max(axis=0).reshape(height, width).astype(np.float64)
    box_h, box_w = max(1, height // 3), max(1, width // 3)
    total = np.pad(risky.cumsum(0).cumsum(1), ((1, 0), (1, 0)))
    share = (
        total[box_h:, box_w:]
        - total[:-box_h, box_w:]
        - total[box_h:, :-box_w]
        + total[:-box_h, :-box_w]
    ) / (box_h * box_w)
    return int(pairs.max()), float(share.max())


def analyse(profile: uret.Profile, look: str) -> dict:
    """60 fps sürümü baştan sona çözer."""
    path = profile.video(look, 60)
    width = (
        240
        if profile.width >= profile.height
        else max(2, round(240 * profile.width / profile.height) // 2 * 2)
    )
    height = max(2, round(width * profile.height / profile.width) // 2 * 2)
    stack = np.stack(list(frames(path, width, height)))
    light = luminance(stack.reshape(len(stack), -1, 3))
    flashes, area = count_flashes(light, 60, height, width)
    still = float(((light.max(axis=0) - light.min(axis=0)) < 0.03).mean())
    # Kamera sabitse her karenin kendi içindeki durağan bölümü ilk kareyle aynı yerde durur
    drift = max(shift(light[0], light[i], height, width) for i in range(60, len(light), 60))
    return {
        "parlama": flashes,
        "parlama_alani": round(area * 100, 2),
        "ortalama_parlaklik": round(float(light.mean()) * 100, 2),
        "parlak_alan": round(float((light > 0.85).mean()) * 100, 3),
        "duragan": round(still * 100, 1),
        "kamera_kaymasi": drift,
    }


def seam_error(path: Path, profile: uret.Profile, frames_total: int) -> tuple[float, float]:
    """Tam çözünürlükte 10/255'ten çok değişen piksellerin yüzdesi.

    (son kare → ilk kare, art arda iki olağan kare)
    """
    last = frames_total - 1
    command = [
        *["ffmpeg", "-v", "error", "-i", str(path)],
        *["-vf", f"select='eq(n,0)+eq(n,{last - 1})+eq(n,{last})'", "-fps_mode", "passthrough"],
        *["-pix_fmt", "gray", "-f", "rawvideo", "-"],
    ]
    raw = subprocess.run(command, capture_output=True, check=True).stdout
    shape = (3, profile.height, profile.width)
    first, before, end = np.frombuffer(raw, np.uint8).reshape(shape).astype(np.int16)

    def changed(a: np.ndarray, b: np.ndarray) -> float:
        return round(float((np.abs(a - b) > 10).mean()) * 100, 3)

    return changed(end, first), changed(before, end)


def shift(a: np.ndarray, b: np.ndarray, height: int, width: int) -> int:
    fa, fb = (
        np.fft.rfft2(a.reshape(height, width) - a.mean()),
        np.fft.rfft2(b.reshape(height, width) - b.mean()),
    )
    cross = fa * np.conj(fb)
    peak = np.fft.irfft2(cross / (np.abs(cross) + 1e-9), s=(height, width))
    y, x = np.unravel_index(int(peak.argmax()), peak.shape)
    return int(max(min(y, height - y), min(x, width - x)))


def palettes() -> dict[str, dict[str, np.ndarray]]:
    """Renkler ve saydamlıklar C çekirdeğinden okunur; ekranda göründükleri gibi zemine karıştırılır."""
    source = (uret.CORE / "evren.c").read_text(encoding="utf-8")
    result = {}
    for block in re.findall(r"\[EV_\w+\] = \{(.*?)\},\n(?=  \[|\};)", source, re.S):
        name = re.search(r'"([^"]+)"', block)
        assert name
        colors = [
            np.array([int(h[i : i + 2], 16) for i in (0, 2, 4)], dtype=float)
            for h in re.findall(r"RGB\(0x(\w{6})\)", block)
        ]
        alphas = [float(a) for a in re.findall(r"(\d\.\d+)f", re.sub(r"RGB\(.*?\)", "", block))]
        background, _, _, titled, edge, label, active_edge, active_label, packet, _ = colors
        mix = lambda c, a, b=background: b + (c - b) * a  # noqa: E731
        result[name[1]] = {
            "zemin": background,
            "çizgi": mix(edge, alphas[1]),
            "yanan çizgi": mix(active_edge, alphas[3]),
            "düğüm": titled,
            "yazı": mix(label, alphas[2]),
            "yanan yazı": active_label,
            "ışık": packet,
        }
    return result


def contrast(a: np.ndarray, b: np.ndarray) -> float:
    la, lb = float(luminance(a)), float(luminance(b))
    return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)


def simulate(color: np.ndarray, matrix: list) -> np.ndarray:
    value = np.clip(np.array(matrix) @ linear(color), 0, 1)
    return np.where(value <= 0.0031308, value * 12.92, 1.055 * value ** (1 / 2.4) - 0.055) * 255


def color_blindness() -> dict:
    """Her renk körlüğü türünde kontrast oranları (WCAG: yazı ≥ 4,5; grafik öğesi ≥ 3)."""
    needs = [
        ("yazı", "zemin", 4.5),
        ("yanan yazı", "zemin", 4.5),
        ("düğüm", "zemin", 3.0),
        ("yanan çizgi", "zemin", 3.0),
        ("yanan çizgi", "çizgi", 2.0),
        ("ışık", "çizgi", 3.0),
    ]
    table = {}
    for look, colors in palettes().items():
        table[look] = {}
        for kind, matrix in {"normal": np.eye(3).tolist(), **DEFICIENCIES}.items():
            seen = {k: simulate(v, matrix) for k, v in colors.items()}
            table[look][kind] = {
                f"{a} / {b}": (round(contrast(seen[a], seen[b]), 1), least) for a, b, least in needs
            }
    return table


def decode_cost(path: Path, frames_total: int) -> float:
    """Tek çekirdekte, donanım hızlandırma olmadan kare başına işlemci süresi (ms). Yalnızca karşılaştırma içindir."""
    before = os.times()
    subprocess.run(
        ["ffmpeg", "-v", "error", "-threads", "1", "-i", str(path), "-f", "null", "-"], check=True
    )
    after = os.times()
    used = (
        after.children_user - before.children_user + after.children_system - before.children_system
    )
    return round(used * 1000 / frames_total, 2)


def number(value: float) -> str:
    return f"{value:g}".replace(".", ",")


def by_look(videos: list[dict]) -> list[tuple[tuple[str, int], list[dict]]]:
    groups: dict[tuple[str, int], list[dict]] = {}
    for video in videos:
        groups.setdefault((video["gorunum"], video["fps"]), []).append(video)
    return list(groups.items())


def write_markdown(report: dict, failed: list) -> None:
    """Ölçümlerin okunur özeti."""
    videos, pictures = report["videolar"], report["goruntu"]
    total = sum(v["boyut"] for v in videos) / 1e9
    biggest = max(videos, key=lambda v: v["boyut"])
    lines = [
        "# Denetim raporu",
        "",
        "`python wallpapers/uretim/denetle.py` çıktısıdır; elle düzenlenmez.",
        "",
        f"**Sonuç:** {'hepsi geçti' if not failed else f'{len(failed)} sorun var'}. "
        f"{len(videos)} video (toplam {number(round(total, 1))} GB) denetlendi; en büyüğü "
        f"`{biggest['dosya']}`, {biggest['boyut'] / 1e6:.0f} MB.",
        "",
        "Her videoda ölçü, kare hızı, kare sayısı, süre, kodek, renk biçimi, sessizlik ve hızlı "
        "başlangıç denetlendi. Ölçümler dosyalar üzerinde yapıldı, gerçek cihazlarda değil.",
        "",
        "## Döngü",
        "",
        "Son kareden ilk kareye geçerken parlaklığı gözle seçilebilecek kadar (10/255'ten çok) "
        "değişen piksellerin payı; yanında, art arda iki sıradan kare arasındaki aynı ölçü. "
        "Her satır o görünümdeki bütün dosyaların en kötüsüdür. Sınır %1; sıradan karelerde "
        "bundan çok piksel değişiyorsa (saat ekranları) sınır odur.",
        "",
        "| Görünüm | fps | Döngü başı (en kötü) | Sıradan kareler (en çok) |",
        "| --- | --- | --- | --- |",
        *(
            f"| {look} | {fps} | %{number(max(v['dikis'] for v in group))} "
            f"| %{number(max(v['olagan_degisim'] for v in group))} |"
            for (look, fps), group in by_look(videos)
        ),
        "",
        "## Görüntü",
        "",
        "- **Parlama:** bir noktanın saniyede en çok kaç kez yanıp söndüğü (WCAG 2.3.1 sınırı 3); "
        "üçü aşan noktalar varsa görüş alanındaki payı %25'in altında olmalı.",
        "- **Kamera:** kareler arasında haritanın kayması, piksel. Olması gereken 0.",
        "- **Parlak alan:** bağıl parlaklığı %85'i aşan yüzey. Koyu görünümlerde sınır %0,5.",
        "",
        "| Ölçü ve görünüm | Parlama | Parlama alanı | Kamera "
        "| Ortalama parlaklık | Parlak alan | Durağan yüzey |",
        "| --- | --- | --- | --- | --- | --- | --- |",
    ]
    for name, p in pictures.items():
        cells = [
            name,
            str(p["parlama"]),
            f"%{number(p['parlama_alani'])}",
            str(p["kamera_kaymasi"]),
            f"%{number(p['ortalama_parlaklik'])}",
            f"%{number(p['parlak_alan'])}",
            f"%{number(p['duragan'])}",
        ]
        lines.append(f"| {' | '.join(cells)} |")
    kinds = list(next(iter(report["renk_korlugu"].values())))
    lines += [
        "",
        "## Renk körlüğü",
        "",
        "Machado ve ark. (2009) benzetimiyle, tam şiddette kontrast oranları (:1). Haritanın "
        "normal bölgesi içindir; saatin altındaki kısılmış bölgede yazılar bilerek soluktur.",
        "",
        f"| Görünüm | Renk çifti | Sınır | {' | '.join(kinds)} |",
        f"| --- | --- | --- |{' --- |' * len(kinds)}",
    ]
    for look, table in report["renk_korlugu"].items():
        for pair, (_, least) in table["normal"].items():
            values = " | ".join(number(table[kind][pair][0]) for kind in kinds)
            lines.append(f"| {look} | {pair} | {number(least)} | {values} |")
    lines += [
        "",
        "## Pil: 60 ve 30 fps",
        "",
        "Tek işlemci çekirdeğinde, donanım hızlandırma olmadan kare başına çözme süresi. Cihazlar "
        "videoyu donanımla çözer; mutlak değerler değil, aradaki oran anlamlıdır.",
        "",
        "| Dosya | 60 fps (ms/kare) | 30 fps (ms/kare) | 30 fps'in saniyelik işi |",
        "| --- | --- | --- | --- |",
    ]
    for name, cost in report["kod_cozme_ms"].items():
        saved = round((1 - cost["30"] * 30 / (cost["60"] * 60)) * 100)
        lines.append(f"| {name} | {number(cost['60'])} | {number(cost['30'])} | %{saved} daha az |")
    target = uret.WALLPAPERS / "denetim-raporu.md"
    target.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description="Üretilen duvar kağıtlarını ölçer.")
    parser.add_argument("--yalniz", default="", help="klasör yolunda geçen metin")
    only = parser.parse_args().yalniz
    catalog, every = uret.load_catalog()
    profiles = [p for p in every if only in p.path]
    seconds, looks = catalog["dongu_saniye"], catalog["gorunumler"]
    target = uret.WALLPAPERS / "denetim-raporu.json"
    old = json.loads(target.read_text(encoding="utf-8")) if only else {}
    headers = [
        check_header(p, look, fps, seconds) for p in profiles for look in looks for fps in (60, 30)
    ]
    fresh = {h["dosya"]: h for h in headers}
    headers = [fresh.pop(h["dosya"], h) for h in old.get("videolar", [])] + list(fresh.values())
    bad = [h for h in headers if h["sorunlar"]]
    print(f"{len(headers)} video başlığı denetlendi, {len(bad)} sorunlu", flush=True)

    pictures = old.get("goruntu", {})
    seen: set[tuple[int, int]] = set()
    for profile in sorted(profiles, key=lambda p: p.width * p.height):
        if (profile.width, profile.height) in seen:
            continue
        seen.add((profile.width, profile.height))
        for look in looks:
            result = analyse(profile, look)
            limits = [
                (result["parlama"] <= 3 or result["parlama_alani"] < 25, "parlama"),
                (look not in DARK or result["parlak_alan"] < 0.5, "aşırı parlak alan"),
                (result["ortalama_parlaklik"] < 85, "çok parlak"),
                (result["kamera_kaymasi"] == 0, "kamera kayıyor"),
            ]
            result["sorunlar"] = [name for ok, name in limits if not ok]
            pictures[f"{profile.width}x{profile.height} {look}"] = result
            print(f"{profile.width}x{profile.height} {look}: {result}", flush=True)

    vision = color_blindness()
    weak = [
        f"{look} {kind} {pair}: {value} < {least}"
        for look, kinds in vision.items()
        for kind, pairs in kinds.items()
        for pair, (value, least) in pairs.items()
        if value < least
    ]
    print("renk körlüğü:", weak or "bütün oranlar sınırın üstünde", flush=True)

    cost = old.get("kod_cozme_ms", {})
    for path in (
        "windows/masaustu/full-hd-1920x1080",
        "linux/masaustu/full-hd-1920x1080",
        "windows/masaustu/4k-uhd-3840x2160",
        "linux/masaustu/4k-uhd-3840x2160",
        "android/akilli-telefon/galaxy-s26-ultra-1440x3120",
    ):
        for profile in (p for p in profiles if p.path == path):
            for look in looks:
                cost[f"{path} {look}"] = {
                    str(fps): decode_cost(profile.video(look, fps), fps * seconds)
                    for fps in (60, 30)
                }
    report = {
        "videolar": headers,
        "goruntu": pictures,
        "renk_korlugu": vision,
        "kod_cozme_ms": cost,
    }
    target.write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    failed = bad + [k for k, v in pictures.items() if v["sorunlar"]] + weak
    write_markdown(report, failed)
    print("SONUÇ:", failed or "hepsi geçti", flush=True)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
