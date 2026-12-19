"""UE 5.9 editor Python. Stage the Suncrest chase skier and three in-place demos."""
import math
from pathlib import Path

import unreal as u


MAP = '/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest'
DIR = '/Game/AlpineWorld/Characters/VentoHero'
SRC = Path(u.Paths.convert_relative_path_to_full(u.Paths.project_dir())) / 'SourceArt/Vento/Skier'
FBX = SRC / 'SK_VentoSkier.fbx'
# Label, XY in cm, loop and starting phase. Camera sits to the rider's right.
SHOTS = [
    ('Vento_Hero', 94900, -945, 'CarveLeft', .25),
    ('Vento_HeroDemo_1', 97500, -1150, 'CarveRight', .6),
    ('Vento_HeroDemo_2', 98700, -500, 'Tuck', .75),
    ('Vento_HeroDemo_3', 100000, -650, 'Snowplough', .25),
]
CHASE = (94500, -865, -20900)
CLEARANCE = .25  # cm at the lowest running edge over the entire loop
CARVE_WIDTH = 34.0  # cm between running surfaces
WEDGE_YAW = 18.0  # degrees per ski
SIDES = ((1, '_l'), (-1, '_r'))
FPS = 30
FEET = ('foot_l', 'foot_r')
eal, mel = u.EditorAssetLibrary, u.MaterialEditingLibrary
actors = u.get_editor_subsystem(u.EditorActorSubsystem)
levels = u.get_editor_subsystem(u.LevelEditorSubsystem)
tools = u.AssetToolsHelpers.get_asset_tools()

# make_vento_skier.py, keyed by FBX slot suffix. sRGB bytes, roughness, metal,
# optional UV0 normal map, tiling and strength. Skin and SkiTop use UV0 albedo.
SLOTS = {
    'Jacket': ((209, 71, 12), .56, 0, 'Twill_N', 1.3, .63),
    'Seam': ((179, 58, 9), .65, 0, 'Twill_N', 1.3, .48),
    'GoggleFrame': ((20, 20, 22), .6, 0, 'Webbing_N', 4, .5),
    'Binding': ((28, 28, 30), .35, 0),
    'Glove': ((22, 21, 21), .41, 0, 'Leather_N', 3, .7),
    'Thread': ((103, 102, 99), .7, 0),
    'Webbing': ((18, 18, 20), .8, 0, 'Webbing_N', 1, 1),
    'PoleGrip': ((15, 15, 16), .8, 0, 'Grain_N', 3, .8),
    'Pole': ((30, 30, 34), .3, .6),
    'Steel': ((180, 182, 186), .25, 1),
    'Buckle': ((170, 172, 176), .3, 1),
    'Pants': ((34, 42, 62), .75, 0, 'Twill_N', 1.5, .82),
    'Backpack': ((22, 34, 56), .7, 0, 'Nylon_N', 2, .7),
    'Boot': ((22, 22, 24), .35, 0, 'Grain_N', 2, .3),
    'Skin': (None, .54, 0, 'Grain_N', 5, .4),
    'Lip': ((139, 76, 62), .56, 0, 'Grain_N', 3, .32),
    'Mouth': ((49, 24, 20), .56, 0, 'Grain_N', 3, .32),
    'Helmet': ((16, 16, 18), .5, 0, 'Grain_N', 2, .4),
    'GoggleLens': ((255, 120, 20), .027, .93),
    'Gaiter': ((28, 32, 44), .85, 0, 'Knit_N', 2, .8),
    'Vent': ((3, 3, 3), .9, 0),
    'SkiTop': (None, .38, 0),
    'SkiBase': ((20, 20, 22), .25, 0),
}


def need(ok, msg):
    if not ok:
        raise RuntimeError('VENTO_HERO ' + msg)


def save(asset):
    need(eal.save_loaded_asset(asset, False), 'save ' + asset.get_path_name())


def import_asset(source, directory, cls, options=None):
    path = directory + '/' + source.stem
    old = u.load_asset(path) if eal.does_asset_exist(path) else None
    need(not old or isinstance(old, cls), 'unexpected asset ' + path)
    u.log(f'HEROCHK import old={old} new={source.name} -> {path}')
    task = u.AssetImportTask()
    task.filename = str(source)
    task.destination_path = directory
    task.destination_name = source.stem
    task.automated = task.replace_existing = True
    task.save = False
    if options:
        task.options = options
    tools.import_asset_tasks([task])
    asset = next((obj for obj in task.get_objects()
                  if isinstance(obj, cls) and obj.get_name() == source.stem), None)
    need(asset, 'import ' + str(source))
    return asset


def import_mesh():
    u.SystemLibrary.execute_console_command(None, 'Interchange.FeatureFlags.Import.FBX false')
    ui = u.FbxImportUI()
    ui.automated_import_should_detect_type = False
    ui.override_full_name = True
    ui.import_mesh = ui.import_as_skeletal = True
    ui.original_import_type = ui.mesh_type_to_import = u.FBXImportType.FBXIT_SKELETAL_MESH
    ui.import_materials = ui.import_textures = ui.import_animations = False
    ui.create_physics_asset = False
    ui.skeletal_mesh_import_data.convert_scene = True
    ui.skeletal_mesh_import_data.force_front_x_axis = False
    ui.skeletal_mesh_import_data.convert_scene_unit = True
    ui.skeletal_mesh_import_data.import_uniform_scale = 1.0
    path = DIR + '/' + FBX.stem
    if eal.does_asset_exist(path):
        ui.skeleton = u.load_asset(path).skeleton
    mesh = import_asset(FBX, DIR, u.SkeletalMesh, ui)
    need(mesh.skeleton, 'missing hero skeleton')
    save(mesh.skeleton)
    return mesh


