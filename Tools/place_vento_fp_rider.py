"""UE 5.9 editor Python. Place Suncrest's fp_eye_height foreground and print the SHOTS entry."""
import math
from pathlib import Path

import unreal as u


MAP = '/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest'
DIR = '/Game/AlpineWorld/Characters/VentoFP'
SRC = Path(u.Paths.convert_relative_path_to_full(u.Paths.project_dir())) / 'SourceArt/Vento/Skier'
FBX = SRC / 'SK_VentoFPArms.fbx'
LABEL = 'Vento_FP_Rider'
X, Y, EYE_CM = 100500, -700, 168.0
PITCH, YAW = -14, -11   # lead: look down more so the snow and skis are in view (run place_vento_fp_split.py after)
eal, mel = u.EditorAssetLibrary, u.MaterialEditingLibrary
actors = u.get_editor_subsystem(u.EditorActorSubsystem)
levels = u.get_editor_subsystem(u.LevelEditorSubsystem)
tools = u.AssetToolsHelpers.get_asset_tools()

# make_vento_skier.py, keyed by FBX slot suffix. sRGB bytes, roughness, metal,
# optional UV0 normal map, tiling and strength. SkiTop uses its own albedo.
SLOTS = {
    'Jacket': ((209, 71, 12), .68, 0, 'Twill_N', 8, .9),   # lead: was tile 1.3 strength .24, which read as smooth plastic tubes
    'Seam': ((179, 58, 9), .65, 0),
    'GoggleFrame': ((20, 20, 22), .6, 0, 'Webbing_N', 4, .5),
    'Binding': ((28, 28, 30), .35, 0),
    'Glove': ((22, 21, 21), .41, 0, 'Leather_N', 3, .7),
    'Thread': ((103, 102, 99), .7, 0),
    'Webbing': ((18, 18, 20), .8, 0, 'Webbing_N', 1, 1),
    'PoleGrip': ((15, 15, 16), .8, 0, 'Grain_N', 3, .8),
    'Pole': ((30, 30, 34), .3, .6),
    'Steel': ((180, 182, 186), .25, 1),
    'Buckle': ((170, 172, 176), .3, 1),
    'Pants': ((34, 42, 62), .75, 0, 'Twill_N', 2, .7),
    'Backpack': ((22, 34, 56), .7, 0, 'Nylon_N', 2, .7),
    'Boot': ((22, 22, 24), .35, 0, 'Grain_N', 2, .3),
    'SkiTop': (None, .3, 0),
    'SkiBase': ((20, 20, 22), .25, 0),
}


def need(ok, msg):
    if not ok:
        raise RuntimeError('VENTO_FP ' + msg)


def save(asset):
    need(eal.save_loaded_asset(asset, False), 'save ' + asset.get_path_name())


class Ground:
    """One query, so scan LOD0 section 0 once without building a piste-wide grid."""
    def __init__(self, mountain):
        component = mountain.static_mesh_component
        need(component.static_mesh, 'Vento_Mountain has no mesh')
        verts, self.indices = u.ProceduralMeshLibrary.get_section_from_static_mesh(
            component.static_mesh, 0, 0)[:2]
        need(verts and self.indices and len(self.indices) % 3 == 0, 'invalid mountain section')
        transform = component.get_world_transform()
        self.vertices = [(v.x, v.y, v.z) for v in map(transform.transform_location, verts)]

    def __call__(self, x, y):
        for i in range(0, len(self.indices), 3):
            (x0, y0, z0), (x1, y1, z1), (x2, y2, z2) = (
                self.vertices[self.indices[i + j]] for j in range(3))
            if not min(x0, x1, x2) <= x <= max(x0, x1, x2):
                continue
            d = (y1-y2)*(x0-x2) + (x2-x1)*(y0-y2)
            if d == 0:
                continue
            a = ((y1-y2)*(x-x2) + (x2-x1)*(y-y2)) / d
            b = ((y2-y0)*(x-x2) + (x0-x2)*(y-y2)) / d
            c = 1 - a - b
            if min(a, b, c) >= -1e-6:
                return a*z0 + b*z1 + c*z2
        raise RuntimeError(f'No mountain triangle at ({x}, {y})')


def import_asset(source, directory, cls, options=None):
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
    ui.skeletal_mesh_import_data.convert_scene_unit = True
    ui.skeletal_mesh_import_data.import_uniform_scale = 1.0
    path = DIR + '/' + FBX.stem
    if eal.does_asset_exist(path):
        ui.skeleton = u.load_asset(path).skeleton
    mesh = import_asset(FBX, DIR, u.SkeletalMesh, ui)
    need(mesh.skeleton, 'missing FP skeleton')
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
    directory, name = DIR + '/Materials', 'M_FP_' + slot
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
    if slot == 'SkiTop':
        base = node('TextureSample', texture=textures['SkiTop_D'], sampler_type=u.MaterialSamplerType.SAMPLERTYPE_COLOR)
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


