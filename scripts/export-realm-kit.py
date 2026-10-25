"""Exports one realm's kit from a Synty source pack, driven by a manifest.

  blender -b --python scripts/export-realm-kit.py -- scripts/realms/<realm>.json [--only id1,id2]

The manifest names the pack zip (looked up in ~/Downloads, like
build-weapons.py), the textures to share, and the modules to export. Nothing
is unzipped by hand: the FBX and textures are pulled out of the zip into a
cache under %TEMP%/dg-realms.

Every module is recentred on its footprint with its base at y = 0 ('top'
anchored pieces: top at y = 0) and its detailed face towards +Z, exactly like
export-kit.py did for the Dark Fortress. One .gltf per module lands in
models/kits/<realm>/ sharing a 1024 px atlas, an emissive map and one tiling
texture; the floor texture is copied alongside. The measured sizes, triangle
counts and placement flags are written to src/dungeon/kits/<realm>.json, which
src/dungeon/kit.ts merges into KIT.

Manifest module fields:
  id        kit id (unique across all realms; prefix with the realm)
  fbx       FBX name without extension, or `parts`: [{fbx, offset:[x,y,z]}]
            (glTF metres) to weld several pieces into one module
  anchor    'base' (default) or 'top'
  rotate    degrees about the vertical axis applied before measuring, for
            pieces whose long side is authored along the wrong axis
  pitch     degrees about X applied with it: 90 stands a flat floor decal up
            as a wall decal, its face toward +Z
  wall      { height, inset }: wall-mounted prop; the layout hangs it at
            `height` metres, `inset` metres in from the wall edge
  colliders regex over part names: each matching part gets an invisible box
            node (*_collider) so a welded cluster blocks only at its big pieces
  collide   false to make the piece walk-through (bones, rugs, rubble)
  sealed    true for a wall variant with an opening in its mesh (breach,
            doorway); the layout backs it with an invisible full-tile collider
  scale     uniform scale, or [x, y, z] (glTF axes), applied before measuring
            (oversized Synty props; cliffs squashed into wall modules)
  shift     [x, y, z] metres the recentred piece is moved before export, so a
            deep piece can keep its face on the wall line and its bulk behind
  lod       keep only the FBX objects whose name contains this (e.g. "LOD1")
  exclude   drop the FBX objects whose name matches this regex (gate doors,
            blob shadows, banners on a texture the kit does not carry)
  bake      { size, tile }: the slot is one of Synty's triplanar shaders (snow
            on top, rock on the sides; no usable UVs). Rebuilt box-mapped in
            object space from `textures.bakeTop` / `textures.bakeSide`, one
            repeat per `tile` metres, smart-unwrapped and baked to a `size` px
            texture of its own
  bark      with leaf: a single-slot palm's trunk sheet; fronds are picked by vertex blue
  leaf      pack member of a foliage sheet: the piece is a Synty tree whose one
            slot mixes leaf cards (UVs spanning the sheet) and bark faces (a
            small atlas patch); split into an alpha-masked leaf slot and the atlas

Manifest `sheets` { name: { texture, slot?, tint?, opacity?, mode? } } are alpha sheets (vines, moss,
grunge) picked by FBX slot-name regex, by a module's "sheet": name (every slot), or by a
module's "slots": { slotRegex: sheetName } when the FBX slot names are shared or generic.
Manifest texture fields: atlas, emissive, tiling (all pack members), and
either `floor` (a pack member copied as the tiling floor texture) or
`floorBake`: { fbx, size } to render a floor slab module top-down into
floor.png (packs like Dungeon Realms have no tiling floor texture, only
atlas-mapped floor meshes). `ceiling` is optional; `extra` { name: member } carries
more textures along (a backdrop ground, water) under models/kits/<realm>/<name>.png.
"""
import bpy, os, sys, json, re, shutil, zipfile, mathutils

args = sys.argv[sys.argv.index("--") + 1:]
MANIFEST = os.path.abspath(args[0])
ONLY = set(args[args.index('--only') + 1].split(',')) if '--only' in args else None

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
DOWNLOADS = os.path.join(os.path.expanduser('~'), 'Downloads')
WORK = os.path.join(os.environ.get('TEMP', '/tmp'), 'dg-realms', 'work')

with open(MANIFEST) as f:
    manifest = json.load(f)
