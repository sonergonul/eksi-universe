"""katalog.json'daki bütün duvar kağıtlarını üretir.

    python wallpapers/uretim/uret.py                      # hepsi (var olanları atlar)
    python wallpapers/uretim/uret.py --yalniz android     # yolu "android" içeren profiller
    python wallpapers/uretim/uret.py --gorunum matrix --yeniden

Gerekenler: gcc, ffmpeg (libx264, libx265, libsvtav1), Pillow.
Aynı ölçüdeki profiller (ör. Windows ve Linux 4K) kareleri bir kez çizer, her biri kendi biçiminde kodlanır.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import time
from dataclasses import dataclass
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
WALLPAPERS = HERE.parent
CORE = HERE / "cekirdek"
BUILD = HERE / "derleme"
RENDERER = BUILD / "video"

QUIET = {"akilli-telefon": 1, "katlanabilir": 1, "tablet": 2, "akilli-saat": 3}
COLOR = [
    "-pix_fmt",
    "yuv420p",
    "-colorspace",
    "bt709",
    "-color_primaries",
    "bt709",
    "-color_trc",
    "bt709",
    "-color_range",
    "tv",
]


@dataclass(frozen=True)
class Profile:
    path: str
    name: str
    os: str
    kind: str
    frame: str
    width: int
    height: int
    dpr: float
    codec: str

    @property
    def quiet(self) -> int:
        return 2 if self.frame == "katlanir-ic" else QUIET.get(self.kind, 0)

    @property
    def folder(self) -> Path:
        return WALLPAPERS / self.path

    @property
    def extension(self) -> str:
        return "webm" if self.codec == "av1" and self.os in ("linux", "chromeos") else "mp4"

    def video(self, look: str, fps: int) -> Path:
        return self.folder / f"{look}-{fps}fps.{self.extension}"

    def still(self, look: str) -> Path:
        return self.folder / f"{look}-hareketsiz.png"


def load_catalog() -> tuple[dict, list[Profile]]:
    catalog = json.loads((WALLPAPERS / "katalog.json").read_text(encoding="utf-8"))
    raw = {f"{p['os']}/{p['tur']}/{p['klasor']}": p for p in catalog["profiller"]}
    profiles = []
    for path, p in raw.items():
        size = raw[p["ayni"]] if "ayni" in p else p
        profiles.append(
            Profile(
                path,
                p["ad"],
                p["os"],
                p["tur"],
                size["cerceve"],
                size["w"],
                size["h"],
                size["dpr"],
                p["kodek"],
            )
        )
    return catalog, profiles


def build() -> None:
    BUILD.mkdir(exist_ok=True)
    sources = [CORE / "evren.c", CORE / "video.c"]
    if RENDERER.exists() and all(
        RENDERER.stat().st_mtime > f.stat().st_mtime for f in CORE.iterdir()
    ):
        return
    subprocess.run(
        [
            "gcc",
            "-std=c11",
            "-D_DEFAULT_SOURCE",
            "-O3",
            "-march=native",
            "-ffast-math",
            "-Wall",
            *map(str, sources),
            "-lm",
            "-o",
            str(RENDERER),
        ],
        check=True,
    )


def encoder(profile: Profile, look: str, fps: int, seconds: int) -> list[str]:
    """60 fps "akıcı", 30 fps "pil": yarısı kadar kare ve daha düşük veri hızı.

    Bütün döngü tek bir anahtar kareden türer. Araya başka anahtar kare girerse duran çizgiler o anda
    yeniden sıkıştırılıp hafifçe titrer. İlk kare neredeyse kayıpsızdır ve küçük farklar atılmaz; böylece
    döngünün sonu başına oturur (denetle.py "dikis" ölçümü).
    """
    whole = fps * seconds + 1
    softer = (2 if fps == 30 else 0) + (4 if look == "matrix" else 0)
    keys = f"keyint={whole}:min-keyint={whole}:scenecut=0"
    if profile.codec == "h264":
        # Yağmurda son kareler de netleşir; yoksa döngü başa dönerken harfler birden keskinleşiyor
        ending = f"/{whole - fps // 3},{whole},q=16" if look == "matrix" else ""
        exact = "psy-rd=0,0:chroma-qp-offset=-4:no-dct-decimate=1:deadzone-inter=8:pbratio=1.0"
        return [
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            str(18 + softer),
            "-bf",
            "2",
            "-x264-params",
            f"{keys}:aq-mode=3:zones=0,0,q=10{ending}:{exact}",
        ]
    if profile.codec == "hevc":
        exact = "open-gop=0:psy-rd=0:ipratio=2.0:cbqpoffs=-4:crqpoffs=-4:cutree=0"
        return [
            "-c:v",
            "libx265",
            "-preset",
            "superfast",
            "-crf",
            str(20 + softer // 2),
            "-x265-params",
            f"log-level=error:{keys}:{exact}",
            "-tag:v",
            "hvc1",
        ]
    huge = profile.width * profile.height > 20_000_000  # 8K'da pikseller çok daha küçük
    # Yağmurun küçük harfleri düşük kalitede bulanıp döngü başında birden keskinleşiyor
    crf = (24 if look == "matrix" else 30 + softer // 2) + (8 if huge else 0)
    return [
        "-c:v",
        "libsvtav1",
        "-preset",
        "11" if huge else "10",
        "-crf",
        str(crf),
        "-g",
        str(whole),
        "-svtav1-params",
        "scd=0:enable-tf=0"
        # 8K kareleri belleği doldurmasın: ileriye bakmadan, sırayla kodlanır (6 GB yerine 2 GB)
        + (":lp=2:pred-struct=1:hierarchical-levels=2" if huge else ""),
    ]


def share(
    look: str, outputs: list[tuple[Profile, int]]
) -> tuple[list[tuple[Profile, int]], list[tuple[Path, Path]]]:
    """Aynı kodek ve fps'i isteyen profillerden ilki kodlanır; ötekiler yalnızca kap değiştirir (mp4 ↔ webm)."""
    encoded: dict[tuple[str, int], tuple[Profile, int]] = {}
    copies = []
    for profile, fps in outputs:
        first = encoded.setdefault((profile.codec, fps), (profile, fps))
        if first[0] is not profile:
            copies.append((first[0].video(look, fps), profile.video(look, fps)))
    return list(encoded.values()), copies


