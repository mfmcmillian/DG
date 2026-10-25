"""
Rig the Coast's Kraken arm: a bone chain up the exported static tentacle and a set
of baked clips named after the hero/mob clips (src/combatAnimations.ts), so the
enemy body plays them through the ordinary equipment Animator.

  blender -b --python scripts/rig-tentacle.py

Reads models/kits/coast/coast_tentacle.gltf (export-realm-kit.py's output) and writes
models/kits/coast/coast_tentacle_rig.gltf/.bin beside it, sharing the kit's atlas
textures (nothing else in the kit is touched).

Clips (seconds, from COMBAT_CLIPS):
  A_MOD_BL_Idle_Standing_Masc 1.7667 loop   slow serpentine wave (idle)
  combat_idle                 1.7667 loop   the same, bigger, leaning over the party
  menace                      1.7667 loop   bigger still, hunting
  menace_enter                1.3333        uncurl from a tight backward coil (the rise)
  attack_heavy                1.5000        draw back 0.9 s, whip over and down, recover (the slam)
  hit                         0.8333        side shudder
  stun                        0.9000        coil back down (the dive)
  death                       1.4667        slump forward and sideways
"""

import bpy, os, sys, json, math, shutil, tempfile
from mathutils import Vector

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
KIT = os.path.join(ROOT, 'models', 'kits', 'coast')
SRC = os.path.join(KIT, 'coast_tentacle.gltf')
OUT_NAME = 'coast_tentacle_rig'
BONES = 10
FPS = 30

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = FPS

bpy.ops.import_scene.gltf(filepath=SRC)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
assert len(meshes) == 1, meshes
mesh = meshes[0]
mesh.name = 'coast_tentacle'
# Any import-time parent (a glTF scene root) is flattened away so the rig is the model's root.
for o in list(bpy.context.scene.objects):
    if o.type == 'EMPTY':
        bpy.data.objects.remove(o, do_unlink=True)
mesh.parent = None
bpy.ops.object.select_all(action='DESELECT')
mesh.select_set(True)
bpy.context.view_layer.objects.active = mesh
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

verts = [v.co.copy() for v in mesh.data.vertices]
zs = [v.z for v in verts]
z0, z1 = min(zs), max(zs)
H = z1 - z0
print(f'[rig] {len(verts)} verts, height {H:.2f} (z {z0:.2f}..{z1:.2f})')

# Face the curl forward: the glTF exporter maps Blender -Y to glTF +Z, the way an enemy
# body looks, so the tip is swung round to -Y and the arm looms over whoever it faces.
top = [v for v in verts if v.z > z0 + H * 0.8]
tip = sum((Vector((v.x, v.y, 0)) for v in top), Vector()) / len(top)
base = [v for v in verts if v.z < z0 + H * 0.1]
foot = sum((Vector((v.x, v.y, 0)) for v in base), Vector()) / len(base)
lean = tip - foot
if lean.length > 0.3:
    angle = math.atan2(-1, 0) - math.atan2(lean.y, lean.x)
    mesh.rotation_euler.z = angle
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    verts = [v.co.copy() for v in mesh.data.vertices]
    print(f'[rig] curl turned {math.degrees(angle):.0f} deg to face forward')
# Stand the base on the origin, centred.
shift = Vector((foot.x, foot.y, z0))
for v in mesh.data.vertices:
    v.co -= shift
verts = [v.co.copy() for v in mesh.data.vertices]

# A bone chain through the centroid of each height band.
def centroid(lo, hi):
    band = [v for v in verts if lo <= v.z <= hi]
    if not band:
        return Vector((0, 0, (lo + hi) / 2))
    c = sum(band, Vector()) / len(band)
    return Vector((c.x, c.y, (lo + hi) / 2))

bpy.ops.object.armature_add(enter_editmode=True, location=(0, 0, 0))
arm = bpy.context.object
arm.name = 'coast_tentacle_rig'
arm.data.name = 'coast_tentacle_rig'
eb = arm.data.edit_bones
for b in list(eb):
    eb.remove(b)
