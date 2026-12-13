"""Build the Yule Wheel's models: the standing prize wheel of src/frostWheel.ts.

    "C:/Program Files/Blender Foundation/Blender 5.1/blender.exe" --background --factory-startup --python tools/build-yule-wheel.py
    ... --python tools/build-yule-wheel.py -- preview.png      also render the assembled wheel from the game's camera

Three models come out, into models/frostwatch/:

  yule_wheel_stand.glb    what stands still: the marquee ring with its candy-cane rope and bulb cups, the pointer's
                          housing and star, the trestles on their sleigh runners. Laid out in the snowfield's own
                          space with the lean baked in, so it goes in at the wheel group's origin.
  yule_wheel_disc.glb     what turns: the board behind the painted face, the gold rim, the ten pegs and the hub.
                          Its origin is the face's middle.
  yule_wheel_pointer.glb  the pointer's tongue, hung from its pivot.

The painted face and the bulbs are not here: the scene draws those itself, so the face can be repainted
(scripts/build-frostwatch-wheel.py) and the bulbs can flash.

Axes. A model is written facing glTF +z like the scene's other models, and the scene puts each in turned half
round (a yaw of 180), which lands Blender's (x, y, z) on the scene's (x, z, y): Blender y is the scene's depth,
Blender z its height. In the wheel's own plane that is x across the face, z up it and y into it.
The numbers below are frostWheel.ts's; keep the two in step.
"""

import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "models/frostwatch"

# --- src/frostWheel.ts ---
HUB = (0.0, 5.0, 2.0)        # x, height, depth
RADIUS = 4.6
LEAN = 30.0
GROUND = -0.5
TURNING_BACK = -0.2          # the turning part, into the wheel from its hub
POINTER_UP = RADIUS + 0.75   # the pointer's pivot, up the face and into it
POINTER_BACK = -0.78
BULBS = 20
BULB_OUT = RADIUS + 0.82
BULB_BACK = -0.26

# name: (colour as the scene's own Color4 would give it, metallic, roughness, how much of its own colour it gives off, so it reads in the night)
MATERIALS = {
    "gold": ((0.96, 0.74, 0.26), 0.2, 0.42, 0.45),
    "gold_bright": ((1.0, 0.80, 0.30), 0.2, 0.4, 0.70),
    "red": ((0.66, 0.08, 0.11), 0.0, 0.5, 0.25),
    "candy_red": ((0.80, 0.07, 0.10), 0.0, 0.5, 0.35),
    "candy_white": ((0.92, 0.92, 0.94), 0.0, 0.5, 0.25),
    "wood": ((0.22, 0.06, 0.06), 0.0, 0.7, 0.12),
    "berry": ((0.86, 0.10, 0.12), 0.0, 0.4, 0.90),
    "tongue": ((0.92, 0.10, 0.12), 0.0, 0.45, 1.0),
}

# A builder's own space (x, y in the face, z into it) onto the wheel's plane in Blender (x across, z up, y into it).
FACE = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
# The wheel's plane onto the snowfield: leaned back about x, its hub lifted into place.
LEANED = Matrix.Translation((HUB[0], HUB[2], HUB[1])) @ Matrix.Rotation(math.radians(-LEAN), 4, "X")


def ground(x: float, height: float, depth: float) -> Vector:
    """A point of the snowfield (the scene's x, y, z) in Blender."""
    return Vector((x, depth, height))


class Model:
    """Parts gathered into one mesh. Every part is a closed skin, turned inside out here if it was wound that way."""

    def __init__(self, name: str):
        self.name = name
        self.verts: list[Vector] = []
        self.faces: list[tuple[int, ...]] = []
        self.materials: list[str] = []
        self.smooth: list[bool] = []

    def add(self, part, material, matrix: Matrix = Matrix.Identity(4)) -> None:
        verts, faces, smooth = part
        points = [matrix @ Vector(v) for v in verts]
        volume = 0.0
        for face in faces:
            for k in range(1, len(face) - 1):
                volume += points[face[0]].dot(points[face[k]].cross(points[face[k + 1]]))
        if volume < 0:
            faces = [tuple(reversed(face)) for face in faces]
        base = len(self.verts)
        self.verts += points
        for i, face in enumerate(faces):
            self.faces.append(tuple(base + k for k in face))
            self.materials.append(material[i] if isinstance(material, list) else material)
            self.smooth.append(smooth[i])

    def build(self) -> bpy.types.Object:
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata([tuple(v) for v in self.verts], [], self.faces)
        names = sorted(set(self.materials))
        for name in names:
            mesh.materials.append(material(name))
        mesh.polygons.foreach_set("material_index", [names.index(m) for m in self.materials])
        mesh.polygons.foreach_set("use_smooth", self.smooth)
        mesh.update()
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        print(f"{self.name}: {sum(len(f) - 2 for f in self.faces)} triangles")
        return obj


