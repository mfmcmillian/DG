"""Cut the generated Frostwatch paintings down to the sizes the event UI loads.

Sources are the generated originals in scripts/frostwatch-src/ (not shipped). Each
output replaces the Gravewatch picture of the same name, at the same size, so
the UI needs nothing but a new path.
"""

from pathlib import Path
import math

from PIL import Image, ImageDraw, ImageEnhance

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "scripts/frostwatch-src"
OUT = ROOT / "images/frostwatch"
OUT.mkdir(parents=True, exist_ok=True)


def src(name: str) -> Image.Image:
    return Image.open(SRC / name).convert("RGB")


def save_opaque(image: Image.Image, name: str, colors: int = 256) -> None:
    image.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG).save(OUT / name, "PNG", optimize=True)
    print(f"Built images/frostwatch/{name}")


def save_cutout(image: Image.Image, name: str, colors: int = 160) -> None:
    alpha = image.getchannel("A").point(lambda value: 0 if value < 8 else min(255, round(value / 17) * 17))
    compact = image.convert("RGB").quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGBA")
    compact.putalpha(alpha)
    compact.save(OUT / name, "PNG", optimize=True)
    print(f"Built images/frostwatch/{name}")


def icon(name: str, box: tuple[int, int]) -> Image.Image:
    """A generated icon lifted off its black sheet, trimmed to its subject and fitted inside `box`."""
    image = src(name).convert("RGBA")
    pixels = image.load()
    for y in range(image.height):
        for x in range(image.width):
            r, g, b, _ = pixels[x, y]
            a = max(0.0, min(1.0, (max(r, g, b) - 13) / 42))
            # The black sheet darkened the soft edges; give them their colour back.
            pixels[x, y] = (min(255, int(r / a)), min(255, int(g / a)), min(255, int(b / a)), int(255 * a)) if a > 0 else (0, 0, 0, 0)
    image = image.crop(image.getchannel("A").point(lambda value: 255 if value > 40 else 0).getbbox())
    scale = min(box[0] / image.width, box[1] / image.height)
    return image.resize((max(1, round(image.width * scale)), max(1, round(image.height * scale))), Image.Resampling.LANCZOS)


