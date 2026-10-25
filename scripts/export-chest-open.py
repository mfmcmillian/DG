"""
The Coast's treasure chests, opened: Synty's chest with its lid swung back on the
hinge and the coin insert inside, on the kit atlas, placed exactly where the closed
chest stands (same centre and base as export-realm-kit.py gave the closed piece),
so a run can swap one for the other when a hero opens it.

  blender -b --python scripts/export-chest-open.py

Writes models/kits/coast/coast_chest_open.gltf/.bin and coast_chest_b_open, and their
entries into src/dungeon/kits/coast.json.
"""

import bpy, os, sys, json, math, shutil, tempfile, zipfile
from mathutils import Vector, Matrix

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
KIT = os.path.join(ROOT, 'models', 'kits', 'coast')
KIT_JSON = os.path.join(ROOT, 'src', 'dungeon', 'kits', 'coast.json')
PACK = os.path.join(os.path.expanduser('~'), 'Downloads', 'POLYGON_Pirate_Realm_SourceFiles_v2.zip')
WORK = os.path.join(os.environ.get('TEMP', '/tmp'), 'dg-realms', 'work')
CHESTS = [
    ('coast_chest_open', 'SM_Prop_Treasure_Chest_01', 'SM_Prop_Treasure_Chest_01_Insert_01'),
    ('coast_chest_b_open', 'SM_Prop_Treasure_Chest_03', 'SM_Prop_Treasure_Chest_03_Insert_01'),
]
OPEN_DEG = 105

os.makedirs(WORK, exist_ok=True)
zf = zipfile.ZipFile(PACK)
members = {m.lower(): m for m in zf.namelist()}


def extract(member):
    m = members[member.lower()]
    dest = os.path.join(WORK, os.path.basename(m))
    if not os.path.exists(dest):
        with zf.open(m) as src, open(dest, 'wb') as out:
            out.write(src.read())
    return dest


def import_fbx(name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=extract('FBX/' + name + '.fbx'))
    return [o for o in bpy.data.objects if o not in before]


def world_bounds(objs):
    lo = Vector((1e9, 1e9, 1e9))
    hi = -lo
    for o in objs:
        if o.type != 'MESH':
            continue
        for v in o.data.vertices:
            w = o.matrix_world @ v.co
            lo = Vector(map(min, lo, w))
            hi = Vector(map(max, hi, w))
    return lo, hi


def atlas_material():
    mat = bpy.data.materials.new('coast_mat')
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    t = nodes.new('ShaderNodeTexImage')
    t.image = bpy.data.images.load(os.path.join(KIT, 'PolygonPirateRealm_01_A.png'), check_existing=True)
    t.image.name = 'PolygonPirateRealm_01_A'
    mat.node_tree.links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
    e = nodes.new('ShaderNodeTexImage')
    e.image = bpy.data.images.load(os.path.join(KIT, 'PolygonPirateRealm_01_A_Emissive.png'), check_existing=True)
    e.image.name = 'PolygonPirateRealm_01_A_Emissive'
    mat.node_tree.links.new(e.outputs['Color'], bsdf.inputs['Emission Color'])
    bsdf.inputs['Emission Strength'].default_value = 1.0
    bsdf.inputs['Roughness'].default_value = 0.9
    bsdf.inputs['Metallic'].default_value = 0.0
    return mat


def build(out_name, chest_fbx, insert_fbx):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    chest = [o for o in import_fbx(chest_fbx) if o.type == 'MESH']
    insert = [o for o in import_fbx(insert_fbx) if o.type == 'MESH']
    objs = chest + insert
    # Flatten the FBX hierarchy into world space so the lid can be hinged by hand.
    for o in objs:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    # The closed chest's footprint decides where the piece stands: centred, base on the floor.
    lo, hi = world_bounds(chest)
    centre = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
    # The lid and whatever rides on it swing back on the hinge: the lid's bottom edge at the chest's back (+Y).
    lid_parts = [o for o in chest if '_Lid' in o.name or 'Cannon' in o.name or 'Antlers' in o.name]
    llo, lhi = world_bounds([o for o in chest if '_Lid' in o.name])
    hinge = Vector((0, lhi.y, llo.z))
    rot = Matrix.Translation(hinge) @ Matrix.Rotation(math.radians(-OPEN_DEG), 4, 'X') @ Matrix.Translation(-hinge)
    for o in lid_parts:
        o.matrix_world = rot @ o.matrix_world
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = out_name
    obj.data.name = out_name
    for v in obj.data.vertices:
        v.co -= centre
    mat = atlas_material()
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.material_index = 0
    lo, hi = world_bounds([obj])
    size = hi - lo
    tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    print(f'[chest] {out_name}: size {[round(v, 3) for v in size]} {tris} tris, lid hinge at y={hinge.y:.2f} z={hinge.z:.2f}')

    tmp = tempfile.mkdtemp(prefix='chest-')
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(tmp, out_name + '.gltf'),
        export_format='GLTF_SEPARATE', use_selection=True, export_apply=True, export_yup=True,
        export_texture_dir='', export_image_format='AUTO', export_materials='EXPORT',
        export_normals=True, export_texcoords=True, export_animations=False, export_skins=False,
        export_morph=False, export_lights=False, export_cameras=False, export_extras=False,
    )
    with open(os.path.join(tmp, out_name + '.gltf'), 'r', encoding='utf8') as fh:
        g = json.load(fh)
    for im in g.get('images', []):
        im['uri'] = 'PolygonPirateRealm_01_A_Emissive.png' if 'missive' in im['uri'] else 'PolygonPirateRealm_01_A.png'
    with open(os.path.join(KIT, out_name + '.gltf'), 'w', encoding='utf8') as fh:
        json.dump(g, fh, separators=(',', ':'))
    shutil.copyfile(os.path.join(tmp, out_name + '.bin'), os.path.join(KIT, out_name + '.bin'))
    shutil.rmtree(tmp, ignore_errors=True)
    # Size as the exporter reports it (x, y up, z): Blender z is the height.
    return {'src': f'models/kits/coast/{out_name}.gltf', 'size': [round(size.x, 3), round(size.z, 3), round(size.y, 3)], 'tris': tris}


with open(KIT_JSON, encoding='utf8') as fh:
    kit = json.load(fh)
for out_name, chest_fbx, insert_fbx in CHESTS:
    kit['pieces'][out_name] = build(out_name, chest_fbx, insert_fbx)
with open(KIT_JSON, 'w', encoding='utf8') as fh:
    json.dump(kit, fh, indent=2)
    fh.write('\n')
print('[chest] done')
