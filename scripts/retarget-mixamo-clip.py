"""
Retarget a Mixamo clip onto the hero's Sidekick rig and write it as a bare
skeleton clip for scripts/splice-boss-clips.py (runs inside Blender):

  "C:/Program Files/Blender Foundation/Blender 5.1/blender.exe" -b --factory-startup --python scripts/retarget-mixamo-clip.py -- [--fbx ~/Downloads/Gunplay.fbx] [--clip gun_shoot]

The Synty packs have no firearm clips, so the Scout's flintlock shot is
Mixamo's one-handed pistol "Gunplay". Both rigs rest in a T-pose, so each
mapped Sidekick joint takes the Mixamo bone's rotation away from its rest and
applies it to its own rest orientation (scripts/retarget-emotes.py's solve,
run the other way); the pelvis also takes the hips' travel, scaled by the
hip-height ratio. Unmapped joints (twists, attach points, IK helpers, finger
tips) keep their rest pose.

Blender only reads the FBX: the Sidekick side is solved on the glTF nodes of
scripts/clips/hero-clips.glb directly, so the tracks come out in the exact
joint frames the wardrobe GLBs use (Blender's armature import re-orients
bones, and its exporter does not undo that). The result is written like a
Stage-1 export, .tmp-boss-anims/clips/<clip>.glb (the rig's nodes and one
animation, no mesh), and the usual pipeline takes it from there:

  python scripts/splice-boss-clips.py --only gun_shoot --targets master
  python scripts/splice-boss-clips.py --source scripts/clips/hero-clips.glb --only gun_shoot --targets roaming
  python scripts/bake-sword-clips.py --target models/roaming/weapons/pi-pistol-01.glb --only gun_shoot
  python scripts/slim-roaming-clips.py
"""
import importlib.util
import os
import sys
import bpy
from mathutils import Matrix, Quaternion, Vector

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
RIG = os.path.join(ROOT, 'scripts', 'clips', 'hero-clips.glb')
OUT_DIR = os.path.join(ROOT, '.tmp-boss-anims', 'clips')
FPS = 30
TOP_BONE = 'root'

_spec = importlib.util.spec_from_file_location('swordbake', os.path.join(ROOT, 'scripts', 'bake-sword-clips.py'))
sb = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(sb)

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
FBX = os.path.expanduser(args[args.index('--fbx') + 1] if '--fbx' in args else '~/Downloads/Gunplay.fbx')
CLIP = args[args.index('--clip') + 1] if '--clip' in args else 'gun_shoot'

# Sidekick joint -> Mixamo bone. The Sidekick `root` has no Mixamo counterpart and stays put.
BONES = {
    'pelvis': 'Hips',
    'spine_01': 'Spine', 'spine_02': 'Spine1', 'spine_03': 'Spine2',
    'neck_01': 'Neck', 'head': 'Head',
    'clavicle_l': 'LeftShoulder', 'upperarm_l': 'LeftArm', 'lowerarm_l': 'LeftForeArm', 'hand_l': 'LeftHand',
    'clavicle_r': 'RightShoulder', 'upperarm_r': 'RightArm', 'lowerarm_r': 'RightForeArm', 'hand_r': 'RightHand',
    'thigh_l': 'LeftUpLeg', 'calf_l': 'LeftLeg', 'foot_l': 'LeftFoot', 'ball_l': 'LeftToeBase',
    'thigh_r': 'RightUpLeg', 'calf_r': 'RightLeg', 'foot_r': 'RightFoot', 'ball_r': 'RightToeBase',
}
for side, s in (('Left', 'l'), ('Right', 'r')):
    for finger, f in (('Thumb', 'thumb'), ('Index', 'index'), ('Middle', 'middle'), ('Ring', 'ring'), ('Pinky', 'pinky')):
        for i in (1, 2, 3):
            BONES[f'{f}_0{i}_{s}'] = f'{side}Hand{finger}{i}'
BONES = {k: f'mixamorig:{v}' for k, v in BONES.items()}
HIPS = 'pelvis'


def log(*parts):
    print('[retarget]', *parts, flush=True)


def trs_matrix(trs):
    t, r, s = trs
    return Matrix.Translation(Vector(t)) @ Quaternion((r[3], r[0], r[1], r[2])).to_matrix().to_4x4() @ Matrix.Diagonal((*s, 1.0))


def matrix_trs(m):
    t, q, s = m.decompose()
    return (tuple(t), (q.x, q.y, q.z, q.w), tuple(s))


def rotation_of(m):
    return m.to_3x3().normalized()


