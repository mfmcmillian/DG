"""Front, side and top pictures of GLB models, to check a model's facing and size without opening the game.

    python tools/preview-glb.py out.png a.glb b.glb ...

Each model is a row of three orthographic views on a one-metre grid:
front (seen from +z: +x right, +y up), side (seen from +x: +z left) and top
(seen from above: +x right, +z down). A model that faces +z shows its face in
the first, its nose pointing left in the second and down in the third.
"""

import io
import json
import struct
import sys

import numpy as np
from PIL import Image, ImageDraw

COMPONENT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
CELL = 360


def load(path):
    data = open(path, "rb").read()
    length = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:20 + length])
    blob = data[20 + length + 8:]

    def view(index):
        v = doc["bufferViews"][index]
        return blob[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]], v.get("byteStride")

    def accessor(index):
        a = doc["accessors"][index]
        raw, stride = view(a["bufferView"])
        kind, width = COMPONENT[a["componentType"]], WIDTH[a["type"]]
        offset = a.get("byteOffset", 0)
        if stride and stride != np.dtype(kind).itemsize * width:
            rows = [np.frombuffer(raw, kind, width, offset + i * stride) for i in range(a["count"])]
            out = np.array(rows)
        else:
            out = np.frombuffer(raw, kind, a["count"] * width, offset).reshape(a["count"], width)
        if a.get("normalized"):
            out = out.astype(np.float32) / np.iinfo(kind).max
        return out

    def matrix(node):
        if "matrix" in node:
            return np.array(node["matrix"], dtype=np.float64).reshape(4, 4).T
        m = np.eye(4)
        x, y, z, w = node.get("rotation", [0, 0, 0, 1])
        m[:3, :3] = [
            [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
            [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
            [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
        ]
        m[:3, :3] *= np.array(node.get("scale", [1, 1, 1]))
        m[:3, 3] = node.get("translation", [0, 0, 0])
        return m

    images = {}

    def texture(material):
        info = doc["materials"][material].get("pbrMetallicRoughness", {}) if material is not None else {}
        tint = np.array(info.get("baseColorFactor", [1, 1, 1, 1])[:3])
        tex = info.get("baseColorTexture")
        if not tex:
            return None, tint
        source = doc["textures"][tex["index"]]["source"]
        if source not in images:
            raw, _ = view(doc["images"][source]["bufferView"])
            images[source] = np.asarray(Image.open(io.BytesIO(raw)).convert("RGB").resize((512, 512)), dtype=np.float32) / 255
        return images[source], tint

    points, colours = [], []
    rng = np.random.default_rng(1)

    def visit(index, parent):
        node = doc["nodes"][index]
        m = parent @ matrix(node)
        if "mesh" in node:
            for prim in doc["meshes"][node["mesh"]]["primitives"]:
                pos = accessor(prim["attributes"]["POSITION"]).astype(np.float64)
                pos = pos @ m[:3, :3].T + m[:3, 3]
                idx = accessor(prim["indices"]).reshape(-1, 3) if "indices" in prim else np.arange(len(pos)).reshape(-1, 3)
                uv = accessor(prim["attributes"]["TEXCOORD_0"]).astype(np.float64) if "TEXCOORD_0" in prim["attributes"] else None
                image, tint = texture(prim.get("material"))
                a, b, c = pos[idx[:, 0]], pos[idx[:, 1]], pos[idx[:, 2]]
                normal = np.cross(b - a, c - a)
                area = np.linalg.norm(normal, axis=1) / 2
                normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-12)
                per = np.clip((area / max(area.sum(), 1e-9) * 400000).astype(int), 3, 4000)
                tri = np.repeat(np.arange(len(idx)), per)
                u, v = rng.random(len(tri)), rng.random(len(tri))
                flip = u + v > 1
                u[flip], v[flip] = 1 - u[flip], 1 - v[flip]
                w = 1 - u - v
                p = a[tri] * w[:, None] + b[tri] * u[:, None] + c[tri] * v[:, None]
                if uv is not None and image is not None:
                    t = uv[idx[tri, 0]] * w[:, None] + uv[idx[tri, 1]] * u[:, None] + uv[idx[tri, 2]] * v[:, None]
                    px = np.clip((t[:, 0] % 1) * 511, 0, 511).astype(int)
                    py = np.clip((t[:, 1] % 1) * 511, 0, 511).astype(int)
                    colour = image[py, px] * tint
                else:
                    colour = np.tile(tint, (len(tri), 1))
                shade = 0.55 + 0.45 * np.abs(normal[tri] @ np.array([0.35, 0.8, 0.5]))
                points.append(p)
                colours.append(colour * shade[:, None])
        for child in node.get("children", []):
            visit(child, m)

    for index in doc["scenes"][doc.get("scene", 0)]["nodes"]:
        visit(index, np.eye(4))
    return np.concatenate(points), np.concatenate(colours)


def panel(points, colours, across, up, depth, centre, extent, title):
    """One orthographic view: `across`/`up` are (axis, sign) for the picture's x and y, `depth` the axis whose larger value is nearer."""
    scale = (CELL - 30) / extent
    x = ((points[:, across[0]] - centre[across[0]]) * across[1] * scale + CELL / 2).astype(int)
    y = (CELL / 2 - (points[:, up[0]] - centre[up[0]]) * up[1] * scale).astype(int)
    ok = (x >= 0) & (x < CELL) & (y >= 0) & (y < CELL)
    order = np.argsort(points[ok, depth[0]] * depth[1])
    image = np.full((CELL, CELL, 3), 0.11, dtype=np.float32)
    # A one-metre grid through the model's centre lines.
    for k in range(-20, 21):
        gx = int((k - centre[across[0]] * across[1] % 1) * scale + CELL / 2)
        gy = int(CELL / 2 - (k - centre[up[0]] * up[1] % 1) * scale)
        if 0 <= gx < CELL:
            image[:, gx] = 0.17
        if 0 <= gy < CELL:
            image[gy, :] = 0.17
    image[y[ok][order], x[ok][order]] = colours[ok][order]
    picture = Image.fromarray((np.clip(image, 0, 1) * 255).astype(np.uint8))
    ImageDraw.Draw(picture).text((6, 4), title, fill=(255, 220, 120))
    return picture


def main():
    out, paths = sys.argv[1], sys.argv[2:]
    sheet = Image.new("RGB", (CELL * 3, CELL * len(paths)), (20, 22, 28))
    for row, path in enumerate(paths):
        points, colours = load(path)
        low, high = points.min(axis=0), points.max(axis=0)
        centre, size = (low + high) / 2, high - low
        extent = max(size.max(), 0.5) * 1.08
        name = path.replace("\\", "/").split("/")[-1]
        label = f"{name}  {size[0]:.2f} x {size[1]:.2f} x {size[2]:.2f} m"
        sheet.paste(panel(points, colours, (0, 1), (1, 1), (2, 1), centre, extent, f"{label}  FRONT (+x right)"), (0, row * CELL))
        sheet.paste(panel(points, colours, (2, -1), (1, 1), (0, 1), centre, extent, "SIDE from +x (+z left)"), (CELL, row * CELL))
        sheet.paste(panel(points, colours, (0, 1), (2, -1), (1, 1), centre, extent, "TOP (+x right, +z down)"), (CELL * 2, row * CELL))
    sheet.save(out)
    print(f"wrote {out}")


main()
