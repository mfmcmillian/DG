"""The snowflake every Frostwatch snowfall is made of: images/frostwatch/flake.png.

    python scripts/build-frostwatch-flake.py

A six-armed crystal, white on nothing, drawn large and brought down so its
edges are soft. Used by the particle snow (src/frostSnow.ts, src/barrowRun.ts,
src/frostBoard.ts) and the flakes on the event sheet (src/gravewatchUi.tsx).
"""

import math

from PIL import Image, ImageChops, ImageDraw, ImageFilter

SIZE = 128
BIG = SIZE * 8


def main():
    mask = Image.new("L", (BIG, BIG), 0)
    draw = ImageDraw.Draw(mask)
    c = BIG / 2
    reach = BIG * 0.45

    def at(angle, r):
        return (c + math.cos(angle) * r, c + math.sin(angle) * r)

    def stroke(a, b, width):
        draw.line([a, b], fill=255, width=int(width))
        for p in (a, b):
            draw.ellipse([p[0] - width / 2, p[1] - width / 2, p[0] + width / 2, p[1] + width / 2], fill=255)

    for arm in range(6):
        angle = math.radians(arm * 60 - 90)
        stroke((c, c), at(angle, reach), BIG * 0.05)
        # Two pairs of barbs up each arm, the outer pair shorter.
        for along, length in ((0.42, 0.2), (0.7, 0.13)):
            root = at(angle, reach * along)
            for side in (-1, 1):
                tip = (root[0] + math.cos(angle + side * math.radians(55)) * reach * length * 1.6,
                       root[1] + math.sin(angle + side * math.radians(55)) * reach * length * 1.6)
                stroke(root, tip, BIG * 0.038)
    # The hexagon at the heart.
    heart = [at(math.radians(k * 60 - 60), reach * 0.2) for k in range(6)]
    for k in range(6):
        stroke(heart[k], heart[(k + 1) % 6], BIG * 0.034)

    crisp = mask.resize((SIZE, SIZE), Image.LANCZOS)
    # A faint halo round the crystal, so a small flake still shows as a soft dot.
    halo = crisp.filter(ImageFilter.GaussianBlur(5)).point(lambda v: min(255, int(v * 0.55)))
    flake = Image.new("RGBA", (SIZE, SIZE), (255, 255, 255, 0))
    flake.putalpha(ImageChops.lighter(crisp, halo))
    flake.save("images/frostwatch/flake.png")
    print("images/frostwatch/flake.png", flake.size)


if __name__ == "__main__":
    main()