def import_fbx(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=path, automatic_bone_orientation=False, ignore_leaf_bones=False, use_anim=True, use_custom_props=False)
    new = [o for o in bpy.data.objects if o not in before]
    arms = sorted((o for o in new if o.type == 'ARMATURE'), key=lambda o: len(o.data.bones), reverse=True)
    arm = arms[0]
    action = arm.animation_data.action if arm.animation_data else None
    if action is None:
        actions = sorted(bpy.data.actions, key=lambda a: a.frame_range[1] - a.frame_range[0], reverse=True)
        if not actions:
            raise SystemExit(f'{path}: no action imported')
        action = actions[0]
        arm.animation_data_create()
        arm.animation_data.action = action
    return arm, action


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.render.fps_base = 1.0
    src, action = import_fbx(FBX)
    start, end = (int(round(v)) for v in action.frame_range)
    src_rest = {b.name: b.matrix_local.copy() for b in src.data.bones}
    missing = [m for m in BONES.values() if m not in src_rest]
    if missing:
        raise SystemExit(f'{FBX}: no bones {missing}')
    # Mixamo's armature space (the FBX importer leaves the centimetre Y-up rig under a 0.01 scale and a
    # quarter turn) and the glTF scene space of the Sidekick rig are the same Y-up frame, both T-posed
    # facing +Z, so a rotation delta measured in one applies in the other as it is.
    src_scale = src.matrix_world.to_scale().x

    rig, rig_bin = sb.load_glb(RIG)
    nodes = rig['nodes']
    by_name = {}
    parent = {}
    for i, n in enumerate(nodes):
        by_name.setdefault(n.get('name'), i)
        for c in n.get('children', []):
            parent[c] = i
    # The T-pose is the skin's bind pose (the inverse bind matrices, in scene space); the nodes' own
    # TRS is whatever pose the file was exported in, so it is not the rest the deltas are measured from.
    skin = rig['skins'][0]
    rest_world = {}
    for j, ibm in zip(skin['joints'], sb.read_accessor(rig, rig_bin, skin['inverseBindMatrices'])):
        rest_world[j] = Matrix([ibm[0:4], ibm[4:8], ibm[8:12], ibm[12:16]]).transposed().inverted()
    rest_local = {}
    def world(i):
        if i not in rest_world:
            local = trs_matrix(sb.node_rest(nodes[i]))
            rest_world[i] = (world(parent[i]) @ local) if i in parent else local
        return rest_world[i]
    for i in range(len(nodes)):
        world(i)
        rest_local[i] = (world(parent[i]).inverted() @ rest_world[i]) if i in parent else rest_world[i]
    unknown = [k for k in BONES if k not in by_name]
    if unknown:
        raise SystemExit(f'{RIG}: no joints {unknown}')
    hip_scale = rest_world[by_name[HIPS]].to_translation().y / (src_rest[BONES[HIPS]].to_translation().y * src_scale)

    # Joints in hierarchy order below `root`, parents first.
    order = []
    def walk(i):
        order.append(i)
        for c in nodes[i].get('children', []):
            walk(c)
    walk(by_name[TOP_BONE])
    mapped = {by_name[k]: v for k, v in BONES.items()}

    # Every joint gets a track: an unmapped one holds its bind-pose offset from its parent (no twist,
    # attachments and dangles at rest), rather than whatever pose the previous clip left it in.
    tracks = {i: ([], [], []) for i in order}
    times = []
    prev_q = {}
    for f in range(start, end + 1):
        scene.frame_set(f)
        times.append(((f - start) / FPS,))
        posed = {}
        for i in order:
            p = parent.get(i)
            parent_world = posed[p] if p in posed else rest_world[p] if p is not None else Matrix.Identity(4)
            chain = parent_world @ rest_local[i]
            s_name = mapped.get(i)
            if s_name is None:
                posed[i] = chain
            else:
                s_pose = src.pose.bones[s_name].matrix
                delta = rotation_of(s_pose) @ rotation_of(src_rest[s_name]).inverted()
                rot = (delta @ rotation_of(rest_world[i])).to_4x4()
                trans = chain.to_translation()
                if i == by_name[HIPS]:
                    trans = trans + (s_pose.to_translation() - src_rest[s_name].to_translation()) * src_scale * hip_scale
                # Keep the joint's own rest scale (the rig's 0.01 lives on the node above `root`).
                scale = Matrix.Diagonal((*chain.to_scale(), 1.0))
                posed[i] = Matrix.Translation(trans) @ rot @ scale
            t, r, s = matrix_trs(parent_world.inverted() @ posed[i])
            if i in prev_q and sum(a * b for a, b in zip(prev_q[i], r)) < 0:
                r = tuple(-c for c in r)
            prev_q[i] = r
            tracks[i][0].append(t)
            tracks[i][1].append(r)
            tracks[i][2].append(s)

    # The rig's nodes (no mesh, no skin) and the one clip, in the shape of a Stage-1 export.
    out = {
        'asset': {'generator': 'DG retarget-mixamo-clip', 'version': '2.0'},
        'scene': 0,
        'scenes': [{'nodes': [i for i in range(len(nodes)) if i not in parent]}],
        'nodes': [{k: v for k, v in n.items() if k in ('name', 'children', 'translation', 'rotation', 'scale')} for n in nodes],
        'buffers': [{'byteLength': 0}],
        'bufferViews': [],
        'accessors': [],
    }
    bin_ = bytearray()
    t_acc = sb.append_accessor(out, bin_, times, 'SCALAR', with_minmax=True)
    samplers = []
    channels = []
    for i in order:
        if i not in tracks:
            continue
        ts, rs, ss = tracks[i]
        for path, values, gtype in (('translation', ts, 'VEC3'), ('rotation', rs, 'VEC4'), ('scale', ss, 'VEC3')):
            acc = sb.append_accessor(out, bin_, values, gtype)
            samplers.append({'input': t_acc, 'output': acc, 'interpolation': 'LINEAR'})
            channels.append({'sampler': len(samplers) - 1, 'target': {'node': i, 'path': path}})
    out['animations'] = [{'name': CLIP, 'samplers': samplers, 'channels': channels}]
    os.makedirs(OUT_DIR, exist_ok=True)
    path = os.path.join(OUT_DIR, f'{CLIP}.glb')
    sb.save_glb(path, out, bin_)
    log(f'{CLIP}: frames {start}-{end} ({(end - start) / FPS:.3f}s), {len(mapped)} of {len(order)} joints mapped, hip scale {hip_scale:.3f}')
    log('wrote', path, f'{os.path.getsize(path) // 1024} KB')


main()