def pose_sequence(mesh, pose):
    # The shipped A_VentoSkier clips use a different rest skeleton. Build a
    # one-frame hold (two identical keys) from the FP local bind transforms.
    name = 'A_VentoFP_Hold'
    path = DIR + '/' + name
    if eal.does_asset_exist(path):
        seq = u.load_asset(path)
    else:
        factory = u.AnimSequenceFactory()
        factory.set_editor_property('target_skeleton', mesh.skeleton)
        factory.set_editor_property('preview_skeletal_mesh', mesh)
        seq = tools.create_asset(name, DIR, u.AnimSequence, factory)
    need(isinstance(seq, u.AnimSequence) and seq.get_editor_property('skeleton') == mesh.skeleton, path)
    controller = seq.get_editor_property('controller')
    controller.open_bracket('Vento FP bind pose', False)
    try:
        controller.remove_all_bone_tracks(False)
        for bone in u.AnimPoseExtensions.get_bone_names(pose):
            t = u.AnimPoseExtensions.get_bone_pose(pose, bone, u.AnimPoseSpaces.LOCAL)
            need(controller.add_bone_curve(bone, False), 'track ' + str(bone))
            need(controller.set_bone_track_keys(bone, [t.translation]*2, [t.rotation]*2, [t.scale3d]*2, False),
                 'keys ' + str(bone))
    finally:
        controller.close_bracket(False)
    need(seq.get_editor_property('sequence_length') > 0, 'empty FP hold')
    save(seq)
    return seq


def rig_transform(pose, eye_z):
    # Source is eye-relative, -Y forward, Z up. Measure the imported heading
    # before applying pitch so the lift stays about the camera's right axis.
    def joint(name):
        return u.AnimPoseExtensions.get_bone_pose(pose, name, u.AnimPoseSpaces.WORLD).translation

    hands = (joint('hand_l') + joint('hand_r')) * .5
    feet = (joint('foot_l') + joint('foot_r')) * .5
    forward = hands - feet
    need(35 < math.hypot(forward.x, forward.y) < 41 and -146 < feet.z < -140
         and -61 < hands.z < -55, f'check FP bind pose, scale or axes: hands={hands} feet={feet}')
    heading = math.degrees(math.atan2(forward.y, forward.x))
    align = u.Rotator(roll=0, pitch=0, yaw=-heading)
    camera = u.Rotator(roll=0, pitch=PITCH, yaw=YAW)
    # 90 degree horizontal FOV, 16:9. Lift the inspection pose into the lower
    # frame, drawing the cuffs back 4 cm and raising the rig 14 cm in view space.
    rotation = align.combine(u.Rotator(roll=0, pitch=PITCH + 46, yaw=YAW))
    location = u.Vector(X, Y, eye_z) - camera.get_forward_vector()*4 + camera.get_up_vector()*14
    u.log(f'VENTO_FP heading={heading:.3f} location={location} rotation={rotation}')
    return location, rotation


def main():
    names = {spec[3] for spec in SLOTS.values() if len(spec) > 3} | {'SkiTop_D'}
    files = {key: SRC / 'Textures' / f'T_Skier_{key}.png' for key in sorted(names)}
    for source in [FBX, *files.values()]:
        need(source.is_file(), 'missing ' + str(source))
    need(levels.load_level(MAP), 'load ' + MAP)
    scene = actors.get_all_level_actors()
    mountains = [a for a in scene if a.get_actor_label() == 'Vento_Mountain']
    need(len(mountains) == 1, 'expected one Vento_Mountain')
    snow = Ground(mountains[0])(X, Y)
    need(math.isfinite(snow), 'non-finite snow height')
    eye_z = snow + EYE_CM
    u.log(f'VENTO_FP ground_cm={snow!r} xy=({X}, {Y})')
    u.log(f"VENTO_FP paste {('fp_eye_height', (X, Y, eye_z), (PITCH, YAW, 0), (-15, 142))!r},")

    mesh = import_mesh()
    pose = u.AnimPoseExtensions.get_reference_pose(mesh.skeleton)
    location, rotation = rig_transform(pose, eye_z)
    mats = list(mesh.materials)
    slots = [str(sm.material_slot_name).removeprefix('M_Skier_') for sm in mats]
    need(set(slots) == set(SLOTS), 'unexpected FP slots ' + repr(slots))
    textures = {key: import_texture(source) for key, source in files.items()}
    for sm, slot in zip(mats, slots):
        sm.set_editor_property('material_interface', material(slot, textures, *SLOTS[slot]))
    mesh.set_editor_property('materials', mats)
    save(mesh)
    seq = pose_sequence(mesh, pose)
    need(eal.save_directory(DIR, only_if_is_dirty=False, recursive=True), 'save FP assets')

    for old in scene:
        if old.get_actor_label() == LABEL:
            need(actors.destroy_actor(old), 'remove previous ' + LABEL)
    rider = actors.spawn_actor_from_class(u.SkeletalMeshActor, location, rotation)
    need(rider, 'spawn ' + LABEL)
    rider.set_actor_label(LABEL)
    component = rider.skeletal_mesh_component
    component.set_skeletal_mesh_asset(mesh)
    need(component.get_skeletal_mesh_asset() == mesh, 'assign ' + FBX.stem)
    component.set_collision_enabled(u.CollisionEnabled.NO_COLLISION)
    component.set_cast_shadow(False)
    component.set_cull_distance(400.0)  # keep the foreground out of distant shots
    component.set_editor_property('animation_mode', u.AnimationMode.ANIMATION_SINGLE_NODE)
    data = component.get_editor_property('animation_data')
    data.set_editor_property('anim_to_play', seq)
    data.set_editor_property('saved_playing', True)
    data.set_editor_property('saved_looping', True)
    data.set_editor_property('saved_position', 0.0)
    data.set_editor_property('saved_play_rate', 1.0)
    component.set_editor_property('animation_data', data)
    need(component.get_editor_property('animation_data').get_editor_property('anim_to_play') == seq,
         'assign FP hold')
    need(levels.save_current_level(), 'save ' + MAP)
    u.log('VENTO_FP_RIDER_OK')


main()