def remux(source: Path, target: Path) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    partial = target.with_name(f".yarim-{target.name}")
    flags = ["-movflags", "+faststart"] if target.suffix == ".mp4" else []
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-i",
            str(source),
            "-c",
            "copy",
            "-map_metadata",
            "0",
            *flags,
            str(partial),
        ],
        check=True,
    )
    partial.replace(target)


def render(look: str, first: Profile, outputs: list[tuple[Profile, int]], seconds: int) -> None:
    raw = [
        str(RENDERER),
        look,
        str(first.width),
        str(first.height),
        str(first.dpr),
        str(first.quiet),
        str(seconds),
        "60",
        "0",
    ]
    graph = [f"[0:v]split={len(outputs)}" + "".join(f"[s{i}]" for i in range(len(outputs)))]
    graph += [
        f"[s{i}]{'framestep=2,setpts=N/30/TB' if fps == 30 else 'null'}[o{i}]"
        for i, (_, fps) in enumerate(outputs)
    ]
    command = [
        "ffmpeg",
        "-v",
        "error",
        "-y",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "yuv420p",
        "-s",
        f"{first.width}x{first.height}",
        "-r",
        "60",
        "-i",
        "-",
        "-filter_complex",
        ";".join(graph),
    ]
    temporary = []
    for i, (profile, fps) in enumerate(outputs):
        target = profile.video(look, fps)
        target.parent.mkdir(parents=True, exist_ok=True)
        partial = target.with_name(f".yarim-{target.name}")
        temporary.append((partial, target))
        command += [
            "-map",
            f"[o{i}]",
            "-r",
            str(fps),
            *encoder(profile, look, fps, seconds),
            *COLOR,
        ]
        command += [
            "-metadata",
            f"title=ekşi universe · {look}",
            "-metadata",
            "comment=Kişisel kullanım içindir. 2002 verisi: Sedat Kapanoğlu",
        ]
        command += (
            ["-movflags", "+faststart", str(partial)]
            if profile.extension == "mp4"
            else [str(partial)]
        )
    frames = subprocess.Popen(raw, stdout=subprocess.PIPE)
    done = subprocess.run(
        command, stdin=frames.stdout, stderr=subprocess.PIPE, text=True, check=False
    )
    frames.stdout.close()
    if frames.wait() or done.returncode:
        sys.exit(f"üretilemedi: {first.path} {look}\n{done.stderr[-800:]}")
    for partial, target in temporary:
        partial.replace(target)


def render_still(look: str, profile: Profile, seconds: int, targets: list[Path]) -> None:
    raw = [
        str(RENDERER),
        look,
        str(profile.width),
        str(profile.height),
        str(profile.dpr),
        str(profile.quiet),
        str(seconds),
        "hareketsiz",
        "0",
    ]
    ppm = subprocess.run(raw, stdout=subprocess.PIPE, check=True).stdout
    header = f"P6\n{profile.width} {profile.height}\n255\n".encode()
    image = Image.frombytes("RGB", (profile.width, profile.height), ppm[len(header) :])
    image = image.quantize(256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    for target in targets:
        target.parent.mkdir(parents=True, exist_ok=True)
        image.save(target, compress_level=6)


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--yalniz", default="", help="yolu bu metni içeren profiller")
    parser.add_argument("--gorunum", default="", help="yalnızca bu görünüm")
    parser.add_argument("--yeniden", action="store_true", help="var olan dosyaları da yeniden üret")
    parser.add_argument("--hareketsiz", action="store_true", help="yalnızca hareketsiz görseller")
    options = parser.parse_args()
    build()
    catalog, profiles = load_catalog()
    seconds = catalog["dongu_saniye"]
    groups: dict[tuple, list[Profile]] = {}
    for profile in profiles:
        if options.yalniz in profile.path:
            groups.setdefault(
                (profile.width, profile.height, profile.dpr, profile.quiet), []
            ).append(profile)
    looks = [look for look in catalog["gorunumler"] if options.gorunum in ("", look)]
    ordered = sorted(groups.values(), key=lambda g: g[0].width * g[0].height)  # küçükten büyüğe
    started = time.time()
    for group in ordered:
        for look in looks:
            stills = [p.still(look) for p in group if options.yeniden or not p.still(look).exists()]
            if stills:
                render_still(look, group[0], seconds, stills)
            if options.hareketsiz:
                continue
            outputs = [
                (p, fps)
                for p in group
                for fps in (60, 30)
                if options.yeniden or not p.video(look, fps).exists()
            ]
            if not outputs:
                continue
            tick = time.time()
            encoded, copies = share(look, outputs)
            render(look, group[0], encoded, seconds)
            for source, target in copies:
                remux(source, target)
            sizes = ", ".join(
                f"{p.os} {fps}fps {p.video(look, fps).stat().st_size / 1e6:.1f} MB"
                for p, fps in outputs
            )
            print(
                f"[{(time.time() - started) / 60:5.1f} dk] {group[0].width}x{group[0].height} {look} {time.time() - tick:.0f} sn: {sizes}",
                flush=True,
            )
    print("tamam", flush=True)


if __name__ == "__main__":
    main()
