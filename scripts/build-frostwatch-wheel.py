"""Draw the Yule Wheel: Frostwatch's prize wheel.

Two things come out of the one drawing, the segments laid clockwise from the top in GW_WHEEL's
order (src/shared/gravewatch.ts). The prizes are baked in, so re-run this when GW_WHEEL changes.
Each wedge carries a word or a figure at the rim and a picture of the prize under it, cut from the
generated originals in scripts/frostwatch-src/.

  wheel-face.png   the face alone, 1024 px, for the standing wheel in the snow (src/frostWheel.ts):
                   no rim lights and no boss, which that wheel has as real parts.
  wheel-0..3.png   the wheel flat on the sheet, as four 1024 sheets of sixteen 256-px frames in the
                   layout src/gravewatch.ts reads (WHEEL_FRAMES = 64, four columns): frame k is the
                   wheel turned k * 360/64 degrees clockwise, segment 0 under the pointer at frame 0.

    python scripts/build-frostwatch-wheel.py
"""

from pathlib import Path
import math

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "images/frostwatch"
SRC = ROOT / "scripts/frostwatch-src"
FONTS = Path("C:/Windows/Fonts")

FRAMES = 64
SHEET_FRAMES = 16
COLS = 4
FRAME = 256
# Drawn large and shrunk, so the rotated text stays clean.
SCALE = 4
SIZE = FRAME * SCALE
CENTRE = SIZE / 2
RADIUS = 123 * SCALE
# A prize picture fits this square, its middle this far from the hub.
PICTURE = 36 * SCALE
PICTURE_AT = 69 * SCALE

RED = (176, 30, 42)
GREEN = (20, 104, 60)
GOLD = (214, 164, 54)
SNOWY = (236, 243, 250)
ICE = (58, 140, 196)
NIGHT = (24, 50, 112)
ROYAL = (74, 36, 128)
RIM = (240, 206, 120)
SNOW = (255, 255, 255)
DARK = (56, 30, 10)
BRIGHT_GOLD = (255, 214, 96)

# (fill, words at the rim, picture, words' colour): GW_WHEEL in order.
SEGMENTS = [
    (RED, "20", "flake", SNOW),
    (ICE, "300", "coins", SNOW),
    (GREEN, "30", "flake", SNOW),
    (SNOWY, "CROWN", "crown", (168, 26, 38)),
    (RED, "60", "flake", SNOW),
    (NIGHT, "GEAR", "gear", SNOW),
    (GREEN, "150", "flake", SNOW),
    (GOLD, "x1.5", "hourglass", DARK),
    (ICE, "1000", "coins", SNOW),
    (ROYAL, "JACKPOT", "chest", BRIGHT_GOLD),
]
STEP = 360 / len(SEGMENTS)


def font(name: str, size: float) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(FONTS / name), int(size * SCALE))


def polar(angle: float, radius: float) -> tuple[float, float]:
    """A point at `angle` degrees clockwise from the top."""
    a = math.radians(angle)
    return CENTRE + radius * math.sin(a), CENTRE - radius * math.cos(a)


def fitted(image: Image.Image) -> Image.Image:
    """Trim a cutout to its subject and fit it inside the picture square."""
    image = image.crop(image.getchannel("A").point(lambda value: 255 if value > 40 else 0).getbbox())
    scale = PICTURE / max(image.size)
    return image.resize((max(1, round(image.width * scale)), max(1, round(image.height * scale))), Image.Resampling.LANCZOS)


def glowing(image: Image.Image) -> Image.Image:
    """Ice and glass off their black sheet: how bright a pixel is says how much of it is there."""
    rgb = np.asarray(image.convert("RGB"), dtype=np.float32)
    alpha = np.clip((rgb.max(axis=2) - 13) / 42, 0, 1)
    # The black sheet darkened the soft edges; give them their colour back.
    colour = np.clip(rgb / np.maximum(alpha, 0.05)[..., None], 0, 255)
    return fitted(Image.fromarray(np.dstack([colour, alpha * 255]).astype(np.uint8), "RGBA"))