def import_texture(source):
    tex = import_asset(source, DIR + '/Textures', u.Texture2D)
    normal = source.stem.endswith('_N')
    compression = u.TextureCompressionSettings
    tex.set_editor_property('compression_settings', compression.TC_NORMALMAP if normal else compression.TC_DEFAULT)
    tex.set_editor_property('srgb', not normal)
    tex.set_editor_property('flip_green_channel', normal)  # OpenGL to DirectX
    save(tex)
    return tex


def linear(rgb):
    def channel(byte):
        x = byte / 255.0
        return x / 12.92 if x <= .04045 else ((x + .055) / 1.055)**2.4
    return u.LinearColor(*map(channel, rgb), 1)


def material(slot, textures, rgb, rough, metal, normal=None, tile=1, strength=1):
    directory, name = DIR + '/Materials', 'M_Hero_' + slot
    path = directory + '/' + name
    if eal.does_asset_exist(path):
        mat = u.load_asset(path)
        need(isinstance(mat, u.Material), 'unexpected asset ' + path)
        mel.delete_all_material_expressions(mat)
    else:
        mat = tools.create_asset(name, directory, u.Material, u.MaterialFactoryNew())
        need(mat, 'create ' + path)

    def node(kind, inputs=None, **props):
        expr = mel.create_material_expression(mat, getattr(u, 'MaterialExpression' + kind), 0, 0)
        need(expr, 'create ' + kind)
        for key, value in props.items():
            expr.set_editor_property(key, value)
        for pin, src in (inputs or {}).items():
            need(mel.connect_material_expressions(src, '', expr, pin), name + ' ' + kind + '.' + pin)
        return expr

    def output(prop, src):
        need(mel.connect_material_property(src, '', prop), name + ' ' + str(prop))

    mp = u.MaterialProperty
    if slot in ('Skin', 'SkiTop'):
        key = 'Face_D' if slot == 'Skin' else 'SkiTop_D'
        base = node('TextureSample', texture=textures[key], sampler_type=u.MaterialSamplerType.SAMPLERTYPE_COLOR)
    else:
        base = node('Constant3Vector', constant=linear(rgb))
    output(mp.MP_BASE_COLOR, base)
    output(mp.MP_ROUGHNESS, node('Constant', r=rough))
    output(mp.MP_METALLIC, node('Constant', r=metal))
    if normal:
        uv = node('TextureCoordinate', coordinate_index=0)
        tiled = node('Multiply', {'A': uv, 'B': node('Constant', r=tile)})
        detail = node('TextureSample', {'UVs': tiled}, texture=textures[normal],
                      sampler_type=u.MaterialSamplerType.SAMPLERTYPE_NORMAL)
        flat = node('Constant3Vector', constant=u.LinearColor(0, 0, 1, 1))
        blend = node('LinearInterpolate', {'A': flat, 'B': detail, 'Alpha': node('Constant', r=strength)})
        output(mp.MP_NORMAL, node('Normalize', {'': blend}))
    mat.set_editor_property('used_with_skeletal_mesh', True)
    mel.layout_material_expressions(mat)
    save(mat)
    return mat


def duration(seq):
    return seq.get_editor_property('sequence_length')


# Bind-space tailoring in cm. The garment lofts are separate connected
# surfaces. Walk their rings from the first cap, independent of import order.
HEM_DROP = 4.0
BOOT_WIDTH = 1.19
KNEE_EASE = 1.55


def garment_rows(points, triangles, bind):
    # UV or normal splits may duplicate a position. Weld only for traversal.
    unique, verts, adj = {}, [], {}
    for i, p in enumerate(points):
        v = unique.setdefault((p.x, p.y, p.z), i)
        verts.append(v)
        adj.setdefault(v, set())
    for tri in triangles:
        a, b, c = (verts[i] for i in tri)
        adj[a].update((b, c))
        adj[b].update((a, c))
        adj[c].update((a, b))

    panels = {}
    pending = set(adj)
    while pending:
        component = {pending.pop()}
        fringe = list(component)
        while fringe:
            for v in adj[fringe.pop()]:
                if v in pending:
                    pending.remove(v)
                    component.add(v)
                    fringe.append(v)

        # Sizes from make_vento_skier.outfit/limbs. Never guess a new topology.
        if len(component) == 56*65:
            part, width, axis = 'shell', 56, u.Vector(0, 0, 1)
        elif len(component) in (40*55, 40*81):
            suffix = '_l' if sum(points[v].x for v in component) > 0 else '_r'
            width = 40
            if len(component) == 40*55:
                part = 'sleeve'+suffix
                axis = joint(bind, 'lowerarm'+suffix).translation - joint(bind, 'upperarm'+suffix).translation
            else:
                part, axis = 'leg'+suffix, u.Vector(0, 0, -1)
        else:
            continue
        need(part not in panels, 'duplicate ' + part)
        row = set(sorted(component, key=lambda v: dot(points[v], axis))[:width])
        rows = []
        while row:
            need(len(row) == width, f'{part} ring {len(rows)} has {len(row)} vertices')
            rows.append(row)
            component -= row
            row = component.intersection(w for v in row for w in adj[v])
        need(not component, 'incomplete ' + part)
        panels[part] = rows
    need(set(panels) == {'shell', 'sleeve_l', 'sleeve_r', 'leg_l', 'leg_r'}, 'check hero garment lofts')
    return panels, verts