def put(sheet: Image.Image, picture: Image.Image, cell: tuple[int, int, int, int]) -> None:
    """Clear `cell` (left, top, right, bottom) of `sheet` and stand `picture` in the middle of it."""
    left, top, right, bottom = cell
    sheet.paste(Image.new("RGBA", (right - left, bottom - top), (0, 0, 0, 0)), (left, top))
    sheet.paste(picture, (left + (right - left - picture.width) // 2, top + (bottom - top - picture.height) // 2), picture)


def left_fade(image: Image.Image, tint: tuple[int, int, int], reach: float, bottom: float = 0.0) -> Image.Image:
    """Darken the left end (and optionally the foot) so white text reads over it."""
    width, height = image.size
    shade = Image.new("L", image.size, 0)
    pixels = shade.load()
    for x in range(width):
        side = max(0.0, 1.0 - x / (width * reach)) ** 1.5
        for y in range(height):
            foot = max(0.0, (y / height - (1.0 - bottom)) / bottom) ** 1.5 if bottom else 0.0
            pixels[x, y] = int(255 * min(1.0, max(side, foot * 0.85)))
    return Image.composite(Image.new("RGB", image.size, tint), image, shade)


# --- Frostwalk board: the painted ground under the twenty tiles ---
board = src("frostwatch-board.jpg").resize((768, 768), Image.Resampling.LANCZOS)
board.save(OUT / "board.jpg", "JPEG", quality=86, optimize=True)
print("Built images/frostwatch/board.jpg")

# --- Board tile icons: Gravewalk's sheet with the Antler Crown for its pumpkin, a snowflake for its ember,
# --- a ribboned chest for its smoking one and an ice question mark for its smoke one ---
CELL = 256
crown = ImageEnhance.Brightness(src("frostwatch-antler-crown.jpg").crop((50, 50, 974, 974))).enhance(1.35).resize((CELL, CELL), Image.Resampling.LANCZOS).convert("RGBA")
pixels = crown.load()
for y in range(CELL):
    for x in range(CELL):
        r, g, b, _ = pixels[x, y]
        subject = max(0.0, min(1.0, (max(r, g, b) - 13) / 42))
        radius = math.hypot((x - CELL / 2) / CELL, (y - CELL / 2) / CELL)
        edge = max(0.0, min(1.0, (0.70 - radius) / 0.14))
        alpha = int(255 * subject * edge)
        if alpha:
            lift = min(1.0, 0.45 + alpha / 255)
            pixels[x, y] = (int(r * lift), int(g * lift), int(b * lift), alpha)
        else:
            pixels[x, y] = (0, 0, 0, 0)
icons = Image.open(ROOT / "images/gravewatch/board-icons.png").convert("RGBA")
small = crown.resize((128, 128), Image.Resampling.LANCZOS)
icons.paste(Image.new("RGBA", (128, 128), (0, 0, 0, 0)), (0, 128))
icons.paste(small, (0, 128), small)
put(icons, icon("frostwatch-icon-snowflake.jpg", (118, 118)), (128, 0, 256, 128))
put(icons, icon("frostwatch-icon-gift-chest.jpg", (122, 122)), (384, 0, 512, 128))
put(icons, icon("frostwatch-icon-question.jpg", (118, 118)), (128, 128, 256, 256))
save_cutout(icons, "board-icons.png", 220)

# --- Prize icons (six tall cells): a snowflake for the ember, snow in the hourglass; coins, gear, dice and the demon stay ---
prizes = Image.open(ROOT / "images/gravewatch/icons.png").convert("RGBA")
put(prizes, icon("frostwatch-icon-snowflake.jpg", (124, 124)), (0, 60, 128, 210))
put(prizes, icon("frostwatch-icon-hourglass.jpg", (120, 168)), (384, 36, 512, 210))
save_cutout(prizes, "icons.png", 220)

# --- Sleigh Dash training icons (four tall cells): heart, winged boot, lucky holly, trophy ---
training = Image.new("RGBA", (640, 230), (0, 0, 0, 0))
for i, name in enumerate(("heart", "boot", "clover", "trophy")):
    put(training, icon(f"frostwatch-icon-{name}.jpg", (150, 216)), (i * 160, 0, i * 160 + 160, 230))
save_cutout(training, "run-icons.png", 220)

# --- Reindeer pawn: the flat drawing lifted off its white sheet ---
deer = src("frostwatch-reindeer.jpg").convert("RGBA")
mask = Image.new("L", deer.size, 0)
flood = deer.convert("RGB")
for corner in ((0, 0), (deer.width - 1, 0), (0, deer.height - 1), (deer.width - 1, deer.height - 1)):
    ImageDraw.floodfill(flood, corner, (255, 0, 255), thresh=60)
back = flood.load()
keep = mask.load()
for y in range(deer.height):
    for x in range(deer.width):
        keep[x, y] = 0 if back[x, y] == (255, 0, 255) else 255
deer.putalpha(mask)
deer = deer.crop(mask.getbbox())
side = max(deer.size)
square = Image.new("RGBA", (side, side), (0, 0, 0, 0))
square.paste(deer, ((side - deer.width) // 2, (side - deer.height) // 2), deer)
square.resize((64, 64), Image.Resampling.LANCZOS).save(OUT / "reindeer.png", "PNG", optimize=True)
print("Built images/frostwatch/reindeer.png")

# --- Yule Wheel heading strip ---
strip = src("frostwatch-wheel-strip.jpg").crop((0, 292, 1280, 492))
save_opaque(left_fade(strip, (2, 5, 14), 0.10), "wheel-strip.png")

# --- Sleigh Dash banner: the reindeer and sleigh on the snow road ---
run = src("frostwatch-sleigh-banner.jpg").crop((0, 215, 1280, 535))
left_fade(run, (2, 6, 20), 0.34, bottom=0.3).save(OUT / "run-banner.jpg", "JPEG", quality=86, optimize=True)
print("Built images/frostwatch/run-banner.jpg")

# --- Reliquary heading strip: the three jars, shrunk to the strip's height and stood at its right end ---
jars = src("frostwatch-reliquary.jpg").crop((0, 205, 1280, 555))
jars = jars.resize((round(jars.width * 200 / jars.height), 200), Image.Resampling.LANCZOS)
wall = (4, 13, 9)
reliquary = Image.new("RGB", (1280, 200), wall)
blend = Image.new("L", jars.size, 255)
ImageDraw.Draw(blend).rectangle((0, 0, 0, 200), fill=0)
for x in range(160):
    ImageDraw.Draw(blend).line((x, 0, x, 200), fill=int(255 * (x / 160) ** 1.5))
reliquary.paste(jars, (1280 - jars.width, 0), blend)
reliquary.save(OUT / "reliquary-strip.jpg", "JPEG", quality=86, optimize=True)
print("Built images/frostwatch/reliquary-strip.jpg")

# --- Hall button card ---
card = src("frostwatch-key-art.jpg").crop((520, 180, 1280, 500))
card = ImageEnhance.Contrast(card).enhance(1.12)
card = ImageEnhance.Color(card).enhance(1.08)
card = left_fade(card, (3, 8, 24), 0.62, bottom=0.45)
card.save(OUT / "event-card.jpg", "JPEG", quality=88, optimize=True)
print("Built images/frostwatch/event-card.jpg")

# --- Title screen still: the castle on a Christmas night, at the title clip's size ---
title = src("frostwatch-title-bg.jpg").resize((1280, 720), Image.Resampling.LANCZOS)
title.save(ROOT / "images/ui/kit/title-bg-frostwatch.jpg", "JPEG", quality=84, optimize=True)
print("Built images/ui/kit/title-bg-frostwatch.jpg")

# --- Places listing thumbnail: trim the white sheet edges the generator left ---
thumb = src("frostwatch-thumbnail.jpg")
grey = thumb.convert("L")
rows = [y for y in range(thumb.height) if grey.crop((0, y, thumb.width, y + 1)).resize((1, 1), Image.Resampling.BOX).getpixel((0, 0)) < 235]
thumb = thumb.crop((0, rows[0] + 2, thumb.width, rows[-1] - 1))
want = 1536 / 1024
if thumb.width / thumb.height > want:
    cut = int(thumb.width - thumb.height * want)
    thumb = thumb.crop((cut // 2, 0, thumb.width - (cut - cut // 2), thumb.height))
else:
    # Nearly all of it comes off the foot: the Antler Crown reaches the top edge.
    cut = int(thumb.height - thumb.width / want)
    thumb = thumb.crop((0, cut // 8, thumb.width, thumb.height - (cut - cut // 8)))
thumb.resize((1536, 1024), Image.Resampling.LANCZOS).save(ROOT / "images/scene-thumbnail-frostwatch.jpg", "JPEG", quality=88, optimize=True)
print("Built images/scene-thumbnail-frostwatch.jpg")