def solid(image: Image.Image, floor: int, speck: int, seal: int, lift: float = 1.0) -> Image.Image:
    """A dark-and-bright subject off its black sheet: everything the sheet cannot reach from the edge stays, shadows and all."""
    image = image.convert("RGB")
    lit = np.asarray(image).max(axis=2) > floor
    # Opened, so sparks and dust around the subject go with the sheet; then closed, so its dark seams do not let the sheet in.
    mask = Image.fromarray((lit * 255).astype(np.uint8), "L").filter(ImageFilter.MinFilter(speck)).filter(ImageFilter.MaxFilter(speck))
    mask = mask.filter(ImageFilter.MaxFilter(seal)).filter(ImageFilter.MinFilter(seal))
    framed = Image.new("L", (image.width + 2, image.height + 2), 0)
    framed.paste(mask, (1, 1))
    ImageDraw.floodfill(framed, (0, 0), 128)
    inside = framed.crop((1, 1, image.width + 1, image.height + 1)).point(lambda value: 0 if value == 128 else 255)
    # Pulled in a touch and softened, so no black edge comes along.
    alpha = inside.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(image.width / 700))
    cut = ImageEnhance.Brightness(image).enhance(lift).convert("RGBA")
    cut.putalpha(alpha)
    return fitted(cut)


def pictures() -> dict[str, Image.Image]:
    return {
        "flake": glowing(Image.open(SRC / "frostwatch-icon-snowflake.jpg")),
        "hourglass": glowing(Image.open(SRC / "frostwatch-icon-hourglass.jpg")),
        "crown": solid(Image.open(SRC / "frostwatch-antler-crown.jpg"), 30, 3, 15, 1.3),
        "chest": solid(Image.open(SRC / "frostwatch-icon-gift-chest.jpg"), 40, 7, 9),
        "coins": solid(Image.open(SRC / "frostwatch-icon-coins.jpg"), 30, 5, 9),
        "gear": solid(Image.open(SRC / "frostwatch-icon-gear.jpg"), 30, 5, 9),
    }


def label(fill: tuple[int, int, int], words: str, picture: Image.Image, colour: tuple[int, int, int]) -> Image.Image:
    """One segment's words and picture, upright at the top of the wheel, on a clear layer, with a soft shadow under them."""
    layer = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    figure = len(words) <= 3
    size = 17 if figure else 10.5 if len(words) > 6 else 13
    top = CENTRE - RADIUS + (17 if figure else 20) * SCALE
    draw.text((CENTRE, top), words, font=font("georgiab.ttf", size), fill=colour + (255,), anchor="mt")
    art = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    art.alpha_composite(picture, (int(CENTRE - picture.width / 2), int(CENTRE - PICTURE_AT - picture.height / 2)))
    # The picture always sits on a soft shadow; the words only on the dark wedges, where it lifts them off the paint.
    pale = sum(fill) > 450
    cast = art.getchannel("A") if pale else ImageChops.lighter(art.getchannel("A"), layer.getchannel("A"))
    shadow = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    shadow.putalpha(cast.point(lambda a: int(a * 0.55)))
    shadow = ImageChops.offset(shadow.filter(ImageFilter.GaussianBlur(1.4 * SCALE)), 0, int(1.2 * SCALE))
    return Image.alpha_composite(Image.alpha_composite(shadow, layer), art)