def shape_panel(part, row, radius):
    """Return the extra cloth around a ring, preserving its existing folds."""
    def bump(center, width):
        return math.exp(-((row-center)/width)**2)

    if part == 'shell':
        # Rolled lower binding, an offset fold above it and a diagonal
        # compression fold below the pack. Ease out before the chest straps.
        bias = radius.x / 8
        fold = bump(7+bias, 1.8) - .7*bump(10+bias, 1.6)
        fold += .75*bump(19-bias, 1.7) - .55*bump(21-bias, 1.6)
        ease = .9*bump(1, 1.6) + .65*bump(13, 12) + 1.05*fold
        drop = HEM_DROP * max(0, 1-row/17)**2
        return unit(radius)*ease - u.Vector(0, 0, drop)
    if part.startswith('sleeve'):
        bias = radius.y / 4
        fold = bump(23+bias, 1.6) - .7*bump(25+bias, 1.3) + .8*bump(30-bias, 1.5)
        ease = .65*bump(11, 6) + .65*bump(27, 9) + .85*fold - .45*bump(27, .9)
        return unit(radius)*ease
    # Fill the front of the bent knee where linear skinning loses volume.
    # The cuff flares over the rigid boot and has a doubled lower welt.
    front = max(0, radius.y / radius.length())
    ease = .8*bump(26, 15) + .9*bump(63, 9) + 1.35*bump(78, 7)
    ease += KNEE_EASE*(.5 + front)*bump(48, 5) - .48*bump(54, 1) + .42*bump(79, 1)
    return unit(radius)*ease