REALM = manifest['realm']
PACK = manifest['pack']
OUT = os.path.join(ROOT, 'models', 'kits', REALM)
KIT_JSON = os.path.join(ROOT, 'src', 'dungeon', 'kits', REALM + '.json')
os.makedirs(OUT, exist_ok=True)
os.makedirs(os.path.dirname(KIT_JSON), exist_ok=True)
TILING_SLOTS = re.compile(manifest.get('tilingSlots', '^$'))
# Slots to keep on the atlas even when their UVs look spread (Dark Fantasy's organ
# pipes and reading desk sweep three quarters of the atlas; they are not triplanar).
ATLAS_SLOTS = re.compile(manifest.get('atlasSlots', '^$'))
TILING_WORLD = float(manifest.get('tilingWorldSize', 2.5))
UPK_INDEX = {}


def extract(member):
    """Pull one file out of the pack zip (cached under WORK); case-insensitive."""
    out = os.path.join(WORK, PACK.replace('.zip', ''), member.replace('/', os.sep))
    if os.path.exists(out):
        return out
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with zipfile.ZipFile(os.path.join(DOWNLOADS, PACK)) as z:
        names = z.namelist()
        hit = member if member in names else next((n for n in names if n.lower() == member.lower()), None)
        if hit is None:
            # FBX may live in a subfolder (FBX/Props/...); search by basename.
            base = os.path.basename(member).lower()
            hit = next((n for n in names if n.lower().endswith('/' + base) or n.lower() == base), None)
        if hit is None:
            # Some textures (the moss TGAs) ship only in the .unitypackage beside the zip.
            upk = os.path.join(DOWNLOADS, manifest.get('unitypackage', PACK.replace('.zip', '.unitypackage')))
            if os.path.exists(upk):
                import tarfile
                base = os.path.basename(member).lower()
                # Indexed once: basename -> guid folder (the tar is a 300 MB gzip; one pass is a minute).
                if not UPK_INDEX:
                    UPK_INDEX['__tar__'] = t = tarfile.open(upk)
                    assets, paths = {}, {}
                    for m in t.getmembers():
                        g, leaf = m.name.split('/')[0], m.name.split('/')[-1]
                        if leaf == 'asset':
                            assets[g] = m
                        elif leaf == 'pathname':
                            paths[g] = os.path.basename(t.extractfile(m).read().decode('utf-8', 'ignore').split('\n')[0]).lower()
                    for g, p in paths.items():
                        if g in assets:
                            UPK_INDEX.setdefault(p, assets[g])
                m = UPK_INDEX.get(base)
                if m is not None:
                    with UPK_INDEX['__tar__'].extractfile(m) as src, open(out, 'wb') as dst:
                        shutil.copyfileobj(src, dst)
                    return out
            raise FileNotFoundError(f'{member} not in {PACK}')
        with z.open(hit) as src, open(out, 'wb') as dst:
            shutil.copyfileobj(src, dst)
    return out


def fbx_path(name):
    return extract('FBX/' + name + '.fbx')


bpy.ops.wm.read_factory_settings(use_empty=True)


def load_scaled(member, size, name):
    img = bpy.data.images.load(extract(member), check_existing=True)
    img.name = name
    if img.size[0] > size:
        img.scale(size, size)
    img.pack()
    return img


tex = manifest['textures']
atlas = load_scaled(tex['atlas'], 1024, f'{REALM}_atlas')
emis = load_scaled(tex['emissive'], 512, f'{REALM}_emissive') if tex.get('emissive') else None
tiling = load_scaled(tex['tiling'], 1024, f'{REALM}_tiling') if tex.get('tiling') else None


