"""
The Coast's banners: Synty's cloth flags on a bone chain from hoist to fly, with one
looping `wave` clip, so a flag on a post or a mast ripples in the wind.

  blender -b --python scripts/rig-flag.py [-- --designs <dir>]

Pulls the flag FBX out of the Pirate Realm pack (like export-realm-kit.py) and writes
models/kits/coast/<id>.gltf/.bin plus the piece's entry (with `anim: "wave"`) into
src/dungeon/kits/coast.json. The piece stands with its hoist's bottom corner at the
origin, the cloth running along +X.

Synty's flag sheet is only a white alpha mask (Unity tinted it), so each banner gets a
painted design instead: <dir>/<design>.jpg|png (or the kit's existing <design>.png) is
given the sheet's tattered alpha for that flag and saved as models/kits/coast/<design>.png,
and the cloth's UVs are stretched over it.
"""

import bpy, os, sys, json, math, shutil, tempfile, zipfile
from mathutils import Vector

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
KIT = os.path.join(ROOT, 'models', 'kits', 'coast')
KIT_JSON = os.path.join(ROOT, 'src', 'dungeon', 'kits', 'coast.json')
PACK = os.path.join(os.path.expanduser('~'), 'Downloads', 'POLYGON_Pirate_Realm_SourceFiles_v2.zip')
WORK = os.path.join(os.environ.get('TEMP', '/tmp'), 'dg-realms', 'work')
SHEET = os.path.join(KIT, 'coast_sheet_flag.png')
BANNERS = [('coast_banner', 'SM_Prop_Flag_01', 'coast_flag_jolly'), ('coast_banner_b', 'SM_Prop_Flag_03', 'coast_flag_blackbeard')]
BONES = 7
FPS = 30
WAVE_T = 1.6
DESIGN_SIZE = (512, 384)
_args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
DESIGNS = _args[_args.index('--designs') + 1] if '--designs' in _args else None

os.makedirs(WORK, exist_ok=True)
zf = zipfile.ZipFile(PACK)
members = {m.lower(): m for m in zf.namelist()}


def design_texture(design, uv_box):
    """The painted design (RGB) under the sheet's alpha for this flag's UV box, saved into the kit."""
    out = os.path.join(KIT, design + '.png')
    src = None
    if DESIGNS:
        for ext in ('.png', '.jpg', '.jpeg'):
            cand = os.path.join(DESIGNS, design + ext)
            if os.path.exists(cand):
                src = cand
                break
    if src is None and os.path.exists(out):
        src = out
    assert src, f'no design image for {design}'
    w, h = DESIGN_SIZE
    paint = bpy.data.images.load(src)
    paint.scale(w, h)
    rgb = list(paint.pixels)
    sheet = bpy.data.images.load(SHEET, check_existing=True)
    sw, sh = sheet.size
    sp = list(sheet.pixels)
    u0, u1, v0, v1 = uv_box
    px = [0.0] * (w * h * 4)
    for y in range(h):
        sy = min(sh - 1, max(0, int((v0 + (v1 - v0) * (y + 0.5) / h) * sh)))
        for x in range(w):
            sx = min(sw - 1, max(0, int((u0 + (u1 - u0) * (x + 0.5) / w) * sw)))
            i = (y * w + x) * 4
            px[i] = rgb[i]
            px[i + 1] = rgb[i + 1]
            px[i + 2] = rgb[i + 2]
            px[i + 3] = sp[(sy * sw + sx) * 4 + 3]
    img = bpy.data.images.new(design, w, h, alpha=True)
    img.alpha_mode = 'STRAIGHT'
    img.pixels = px
    img.filepath_raw = out
    img.file_format = 'PNG'
    img.save()
    bpy.data.images.remove(paint)
    return img


def extract(member):
    m = members[member.lower()]
    dest = os.path.join(WORK, os.path.basename(m))
    if not os.path.exists(dest):
        with zf.open(m) as src, open(dest, 'wb') as out:
            out.write(src.read())
    return dest


def ease(t):
    return t * t * (3 - 2 * t)


