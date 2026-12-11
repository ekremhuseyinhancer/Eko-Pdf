"""Create the desktop icons, download-page logo and DMG artwork from branding/eko-pdf-logo.png.

Requires Pillow. The generated files are committed, so CI does not need Pillow.
"""

import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "branding" / "eko-pdf-logo.png"
ICONS = ROOT / "src-tauri" / "icons"
SITE = ROOT / "docs" / "assets"
DMG = ROOT / "src-tauri" / "images" / "dmg-background.png"


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    family = "Arial Bold.ttf" if bold else "Arial.ttf"
    return ImageFont.truetype(f"/System/Library/Fonts/Supplemental/{family}", size)


def make_icons() -> None:
    source = Image.open(SOURCE).convert("RGBA")
    square = source.resize((1024, 1024), Image.Resampling.LANCZOS)
    square.save(ICONS / "icon.png")
    square.resize((512, 512), Image.Resampling.LANCZOS).save(SITE / "icon.png")
    square.save(
        ICONS / "icon.ico",
        format="ICO",
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )
    square.save(ICONS / "icon.icns", format="ICNS")


def make_dmg_background() -> None:
    width, height = 760, 460
    im = Image.new("RGB", (width, height), "#f5f2eb")
    draw = ImageDraw.Draw(im)
    draw.rounded_rectangle((48, 35, 59, 46), radius=3, fill="#c96456")
    draw.text((70, 34), "EKO PDF", font=font(13, True), fill="#1c2b43")
    draw.text((712, 35), "MACOS KURULUMU", font=font(11, True), fill="#7a858f", anchor="ra")
    draw.line((48, 68, 712, 68), fill="#dedbd5", width=1)
    draw.text((48, 94), "Mac'ine kur.", font=font(34, True), fill="#1c2b43")
    draw.text((48, 145), "EKO PDF'yi Applications klasörüne sürükleyip bırak.", font=font(15), fill="#566577")

    # Finder draws the two real icons and their labels at these centers.
    for x in (190, 570):
        draw.rounded_rectangle((x - 103, 193, x + 103, 377), radius=21,
                               fill="#ffffff", outline="#dedfdd", width=2)
    draw.rounded_rectangle((325, 257, 435, 313), radius=28, fill="#c96456")
    draw.line((348, 285, 406, 285), fill="#ffffff", width=6)
    draw.line((391, 270, 407, 285), fill="#ffffff", width=6)
    draw.line((391, 300, 407, 285), fill="#ffffff", width=6)

    draw.line((48, 409, 712, 409), fill="#dedbd5", width=1)
    draw.text((48, 429), "Kurulumdan sonra Uygulamalar'dan aç.", font=font(12), fill="#667486")
    draw.text((712, 429), "EKO PDF  /  v0.1.2", font=font(11, True), fill="#b25e57", anchor="ra")
    im.save(DMG)


if __name__ == "__main__":
    if "--dmg-only" not in sys.argv:
        make_icons()
    make_dmg_background()
