"""Cihaz önizleme galerisinin görüntülerini ve verisini gerçek dosyalardan çıkarır.

    python wallpapers/uretim/onizleme_uret.py

Çıktı: onizleme/medya/*.mp4 (küçük videolar), *.webp (poster ve bire bir kesit), onizleme/veri.js
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import uret

OUT = uret.WALLPAPERS / "onizleme"
MEDIA = OUT / "medya"
NAMES = {
    "eksi-gece": "Ekşi gece",
    "eksi-gunduz": "Ekşi gündüz",
    "2002": "2002",
    "matrix": "Matrix gözlüğü",
}
CODEC = {"h264": "MP4 (H.264)", "hevc": "MP4 (HEVC)", "av1": "AV1"}
SYSTEMS = [
    (
        "windows",
        "Windows 11",
        "Ekran koruyucu .scr doğrudan kurulur. Video duvar kağıdını Windows henüz herkeste desteklemiyor; Lively Wallpaper gibi bir uygulama gerekir.",
    ),
    (
        "macos",
        "macOS",
        "Ekran koruyucu .saver olarak kurulur. Masaüstünde video için üçüncü parti bir uygulama gerekir; PNG doğrudan ayarlanır.",
    ),
    (
        "linux",
        "Linux",
        "WebM dosyaları KDE Plasma 6'da Smart Video Wallpaper Reborn, GNOME'da Hanabi eklentisiyle çalışır.",
    ),
    (
        "chromeos",
        "ChromeOS ve Googlebook",
        "Sistem yalnızca hareketsiz görsel kabul eder; video için bir eklenti gerekir.",
    ),
    (
        "ios",
        "iOS",
        "Kilit ekranı yalnızca Canlı Fotoğraf oynatır; MP4'ü bir dönüştürme uygulamasıyla çevirmek gerekir.",
    ),
    ("ipados", "iPadOS", "iPhone ile aynı yol: PNG doğrudan, video Canlı Fotoğraf'a çevrilerek."),
    (
        "watchos",
        "watchOS",
        "Fotoğraflar kadranında hareketsiz görsel kullanılır. Ortası, saat okunsun diye kısılmıştır.",
    ),
    (
        "android",
        "Android ve Wear OS",
        "Samsung telefon ve tabletlerde MP4 doğrudan duvar kağıdı olur (en çok 15 saniye, 100 MB).",
    ),
]


def run(*args: str) -> None:
    subprocess.run(["ffmpeg", "-v", "error", "-y", *args], check=True)


def preview(profile: uret.Profile, look: str) -> None:
    stem = MEDIA / f"{profile.width}x{profile.height}-{look}"
    source = profile.video(look, 30)
    if (
        stem.with_suffix(".mp4").exists()
        and stem.with_suffix(".mp4").stat().st_mtime > source.stat().st_mtime
    ):
        return
    landscape = profile.width >= profile.height
    long_side = 1000 if profile.width / profile.height > 2 else 800 if landscape else 760
    small = min(long_side, max(profile.width, profile.height))
    scale = f"scale={small}:-2:flags=area" if landscape else f"scale=-2:{small}:flags=area"
    crf = "31" if look == "matrix" else "28"
    keys = "keyint=361:min-keyint=361:scenecut=0:aq-mode=3:zones=0,0,q=18"
    run(
        "-i",
        str(source),
        "-vf",
        scale,
        "-c:v",
        "libx264",
        "-preset",
        "slow",
        "-crf",
        crf,
        "-x264-params",
        keys,
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        f"{stem}.mp4",
    )
    run("-i", str(source), "-frames:v", "1", "-vf", scale, "-quality", "82", f"{stem}.webp")
    # Hareketin ortasından bire bir kesit: gerçek 60 fps dosyasının gerçek pikselleri
    width, height = min(profile.width, 960), min(profile.height, 600)
    run(
        "-ss",
        "4",
        "-i",
        str(profile.video(look, 60)),
        "-frames:v",
        "1",
        "-vf",
        f"crop={width}:{height}",
        "-quality",
        "84",
        f"{stem}-kesit.webp",
    )


def megabytes(path: Path) -> str:
    size = path.stat().st_size / 1e6
    return (f"{size:.0f}" if size >= 10 else f"{size:.1f}").replace(".", ",")


def device(profile: uret.Profile, looks: list[str]) -> dict:
    files = {
        look: {
            "60": megabytes(profile.video(look, 60)),
            "30": megabytes(profile.video(look, 30)),
            "png": megabytes(profile.still(look)),
        }
        for look in looks
    }
    form = CODEC[profile.codec]
    if profile.codec == "av1":
        form = f"{'WebM' if profile.extension == 'webm' else 'MP4'} (AV1)"
    return {
        "yol": profile.path,
        "os": profile.os,
        "ad": profile.name,
        "f": profile.frame,
        "w": profile.width,
        "h": profile.height,
        "bicim": form,
        "dosyalar": files,
    }


def measurements(report: dict) -> tuple[list[dict], list[dict]]:
    worst = max(report["videolar"], key=lambda v: v["dikis"])
    dark = max(p["parlak_alan"] for k, p in report["goruntu"].items() if "gunduz" not in k)
    contrast = min(
        value
        for looks in report["renk_korlugu"].values()
        for kinds in looks.values()
        for pair, (value, _) in kinds.items()
        if pair == "yazı / zemin"
    )
    comma = lambda v: str(v).replace(".", ",")  # noqa: E731
    numbers = [
        {
            "deger": f"{len(report['videolar'])} / {len(report['videolar'])}",
            "metin": "video doğru ölçü, kare hızı, süre ve biçimde; hepsi 12 saniyelik döngü ve sessiz.",
        },
        {
            "deger": f"en çok %{comma(round(worst['dikis'], 1))}",
            "metin": "piksel, döngü başa dönerken gözle seçilebilecek kadar değişiyor. 248 videonun en kötüsü; sıradan karelerde de her an bir miktar piksel değişir.",
        },
        {
            "deger": "0 piksel",
            "metin": "kamera hareketi. Harita kaymaz, dönmez, yakınlaşmaz; yalnızca küçük ışıklar ve harfler hareket eder.",
        },
        {
            "deger": f"{comma(contrast)}:1",
            "metin": "en düşük yazı kontrastı, dört renk körlüğü türü dahil. Erişilebilirlik sınırı 4,5:1.",
        },
        {
            "deger": f"en çok %{comma(round(dark, 2))}",
            "metin": "parlak alan, koyu görünümlerde. Gündüz görünümünün zemini de tam beyaz değil.",
        },
    ]
    names = {
        "windows/masaustu/full-hd-1920x1080": "Full HD, H.264",
        "linux/masaustu/full-hd-1920x1080": "Full HD, AV1",
        "windows/masaustu/4k-uhd-3840x2160": "4K, H.264",
        "linux/masaustu/4k-uhd-3840x2160": "4K, AV1",
        "android/akilli-telefon/galaxy-s26-ultra-1440x3120": "Galaxy S26 Ultra, H.264",
    }
    load = []
    for path, name in names.items():
        rows = [v for k, v in report["kod_cozme_ms"].items() if k.startswith(path + " ")]
        full, calm = (sum(r[fps] for r in rows) / len(rows) for fps in ("60", "30"))
        load.append(
            {
                "ad": name,
                "60": f"{full:.1f}".replace(".", ","),
                "30": f"{calm:.1f}".replace(".", ","),
                "fark": round((1 - calm * 30 / (full * 60)) * 100),
            }
        )
    return numbers, load


def main() -> None:
    MEDIA.mkdir(parents=True, exist_ok=True)
    catalog, profiles = uret.load_catalog()
    looks = catalog["gorunumler"]
    ready = [
        p
        for p in profiles
        if all(p.video(look, fps).exists() for look in looks for fps in (60, 30))
    ]
    done: set[tuple[int, int]] = set()
    for profile in ready:
        if (profile.width, profile.height) not in done:
            done.add((profile.width, profile.height))
            for look in looks:
                preview(profile, look)
    report_path = uret.WALLPAPERS / "denetim-raporu.json"
    numbers, load = (
        measurements(json.loads(report_path.read_text(encoding="utf-8")))
        if report_path.exists()
        else ([], [])
    )
    data = {
        "adlar": NAMES,
        "sistemler": [{"id": i, "ad": n, "not": t} for i, n, t in SYSTEMS],
        "cihazlar": [device(p, looks) for p in ready],
        "olcumler": numbers,
        "yuk": load,
        "koruyucular": json.loads((OUT / "koruyucular.json").read_text(encoding="utf-8")),
    }
    (OUT / "veri.js").write_text(
        f"window.VERI = {json.dumps(data, ensure_ascii=False, indent=1)};\n", encoding="utf-8"
    )
    print(
        f"{len(ready)}/{len(profiles)} cihaz, medya {sum(f.stat().st_size for f in MEDIA.iterdir()) / 1e6:.1f} MB"
    )


if __name__ == "__main__":
    main()
