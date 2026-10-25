# Builds the Drowned Coast's sea (src/sea.ts), all of it drawn here so nothing is
# borrowed. Run from the repo root: py scripts/build-sea-textures.py
#
#   images/fx/sea_base.png    1024 tileable deep-water albedo (dark teal, ripple light)
#   images/fx/sea_normal.png  1024 tangent-space normal map of the same ripples
#   images/fx/sea_crests.png  512  tileable foam streaks (RGBA), long along u
#   images/fx/foam_ring.png   256  foam collar round a rock standing in the water (RGBA)
#   images/fx/foam_edge.png   512x128  foam band along a cliff foot, dense on its middle line (RGBA), tileable in u
#   images/fx/wave_sheet.png  1024 8 x 8 flipbook, 128 px tiles, of a wave breaking on rock
#                             seen from above: a burst of foam that surges out and tears apart
#
# Noise is periodic (filtered random spectra), so every sheet tiles and the
# flipbook evolves smoothly frame to frame.
import numpy as np
from PIL import Image

OUT = 'images/fx/'


def periodic_noise(shape, beta=2.0, seed=0, stretch=None, drop_low=1.5):
    """fBm-like noise, periodic on every axis, values in [0, 1]. `stretch`: per-axis
    frequency weights (>1 shortens features along that axis)."""
    r = np.random.default_rng(seed)
    spec = r.normal(size=shape) + 1j * r.normal(size=shape)
    freqs = np.meshgrid(*[np.fft.fftfreq(n) * n for n in shape], indexing='ij')
    if stretch is None:
        stretch = [1] * len(shape)
    k = np.sqrt(sum((f * s) ** 2 for f, s in zip(freqs, stretch)))
    k[tuple([0] * len(shape))] = 1
    spec = spec / (k ** beta)
    spec[tuple([0] * len(shape))] = 0
    spec[k < drop_low] = 0
    n = np.real(np.fft.ifftn(spec))
    return (n - n.min()) / (n.max() - n.min())


def smooth(x, a=0.0, b=1.0):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def save_rgba(name, rgb, alpha):
    rgb = np.clip(rgb, 0, 1)
    a = np.clip(alpha, 0, 1)
    img = np.dstack([rgb, a[..., None]]) if rgb.ndim == 3 else np.dstack([np.repeat(rgb[..., None], 3, -1), a[..., None]])
    Image.fromarray((img * 255).astype(np.uint8), 'RGBA').save(OUT + name)
    print('wrote', OUT + name, img.shape[1], 'x', img.shape[0])


def save_rgb(name, rgb):
    Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8), 'RGB').save(OUT + name)
    print('wrote', OUT + name, rgb.shape[1], 'x', rgb.shape[0])


# --- the water: height fields drive the albedo and the normal maps ------------------
# The tile must not be seen. A tile is seen when it has a look of its own, a
# bright half and a dark half the eye finds again in the next one, so nothing
# here is allowed below about four repeats per tile (drop_low), the fields are
# 1024 px to be laid 48 m wide.
N = 1024


def water_field(seed):
    """Swell with long crests along u, chop and ridges on top."""
    swell = periodic_noise((N, N), beta=2.4, seed=seed, stretch=[1.0, 3.2], drop_low=4)
    chop = periodic_noise((N, N), beta=1.7, seed=seed + 1, stretch=[1.0, 1.4], drop_low=12)
    ridged = 1 - np.abs(2 * periodic_noise((N, N), beta=2.0, seed=seed + 2, stretch=[1.0, 2.6], drop_low=5) - 1)
    height = 0.55 * swell + 0.25 * chop + 0.2 * ridged ** 2
    return (height - height.min()) / (height.max() - height.min()), ridged


def normal_map(height, rms_slope=0.38):
    """Tangent-space normal map (OpenGL convention: green up); gradients wrap because the
    field is periodic. Scaled so the slopes' RMS is `rms_slope` whatever the field's size."""
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5
    scale = rms_slope / np.sqrt(np.mean(dx * dx + dy * dy))
    dx, dy = dx * scale, dy * scale
    inv = 1 / np.sqrt(dx * dx + dy * dy + 1)
    return np.dstack([(-dx * inv) * 0.5 + 0.5, (dy * inv) * 0.5 + 0.5, inv * 0.5 + 0.5])


height, ridged = water_field(11)
deep = np.array([0.025, 0.085, 0.13])
shallow = np.array([0.07, 0.22, 0.27])
crest_tint = np.array([0.22, 0.42, 0.46])
lum = smooth(height, 0.2, 0.95)
albedo = deep[None, None] * (1 - lum[..., None]) + shallow[None, None] * lum[..., None]
# A hint of light where the ridges peak; the mirror layers over this do the real glinting,
# and strong lines here read as seams.
lines = smooth(ridged, 0.9, 0.99) * smooth(height, 0.5, 0.85)
albedo = albedo * (1 - lines[..., None] * 0.3) + crest_tint[None, None] * lines[..., None] * 0.3
save_rgb('sea_base.png', albedo)
save_rgb('sea_normal.png', normal_map(height))