def material(name: str) -> bpy.types.Material:
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    colour, metallic, roughness, glow = MATERIALS[name]
    # A model's colours are linear light, the scene's are what the screen shows: written as they are, gold came out cream and red pink.
    colour = tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in colour)
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    shader.inputs["Base Color"].default_value = colour + (1,)
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Emission Color"].default_value = tuple(c * glow for c in colour) + (1,)
    shader.inputs["Emission Strength"].default_value = 1.0
    return mat


# --- shapes: each returns (points, faces, which faces shade smooth) in its own space -------------


def arc(cx: float, cy: float, radius: float, start: float, end: float, steps: int) -> list[tuple[float, float]]:
    """Points round (cx, cy) from `start` to `end` degrees, both ends included."""
    return [(cx + radius * math.cos(math.radians(start + (end - start) * k / steps)), cy + radius * math.sin(math.radians(start + (end - start) * k / steps))) for k in range(steps + 1)]


def corners(points: list[tuple[float, float]], sharp: float) -> list[bool]:
    """Which points of a closed line turn hard enough to want an edge there."""
    out = []
    for i in range(len(points)):
        a = Vector(points[i]) - Vector(points[i - 1])
        b = Vector(points[(i + 1) % len(points)]) - Vector(points[i])
        out.append(a.length < 1e-9 or b.length < 1e-9 or math.degrees(a.angle(b)) > sharp)
    return out


def lathe(profile: list[tuple[float, float]], segments: int = 48, sharp: float = 30):
    """A closed profile of (radius, height) turned about z. A profile that starts and ends on the axis closes along it."""
    verts: list[tuple[float, float, float]] = []
    faces = []
    hard = corners(profile, sharp)

    def ring(i: int) -> list[int]:
        radius, height = profile[i]
        start = len(verts)
        if radius < 1e-6:
            verts.append((0, 0, height))
            return [start] * segments
        for s in range(segments):
            turn = 2 * math.pi * s / segments
            verts.append((radius * math.cos(turn), radius * math.sin(turn), height))
        return list(range(start, start + segments))

    first = previous = None
    for i in range(len(profile)):
        j = (i + 1) % len(profile)
        start = previous if previous is not None and not hard[i] else ring(i)
        if i == 0:
            first = start
        end = first if j == 0 and not hard[0] else ring(j)
        previous = end
        on_axis, to_axis = profile[i][0] < 1e-6, profile[j][0] < 1e-6
        if on_axis and to_axis:
            continue
        for s in range(segments):
            t = (s + 1) % segments
            if on_axis:
                faces.append((start[s], end[s], end[t]))
            elif to_axis:
                faces.append((start[s], end[s], start[t]))
            else:
                faces.append((start[s], end[s], end[t], start[t]))
    return verts, faces, [True] * len(faces)


def hoop(major: float, minor: float, segments: int = 48):
    """A plain round ring about z."""
    return lathe(arc(major, 0.0, minor, 0, 360, 10)[:-1], segments, 60)


def rounded(cx: float, cy: float, half_width: float, half_height: float, radius: float) -> list[tuple[float, float]]:
    """The outline of a box with its four corners rounded."""
    w, h = half_width - radius, half_height - radius
    return arc(cx + w, cy + h, radius, 0, 90, 4) + arc(cx - w, cy + h, radius, 90, 180, 4) + arc(cx - w, cy - h, radius, 180, 270, 4) + arc(cx + w, cy - h, radius, 270, 360, 4)


def ball(radius: float, segments: int = 16):
    return lathe([(radius * math.sin(math.radians(a)), -radius * math.cos(math.radians(a))) for a in range(0, 181, 20)], segments, 60)