def make_mat(name, img, emissive=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    t = nodes.new('ShaderNodeTexImage')
    t.image = img
    mat.node_tree.links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.9
    bsdf.inputs['Metallic'].default_value = 0.0
    if emissive is not None:
        et = nodes.new('ShaderNodeTexImage')
        et.image = emissive
        mat.node_tree.links.new(et.outputs['Color'], bsdf.inputs['Emission Color'])
        bsdf.inputs['Emission Strength'].default_value = 1.0
    return mat


MAT_ATLAS = make_mat(f'{REALM}_mat', atlas, emis)
MAT_TILING = make_mat(f'{REALM}_tiling_mat', tiling) if tiling else MAT_ATLAS


def sheet_material(name, spec):
    """Alpha sheet (vines, moss, grunge): a white-with-alpha texture times a tint, cut out or blended."""
    img = bpy.data.images.load(extract(spec['texture']), check_existing=True)
    img.name = f'{REALM}_sheet_{name}'
    img.alpha_mode = 'STRAIGHT'
    if img.size[0] > 1024:
        img.scale(1024, 1024)
    img.pack()
    mat = bpy.data.materials.new(f'{REALM}_sheet_{name}')
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    t = nodes.new('ShaderNodeTexImage')
    t.image = img
    tint = spec.get('tint')
    if tint:
        mix = nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.blend_type = 'MULTIPLY'
        mix.inputs['Factor'].default_value = 1.0
        mix.inputs[7].default_value = (*tint, 1.0)  # B colour
        links.new(t.outputs['Color'], mix.inputs[6])
        links.new(mix.outputs[2], bsdf.inputs['Base Color'])
    else:
        links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
    opacity = float(spec.get('opacity', 1.0))
    if opacity < 1.0:
        mul = nodes.new('ShaderNodeMath')
        mul.operation = 'MULTIPLY'
        mul.inputs[1].default_value = opacity
        links.new(t.outputs['Alpha'], mul.inputs[0])
        links.new(mul.outputs[0], bsdf.inputs['Alpha'])
    else:
        links.new(t.outputs['Alpha'], bsdf.inputs['Alpha'])
    bsdf.inputs['Roughness'].default_value = 0.95
    mat.use_backface_culling = False
    return mat


# Manifest `sheets`: { name: { texture, slot?: regex over FBX slot names, tint?: [r,g,b], opacity?, mode?: MASK|BLEND } }.
# A module may also name one with "sheet": name to put every slot on it (grunge decals carry random lambert names).
SHEETS = {}
for _name, _spec in manifest.get('sheets', {}).items():
    SHEETS[_name] = {'mat': sheet_material(_name, _spec), 'slot': re.compile(_spec['slot']) if _spec.get('slot') else None,
                     'mode': _spec.get('mode', 'MASK'), 'world': _spec.get('world')}
SHEET_MODES = {f'{REALM}_sheet_{n}': s['mode'] for n, s in SHEETS.items()}
BAKE_TOP = load_scaled(tex['bakeTop'], 512, f'{REALM}_bake_top') if tex.get('bakeTop') else None
BAKE_SIDE = load_scaled(tex['bakeSide'], 512, f'{REALM}_bake_side') if tex.get('bakeSide') else None
LEAF_MATS = {}


def leaf_material(member):
    """Alpha-masked, double-sided foliage sheet (one per distinct sheet)."""
    if member not in LEAF_MATS:
        stem = re.sub(r'\.(tga|png)$', '', os.path.basename(member)).lower()
        img = bpy.data.images.load(extract(member), check_existing=True)
        img.name = f'{REALM}_leaf_{stem}'
        img.alpha_mode = 'STRAIGHT'
        if img.size[0] > 1024:
            img.scale(1024, 1024)
        img.pack()
        mat = bpy.data.materials.new(f'{REALM}_leaf_{stem}')
        mat.use_nodes = True
        nodes = mat.node_tree.nodes
        bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
        t = nodes.new('ShaderNodeTexImage')
        t.image = img
        mat.node_tree.links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
        mat.node_tree.links.new(t.outputs['Alpha'], bsdf.inputs['Alpha'])
        bsdf.inputs['Roughness'].default_value = 0.95
        mat.use_backface_culling = False
        LEAF_MATS[member] = mat
    return LEAF_MATS[member]


def split_leaves(obj, member, bark=None):
    """Leaf cards span the sheet (the sampler repeats); bark faces sit on a small atlas patch.

    With `bark`, the tree is one of Synty's single-slot palms: its wind shader marks the
    fronds with vertex blue, and the trunk repeats its own bark sheet instead of the atlas.
    """
    me = obj.data
    uvl = me.uv_layers.active
    col = me.color_attributes[0] if bark and len(me.color_attributes) else None
    me.materials.clear()
    me.materials.append(leaf_material(member))
    me.materials.append(leaf_material(bark) if bark else MAT_ATLAS)
    for p in me.polygons:
        if col is not None:
            p.material_index = 0 if col.data[p.loop_indices[0]].color[2] > 0.5 else 1
            continue
        us = [uvl.data[l].uv for l in p.loop_indices]
        p.material_index = 0 if max(u.x for u in us) - min(u.x for u in us) > 0.5 else 1


def snowrock_material(tile):
    """Top texture on up-facing surfaces, side texture elsewhere, box-mapped in object space like Synty's triplanar shader."""
    mat = bpy.data.materials.new(f'{REALM}_bake_src')
    mat.use_nodes = True
    nt = mat.node_tree
    nodes, links = nt.nodes, nt.links
    bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    coord = nodes.new('ShaderNodeTexCoord')
    mapping = nodes.new('ShaderNodeMapping')
    mapping.inputs['Scale'].default_value = (1 / tile, 1 / tile, 1 / tile)
    links.new(coord.outputs['Object'], mapping.inputs['Vector'])
    top = nodes.new('ShaderNodeTexImage')
    top.image = BAKE_TOP
    top.projection = 'BOX'
    top.projection_blend = 0.3
    side = nodes.new('ShaderNodeTexImage')
    side.image = BAKE_SIDE
    side.projection = 'BOX'
    side.projection_blend = 0.3
    links.new(mapping.outputs['Vector'], top.inputs['Vector'])
    links.new(mapping.outputs['Vector'], side.inputs['Vector'])
    geo = nodes.new('ShaderNodeNewGeometry')
    sep = nodes.new('ShaderNodeSeparateXYZ')
    links.new(geo.outputs['Normal'], sep.inputs['Vector'])
    ramp = nodes.new('ShaderNodeMapRange')
    ramp.inputs['From Min'].default_value = 0.45
    ramp.inputs['From Max'].default_value = 0.75
    links.new(sep.outputs['Z'], ramp.inputs['Value'])
    mix = nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    links.new(ramp.outputs['Result'], mix.inputs['Factor'])
    links.new(side.outputs['Color'], mix.inputs[6])
    links.new(top.outputs['Color'], mix.inputs[7])
    links.new(mix.outputs[2], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 1.0
    return mat


def bake_piece(obj, out_name, spec):
    """Replace the piece's materials with one baked texture of the snow/rock shader."""
    import math
    size = int(spec.get('size', 512))
    me = obj.data
    src = snowrock_material(float(spec.get('tile', 4)))
    me.materials.clear()
    me.materials.append(src)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name='bake')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004)
    bpy.ops.object.mode_set(mode='OBJECT')
    img = bpy.data.images.new(f'{REALM}_{out_name}', size, size)
    target = src.node_tree.nodes.new('ShaderNodeTexImage')
    target.image = img
    src.node_tree.nodes.active = target
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 8
    scene.cycles.device = 'CPU'
    scene.render.bake.use_pass_direct = False
    scene.render.bake.use_pass_indirect = False
    scene.render.bake.use_pass_color = True
    scene.render.bake.margin = 6
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, use_clear=True)
    dest = os.path.join(WORK, f'{REALM}_{out_name}.png')
    img.filepath_raw = dest
    img.file_format = 'PNG'
    img.save()
    baked = make_mat(f'{REALM}_{out_name}', img)
    me.materials.clear()
    me.materials.append(baked)
    bpy.data.materials.remove(src)


