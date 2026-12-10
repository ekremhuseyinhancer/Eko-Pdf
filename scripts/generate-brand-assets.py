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
    im = Image.new("RGB", (width, height), "#f6f3ed")
    draw = ImageDraw.Draw(im)
    draw.rectangle((0, 0, width, 7), fill="#d77569")
    draw.text((48, 38), "EKO PDF", font=font(13, True), fill="#233048")
    draw.text((712, 38), "MACOS  /  KURULUM", font=font(11, True), fill="#8a7470", anchor="ra")
    draw.line((48, 67, 712, 67), fill="#dfddd8", width=1)
    draw.text((48, 94), "Mac'ine yerleştir.", font=font(34, True), fill="#1c2b43")
    draw.text((48, 142), "EKO PDF simgesini Applications klasörüne sürükle.", font=font(15), fill="#5b6573")

    # Finder draws the two real icons and their labels at these centers.
    for x in (190, 570):
        draw.rounded_rectangle((x - 104, 193, x + 104, 379), radius=23,
                               fill="#ffffff", outline="#e1e0dc", width=2)
    draw.rounded_rectangle((323, 259, 437, 309), radius=25, fill="#fbebe7")
    draw.line((350, 284, 408, 284), fill="#ca6458", width=5)
    draw.line((394, 270, 409, 284), fill="#ca6458", width=5)
    draw.line((394, 298, 409, 284), fill="#ca6458", width=5)

    draw.line((48, 410, 712, 410), fill="#dfddd8", width=1)
    draw.text((48, 428), "PDF'lerini kendi bilgisayarında düzenle.", font=font(12), fill="#6e7885")
    draw.text((712, 428), "eko pdf  ·  v0.1.2", font=font(12, True), fill="#b25e57", anchor="ra")
    im.save(DMG)


if __name__ == "__main__":
    if "--dmg-only" not in sys.argv:
        make_icons()
    make_dmg_background()