def prism(outline: list[tuple[float, float]], near: float, far: float, chamfer: float = 0.0, sharp: float = 30):
    """A flat outline (x, y) pushed from z = near to z = far, its two rims cut back by `chamfer`."""
    count = len(outline)
    cx, cy = sum(p[0] for p in outline) / count, sum(p[1] for p in outline) / count
    reach = sum(math.hypot(p[0] - cx, p[1] - cy) for p in outline) / count
    inset = max(0.0, 1 - chamfer / reach)
    sections = [(inset, near), (1, near + chamfer), (1, far - chamfer), (inset, far)] if chamfer else [(1, near), (1, far)]
    hard = corners(outline, sharp)
    verts: list[tuple[float, float, float]] = []
    faces = []
    smooth = []

    def point(section: int, i: int) -> int:
        scale, z = sections[section]
        verts.append((cx + (outline[i][0] - cx) * scale, cy + (outline[i][1] - cy) * scale, z))
        return len(verts) - 1

    for k in range(len(sections) - 1):
        first = previous = None
        for i in range(count):
            j = (i + 1) % count
            start = previous if previous is not None and not hard[i] else (point(k, i), point(k + 1, i))
            if i == 0:
                first = start
            end = first if j == 0 and not hard[0] else (point(k, j), point(k + 1, j))
            previous = end
            faces.append((start[0], end[0], end[1], start[1]))
            smooth.append(True)
    for section, front in ((0, True), (len(sections) - 1, False)):
        scale, z = sections[section]
        verts.append((cx, cy, z))
        middle = len(verts) - 1
        rim = [point(section, i) for i in range(count)]
        for i in range(count):
            j = (i + 1) % count
            faces.append((middle, rim[j], rim[i]) if front else (middle, rim[i], rim[j]))
            smooth.append(False)
    return verts, faces, smooth


