"""Create the desktop icons, download-page logo and DMG artwork from branding/eko-pdf-logo.png.

Requires Pillow. The generated files are committed, so CI does not need Pillow.
"""

from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont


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
    im = Image.new("RGB", (width, height))
    pixels = im.load()
    for y in range(height):
        for x in range(width):
            # Navy gradient, lit softly behind the two Finder icons.
            t = (x / width) * .26 + (y / height) * .28
            glow_left = max(0, 1 - ((x - 185) ** 2 / 87000 + (y - 280) ** 2 / 54000)) * .16
            glow_right = max(0, 1 - ((x - 575) ** 2 / 87000 + (y - 280) ** 2 / 54000)) * .13
            pixels[x, y] = (
                int(13 + 20 * t + 31 * glow_left + 12 * glow_right),
                int(25 + 27 * t + 41 * glow_left + 22 * glow_right),
                int(44 + 38 * t + 63 * glow_left + 40 * glow_right),
            )
    im = im.convert("RGBA")
    glow = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.rounded_rectangle((97, 208, 283, 371), radius=28, fill=(255, 255, 255, 24))
    gd.rounded_rectangle((477, 208, 663, 371), radius=28, fill=(255, 255, 255, 24))
    im = Image.alpha_composite(im, glow.filter(ImageFilter.GaussianBlur(16)))
    panel = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    panel_draw = ImageDraw.Draw(panel)
    # The upper corners are kept clear: Finder can show hidden DMG metadata there.
    panel_draw.rounded_rectangle((106, 214, 274, 362), radius=23, fill=(244, 248, 255, 24), outline=(205, 224, 255, 70), width=2)
    panel_draw.rounded_rectangle((486, 214, 654, 362), radius=23, fill=(244, 248, 255, 24), outline=(205, 224, 255, 70), width=2)
    im = Image.alpha_composite(im, panel)
    draw = ImageDraw.Draw(im)
    draw.text((380, 117), "Sürükle ve kur", font=font(28, True), fill="#f7f9ff", anchor="mm")
    draw.text((380, 151), "EKO PDF simgesini Applications klasörüne bırak", font=font(15), fill="#b9c8de", anchor="mm")
    # The real app and Applications Finder icons occupy x=190/570, y=280.
    # Decoration stays between them so neither label is covered.
    draw.line((330, 285, 420, 285), fill="#ff897e", width=7)
    draw.line((401, 267, 420, 285), fill="#ff897e", width=7)
    draw.line((401, 303, 420, 285), fill="#ff897e", width=7)
    draw.ellipse((320, 280, 329, 289), fill="#ff897e")
    draw.text((380, 417), "EKO PDF  /  macOS", font=font(12, True), fill="#8ea2be", anchor="mm")
    im.convert("RGB").save(DMG)


if __name__ == "__main__":
    make_icons()
    make_dmg_background()