step = H / BONES
joints = [Vector((0, 0, 0))] + [centroid(i * step - step * 0.25, i * step + step * 0.25) for i in range(1, BONES)] + [centroid(H - step * 0.5, H)]
joints[0] = Vector((0, 0, 0))
prev = None
for i in range(BONES):
    b = eb.new(f'seg_{i:02d}')
    b.head = joints[i]
    b.tail = joints[i + 1]
    b.roll = 0
    if prev:
        b.parent = prev
        b.use_connect = True
    prev = b
bpy.ops.object.mode_set(mode='OBJECT')

# Weights: each vertex between the two bones nearest its height, blended smoothly.
groups = [mesh.vertex_groups.new(name=f'seg_{i:02d}') for i in range(BONES)]
for v in mesh.data.vertices:
    u = max(0.0, min(BONES - 1e-6, v.co.z / step))
    i = int(u)
    f = u - i
    # The lower third of a band belongs to its own bone; the rest eases toward the next.
    # The top band has no next bone: it rides the tip bone whole, or its vertices would be
    # left part-pinned to the rest pose and stretch as the tip moves.
    t = 0.0 if f < 0.35 or i + 1 >= BONES else (f - 0.35) / 0.65
    t = t * t * (3 - 2 * t)
    groups[i].add([v.index], 1 - t, 'REPLACE')
    if t > 0:
        groups[i + 1].add([v.index], t, 'REPLACE')
mesh.parent = arm
mod = mesh.modifiers.new('Armature', 'ARMATURE')
mod.object = arm

# Clips. Bends are totals along the chain, shared out so the base is stiff and the tip free.
weights = [(i + 1) / BONES for i in range(BONES)]
wsum = sum(weights)
share = [w / wsum for w in weights]

def ease(t):
    return t * t * (3 - 2 * t)

def ease_out(t):
    return 1 - (1 - t) * (1 - t)

def wave(t, period, total, side, phase_step, offset=0.0):
    """Travelling wave: pitch and side-bend per bone at time t."""
    out = []
    for i in range(BONES):
        ph = 2 * math.pi * t / period - i * phase_step + offset
        out.append((total * share[i] * math.sin(ph), side * share[i] * math.sin(ph * 1.0 + 1.3)))
    return out

def bend(total, side=0.0):
    return [(total * share[i], side * share[i]) for i in range(BONES)]

def mix(a, b, t):
    return [(a[i][0] + (b[i][0] - a[i][0]) * t, a[i][1] + (b[i][1] - a[i][1]) * t) for i in range(BONES)]

def add(a, b):
    return [(a[i][0] + b[i][0], a[i][1] + b[i][1]) for i in range(BONES)]

IDLE_T = 1.766667

def clip_idle(t):
    return wave(t, IDLE_T, 14, 10, 0.55)

def clip_combat_idle(t):
    return add(wave(t, IDLE_T, 22, 14, 0.6), bend(12))

def clip_menace(t):
    return add(wave(t, IDLE_T, 30, 20, 0.7, 1.0), bend(18))

def clip_menace_enter(t):
    d = 1.333333
    k = ease_out(min(1.0, t / d))
    return mix(bend(-110, 25), bend(12), k)

def clip_attack(t):
    windup, whip, hold = 0.9, 0.16, 0.1
    if t < windup:
        return mix(bend(12), bend(-50, 8), ease(t / windup))
    if t < windup + whip:
        return mix(bend(-50, 8), bend(125, -6), ease_out((t - windup) / whip))
    if t < windup + whip + hold:
        return bend(125, -6)
    k = ease(min(1.0, (t - windup - whip - hold) / (1.5 - windup - whip - hold)))
    return mix(bend(125, -6), bend(12), k)