def import_parts(module):
    """Import the module's FBX (or parts) and return the new mesh objects, transforms applied."""
    parts = module.get('parts') or [{'fbx': module['fbx'], 'offset': [0, 0, 0]}]
    meshes = []
    colliders = []
    for part in parts:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.fbx(filepath=fbx_path(part['fbx']))
        objs = [o for o in bpy.data.objects if o not in before]
        part_meshes = [o for o in objs if o.type == 'MESH']
        if module.get('lod') or module.get('exclude'):
            lod, exclude = module.get('lod'), module.get('exclude')
            keep = [o for o in part_meshes if (not lod or lod in o.name) and not (exclude and re.search(exclude, o.name))]
            others = [o for o in objs if o.type != 'MESH']
            for o in part_meshes:
                if o not in keep:
                    bpy.data.objects.remove(o)
            part_meshes = keep
            objs = keep + others
            # The importer parks the FBX axis fix on a parent empty; keep the world placement.
            for o in part_meshes:
                mw = o.matrix_world.copy()
                o.parent = None
                o.matrix_world = mw
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = part_meshes[0]
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        # Child meshes (Dark Fantasy parents a window's glass to its frame) would
        # ride the parent's offset and then get their own: flatten the hierarchy
        # first, keeping world placement.
        for o in part_meshes:
            if o.parent is not None:
                mw = o.matrix_world.copy()
                o.parent = None
                o.matrix_world = mw
        # A part lifted from a demo scene carries its own yaw (degrees about up, the
        # realm's convention) and scale, applied about the FBX pivot before the offset,
        # which is how the scene placed the prefab. Mirrored scales lose their sign.
        if part.get('yaw') or part.get('scale'):
            import math
            ps = part.get('scale', 1)
            ps = [abs(v) for v in ps] if isinstance(ps, list) else [abs(ps)] * 3
            for o in part_meshes:
                o.scale = (ps[0], ps[2], ps[1])
                o.rotation_euler.z = math.radians(part.get('yaw', 0))
            bpy.ops.object.select_all(action='DESELECT')
            for o in part_meshes:
                o.select_set(True)
            bpy.context.view_layer.objects.active = part_meshes[0]
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        ox, oy, oz = part.get('offset', [0, 0, 0])  # glTF x, y(up), z -> Blender x, -z?, y
        # glTF (x, y up, z) maps to Blender (x, -z, y) only for handedness flips; the
        # kit export uses export_yup with Blender Y -> glTF -Z. Offsets are given in the
        # module's own glTF frame, so: Blender x = x, Blender y = -z, Blender z = y.
        for o in part_meshes:
            o.location.x += ox
            o.location.y += -oz
            o.location.z += oy
        for o in [o for o in objs if o.type != 'MESH']:
            bpy.data.objects.remove(o)
        meshes.extend(part_meshes)
        # `colliders`: a regex over part names; each match gets an invisible box
        # (a node named *_collider, which the explorer takes as a collider and hides)
        # so a welded cluster blocks at its pillars and tombs but not at its skulls.
        if module.get('colliders') and re.search(module['colliders'], part['fbx']):
            pmn, pmx = bounds(part_meshes)
            bpy.ops.mesh.primitive_cube_add(size=1, location=((pmn.x + pmx.x) / 2, (pmn.y + pmx.y) / 2, (pmn.z + pmx.z) / 2))
            cube = bpy.context.active_object
            cube.scale = (max(0.2, (pmx.x - pmn.x) * 0.85), max(0.2, (pmx.y - pmn.y) * 0.85), max(0.2, pmx.z - pmn.z))
            cube.name = f'{part["fbx"]}_{len(colliders)}_collider'
            cube.data.name = cube.name
            colliders.append(cube)
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes + colliders:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if module.get('rotate') or module.get('pitch'):
        import math
        for o in meshes + colliders:
            # pitch: a floor decal stood up against a wall (90 tips its +Y up along -Z, the face toward +Z).
            o.rotation_euler.x = math.radians(module.get('pitch', 0))
            o.rotation_euler.z = math.radians(module.get('rotate', 0))
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if module.get('scale'):
        s = module['scale']
        # glTF (x, y up, z) -> Blender (x, z, y).
        sc = (s[0], s[2], s[1]) if isinstance(s, list) else (s,) * 3
        for o in meshes + colliders:
            o.scale = sc
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return meshes, colliders