def master(standing: bool, art: dict[str, Image.Image]) -> Image.Image:
    wheel = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    draw = ImageDraw.Draw(wheel)
    box = (CENTRE - RADIUS, CENTRE - RADIUS, CENTRE + RADIUS, CENTRE + RADIUS)
    for i, (fill, _words, _picture, _colour) in enumerate(SEGMENTS):
        # PIL measures from three o'clock, clockwise; ours from the top.
        start = i * STEP - STEP / 2 - 90
        draw.pieslice(box, start, start + STEP, fill=fill + (255,))
    # Painted light: the wedges darken toward the boss and at the very edge, as a turned wooden wheel does.
    fall = Image.radial_gradient("L").resize((SIZE, SIZE), Image.Resampling.BICUBIC)
    disc = Image.new("L", (SIZE, SIZE), 0)
    ImageDraw.Draw(disc).ellipse(box, fill=255)
    inner = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    inner.putalpha(ImageChops.multiply(fall.point(lambda v: int(max(0, 150 - v * 1.25) * 0.75)), disc))
    wheel = Image.alpha_composite(wheel, inner)
    edge = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    edge.putalpha(ImageChops.multiply(fall.point(lambda v: int(max(0, v * 1.02 - 225) * 4.2)), disc))
    wheel = Image.alpha_composite(wheel, edge)
    # A paler band inside the rim, like frost on the edge.
    band = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    ImageDraw.Draw(band).ellipse(box, outline=(255, 255, 255, 60), width=7 * SCALE)
    wheel = Image.alpha_composite(wheel, band)
    draw = ImageDraw.Draw(wheel)
    for i in range(len(SEGMENTS)):
        spoke = i * STEP - STEP / 2
        draw.line((polar(spoke, 22 * SCALE), polar(spoke, RADIUS)), fill=RIM + (255,), width=max(1, int((1.1 if standing else 0.8) * SCALE)))
    draw.ellipse(box, outline=RIM + (255,), width=int((3.2 if standing else 2.4) * SCALE))
    if standing:
        # A second, thinner gold line inside the first.
        inset = 5.5 * SCALE
        draw.ellipse((box[0] + inset, box[1] + inset, box[2] - inset, box[3] - inset), outline=RIM + (150,), width=max(1, int(0.6 * SCALE)))
    else:
        # Lights on the rim: a snow-white bead on every spoke, a red or green one between.
        for i in range(len(SEGMENTS)):
            x, y = polar(i * STEP - STEP / 2, RADIUS - 1.2 * SCALE)
            r = 2.6 * SCALE
            draw.ellipse((x - r, y - r, x + r, y + r), fill=SNOW + (255,))
            x, y = polar(i * STEP, RADIUS - 1.2 * SCALE)
            r = 2.0 * SCALE
            draw.ellipse((x - r, y - r, x + r, y + r), fill=((226, 58, 58) if i % 2 == 0 else (64, 190, 104)) + (255,))
    for i, (fill, words, picture, colour) in enumerate(SEGMENTS):
        prize = label(fill, words, art[picture], colour).rotate(-i * STEP, resample=Image.Resampling.BICUBIC)
        wheel = Image.alpha_composite(wheel, prize)
    draw = ImageDraw.Draw(wheel)
    # The hub: a holly-red boss with a six-armed snowflake.
    hub = 23 * SCALE
    draw.ellipse((CENTRE - hub, CENTRE - hub, CENTRE + hub, CENTRE + hub), fill=(128, 18, 30, 255), outline=RIM + (255,), width=int(1.6 * SCALE))
    arm = 15 * SCALE
    for k in range(6):
        angle = k * 60
        tip = polar(angle, arm)
        draw.line(((CENTRE, CENTRE), tip), fill=SNOW + (255,), width=int(1.6 * SCALE))
        for side in (-1, 1):
            base = polar(angle, arm * 0.58)
            barb = (base[0] + 4.6 * SCALE * math.sin(math.radians(angle + side * 50)), base[1] - 4.6 * SCALE * math.cos(math.radians(angle + side * 50)))
            draw.line((base, barb), fill=SNOW + (255,), width=int(1.3 * SCALE))
    dot = 2.6 * SCALE
    draw.ellipse((CENTRE - dot, CENTRE - dot, CENTRE + dot, CENTRE + dot), fill=RIM + (255,))
    return wheel


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    art = pictures()
    face = OUT / "wheel-face.png"
    master(True, art).save(face, "PNG", optimize=True)
    print(f"Built {face.relative_to(ROOT)} ({face.stat().st_size // 1024} KB)")
    wheel = master(False, art)
    sheets = [Image.new("RGBA", (FRAME * COLS, FRAME * COLS), (0, 0, 0, 0)) for _ in range(FRAMES // SHEET_FRAMES)]
    for k in range(FRAMES):
        turned = wheel.rotate(-k * 360 / FRAMES, resample=Image.Resampling.BICUBIC)
        frame = turned.resize((FRAME, FRAME), Image.Resampling.LANCZOS)
        slot = k % SHEET_FRAMES
        sheets[k // SHEET_FRAMES].paste(frame, ((slot % COLS) * FRAME, (slot // COLS) * FRAME))
    for i, sheet in enumerate(sheets):
        # A palette keeps each sheet small; the frames are too small for the shading's steps to show.
        compact = sheet.quantize(colors=255, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
        target = OUT / f"wheel-{i}.png"
        compact.save(target, "PNG", optimize=True)
        print(f"Built {target.relative_to(ROOT)} ({target.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