def rig(out_name, fbx, design):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS
    bpy.ops.import_scene.fbx(filepath=extract('FBX/' + fbx + '.fbx'))
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    for o in bpy.context.scene.objects:
        if o.type != 'MESH':
            bpy.data.objects.remove(o, do_unlink=True)
    for o in meshes:
        o.parent = None
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(meshes) > 1:
        bpy.ops.object.join()
    mesh = bpy.context.view_layer.objects.active
    mesh.name = out_name
    mesh.data.name = out_name

    # The cloth runs along whichever horizontal axis is longer; turn it onto +X with the
    # hoist (the edge nearest the FBX origin, where the pole stood) at x = 0.
    vs = [v.co.copy() for v in mesh.data.vertices]
    lo = Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs)))
    hi = Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
    if (hi.y - lo.y) > (hi.x - lo.x):
        mesh.rotation_euler.z = math.radians(-90)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
        vs = [v.co.copy() for v in mesh.data.vertices]
        lo = Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs)))
        hi = Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
    if abs(hi.x) < abs(lo.x):
        mesh.rotation_euler.z = math.radians(180)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
        vs = [v.co.copy() for v in mesh.data.vertices]
        lo = Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs)))
        hi = Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
    shift = Vector((lo.x, (lo.y + hi.y) / 2, lo.z))
    for v in mesh.data.vertices:
        v.co -= shift
    vs = [v.co.copy() for v in mesh.data.vertices]
    L = hi.x - lo.x
    H = hi.z - lo.z
    print(f'[flag] {out_name}: {len(vs)} verts, {L:.2f} m long, {H:.2f} m tall')

    # The design under the sheet's tattered alpha, the cloth's UVs stretched over it:
    # u runs hoist to fly, v bottom to top, flipped where the FBX ran the other way.
    uvl = mesh.data.uv_layers.active
    loops = [(mesh.data.vertices[mesh.data.loops[l].vertex_index].co, uvl.data[l].uv) for p in mesh.data.polygons for l in p.loop_indices]
    u0, u1 = min(uv.x for _, uv in loops), max(uv.x for _, uv in loops)
    v0, v1 = min(uv.y for _, uv in loops), max(uv.y for _, uv in loops)
    img = design_texture(design, (u0, u1, v0, v1))
    flip_u = sum((co.x - L / 2) * (uv.x - (u0 + u1) / 2) for co, uv in loops) < 0
    flip_v = sum((co.z - H / 2) * (uv.y - (v0 + v1) / 2) for co, uv in loops) < 0
    for p in mesh.data.polygons:
        for l in p.loop_indices:
            uv = uvl.data[l].uv
            u = (uv.x - u0) / (u1 - u0) if u1 > u0 else 0.5
            v = (uv.y - v0) / (v1 - v0) if v1 > v0 else 0.5
            uvl.data[l].uv = (1 - u if flip_u else u, 1 - v if flip_v else v)
    if flip_u or flip_v:
        # The alpha was cut from the sheet in the FBX's UV frame; flip it the same way.
        w, h = img.size
        px = list(img.pixels)
        out = list(px)
        for y in range(h):
            for x in range(w):
                sx = w - 1 - x if flip_u else x
                sy = h - 1 - y if flip_v else y
                out[(y * w + x) * 4 + 3] = px[(sy * w + sx) * 4 + 3]
        img.pixels = out
        img.save()
    mat = bpy.data.materials.new(design)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = img
    links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
    bsdf.inputs['Roughness'].default_value = 0.95
    mat.use_backface_culling = False
    mesh.data.materials.clear()
    mesh.data.materials.append(mat)

    # Bones from hoist to fly along the cloth's mid-height.
    bpy.ops.object.armature_add(enter_editmode=True, location=(0, 0, 0))
    arm = bpy.context.object
    arm.name = out_name + '_rig'
    arm.data.name = out_name + '_rig'
    eb = arm.data.edit_bones
    for b in list(eb):
        eb.remove(b)
    step = L / BONES
    prev = None
    for i in range(BONES):
        b = eb.new(f'fly_{i:02d}')
        b.head = Vector((i * step, 0, H / 2))
        b.tail = Vector(((i + 1) * step, 0, H / 2))
        b.roll = 0
        if prev:
            b.parent = prev
            b.use_connect = True
        prev = b
    bpy.ops.object.mode_set(mode='OBJECT')

    groups = [mesh.vertex_groups.new(name=f'fly_{i:02d}') for i in range(BONES)]
    for v in mesh.data.vertices:
        u = max(0.0, min(BONES - 1e-6, v.co.x / step))
        i = int(u)
        f = u - i
        t = 0.0 if f < 0.35 or i + 1 >= BONES else (f - 0.35) / 0.65
        t = ease(t)
        groups[i].add([v.index], 1 - t, 'REPLACE')
        if t > 0:
            groups[i + 1].add([v.index], t, 'REPLACE')
    mesh.parent = arm
    mod = mesh.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm

    # One looping clip: a travelling ripple out of the cloth's plane, bigger toward the fly,
    # with a little lift and droop. The hoist bone barely moves, so the cloth stays on its pole.
    share = [(i / (BONES - 1)) ** 1.3 for i in range(BONES)]
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='POSE')
    for pb in arm.pose.bones:
        pb.rotation_mode = 'XYZ'
    ad = arm.animation_data_create()
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
    act = bpy.data.actions.new('wave')
    ad.action = act
    frames = int(round(WAVE_T * FPS))
    for f in range(frames + 1):
        t = f / FPS
        for i, pb in enumerate(arm.pose.bones):
            ph = 2 * math.pi * t / WAVE_T - i * 0.95
            ripple = (12 * math.sin(ph) + 5 * math.sin(2 * ph + 0.6)) * (0.25 + share[i])
            droop = (3.5 * math.sin(ph * 1.0 + 1.1)) * share[i] + 1.5 * share[i]
            pb.rotation_euler = (math.radians(droop), 0.0, math.radians(ripple))
            pb.keyframe_insert('rotation_euler', frame=f + 1)
    ad.action = None
    track = ad.nla_tracks.new()
    track.name = 'wave'
    strip = track.strips.new('wave', 1, act)
    strip.name = 'wave'
    if hasattr(strip, 'action_slot') and len(act.slots):
        strip.action_slot = act.slots[0]
    bpy.ops.object.mode_set(mode='OBJECT')

    tmp = tempfile.mkdtemp(prefix='flag-rig-')
    bpy.ops.object.select_all(action='DESELECT')
    arm.select_set(True)
    mesh.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(tmp, out_name + '.gltf'),
        export_format='GLTF_SEPARATE', use_selection=True, export_apply=False, export_yup=True,
        export_texture_dir='', export_image_format='AUTO', export_materials='EXPORT',
        export_normals=True, export_texcoords=True,
        export_animations=True, export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_frame_range=False,
        export_skins=True, export_all_influences=False, export_morph=False, export_lights=False, export_cameras=False, export_extras=False,
    )
    with open(os.path.join(tmp, out_name + '.gltf'), 'r', encoding='utf8') as fh:
        g = json.load(fh)
    for im in g.get('images', []):
        im['uri'] = design + '.png'
    for m in g.get('materials', []):
        m['alphaMode'] = 'MASK'
        m['alphaCutoff'] = 0.45
        m['doubleSided'] = True
    with open(os.path.join(KIT, out_name + '.gltf'), 'w', encoding='utf8') as fh:
        json.dump(g, fh, separators=(',', ':'))
    shutil.copyfile(os.path.join(tmp, out_name + '.bin'), os.path.join(KIT, out_name + '.bin'))
    shutil.rmtree(tmp, ignore_errors=True)
    tris = sum(len(p.vertices) - 2 for p in mesh.data.polygons)
    return {'src': f'models/kits/coast/{out_name}.gltf', 'size': [round(L, 3), round(H, 3), 0.05], 'tris': tris, 'collide': False, 'anim': 'wave'}


with open(KIT_JSON, encoding='utf8') as fh:
    kit = json.load(fh)
for out_name, fbx, design in BANNERS:
    kit['pieces'][out_name] = rig(out_name, fbx, design)
    print(f'[flag] wrote {out_name}: {kit["pieces"][out_name]}')
with open(KIT_JSON, 'w', encoding='utf8') as fh:
    json.dump(kit, fh, indent=2)
    fh.write('\n')