def bounds(meshes):
    mn = mathutils.Vector((1e9,) * 3)
    mx = mathutils.Vector((-1e9,) * 3)
    for o in meshes:
        for v in o.bound_box:
            w = o.matrix_world @ mathutils.Vector(v)
            mn = mathutils.Vector(map(min, mn, w))
            mx = mathutils.Vector(map(max, mx, w))
    return mn, mx


report = {}
for module in manifest['modules']:
    out_name = module['id']
    if ONLY and out_name not in ONLY:
        continue
    anchor = module.get('anchor', 'base')
    meshes, colliders = import_parts(module)
    mn, mx = bounds(meshes)
    uv_info = {}
    special = module.get('bake') or module.get('leaf')
    for o in meshes if not special else []:
        uvl = o.data.uv_layers.active
        project = {}  # material index -> metres per repeat, for slots whose UVs are degenerate and need a world-space projection
        for i, slot in enumerate(o.material_slots):
            nm = slot.material.name if slot.material else slot.name
            rng = None
            if uvl:
                us = [uvl.data[l].uv for p in o.data.polygons if p.material_index == i for l in p.loop_indices]
                if us:
                    rng = [round(min(u.x for u in us), 2), round(max(u.x for u in us), 2), round(min(u.y for u in us), 2), round(max(u.y for u in us), 2)]
                    uv_info[nm] = rng
            # A module's own slot map { regex: sheet } wins (Synty's foliage FBX all call their slot 'hedgeLeaf'),
            # then one sheet for the whole module, then the sheets' global slot regexes.
            own = next((SHEETS[s] for r, s in module.get('slots', {}).items() if re.search(r, nm)), None)
            sheet = own or (SHEETS.get(module['sheet']) if module.get('sheet') else next((s for s in SHEETS.values() if s['slot'] and s['slot'].search(nm)), None))
            if sheet:
                slot.material = sheet['mat']
                # A sheet with `world` metres per repeat stands in for a world-tiled shader: a slot
                # unwrapped 0..1 is repeated across the piece so the stones stay stone-sized, and a
                # slot parked on one atlas point (Synty's triplanar surfaces) is box-projected at that size.
                world = sheet.get('world')
                if world and uvl and rng is not None and (rng[1] - rng[0]) < 0.05 and (rng[3] - rng[2]) < 0.05:
                    project[i] = world
                elif world and uvl and rng is not None and (rng[1] - rng[0]) <= 1.3 and (rng[3] - rng[2]) <= 1.3:
                    rep = max(1, round(max(mx.x - mn.x, mx.y - mn.y, mx.z - mn.z) / world))
                    if rep > 1:
                        for p in o.data.polygons:
                            if p.material_index == i:
                                for l in p.loop_indices:
                                    uvl.data[l].uv = uvl.data[l].uv * rep
                continue
            spread = rng is not None and (rng[1] - rng[0]) > 0.6
            # A slot parked outside 0..1 or collapsed to a point is a triplanar
            # (world-tiled) surface in Synty's shader; the atlas lookup would be junk.
            parked = rng is not None and (rng[2] < -0.01 or rng[3] > 1.01 or rng[0] < -0.01)
            degenerate = rng is not None and (rng[1] - rng[0]) < 0.05 and (rng[3] - rng[2]) < 0.05
            use_tiling = tiling is not None and ATLAS_SLOTS.search(nm) is None and (spread or parked or TILING_SLOTS.search(nm) is not None)
            slot.material = MAT_TILING if use_tiling else MAT_ATLAS
            if use_tiling and uvl and (degenerate or parked) and not spread:
                project[i] = TILING_WORLD
                continue
            # Synty tiles these slots in world space (triplanar); repeat the texture
            # so a 5 m piece carries the same brick size as a 2.5 m one.
            repeat = round((mx.x - mn.x) / TILING_WORLD)
            if use_tiling and repeat > 1 and uvl and not spread:
                for p in o.data.polygons:
                    if p.material_index == i:
                        for l in p.loop_indices:
                            uvl.data[l].uv = uvl.data[l].uv * repeat
        for size in set(project.values()):
            # Box-project those faces at one texture repeat per `size` metres,
            # which is what the triplanar shader did at runtime.
            bpy.ops.object.select_all(action='DESELECT')
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.mode_set(mode='EDIT')
            bpy.ops.mesh.select_all(action='DESELECT')
            bpy.ops.object.mode_set(mode='OBJECT')
            for p in o.data.polygons:
                p.select = project.get(p.material_index) == size
            bpy.ops.object.mode_set(mode='EDIT')
            bpy.ops.uv.cube_project(cube_size=size, correct_aspect=True, scale_to_bounds=False)
            bpy.ops.object.mode_set(mode='OBJECT')
    cx = (mn.x + mx.x) / 2
    cy = (mn.y + mx.y) / 2
    dz = -mn.z if anchor == 'base' else -mx.z
    for o in meshes + colliders:
        o.location.x -= cx
        o.location.y -= cy
        o.location.z += dz
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes + colliders:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in colliders:
        o.select_set(False)
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = out_name
    if module.get('bake'):
        bake_piece(obj, out_name, module['bake'])
    elif module.get('leaf'):
        split_leaves(obj, module['leaf'], module.get('bark'))
    if module.get('shift'):
        sx, sy, sz = module['shift']
        obj.location.x += sx
        obj.location.y += -sz
        obj.location.z += sy
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    obj.data.calc_loop_triangles()
    entry = {
        'src': f'models/kits/{REALM}/{out_name}.gltf',
        'size': [round(mx.x - mn.x, 3), round(mx.z - mn.z, 3), round(mx.y - mn.y, 3)],
        'tris': len(obj.data.loop_triangles)
    }
    if module.get('wall'):
        entry['wall'] = module['wall']
    if module.get('collide') is False:
        entry['collide'] = False
    if module.get('sealed'):
        entry['sealed'] = True
    if colliders:
        entry['colliders'] = True
    report[out_name] = entry
    print(f'{out_name}: {entry["size"]} {entry["tris"]} tris uv={uv_info}')
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    for o in colliders:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, out_name + '.gltf'),
        export_format='GLTF_SEPARATE',
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_texture_dir='',
        export_image_format='AUTO',
        export_materials='EXPORT',
        export_normals=True,
        export_texcoords=True,
        export_animations=False,
        export_skins=False,
        export_morph=False,
        export_lights=False,
        export_cameras=False,
    )
    if module.get('leaf') or any(s.material and s.material.name in SHEET_MODES for s in obj.material_slots):
        # Foliage and sheets cut out or blend; the exporter's alpha handling varies by version, so set it here.
        gltf_path = os.path.join(OUT, out_name + '.gltf')
        with open(gltf_path, encoding='utf-8') as f:
            doc = json.load(f)
        for m in doc.get('materials', []):
            nm = m.get('name', '')
            if '_leaf_' in nm or nm in SHEET_MODES:
                mode = SHEET_MODES.get(nm, 'MASK')
                m['alphaMode'] = mode
                if mode == 'MASK':
                    m['alphaCutoff'] = 0.45
                m['doubleSided'] = True
        with open(gltf_path, 'w', encoding='utf-8') as f:
            json.dump(doc, f, separators=(',', ':'))
    bpy.data.objects.remove(obj)
    for o in colliders:
        bpy.data.objects.remove(o)
    for m in list(bpy.data.meshes):
        if m.users == 0:
            bpy.data.meshes.remove(m)

