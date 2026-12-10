"""Create the desktop icons, download-page logo and DMG artwork from branding/eko-pdf-logo.png.

Requires Pillow. The generated files are committed, so CI does not need Pillow.
"""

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
    im = Image.new("RGB", (width, height), "#f7f9fc")
    draw = ImageDraw.Draw(im)
    draw.rounded_rectangle((13, 13, 747, 447), radius=26, fill="#ffffff", outline="#e6eaf0", width=2)
    draw.rounded_rectangle((31, 30, 72, 71), radius=11, fill="#fff1ee")
    mark = Image.open(SOURCE).convert("RGBA").resize((39, 39), Image.Resampling.LANCZOS)
    im.paste(mark, (32, 31), mark)
    draw.text((86, 35), "EKO PDF", font=font(25, True), fill="#0b1628")
    draw.text((86, 69), "Mac kurulumu", font=font(15), fill="#64748b")
    draw.line((32, 95, 728, 95), fill="#edf0f4", width=2)
    draw.text((380, 127), "Kurmak için sağa sürükle", font=font(22, True), fill="#17233a", anchor="mm")
    draw.text((380, 157), "EKO PDF simgesini Applications klasörüne taşı.", font=font(15), fill="#64748b", anchor="mm")
    # Finder places the app and Applications icons at x=190 and x=570, y=275.
    draw.rounded_rectangle((101, 210, 279, 359), radius=23, fill="#f3f6fb", outline="#e7ebf2", width=2)
    draw.rounded_rectangle((481, 210, 659, 359), radius=23, fill="#f3f6fb", outline="#e7ebf2", width=2)
    draw.rounded_rectangle((326, 264, 434, 306), radius=21, fill="#fff0eb")
    draw.line((345, 285, 416, 285), fill="#fa6659", width=6)
    draw.line((398, 268, 416, 285), fill="#fa6659", width=6)
    draw.line((398, 302, 416, 285), fill="#fa6659", width=6)
    draw.text((380, 403), "EKO PDF  ·  Yerel PDF düzenleyici", font=font(15), fill="#7b8797", anchor="mm")
    im.save(DMG)


if __name__ == "__main__":
    make_icons()
    make_dmg_background()
