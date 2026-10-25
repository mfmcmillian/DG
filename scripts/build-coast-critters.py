"""
The Drowned Coast's small life (src/coastCritters.ts): a gull and a shore crab,
built from primitives in the kit's low-poly manner, with their clips as node
animations (no armature), so the scene plays them through an ordinary Animator.

  blender -b --python scripts/build-coast-critters.py

Writes models/kits/coast/coast_gull.glb and coast_crab.glb (plain colour
materials, no textures). Both face glTF +Z (Blender -Y) with the origin at the
feet, like the kit's pieces.

Clips:
  gull   perch  1.0 s  wings folded along the body (a loop that barely moves)
         flap   0.5 s  wings beating
         glide  2.0 s  wings out, a slow rock
  crab   sit    1.0 s  still
         scuttle 0.4 s legs working, the body bobbing
"""

import bpy, math, os
from mathutils import Vector

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
OUT = os.path.join(ROOT, 'models', 'kits', 'coast')
FPS = 30

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = FPS
bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'


def material(name, rgb):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = (*rgb, 1)
    bsdf.inputs['Roughness'].default_value = 0.85
    return m


def ico(name, radius, scale, at, mat, subdiv=1, parent=None):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv, radius=radius, location=at)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    o.data.materials.append(mat)
    if parent is not None:
        o.parent = parent
        o.matrix_parent_inverse = parent.matrix_world.inverted()
    return o


def box(name, size, at, mat, parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    o.data.materials.append(mat)
    if parent is not None:
        o.parent = parent
        o.matrix_parent_inverse = parent.matrix_world.inverted()
    return o


def cone(name, radius, depth, at, rot, mat, parent=None):
    bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=radius, radius2=0, depth=depth, location=at, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(mat)
    if parent is not None:
        o.parent = parent
        o.matrix_parent_inverse = parent.matrix_world.inverted()
    return o


def limb(name, verts_faces, at, mat, parent):
    """A mesh from explicit vertices (its origin is where it hinges), parented."""
    verts, faces = verts_faces
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    o.location = at
    o.data.materials.append(mat)
    o.parent = parent
    o.matrix_parent_inverse = parent.matrix_world.inverted()
    return o


def wing(side):
    """Two quads out from the hinge to the tip, the outer one tipped grey-black. side -1 = left (out along -x)."""
    s = side
    verts = [
        (0, -0.09, 0), (0, 0.09, 0), (s * 0.26, 0.07, 0), (s * 0.26, -0.1, 0),
        (s * 0.52, 0.02, 0.0), (s * 0.52, -0.09, 0.01)
    ]
    faces = [(0, 1, 2, 3), (3, 2, 4, 5)]
    return verts, faces


def leg(side):
    """A thin stick out and down from the hinge, with a knee: three segments' worth of vertices in a strip."""
    s = side
    verts = [
        (0, -0.008, 0.006), (0, 0.008, 0.006), (0, 0.008, -0.006), (0, -0.008, -0.006),
        (s * 0.09, -0.008, 0.03), (s * 0.09, 0.008, 0.03), (s * 0.09, 0.008, 0.018), (s * 0.09, -0.008, 0.018),
        (s * 0.15, -0.004, -0.045), (s * 0.15, 0.004, -0.045), (s * 0.15, 0.004, -0.05), (s * 0.15, -0.004, -0.05)
    ]
    faces = []
    for a in (0, 4):
        b = a + 4
        faces += [(a, a + 1, b + 1, b), (a + 1, a + 2, b + 2, b + 1), (a + 2, a + 3, b + 3, b + 2), (a + 3, a, b, b + 3)]
    return verts, faces


def key_clip(objects, name, seconds, pose):
    """Key `pose(t) -> {object: (rx, ry, rz) degrees, 'loc': {object: (x, y, z)}}` every frame on an NLA track `name` per object."""
    frames = int(round(seconds * FPS))
    acts = {}
    for o in objects:
        o.rotation_mode = 'XYZ'
        ad = o.animation_data or o.animation_data_create()
        act = bpy.data.actions.new(f'{o.name}_{name}')
        ad.action = act
        acts[o] = (ad, act)
    for f in range(frames + 1):
        t = f / FPS
        rots, locs = pose(t)
        for o in objects:
            base = BASE_ROT[o]
            r = rots.get(o, (0, 0, 0))
            o.rotation_euler = (math.radians(base[0] + r[0]), math.radians(base[1] + r[1]), math.radians(base[2] + r[2]))
            o.keyframe_insert('rotation_euler', frame=f + 1)
            if o in locs:
                bl = BASE_LOC[o]
                o.location = (bl[0] + locs[o][0], bl[1] + locs[o][1], bl[2] + locs[o][2])
                o.keyframe_insert('location', frame=f + 1)
    for o, (ad, act) in acts.items():
        ad.action = None
        track = ad.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, 1, act)
        strip.name = name
        if hasattr(strip, 'action_slot') and len(act.slots):
            strip.action_slot = act.slots[0]