# --- foam streaks adrift on the surface ------------------------------------------
streak = 1 - np.abs(2 * periodic_noise((N, N), beta=2.0, seed=21, stretch=[1.0, 7.0], drop_low=2.5) - 1)
tear = periodic_noise((N, N), beta=1.6, seed=22, drop_low=5)
flecks = periodic_noise((N, N), beta=1.2, seed=23, drop_low=14)
crests_a = smooth(streak, 0.84, 0.96) * (0.35 + 0.65 * tear)
crests_a = crests_a * smooth(tear + crests_a * 0.6, 0.7, 1.0)
crests_a += smooth(flecks, 0.9, 0.98) * 0.45
crests_a = np.clip(crests_a, 0, 1)
foam_rgb = np.array([0.93, 0.98, 1.0])
save_rgba('sea_crests.png', np.broadcast_to(foam_rgb, (N, N, 3)) * (0.7 + 0.3 * crests_a[..., None]), crests_a)

# --- the collar of foam round a rock ---------------------------------------------
M = 256
ys, xs = np.mgrid[0:M, 0:M]
u = (xs + 0.5) / M - 0.5
v = (ys + 0.5) / M - 0.5
r = np.sqrt(u * u + v * v)
ring_noise = periodic_noise((M, M), beta=1.8, seed=31, drop_low=3)
ring_fine = periodic_noise((M, M), beta=1.4, seed=32, drop_low=9)
# Dense right at the rock (the plane is sized so r = 0.2 is the rock's foot), gone well before the rim.
band = smooth(r, 0.17, 0.23) * (1 - smooth(r, 0.25, 0.38))
ring_a = band * (0.5 + 0.5 * ring_noise) * (0.7 + 0.3 * ring_fine)
ring_a = ring_a * smooth(ring_noise * 0.8 + band * 0.6, 0.5, 0.95)
ring_a = np.clip(ring_a * 1.25, 0, 1) * (1 - smooth(r, 0.46, 0.5))
save_rgba('foam_ring.png', np.broadcast_to(foam_rgb, (M, M, 3)), ring_a)

# --- the band of foam along a cliff foot (the middle line lies on the rock's foot) --
W, H = 512, 128
edge_noise = periodic_noise((H, W), beta=1.9, seed=41, stretch=[1.0, 1.0], drop_low=2)
edge_fine = periodic_noise((H, W), beta=1.3, seed=42, drop_low=8)
vv = (np.arange(H)[:, None] + 0.5) / H
# Symmetric about the middle so the strip can lie either way round over the foot.
near = 1 - np.abs(2 * vv - 1)                   # 1 on the middle line = the rock
dense = smooth(near, 0.15, 0.95) ** 0.9
tongues = smooth(edge_noise * 0.9 + dense * 0.8, 0.62, 1.05)
edge_a = (dense * 0.75 + 0.25) * tongues * (0.75 + 0.25 * edge_fine)
edge_a = np.clip(edge_a + smooth(near, 0.85, 1.0) * 0.6, 0, 1)
save_rgba('foam_edge.png', np.broadcast_to(foam_rgb, (H, W, 3)), edge_a)

# --- the flipbook: a wave breaking on the rock, from above -----------------------
TILE = 128
COLS = ROWS = 8
FRAMES = COLS * ROWS
vol_a = periodic_noise((TILE, TILE, FRAMES), beta=2.6, seed=51, drop_low=1.5)
vol_b = periodic_noise((TILE, TILE, FRAMES), beta=1.5, seed=52, drop_low=6)
ys, xs = np.mgrid[0:TILE, 0:TILE]
u = (xs + 0.5) / TILE - 0.5
v = (ys + 0.5) / TILE - 0.5
r = np.sqrt((u / 1.25) ** 2 + v * v)
r_true = np.sqrt(u * u + v * v)
sheet = np.zeros((ROWS * TILE, COLS * TILE, 4))
for f in range(FRAMES):
    t = f / (FRAMES - 1)
    na = vol_a[:, :, f]
    nb = vol_b[:, :, f]
    # The surge front races out, then slows; the band behind it thins.
    front = 0.05 + 0.34 * (1 - (1 - t) ** 2.4)
    width = 0.14 * (1 - 0.55 * t) + 0.02
    # A ragged front: the radius wobbles with the noise, more as it ages.
    rr = r * (1 + (na - 0.5) * (0.5 + 0.5 * t)) + (nb - 0.5) * 0.05
    surge = np.exp(-((rr - front) / width) ** 2)
    core = np.exp(-(rr / 0.11) ** 2) * (1 - t) ** 2.5 * 1.6
    behind = smooth(front - rr, 0.0, 0.12) * (1 - t) ** 1.4 * 0.55 * (0.4 + 0.6 * nb)
    a = np.clip(surge + core + behind, 0, 1)
    # Rises in a blink, hangs, then tears apart from the thin places outward.
    fade = smooth(t, 0.0, 0.06) * (1 - smooth(t, 0.42, 1.0))
    threshold = 0.18 + 0.55 * t
    a = a * fade * smooth(nb * 0.7 + a * 0.8, threshold, threshold + 0.32)
    a = a * (1 - smooth(r_true, 0.41, 0.485))
    rgb = np.array([0.78, 0.9, 0.96])[None, None] * (1 - a[..., None]) + np.ones(3)[None, None] * a[..., None]
    row, col = divmod(f, COLS)
    sheet[row * TILE:(row + 1) * TILE, col * TILE:(col + 1) * TILE, :3] = rgb
    sheet[row * TILE:(row + 1) * TILE, col * TILE:(col + 1) * TILE, 3] = a
save_rgba('wave_sheet.png', sheet[..., :3], sheet[..., 3])