def tailor(points, triangles, bind, slot_at):
    panels, welded = garment_rows(points, triangles, bind)
    offsets, bands, nearby = {}, {}, {}
    seams = {'Seam': [], 'Gaiter': []}

    def cell(p):
        return (int(p.x//4), int(p.y//4), int(p.z//4))

    for part, rows in panels.items():
        for n, row in enumerate(rows):
            center = sum((points[i] for i in row), u.Vector(0, 0, 0)) * (1/len(row))
            for i in row:
                offsets[i] = shape_panel(part, n, points[i]-center)
                bands[i] = (part, n)
                nearby.setdefault(cell(points[i]), []).append(i)

    # Reuse one complete strip of faces per seam so the lines follow the
    # garment even at the bent knee and elbow. No extra rigid attachments.
    slots = {}
    for t, tri in enumerate(triangles):
        a, b, c = [welded[i] for i in tri]
        if a in bands:
            part, n = bands[a]
            lo, hi = min(n, bands[b][1], bands[c][1]), max(n, bands[b][1], bands[c][1])
            if hi == lo:
                continue
            if part.startswith('leg') and lo in (53, 78, 79):
                seams['Gaiter'].append(t)
            if (part == 'shell' and lo in (0, 1)) or (part.startswith('sleeve') and lo in (9, 27)):
                seams['Seam'].append(t)
        else:
            for i in tri:
                slots.setdefault(i, t)

    # Move piping, zips and pocket hardware with the nearest cloth. Keep
    # the original hood, with a slightly higher rolled collar at the back.
    result, boots = [], 0
    xyz = [(p.x, p.y, p.z) for p in points]
    foot_centers = {side: joint(bind, 'foot'+suffix).translation.x for side, suffix in SIDES}
    for i, p in enumerate(points):
        if welded[i] in offsets:
            result.append(p + offsets[welded[i]])
            continue
        q = p
        if i in slots and abs(p.x) < 55:
            slot = slot_at(slots[i])
            if (slot == 'Boot' or (slot in ('Buckle', 'Steel', 'GoggleFrame', 'Binding')
                                   and 5 < p.z < 21 and abs(p.y) < 18 and abs(p.x) < 24)):
                foot_x = foot_centers[1 if p.x > 0 else -1]
                cuff = max(0, p.z-5)
                q = u.Vector(foot_x + BOOT_WIDTH*(p.x-foot_x), p.y + .16*cuff, p.z + .09*cuff)
                boots += int(slot == 'Boot')
            elif slot in ('Jacket', 'Seam') and p.z > 145 and abs(p.x) < 18.5 and p.y < 0:
                q = p + u.Vector(0, 0, min(2, (p.z-145)*.14) * min(1, -p.y/12))
            elif slot in ('Seam', 'GoggleFrame', 'Backpack', 'Pants', 'Binding', 'Webbing', 'Thread'):
                x, y, z = cell(p)
                candidates = (v for a in (x-1, x, x+1) for b in (y-1, y, y+1) for c in (z-1, z, z+1)
                              for v in nearby.get((a, b, c), ()))
                nearest = min(candidates, key=lambda v: math.dist(xyz[v], xyz[i]), default=None)
                if nearest is not None and math.dist(xyz[nearest], xyz[i]) < 3:
                    follow = min(1, 3 - math.dist(xyz[nearest], xyz[i]))
                    q = p + offsets[nearest]*follow
                    if slot == 'GoggleFrame' and abs(p.x) < 1.1 and 88 < p.z < 152 and p.y > 10:
                        q = q + u.Vector(.4*p.x, .35, 0)
        result.append(q)
    need(boots >= 500 and len(seams['Seam']) == 544 and len(seams['Gaiter']) == 480,
         f'check boots ({boots}) and seam strips')
    u.log(f'HEROCHK hem_cm old=91.1 new={91.1-HEM_DROP:.1f} boot_width old=1 new={BOOT_WIDTH} '
          f'boot_vertices={boots} knee_ease_cm old=0 new={KNEE_EASE} '
          f'seam_faces old=0 new={sum(map(len, seams.values()))}')
    return result, seams


def tailor_mesh(mesh, mats, slots):
    assets, queries = u.GeometryScript_AssetUtils, u.GeometryScript_MeshQueries
    lists, materials = u.GeometryScript_List, u.GeometryScript_Materials
    dynamic, outcome = assets.copy_mesh_from_skeletal_mesh(
        mesh, u.DynamicMesh(), u.GeometryScriptCopyMeshFromAssetOptions(), u.GeometryScriptMeshReadLOD())
    need(outcome == u.GeometryScriptOutcomePins.SUCCESS, 'read skier LOD0')
    _, positions, gaps = queries.get_all_vertex_positions(dynamic, False)
    need(not gaps, 'sparse skier vertices')
    _, indices, gaps = queries.get_all_triangle_indices(dynamic, False)
    need(not gaps, 'sparse skier triangles')
    triangles = [(t.x, t.y, t.z) for t in lists.convert_triangle_list_to_array(indices)]

    def slot_at(t):
        index, valid = materials.get_triangle_material_id(dynamic, t)
        need(valid and 0 <= index < len(slots), f'bad hero material at {t}')
        return slots[index]

    points, seams = tailor(list(lists.convert_vector_list_to_array(positions)), triangles,
                           u.AnimPoseExtensions.get_reference_pose(mesh.skeleton), slot_at)
    u.GeometryScript_MeshEdits.set_all_mesh_vertex_positions(dynamic, lists.convert_array_to_vector_list(points))
    for slot, faces in seams.items():
        materials.set_material_id_on_triangles(dynamic, lists.convert_array_to_index_list(faces), slots.index(slot))
        need(slot_at(faces[0]) == slot, 'seam assignment ' + slot)
    slot_names = [m.material_slot_name for m in mats]
    options = u.GeometryScriptCopyMeshToAssetOptions(
        enable_recompute_normals=True, enable_recompute_tangents=True, emit_transaction=False,
        replace_materials=True, new_materials=[m.get_editor_property('material_interface') for m in mats],
        new_material_slot_names=slot_names)
    _, outcome = assets.copy_mesh_to_skeletal_mesh(dynamic, mesh, options, u.GeometryScriptMeshWriteLOD())
    need(outcome == u.GeometryScriptOutcomePins.SUCCESS, 'write skier LOD0')
    need([m.material_slot_name for m in mesh.materials] == slot_names, 'hero slots')


def import_rider():
    clips = {k: SRC / 'Anims' / f'A_VentoSkier_{k}.fbx'
             for k in ('Idle', 'Tuck', 'CarveLeft', 'CarveRight')}
    clips['Snowplough'] = SRC.parent / 'Crowd/Anims/A_Ppl_Snowplough.fbx'
    names = {spec[3] for spec in SLOTS.values() if len(spec) > 3} | {'SkiTop_D', 'Face_D'}
    maps = {key: SRC / 'Textures' / f'T_Skier_{key}.png' for key in sorted(names)}
    for source in [FBX, *clips.values(), *maps.values()]:
        need(source.is_file(), 'missing ' + str(source))
    mesh = import_mesh()
    mats = list(mesh.materials)
    slots = [str(sm.material_slot_name).removeprefix('M_Skier_') for sm in mats]
    need(set(slots) == set(SLOTS), 'unexpected slots ' + repr(slots))
    textures = {key: import_texture(path) for key, path in maps.items()}
    for sm, slot in zip(mats, slots):
        sm.set_editor_property('material_interface', material(slot, textures, *SLOTS[slot]))
    u.log('HEROCHK Twill_N (tile,strength) old=Jacket(1.3,.24) Seam(off) Pants(2,.7) '
          f'new={[(k, SLOTS[k][4:]) for k in ("Jacket", "Seam", "Pants")]}')
    tailor_mesh(mesh, mats, slots)
    save(mesh)

    anims = {}
    for key, path in clips.items():
        ui = u.FbxImportUI()
        ui.automated_import_should_detect_type = False
        ui.original_import_type = ui.mesh_type_to_import = u.FBXImportType.FBXIT_ANIMATION
        ui.import_mesh = ui.import_materials = ui.import_textures = False
        ui.import_animations = True
        ui.skeleton = mesh.skeleton
        data = ui.anim_sequence_import_data
        data.convert_scene = data.convert_scene_unit = True
        data.force_front_x_axis = False
        data.import_uniform_scale = 1.0
        data.set_editor_property('use_default_sample_rate', True)
        seq = import_asset(path, DIR + '/Anims', u.AnimSequence, ui)
        need(seq.get_editor_property('skeleton') == mesh.skeleton and duration(seq) > 0, path.name)
        u.log(f'HEROCHK clip={seq.get_name()} length={duration(seq):.4f}s')
        anims[key] = seq
    return mesh, anims


def poses(seq):
    options = u.AnimPoseEvaluationOptions()
    count = round(duration(seq) * FPS)
    need(count > 0, 'empty clip ' + seq.get_name())
    for i in range(count + 1):
        pose = u.AnimPoseExtensions.get_anim_pose_at_time(seq, duration(seq) * i / count, options)
        need(u.AnimPoseExtensions.get_bone_names(pose), f'empty pose {seq.get_name()} frame {i}')
        yield pose


def joint(pose, bone, space=u.AnimPoseSpaces.WORLD):
    return u.AnimPoseExtensions.get_bone_pose(pose, bone, space)


def unit(v):
    need(v.length() > .0001, 'degenerate direction')
    return v * (1 / v.length())


def swing(a, b):
    """Shortest rotation between two bone directions, in component space."""
    a, b = unit(a), unit(b)
    axis = a.cross(b)
    w = 1 + dot(a, b)
    need(w > .001, 'opposed bone directions')
    return u.Quat(x=axis.x, y=axis.y, z=axis.z, w=w).normalized()


def pole_axis(bind, suffix):
    # glove() builds the pole perpendicular to the hand's middle finger.
    def pos(bone):
        return joint(bind, bone + suffix).translation
    finger = unit(pos('middle_01') - pos('hand'))
    across = pos('pinky_01') - pos('index_01')
    return unit(across - finger * dot(across, finger))


def knee_point(hip, ankle, x, thigh, shin):
    # Constrain the lateral knee position first. Intersect the remaining
    # two circles in the YZ plane, choosing the forward (+Y) solution.
    dy, dz = hip.y - ankle.y, hip.z - ankle.z
    d = math.hypot(dy, dz)
    upper2 = thigh**2 - (hip.x - x)**2
    lower2 = shin**2 - (ankle.x - x)**2
    along = (lower2 - upper2 + d*d) / (2*d)
    need(dz > 0 and lower2 > along**2, 'unreachable knee')
    lead = math.sqrt(lower2 - along**2)
    return u.Vector(x, ankle.y + (along*dy + lead*dz)/d,
                    ankle.z + (along*dz - lead*dy)/d)


def stance(key, wave, bind):
    """Targets in cm. X is rider left, Y forward, Z up. Never move root."""
    turn = {'CarveLeft': 1, 'CarveRight': -1}.get(key, 0)
    # lead = knee ahead of boot, back = hip behind knee. bank and
    # shift are the lateral offsets of the shin and thigh respectively.
    if turn:
        edge = turn * (18.8 + .9*wave)
        half, lead, back = CARVE_WIDTH/2, 17 + wave, 30 + wave
        bank, shift = turn * (12 + wave), turn * (13 + wave)
    elif key == 'Tuck':
        half, lead, back = 15, 20 + .6*wave, 39.5 + .45*wave
        edge = bank = shift = 0
    else:
        need(key == 'Snowplough', key)
        half, lead, back = 39, 15 + wave, 24 + wave
        bank, shift = 0, 0

    # A small inside-ski lead cancels the difference between hip and
    # boot widths when banking. Both thighs can reach parallel shins.
    hip_offset = joint(bind, 'thigh_l').translation - joint(bind, 'pelvis').translation
    stagger = shift * (half - hip_offset.x) / back
    ankles, knee_x, rotations = {}, {}, {}
    for side, suffix in SIDES:
        yaw = 0
        if key == 'Snowplough':
            yaw, edge = side * WEDGE_YAW, -side * 14
        q = u.Rotator(roll=0, pitch=-edge, yaw=yaw).quaternion()
        # Roll around the running surface below the ankle.
        # play_vento supplies 8 cm of height at the centre of the stance.
        stack = joint(bind, 'foot' + suffix).translation.z + 7.6
        pivot = u.Vector(side*half, side*stagger, -8 + 5.6*abs(math.sin(math.radians(edge))))
        ankle = pivot + q.rotate_vector(u.Vector(0, 0, stack))
        ankles[suffix] = ankle
        knee_x[suffix] = ankle.x + (bank if not yaw else -side*11)
        rotations[suffix] = q

    center = (ankles['_l'] + ankles['_r']) * .5
    # Choose the hip height from the left chain, then solve both chains
    # exactly with their measured lengths (the bind isn't quite symmetric).
    hip_x = center.x + bank + shift + hip_offset.x
    hip_y = center.y + lead - back
    a = ankles['_l']
    k = joint(bind, 'calf_l').translation
    shin = (k - joint(bind, 'foot_l').translation).length()
    thigh = (k - joint(bind, 'thigh_l').translation).length()
    knee_z = a.z + math.sqrt(shin**2 - (knee_x['_l'] - a.x)**2 - lead**2)
    hip_z = knee_z + math.sqrt(thigh**2 - (hip_x - knee_x['_l'])**2 - (back + stagger)**2)
    pelvis = u.Vector(hip_x, hip_y, hip_z) - hip_offset
    return pelvis, ankles, knee_x, rotations


def refit(seq, key, bind):
    frames = list(poses(seq))
    tracks = {}

    def record(bone, rotation, translation=None):
        local = joint(frame, bone, u.AnimPoseSpaces.LOCAL)
        pos, rot, scales = tracks.setdefault(bone, ([], [], []))
        pos.append(local.translation if translation is None else translation)
        rot.append(rotation.normalized())
        scales.append(local.scale3d)

    before = measure(frames, key, bind, check=False)
    for i, frame in enumerate(frames):
        wave = math.sin(2*math.pi*i/(len(frames)-1))
        center, ankles, knee_x, rotations = stance(key, wave, bind)
        root = joint(frame, 'root')
        pelvis = joint(bind, 'pelvis')
        record('pelvis', root.rotation.inversed() * pelvis.rotation, root.inverse_transform_location(center))
        # Keep authored chest, shoulder and head motion over a level pelvis.
        record('spine_01', pelvis.rotation.inversed() * joint(frame, 'spine_01').rotation)
        for side, suffix in SIDES:
            thigh, calf, foot = ('thigh'+suffix, 'calf'+suffix, 'foot'+suffix)
            t, c, f = [joint(bind, b) for b in (thigh, calf, foot)]
            upper, lower = c.translation - t.translation, f.translation - c.translation
            hip = center + (t.translation - pelvis.translation)
            ankle = ankles[suffix]
            knee = knee_point(hip, ankle, knee_x[suffix], upper.length(), lower.length())
            qt = swing(upper, knee - hip) * t.rotation
            qc = swing(lower, ankle - knee) * c.rotation
            record(thigh, pelvis.rotation.inversed() * qt)
            record(calf, qt.inversed() * qc)
            record(foot, qc.inversed() * rotations[suffix] * f.rotation)
            if key == 'Tuck':
                hand = 'hand' + suffix
                old = joint(frame, hand).rotation
                shaft = (old * joint(bind, hand).rotation.inversed()).rotate_vector(pole_axis(bind, suffix))
                elbow = joint(frame, 'lowerarm'+suffix)
                forearm = joint(frame, hand).translation - elbow.translation
                # Lower the grip slightly so the shaft passes below the
                # sleeve, outside the waist. Keep the elbow and bone length.
                reach = u.Vector(-4*side, 27, -1)
                fore = swing(forearm, reach) * elbow.rotation
                record('lowerarm'+suffix, joint(frame, 'upperarm'+suffix).rotation.inversed() * fore)
                tucked = swing(shaft, u.Vector(side*.13, -1, -.14)) * old
                record(hand, fore.inversed() * tucked)

    controller = seq.get_editor_property('controller')
    controller.open_bracket('Fit Vento skier ' + key, False)
    try:
        for bone, values in tracks.items():
            need(controller.set_bone_track_keys(bone, *values, False), key + ' keys ' + bone)
    finally:
        controller.close_bracket(False)
    samples = list(poses(seq))
    # The playable test passes seconds, while the demo uses a loop fraction.
    phase = next(s[4] for s in SHOTS if s[3] == key)
    for time in (phase, duration(seq)*phase):
        samples.append(u.AnimPoseExtensions.get_anim_pose_at_time(seq, time, u.AnimPoseEvaluationOptions()))
    after = measure(samples, key, bind, check=True)
    u.log(f'HEROCHK {key} samples={len(samples)} old={before} new={after}')


def measure(frames, key, bind, check):
    metrics = {}

    def add(name, value):
        metrics.setdefault(name, []).append(value)

    for i, pose in enumerate(frames):
        knees, shins, feet, pivots = [], [], [], []
        where = f'{key} sample {i}'
        for side, suffix in SIDES:
            hip, knee, ankle = [joint(pose, b + suffix).translation for b in ('thigh', 'calf', 'foot')]
            line = hip - ankle
            offset = knee - ankle - line * (dot(knee - ankle, line) / dot(line, line))
            knees.append(knee)
            feet.append(ankle)
            shins.append(unit(knee - ankle))
            foot = 'foot'+suffix
            rest = joint(bind, foot)
            q = joint(pose, foot).rotation * rest.rotation.inversed()
            pivots.append(ankle - q.rotate_vector(u.Vector(0, 0, rest.translation.z + 7.6)))
            forward = q.rotate_vector(u.Vector(0, 1, 0))
            yaw = math.degrees(math.atan2(-forward.x, forward.y))
            add('ski_yaw_deg', yaw)
            add('knee_forward_cm', offset.y)
            add('over_ankle_cm', knee.y - ankle.y)
            add('hip_z_cm', hip.z)
            if check:
                target = side * WEDGE_YAW if key == 'Snowplough' else 0
                need(abs(yaw-target) < .4 and abs(forward.z) < .005, where + ' ski heading')
                need(hip.z > knee.z > ankle.z and offset.y > 12 and 9 < knee.y - ankle.y < 24,
                     f'{where} knee {suffix} {hip} {knee} {ankle}')
                if key == 'Tuck':
                    hand = 'hand'+suffix
                    q = joint(pose, hand).rotation * joint(bind, hand).rotation.inversed()
                    shaft = q.rotate_vector(pole_axis(bind, suffix))
                    wrist = joint(pose, hand).translation
                    elbow = joint(pose, 'lowerarm'+suffix).translation
                    need(hip.z < 66 and wrist.z < elbow.z and shaft.y < -.96 and -.22 < shaft.z < -.08,
                         where + ' tuck')
        angle = math.degrees(math.acos(max(-1, min(1, dot(*shins)))))
        gap = knees[0].x - knees[1].x
        width = feet[0].x - feet[1].x
        add('knee_gap_cm', gap)
        add('ankle_gap_cm', width)
        add('shin_angle_deg', angle)
        if check:
            midpoint = (pivots[0] + pivots[1])*.5
            need(math.hypot(midpoint.x, midpoint.y) < .5 and -8.5 < midpoint.z < -5.5,
                 f'{where} off-center ski pivot {midpoint}')
            need(gap > 28 and width > 28, where + ' narrow/crossed legs')
            if key.startswith('Carve'):
                need(angle < 1 and abs(width - CARVE_WIDTH) < .5, where + ' divergent carve')
    return {k: (round(min(v), 2), round(max(v), 2)) for k, v in metrics.items()}


class Ground:
    """LOD0 world triangles. Index only the few cells needed by these four riders."""
    CELL = 300

    def __init__(self, actor):
        c = actor.static_mesh_component
        verts, indices = u.ProceduralMeshLibrary.get_section_from_static_mesh(c.static_mesh, 0, 0)[:2]
        need(verts and indices and len(indices) % 3 == 0, 'empty ' + actor.get_actor_label())
        xf = c.get_world_transform()
        points = [(v.x, v.y, v.z) for v in map(xf.transform_location, verts)]
        self.cells = {(x // self.CELL + i, y // self.CELL + j): []
                      for _, x, y, _, _ in SHOTS for i in (-1, 0, 1) for j in (-1, 0, 1)}
        start = min(i for i, _ in self.cells) * self.CELL
        end = (max(i for i, _ in self.cells) + 1) * self.CELL
        for k in range(0, len(indices), 3):
            a, b, c = (points[indices[k+i]] for i in range(3))
            xs, ys = (a[0], b[0], c[0]), (a[1], b[1], c[1])
            if max(xs) < start or min(xs) > end:
                continue
            for i in range(math.floor(min(xs)/self.CELL), math.floor(max(xs)/self.CELL)+1):
                for j in range(math.floor(min(ys)/self.CELL), math.floor(max(ys)/self.CELL)+1):
                    if (i, j) in self.cells:
                        self.cells[i, j].append((a, b, c))

    def __call__(self, x, y):
        for (x0, y0, z0), (x1, y1, z1), (x2, y2, z2) in self.cells[x//self.CELL, y//self.CELL]:
            d = (y1-y2)*(x0-x2) + (x2-x1)*(y0-y2)
            if not d:
                continue
            a = ((y1-y2)*(x-x2) + (x2-x1)*(y-y2))/d
            b = ((y2-y0)*(x-x2) + (x0-x2)*(y-y2))/d
            c = 1-a-b
            if min(a, b, c) >= -1e-6:
                return a*z0+b*z1+c*z2
        raise RuntimeError(f'VENTO_HERO off surface at {x},{y}')


def dot(a, b):
    return a.x*b.x + a.y*b.y + a.z*b.z


class Skis:
    """Bind-space profile from make_vento_skier.gear, evaluated through each foot track."""
    def __init__(self, mesh):
        pose = u.AnimPoseExtensions.get_reference_pose(mesh.skeleton)
        bones = {str(b).lower() for b in u.AnimPoseExtensions.get_bone_names(pose)}
        chains = ('thigh', 'calf', 'foot', 'ball', 'upperarm', 'lowerarm', 'hand',
                  'middle_01', 'index_01', 'pinky_01')
        required = {'root', 'pelvis', 'spine_01'} | {b+s for b in chains for _, s in SIDES}
        need(required <= bones, f'missing hero bones {required - bones}')
        feet = [joint(pose, name) for name in FEET]
        toes = [joint(pose, name) for name in ('ball_l', 'ball_r')]
        axis = (toes[0].translation - feet[0].translation) + (toes[1].translation - feet[1].translation)
        heading = math.degrees(math.atan2(axis.y, axis.x))
        yaw = 90 * round(heading/90)
        need(yaw == 90 and abs(heading-yaw) < 1 and 27 < math.hypot(axis.x, axis.y) < 33,
             f'bind axes/scale {axis}')
        self.align = u.Rotator(roll=0, pitch=0, yaw=-yaw)
        forward = u.Rotator(roll=0, pitch=0, yaw=yaw).get_forward_vector()
        self.left = u.Vector(forward.y, -forward.x, 0)
        bounds = mesh.get_imported_bounds()
        extent = bounds.box_extent
        bottom = bounds.origin.z - extent.z
        length = 2 * abs(dot(extent, forward))
        mid = dot(bounds.origin, forward)
        need(abs(length-170) < .5 and abs(bottom+7.6) < .5, f'check ski bounds {bounds}')
        u.log(f'HEROCHK heading old={heading:.2f} new=0 length={length:.2f} bind_bottom={bottom:.2f}cm')
        self.profiles = []
        self.tip_tops = []
        for foot in feet:
            center = self.left * dot(foot.translation, self.left)
            profile, top = [], []
            for i in range(101):
                t = i / 100
                w = 3.6 + (2.65 if t > .5 else 1.8) * abs(2*t-1)**1.55
                w *= math.sqrt(1-.87*max(0, (t-.964)/.036, (.024-t)/.024)**2)
                rise = 7.9*max(0, (t-.89)/.11)**2 + 2.9*max(0, (.06-t)/.06)**2
                p = center + forward * (mid + (t-.5)*length) + u.Vector(0, 0, bottom+rise)
                profile.append(tuple(foot.inverse_transform_location(p + self.left * side) for side in (-w, w)))
                if i >= 85:
                    top.extend(foot.inverse_transform_location(p + self.left * side + u.Vector(0, 0, 1.8))
                               for side in (-w, w))
            self.profiles.append(profile)
            self.tip_tops.append(top)


def project(p, camera):
    # render_vento_shots: 1920 x 1080, assume 90 degrees horizontal FOV.
    v = p - u.Vector(*camera)
    pitch = math.radians(-8)
    depth = v.x*math.cos(pitch) + v.z*math.sin(pitch)
    need(depth > 0, 'ski behind chase camera')
    return (960 + 960*v.y/depth, 540 - 960*(v.z*math.cos(pitch)-v.x*math.sin(pitch))/depth)


def placement(shot, seq, skis, snow):
    label, x, y, key, phase = shot
    z = snow(x, y)
    dx = (snow(x+75, y) - snow(x-75, y))/150
    dy = (snow(x, y+35) - snow(x, y-35))/70
    pitch = math.atan(dx)
    roll = -math.atan(dy*math.cos(pitch))
    slope = u.Rotator(roll=math.degrees(roll), pitch=math.degrees(pitch), yaw=0)
    rotation = skis.align.combine(slope)
    contacts, ankles, angles, outlines = [], [], [], []
    tip_gap = math.inf
    for pose in poses(seq):
        gap = []
        tips = []
        for foot, profile, top, sign in zip(FEET, skis.profiles, skis.tip_tops, (1, -1)):
            xf = joint(pose, foot)
            ankle = xf.translation.rotate(rotation)
            ankles.append(ankle.z + z - snow(x+ankle.x, y+ankle.y))
            # Track both edges from tail to tip, including the upturned ends.
            rows = [(xf.transform_location(a), xf.transform_location(b)) for a, b in profile]
            across = rows[50][1] - rows[50][0]
            angles.append(math.degrees(math.asin(across.z/7.2)))
            shovel = [p for row in rows[85:] for p in row] + [xf.transform_location(p) for p in top]
            gap.append(min(sign * dot(p, skis.left) for p in shovel))
            points = [p.rotate(rotation) for row in rows for p in row]
            contacts.append(min(p.z + z - snow(x+p.x, y+p.y) for p in points))
            tips.append([(points[i*2]+points[i*2+1])*.5 for i in (0, 25, 100)])
        tip_gap = min(tip_gap, sum(gap))
        need(tip_gap > 1, f'{label} crossing ski tips {gap}')
        outlines.append(tips)

    lift = CLEARANCE - min(contacts)
    location = u.Vector(x, y, z + lift)
    need(max(contacts)+lift < 3, f'{label} floating ski, inspect slope or animation')
    if key.startswith('Carve'):
        need(15 < min(map(abs, angles)) and max(map(abs, angles)) < 23, label + ' bad edge')
    elif key == 'Tuck':
        need(max(map(abs, angles)) < 2, label + ' tilted tuck')
    elif key == 'Snowplough':
        need(2 < tip_gap < 12 and min(angles) < -10 and max(angles) > 10, 'check wedge')
    u.log(f'HEROCHK {label} new={location} rotation={rotation} snow={z:.2f} '
          f'clip={seq.get_name()} length={duration(seq):.4f}s lift={lift:.2f}cm '
          f'foot_to_snow={min(ankles)+lift:.2f}..{max(ankles)+lift:.2f}cm '
          f'edge_clearance={min(contacts)+lift:.2f}..{max(contacts)+lift:.2f}cm '
          f'edge_angle={min(angles):.2f}..{max(angles):.2f}deg min_tip_gap={tip_gap:.2f}cm')
    camera = CHASE if label == 'Vento_Hero' else (x-400, y+80, round(z+205, 2))
    tails, spans, separation = [], [], []
    for pair in outlines:
        ends = []
        for ski in pair:
            tail, rear, tip = [project(location+p, camera) for p in ski]
            for sx, sy in (tail, rear, tip):
                need(0 < sx < 1920 and 0 < sy < 1080, label + ' ski outside shot')
            ends.append(tail)
            spans.append(math.dist(tail, tip))
            tails.append(math.dist(tail, rear))
        separation.append(math.dist(*ends))
    u.log(f'HEROCHK {label} min_px span={min(spans):.1f} rear_quarter={min(tails):.1f} '
          f'tail_separation={min(separation):.1f}')
    need(min(tails) > 10 and min(separation) > 25, label + ' check chase visibility')
    u.log(f"HEROCHK paste {('skier_third' if label == 'Vento_Hero' else label, camera, (-8, 0, 0), (-15, 142))!r},")
    return label, location, rotation, seq, phase


def spawn(mesh, label, location, rotation, seq, phase):
    actor = actors.spawn_actor_from_class(u.SkeletalMeshActor, location, rotation)
    need(actor, 'spawn ' + label)
    actor.set_actor_label(label)
    component = actor.skeletal_mesh_component
    component.set_skeletal_mesh_asset(mesh)
    component.set_collision_enabled(u.CollisionEnabled.NO_COLLISION)
    need(component.get_skeletal_mesh_asset() == mesh, 'assign ' + label)
    need(component.get_collision_enabled() == u.CollisionEnabled.NO_COLLISION, 'collision ' + label)
    component.set_editor_property('animation_mode', u.AnimationMode.ANIMATION_SINGLE_NODE)
    data = component.get_editor_property('animation_data')
    data.set_editor_property('anim_to_play', seq)
    data.set_editor_property('saved_playing', True)
    data.set_editor_property('saved_looping', True)
    data.set_editor_property('saved_position', phase * duration(seq))
    data.set_editor_property('saved_play_rate', 1.0)
    component.set_editor_property('animation_data', data)
    saved = component.get_editor_property('animation_data')
    need((actor.get_actor_location() - location).length() < .1
         and component.get_editor_property('animation_mode') == u.AnimationMode.ANIMATION_SINGLE_NODE
         and saved.get_editor_property('anim_to_play') == seq and saved.get_editor_property('saved_playing')
         and saved.get_editor_property('saved_looping'), 'persist ' + label)


def main():
    need(levels.load_level(MAP), 'load ' + MAP)
    scene = actors.get_all_level_actors()

    def unique(label):
        found = [a for a in scene if a.get_actor_label() == label]
        need(len(found) == 1, 'expected one ' + label)
        return found[0]

    labels = {s[0] for s in SHOTS}
    crowd = [a for a in scene if a.get_actor_label().startswith('Vento_Person_0_')]
    previous = [a for a in scene if a.get_actor_label() in labels]
    need(len(crowd) <= 1 and (crowd or any(a.get_actor_label() == 'Vento_Hero' for a in previous)),
         'missing or ambiguous chase subject')
    for actor in crowd + previous:
        need(isinstance(actor, u.SkeletalMeshActor), 'unexpected actor ' + actor.get_actor_label())
        comp = actor.skeletal_mesh_component
        clip = comp.get_editor_property('animation_data').get_editor_property('anim_to_play')
        u.log(f'HEROCHK old={actor.get_actor_label()} location={actor.get_actor_location()} '
              f'rotation={actor.get_actor_rotation()} mesh={comp.get_skeletal_mesh_asset()} clip={clip}')

    strip = Ground(unique('Suncrest_Strip'))
    mountain = Ground(unique('Vento_Mountain'))

    def snow(x, y):
        return max(strip(x, y), mountain(x, y))

    mesh, anims = import_rider()
    skis = Skis(mesh)
    bind = u.AnimPoseExtensions.get_reference_pose(mesh.skeleton)
    for _, _, _, key, _ in SHOTS:
        refit(anims[key], key, bind)
    plans = [placement(s, anims[s[3]], skis, snow) for s in SHOTS]
    save(mesh.skeleton)
    for seq in anims.values():
        save(seq)
    need(eal.save_directory(DIR, only_if_is_dirty=False, recursive=True), 'save hero assets')
    for old in crowd + previous:
        need(actors.destroy_actor(old), 'remove previous rider')
    for plan in plans:
        spawn(mesh, *plan)
    after = [a.get_actor_label() for a in actors.get_all_level_actors()]
    for label in labels:
        need(after.count(label) == 1, label)
    need(levels.save_current_level(), 'save ' + MAP)
    u.log('VENTO_HERO_OK')


main()
