# The Long Night's objective mark (src/questTrail.ts): the gold lozenge that hangs over
# the place to go next and sits on the dungeon's map. Drawn here, no source art. Run
# from the repo root:
#   python tools/build-quest-trail.py
import numpy as np
from PIL import Image

DEEP = np.array([1.0, 0.42, 0.04])
AMBER = np.array([1.0, 0.62, 0.10])
CORE = np.array([1.0, 0.97, 0.78])


def mix(a, b, t):
    return a * (1 - t[..., None]) + b * t[..., None]


def step(lo, hi, x):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


# A cut gold lozenge with a bright rim and a halo.
s = 128
y, x = np.mgrid[0:s, 0:s]
px = (x + 0.5) / s - 0.5
py = 0.5 - (y + 0.5) / s
d = np.abs(px) / 0.25 + np.abs(py) / 0.37
body = 1 - step(0.96, 1.02, d)
rim = step(0.76, 0.84, d) * body
# Four facets, lit from the upper left.
facet = np.where(py > 0, np.where(px < 0, 0.95, 0.6), np.where(px < 0, 0.4, 0.12))
shade = np.clip(np.maximum(facet * (1 - rim), rim), 0, 1)
halo = np.exp(-np.clip(d - 1, 0, None) / 0.22) * 0.6
rgb = mix(np.broadcast_to(DEEP, (s, s, 3)), mix(np.broadcast_to(AMBER * 0.9, (s, s, 3)), np.broadcast_to(CORE, (s, s, 3)), shade), body)
alpha = np.maximum(body, halo * (1 - body))
img = np.dstack([np.clip(rgb, 0, 1), np.clip(alpha, 0, 1)[..., None]])
Image.fromarray((img * 255 + 0.5).astype('uint8'), 'RGBA').save('images/fx/quest_marker.png', optimize=True)