def clip_hit(t):
    d = 0.833333
    s = math.sin(2 * math.pi * 3.5 * t) * (1 - t / d)
    return add(bend(12), bend(-6 * s, 26 * s))

def clip_stun(t):
    k = ease(min(1.0, t / 0.6))
    return mix(bend(12), bend(-120, 15), k)

def clip_death(t):
    k = ease(min(1.0, t / 1.1))
    return mix(bend(12), bend(85, 55), k)

CLIPS = [
    ('A_MOD_BL_Idle_Standing_Masc', IDLE_T, clip_idle),
    ('combat_idle', IDLE_T, clip_combat_idle),
    ('menace', IDLE_T, clip_menace),
    ('menace_enter', 1.333333, clip_menace_enter),
    ('attack_heavy', 1.5, clip_attack),
    ('hit', 0.833333, clip_hit),
    ('stun', 0.9, clip_stun),
    ('death', 1.466667, clip_death),
]

bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='POSE')
for pb in arm.pose.bones:
    pb.rotation_mode = 'XYZ'
ad = arm.animation_data_create()
# Every frame is keyed, so linear keys are exact; Bezier would overshoot between them.
bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
for name, seconds, fn in CLIPS:
    act = bpy.data.actions.new(name)
    ad.action = act
    frames = int(round(seconds * FPS))
    for f in range(frames + 1):
        t = f / FPS
        pose = fn(t)
        for i, pb in enumerate(arm.pose.bones):
            pitch, side = pose[i]
            pb.rotation_euler = (math.radians(pitch), 0.0, math.radians(side))
            pb.keyframe_insert('rotation_euler', frame=f + 1)
    ad.action = None
    track = ad.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, 1, act)
    strip.name = name
    if hasattr(strip, 'action_slot') and len(act.slots):
        strip.action_slot = act.slots[0]
    print(f'[rig] clip {name}: {frames} frames')
bpy.ops.object.mode_set(mode='OBJECT')

# Export to a scratch folder, then carry only the .gltf and .bin into the kit, pointing the
# images back at the atlas files already there.
tmp = tempfile.mkdtemp(prefix='tentacle-rig-')
bpy.ops.object.select_all(action='DESELECT')
arm.select_set(True)
mesh.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=os.path.join(tmp, OUT_NAME + '.gltf'),
    export_format='GLTF_SEPARATE',
    use_selection=True,
    export_apply=False,
    export_yup=True,
    export_texture_dir='',
    export_image_format='AUTO',
    export_materials='EXPORT',
    export_normals=True,
    export_texcoords=True,
    export_animations=True,
    export_animation_mode='NLA_TRACKS',
    export_force_sampling=True,
    export_frame_range=False,
    export_skins=True,
    export_all_influences=False,
    export_morph=False,
    export_lights=False,
    export_cameras=False,
    export_extras=False,
)
with open(os.path.join(tmp, OUT_NAME + '.gltf'), 'r', encoding='utf8') as fh:
    g = json.load(fh)
for img in g.get('images', []):
    want = os.path.basename(img['uri'])
    if not os.path.exists(os.path.join(KIT, want)):
        # Blender may suffix or rename; fall back on the atlas by content role.
        want = 'PolygonPirateRealm_01_A_Emissive.png' if 'missive' in want else 'PolygonPirateRealm_01_A.png'
    img['uri'] = want
with open(os.path.join(KIT, OUT_NAME + '.gltf'), 'w', encoding='utf8') as fh:
    json.dump(g, fh, separators=(',', ':'))
shutil.copyfile(os.path.join(tmp, OUT_NAME + '.bin'), os.path.join(KIT, OUT_NAME + '.bin'))
shutil.rmtree(tmp, ignore_errors=True)
anims = [(a['name'], max(g['accessors'][s['input']]['max'][0] for s in a['samplers'])) for a in g.get('animations', [])]
print(f'[rig] wrote {OUT_NAME}.gltf: skins={len(g.get("skins", []))} animations={anims}')