def export(name, objects):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, name + '.glb'),
        export_format='GLB',
        use_selection=True,
        export_apply=False,
        export_yup=True,
        export_materials='EXPORT',
        export_normals=True,
        export_texcoords=False,
        export_animations=True,
        export_animation_mode='NLA_TRACKS',
        export_force_sampling=True,
        export_frame_range=False,
        # The still clips (perch, sit) are constant poses: keep them, the exporter would drop them as "unchanging".
        export_optimize_animation_size=False,
        export_optimize_animation_keep_anim_object=True,
        export_skins=False,
        export_morph=False,
        export_lights=False,
        export_cameras=False,
        export_extras=False,
    )
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objects if o.type == 'MESH')
    print(f'[critters] {name}.glb: {len(objects)} nodes, {tris} tris')


BASE_ROT = {}
BASE_LOC = {}


def settle(objects):
    for o in objects:
        BASE_ROT[o] = tuple(math.degrees(a) for a in o.rotation_euler)
        BASE_LOC[o] = tuple(o.location)


# --- the gull ----------------------------------------------------------------------------------
white = material('gull_white', (0.93, 0.93, 0.9))
grey = material('gull_grey', (0.42, 0.45, 0.5))
yellow = material('gull_beak', (0.95, 0.72, 0.15))
black = material('critter_black', (0.03, 0.03, 0.03))

root = bpy.data.objects.new('coast_gull', None)
bpy.context.collection.objects.link(root)
body = ico('gull_body', 1, (0.085, 0.2, 0.075), (0, 0.02, 0.13), white, subdiv=2, parent=root)
head = ico('gull_head', 1, (0.055, 0.06, 0.055), (0, -0.2, 0.19), white, subdiv=1, parent=root)
beak = cone('gull_beak', 0.018, 0.09, (0, -0.29, 0.185), (math.radians(-90), 0, 0), yellow, parent=root)
eye_l = ico('gull_eye_l', 1, (0.01, 0.01, 0.01), (-0.045, -0.21, 0.205), black, subdiv=0, parent=root)
eye_r = ico('gull_eye_r', 1, (0.01, 0.01, 0.01), (0.045, -0.21, 0.205), black, subdiv=0, parent=root)
tail = limb('gull_tail', ([(-0.05, 0, 0), (0.05, 0, 0), (0.07, 0.16, 0.01), (-0.07, 0.16, 0.01)], [(0, 1, 2, 3)]), (0, 0.18, 0.14), grey, root)
wing_l = limb('gull_wing_l', wing(-1), (-0.07, 0.0, 0.17), white, root)
wing_r = limb('gull_wing_r', wing(1), (0.07, 0.0, 0.17), white, root)
for w in (wing_l, wing_r):
    w.data.materials.append(grey)
    w.data.polygons[1].material_index = 1
# Legs: two short sticks down to the feet at the origin's height.
leg_l = box('gull_leg_l', (0.012, 0.012, 0.075), (-0.03, 0.03, 0.04), yellow, parent=root)
leg_r = box('gull_leg_r', (0.012, 0.012, 0.075), (0.03, 0.03, 0.04), yellow, parent=root)
gull_parts = [root, body, head, beak, eye_l, eye_r, tail, wing_l, wing_r, leg_l, leg_r]
gull_moving = [wing_l, wing_r, body, head]
settle(gull_moving)


def gull_perch(t):
    # Folded: swung back along the body and dropped to its side.
    return {wing_l: (0, 55, -70), wing_r: (0, -55, 70)}, {}