# Floor (and optional ceiling) textures travel with the kit, scaled to 1024.
textures_out = {}


def bake_floor(spec):
    """Render a floor slab straight down (flat-lit, textured) into floor.png."""
    import math
    module = {'id': '_floor_bake', 'fbx': spec['fbx']}
    meshes, _ = import_parts(module)
    for o in meshes:
        for slot in o.material_slots:
            slot.material = MAT_ATLAS
    mn, mx = bounds(meshes)
    size = float(spec.get('size', max(mx.x - mn.x, mx.y - mn.y)))
    cam_data = bpy.data.cameras.new('_bake_cam')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = size
    cam = bpy.data.objects.new('_bake_cam', cam_data)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = ((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, mx.z + 10)
    cam.rotation_euler = (0, 0, 0)
    scene = bpy.context.scene
    scene.camera = cam
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.display.shading.light = 'FLAT'
    scene.display.shading.color_type = 'TEXTURE'
    scene.display.shading.show_shadows = False
    scene.display.shading.show_cavity = False
    scene.render.resolution_x = scene.render.resolution_y = 1024
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.view_settings.view_transform = 'Standard'
    dest = os.path.join(OUT, 'floor.png')
    scene.render.filepath = dest
    bpy.ops.render.render(write_still=True)
    for o in meshes:
        bpy.data.objects.remove(o)
    bpy.data.objects.remove(cam)
    print(f'floor baked from {spec["fbx"]} at {size} m')
    return dest


if tex.get('floorBake'):
    bake_floor(tex['floorBake'])
    textures_out['floor'] = f'models/kits/{REALM}/floor.png'

# `extra` names more pack textures to carry along (a realm's backdrop ground, water).
for key, member in [(k, tex[k]) for k in ('floor', 'ceiling') if tex.get(k)] + list(tex.get('extra', {}).items()):
    img = load_scaled(member, 1024, f'{REALM}_{key}')
    dest = os.path.join(OUT, f'{key}.png')
    img.filepath_raw = dest
    img.file_format = 'PNG'
    img.save()
    textures_out[key] = f'models/kits/{REALM}/{key}.png'

# Merge with an existing kit JSON when exporting a subset.
kit = {'realm': REALM, 'textures': textures_out, 'pieces': {}}
if ONLY and os.path.exists(KIT_JSON):
    with open(KIT_JSON) as f:
        kit = json.load(f)
    kit['textures'].update(textures_out)
kit['pieces'].update(report)
with open(KIT_JSON, 'w') as f:
    json.dump(kit, f, indent=2)
    f.write('\n')
print('KIT_DONE', KIT_JSON)