def tube(path: list[Vector], radius, segments: int = 12):
    """A round bar along `path`, capped; `radius` is one figure or one per point."""
    radii = radius if isinstance(radius, list) else [radius] * len(path)
    tangents = []
    for i in range(len(path)):
        tangents.append((path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized())
    normal = tangents[0].orthogonal().normalized()
    verts: list[tuple[float, float, float]] = []
    faces = []
    smooth = []
    for i, at in enumerate(path):
        if i:
            normal = tangents[i - 1].rotation_difference(tangents[i]) @ normal
        side = tangents[i].cross(normal)
        for s in range(segments):
            turn = 2 * math.pi * s / segments
            verts.append(tuple(at + radii[i] * (math.cos(turn) * normal + math.sin(turn) * side)))
    for i in range(len(path) - 1):
        for s in range(segments):
            t = (s + 1) % segments
            faces.append((i * segments + s, (i + 1) * segments + s, (i + 1) * segments + t, i * segments + t))
            smooth.append(True)
    last = (len(path) - 1) * segments
    for start, centre in ((0, path[0]), (last, path[-1])):
        ring = []
        for s in range(segments):
            verts.append(verts[start + s])
            ring.append(len(verts) - 1)
        verts.append(tuple(centre))
        middle = len(verts) - 1
        for s in range(segments):
            t = (s + 1) % segments
            faces.append((middle, ring[s], ring[t]) if start == 0 else (middle, ring[t], ring[s]))
            smooth.append(False)
    return verts, faces, smooth


def rope(major: float, minor: float, height: float, around: int = 240, across: int = 8):
    """A ring of twisted rope about z: the mesh runs along the twist, so its two colours meet on clean lines. Returns the stripe of each face too."""
    verts = []
    for i in range(around):
        for j in range(across):
            turn = 2 * math.pi * (i + j) / around
            roll = 2 * math.pi * j / across
            reach = major + minor * math.cos(roll)
            verts.append((reach * math.cos(turn), reach * math.sin(turn), height + minor * math.sin(roll)))

    def index(i: int, j: int) -> int:
        # Once round the rope's section is one step on along the twist.
        if j == across:
            i, j = i + across, 0
        return (i % around) * across + j

    faces = []
    stripes = []
    for i in range(around):
        for j in range(across):
            faces.append((index(i, j), index(i + 1, j), index(i + 1, j + 1), index(i, j + 1)))
            stripes.append(i % across < across // 2)
    return (verts, faces, [True] * len(faces)), stripes


# --- the models -----------------------------------------------------------------------------------


def spoke(angle: float, radius: float, back: float = 0.0) -> Matrix:
    """A spot on the face, `angle` degrees round from its top."""
    a = math.radians(angle)
    return Matrix.Translation((radius * math.sin(a), radius * math.cos(a), back))


def disc() -> Model:
    m = Model("yule_wheel_disc")
    # The board the painted face lies on.
    m.add(lathe([(0, 0.04), (RADIUS + 0.3, 0.04), (RADIUS + 0.3, 0.3), (0, 0.3)], 96), "wood", FACE)
    # The gold rim: a half-round moulding standing proud of the face.
    bead = arc(RADIUS + 0.16, -0.08, 0.2, 180, 0, 10)
    m.add(lathe([(RADIUS - 0.04, 0.05)] + [(r, -0.08 - (h + 0.08)) for r, h in bead] + [(RADIUS + 0.36, 0.3), (RADIUS - 0.04, 0.3)], 96), "gold", FACE)
    # The pegs the pointer knocks on: a collar, a pin and a ball, on every line between two wedges.
    for i in range(10):
        at = spoke((i + 0.5) * 36, RADIUS - 0.24)
        m.add(lathe([(0, 0.02), (0.17, 0.02), (0.17, -0.04), (0.12, -0.08), (0, -0.08)], 12), "gold", FACE @ at)
        m.add(lathe([(0, 0.0), (0.085, 0.0), (0.085, -0.44), (0, -0.44)], 12), "gold", FACE @ at)
        m.add(ball(0.14, 14), "gold_bright", FACE @ at @ Matrix.Translation((0, 0, -0.5)))
    # The hub: a domed boss on a beaded foot, a holly berry on its crown.
    dome = [(0.79 * math.sin(math.radians(a)), 0.33 - 0.79 * math.cos(math.radians(a))) for a in (0, 8, 16, 24, 32, 40, 47, 51.7)]
    foot = [(r, -h) for r, h in arc(0.9, 0.1, 0.11, 180, 0, 8)]
    m.add(lathe(dome + [(0.62, -0.1)] + foot + [(1.01, 0.04), (0, 0.04)], 48), "gold", FACE)
    m.add(ball(0.22, 18), "berry", FACE @ Matrix.Translation((0, 0, -0.54)))
    # Six little studs round the berry, like a snowflake's points.
    for k in range(6):
        m.add(ball(0.07, 10), "gold_bright", FACE @ spoke(k * 60, 0.42, -0.36))
    return m


def stand() -> Model:
    m = Model("yule_wheel_stand")
    ring = LEANED @ FACE
    inner, outer = RADIUS + 0.44, RADIUS + 1.2
    # The marquee ring: a red dish the wheel turns in, with a channel round its front for the bulbs.
    m.add(lathe([
        (inner, 0.45), (inner, -0.22), (inner + 0.1, -0.3), (inner + 0.18, -0.3), (inner + 0.18, -0.14),
        (outer - 0.18, -0.14), (outer - 0.18, -0.3), (outer - 0.1, -0.3), (outer, -0.2), (outer, 0.55), (0, 0.55), (0, 0.45)
    ], 96), "red", ring)
    # Gold on the channel's two lips.
    for r in (inner + 0.14, outer - 0.14):
        m.add(hoop(r, 0.07, 96), "gold", ring @ Matrix.Translation((0, 0, -0.3)))
    # A candy-cane rope round the outside.
    twist, stripes = rope(outer, 0.2, -0.12)
    m.add(twist, ["candy_white" if white else "candy_red" for white in stripes], ring)
    # A gold cup under every bulb.
    for i in range(BULBS):
        m.add(lathe([(0, -0.12), (0.2, -0.12), (0.27, -0.2), (0.27, -0.23), (0.2, -0.23), (0.16, -0.17), (0, -0.17)], 14), "gold", ring @ spoke(i * 360 / BULBS, BULB_OUT))

    # The pointer's housing on the ring's top, and the star over it.
    top = RADIUS + 1.02
    m.add(prism(rounded(0, top, 0.75, 0.55, 0.14), -0.62, 0.5, 0.07), "gold", ring)
    m.add(lathe([(0, -0.78), (0.14, -0.78), (0.14, -0.6), (0, -0.6)], 12), "gold", ring @ Matrix.Translation((0, POINTER_UP, 0)))
    star = [((0.86 if k % 2 == 0 else 0.38) * math.sin(math.radians(k * 36)), top + 1.2 + (0.86 if k % 2 == 0 else 0.38) * math.cos(math.radians(k * 36))) for k in range(10)]
    m.add(prism(star, -0.28, 0.12, 0.09), "gold_bright", ring)

    # The trestles: two turned legs a side from a gold knuckle at the ring's shoulder, on a sleigh runner.
    for side in (-1, 1):
        knuckle = ground(side * (RADIUS + 1.7), HUB[1] + 0.2, HUB[2] + 0.3)
        m.add(ball(0.46, 18), "gold", Matrix.Translation(knuckle))
        m.add(tube([ground(side * (RADIUS + 0.7), HUB[1] + 0.2, HUB[2] + 0.3), knuckle], 0.2), "gold")
        m.add(lathe([(0, 0.4), (0.16, 0.4), (0.1, 0.62), (0.0, 0.78)], 12), "gold_bright", Matrix.Translation(knuckle))
        feet = [ground(side * (RADIUS + 2.3), GROUND + 0.16, -1.6), ground(side * (RADIUS + 2.3), GROUND + 0.16, 5.4)]
        for foot in feet:
            m.add(tube([knuckle, foot], 0.2, 16), "red")
            for part in (0.16, 0.5, 0.84):
                at = knuckle.lerp(foot, part)
                along = (foot - knuckle).normalized()
                m.add(tube([at - along * 0.14, at - along * 0.07, at + along * 0.07, at + along * 0.14], [0.22, 0.28, 0.28, 0.22], 16), "gold")
            m.add(lathe([(0, 0.0), (0.44, 0.0), (0.44, 0.1), (0.32, 0.2), (0.27, 0.48), (0, 0.48)], 16), "gold", Matrix.Translation((foot.x, foot.y, GROUND)))
        # A brace between the two legs.
        m.add(tube([knuckle.lerp(feet[0], 0.5), knuckle.lerp(feet[1], 0.5)], 0.11), "gold")
        # The runner: along the snow under both feet and curled up in front like a sleigh's.
        x = side * (RADIUS + 2.3)
        low = GROUND + 0.15
        runner = [ground(x, low, 6.1), ground(x, low, 2.0), ground(x, low, -2.1)]
        for k in range(1, 17):
            turn = math.radians(k * 15)
            reach = 0.85 - 0.02 * k
            runner.append(ground(x, low + 0.85 - reach * math.cos(turn), -2.1 - reach * math.sin(turn)))
        m.add(tube(runner, 0.14, 10), "gold")
    # A bar across on the snow at each end of the runners.
    for depth in (-1.6, 5.4):
        m.add(tube([ground(-(RADIUS + 2.3), GROUND + 0.15, depth), ground(RADIUS + 2.3, GROUND + 0.15, depth)], 0.13), "red")
    return m


def pointer() -> Model:
    m = Model("yule_wheel_pointer")
    # A teardrop hung from its pivot, point down, with a gold stud on the pin.
    lean = math.degrees(math.acos(0.4 / 1.2))
    drop = [(0, -1.2)] + arc(0, 0, 0.4, -90 + lean, 270 - lean, 16)
    m.add(prism(drop, -0.12, 0.12, 0.05), "tongue", FACE)
    m.add(lathe([(0, -0.26), (0.1, -0.24), (0.17, -0.18), (0.2, -0.1), (0, -0.1)], 14, 60), "gold_bright", FACE)
    return m


def export(obj: bpy.types.Object) -> None:
    for other in bpy.context.scene.objects:
        other.select_set(other == obj)
    bpy.context.view_layer.objects.active = obj
    target = OUT / f"{obj.name}.glb"
    bpy.ops.export_scene.gltf(filepath=str(target), export_format="GLB", use_selection=True, export_yup=True, export_texcoords=False, export_animations=False)
    print(f"wrote {target.relative_to(ROOT)} ({target.stat().st_size // 1024} KB)")


def preview(target: str, parts: dict[str, bpy.types.Object]) -> None:
    """The wheel put together as the scene does it, from the wheel tab's camera."""
    scene = bpy.context.scene
    parts["disc"].matrix_world = LEANED @ Matrix.Translation((0, TURNING_BACK, 0))
    parts["pointer"].matrix_world = LEANED @ Matrix.Translation((0, POINTER_BACK, POINTER_UP))
    half = RADIUS * 128 / 123
    face = bpy.data.meshes.new("face")
    face.from_pydata([(-half, 0, -half), (half, 0, -half), (half, 0, half), (-half, 0, half)], [], [(0, 1, 2, 3)])
    uv = face.uv_layers.new()
    for loop, at in zip(uv.data, ((0, 0), (1, 0), (1, 1), (0, 1))):
        loop.uv = at
    paint = bpy.data.materials.new("face")
    paint.use_nodes = True
    shader = next(n for n in paint.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    picture = paint.node_tree.nodes.new("ShaderNodeTexImage")
    picture.image = bpy.data.images.load(str(ROOT / "images/frostwatch/wheel-face.png"))
    paint.node_tree.links.new(picture.outputs["Color"], shader.inputs["Base Color"])
    paint.node_tree.links.new(picture.outputs["Color"], shader.inputs["Emission Color"])
    paint.node_tree.links.new(picture.outputs["Alpha"], shader.inputs["Alpha"])
    shader.inputs["Emission Strength"].default_value = 0.75
    face.materials.append(paint)
    board = bpy.data.objects.new("face", face)
    board.matrix_world = LEANED @ Matrix.Translation((0, TURNING_BACK, 0))
    scene.collection.objects.link(board)
    colours = [(1, 0.2, 0.16), (1, 0.82, 0.3), (0.24, 1, 0.42), (0.66, 0.9, 1)]
    for i in range(BULBS):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.18, segments=16, ring_count=8)
        bulb = bpy.context.object
        a = 2 * math.pi * i / BULBS
        bulb.matrix_world = LEANED @ Matrix.Translation((math.sin(a) * BULB_OUT, BULB_BACK, math.cos(a) * BULB_OUT))
        lit = bpy.data.materials.new(f"bulb{i}")
        lit.use_nodes = True
        shader = next(n for n in lit.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        shader.inputs["Base Color"].default_value = colours[i % 4] + (1,)
        shader.inputs["Emission Color"].default_value = colours[i % 4] + (1,)
        shader.inputs["Emission Strength"].default_value = 2.4 if i % 2 == 0 else 0.3
        bulb.data.materials.append(lit)
    bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0, GROUND))
    snow = bpy.data.materials.new("snow")
    snow.use_nodes = True
    next(n for n in snow.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value = (0.05, 0.08, 0.3, 1)
    bpy.context.object.data.materials.append(snow)
    for at, power in ((ground(0, 9.5, -4.5), 1200), (ground(-11, 6, 4), 500), (ground(11, 6, 4), 500)):
        lamp = bpy.data.objects.new("lamp", bpy.data.lights.new("lamp", "POINT"))
        lamp.data.energy = power
        lamp.data.color = (1, 0.9, 0.74)
        lamp.location = at
        scene.collection.objects.link(lamp)
    world = bpy.data.worlds.new("night")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.03, 0.05, 0.16, 1)
    scene.world = world
    eye, look = ground(0.81, 18.15, -7.69), ground(0.81, 4.76, 7.17)
    if len(sys.argv) > sys.argv.index("--") + 2 and sys.argv[sys.argv.index("--") + 2] == "close":
        eye = look + (eye - look) * 0.45
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    camera.data.sensor_fit = "VERTICAL"
    camera.data.angle_y = math.radians(60)
    camera.location = eye
    camera.rotation_euler = (look - eye).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(camera)
    scene.camera = camera
    scene.view_settings.view_transform = "Standard"
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 1280, 720
    scene.render.filepath = target
    bpy.ops.render.render(write_still=True)
    print(f"rendered {target}")


def main() -> None:
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj)
    OUT.mkdir(parents=True, exist_ok=True)
    parts = {"stand": stand().build(), "disc": disc().build(), "pointer": pointer().build()}
    for obj in parts.values():
        export(obj)
    extra = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if extra:
        preview(extra[0], parts)


main()