def gull_flap(t):
    a = 38 * math.sin(2 * math.pi * t / 0.5)
    bob = 0.012 * math.sin(2 * math.pi * t / 0.5 + 1.2)
    return {wing_l: (0, -a, 0), wing_r: (0, a, 0), body: (0, 0, 0), head: (0, 0, 0)}, {body: (0, 0, bob), head: (0, 0, bob)}


def gull_glide(t):
    a = 10 + 3 * math.sin(2 * math.pi * t / 2.0)
    roll = 4 * math.sin(2 * math.pi * t / 2.0)
    return {wing_l: (0, -a + roll, 0), wing_r: (0, a + roll, 0)}, {}


key_clip(gull_moving, 'perch', 1.0, gull_perch)
key_clip(gull_moving, 'flap', 0.5, gull_flap)
key_clip(gull_moving, 'glide', 2.0, gull_glide)
export('coast_gull', gull_parts)

# --- the crab ------------------------------------------------------------------------------------
red = material('crab_red', (0.76, 0.2, 0.09))
dark = material('crab_dark', (0.5, 0.12, 0.06))

croot = bpy.data.objects.new('coast_crab', None)
bpy.context.collection.objects.link(croot)
shell = ico('crab_shell', 1, (0.17, 0.12, 0.055), (0, 0, 0.075), red, subdiv=2, parent=croot)
c_eye_l = ico('crab_eye_l', 1, (0.012, 0.012, 0.012), (-0.045, -0.1, 0.13), black, subdiv=0, parent=croot)
c_eye_r = ico('crab_eye_r', 1, (0.012, 0.012, 0.012), (0.045, -0.1, 0.13), black, subdiv=0, parent=croot)
stalk_l = box('crab_stalk_l', (0.01, 0.01, 0.03), (-0.045, -0.1, 0.115), dark, parent=croot)
stalk_r = box('crab_stalk_r', (0.01, 0.01, 0.03), (0.045, -0.1, 0.115), dark, parent=croot)
claw_l = ico('crab_claw_l', 1, (0.05, 0.075, 0.035), (-0.14, -0.14, 0.06), red, subdiv=1, parent=croot)
claw_r = ico('crab_claw_r', 1, (0.05, 0.075, 0.035), (0.14, -0.14, 0.06), red, subdiv=1, parent=croot)
pincer_l = box('crab_pincer_l', (0.03, 0.05, 0.02), (-0.15, -0.2, 0.06), dark, parent=croot)
pincer_r = box('crab_pincer_r', (0.03, 0.05, 0.02), (0.15, -0.2, 0.06), dark, parent=croot)
legs = []
for i, y in enumerate((-0.06, 0.0, 0.06)):
    legs.append(limb(f'crab_leg_l{i}', leg(-1), (-0.14, y, 0.06), dark, croot))
    legs.append(limb(f'crab_leg_r{i}', leg(1), (0.14, y, 0.06), dark, croot))
crab_parts = [croot, shell, c_eye_l, c_eye_r, stalk_l, stalk_r, claw_l, claw_r, pincer_l, pincer_r, *legs]
crab_moving = [*legs, shell, claw_l, claw_r]
settle(crab_moving)


def crab_sit(t):
    return {}, {}


def crab_scuttle(t):
    rots = {}
    for i, lg in enumerate(legs):
        side = -1 if i % 2 == 0 else 1
        phase = (i // 2) * 2.1 + (0 if side < 0 else math.pi)
        lift = 22 * max(0, math.sin(2 * math.pi * t / 0.4 + phase))
        swing = 10 * math.sin(2 * math.pi * t / 0.4 + phase)
        # Lift is about the leg's own forward axis (y), the swing about the vertical.
        rots[lg] = (0, -side * lift, swing)
    bob = 0.006 * math.sin(2 * math.pi * t / 0.2)
    rots[shell] = (0, 2 * math.sin(2 * math.pi * t / 0.4), 0)
    rots[claw_l] = (6 * math.sin(2 * math.pi * t / 0.4), 0, 0)
    rots[claw_r] = (6 * math.sin(2 * math.pi * t / 0.4 + math.pi), 0, 0)
    return rots, {shell: (0, 0, bob)}


key_clip(crab_moving, 'sit', 1.0, crab_sit)
key_clip(crab_moving, 'scuttle', 0.4, crab_scuttle)
export('coast_crab', crab_parts)
