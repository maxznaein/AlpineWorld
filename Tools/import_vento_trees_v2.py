"""Run after place_vento_resort.py with -run=pythonscript -script=Tools/import_vento_trees_v2.py -unattended."""
import os
import random

import unreal as u

ROOT = '/Game/AlpineWorld/Trees/V2'
MAP = '/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest'
SRC = os.path.join(u.Paths.convert_relative_path_to_full(u.Paths.project_dir()), 'SourceArt', 'Vento', 'Trees')
NAMES = ('Spire', 'Drift', 'Ridge', 'Frost', 'Amber', 'Ochre')
SIZES = [1.0, 0.25, 0.06]
PREFIX = 'Resort_Forest_'
OLD = {PREFIX + x for x in ('SM_Conifer_A', 'SM_Conifer_B', 'SM_Conifer_C', 'SM_Larch_A')}
NEW = {PREFIX + 'V2_' + x for x in NAMES}
HISM = u.HierarchicalInstancedStaticMeshComponent
assets = u.EditorAssetLibrary
tools = u.AssetToolsHelpers.get_asset_tools()
mel = u.MaterialEditingLibrary
levels = u.get_editor_subsystem(u.LevelEditorSubsystem)
actors = u.get_editor_subsystem(u.EditorActorSubsystem)
# The deprecated library silently does nothing when the editor subsystem isn't
# registered in a commandlet. These UE 5.9 mesh operations are stateless.
sme = u.get_editor_subsystem(u.StaticMeshEditorSubsystem)
if not sme:
    u.log_warning('VENTO_TREES_V2 using StaticMeshEditorSubsystem class default object')
    sme = u.get_default_object(u.StaticMeshEditorSubsystem)


def check(ok, message):
    if not ok:
        raise RuntimeError('VENTO_TREES_V2 ' + message)


def props(obj, **values):
    for key, value in values.items():
        obj.set_editor_property(key, value)
    return obj


def save(obj):
    check(assets.save_loaded_asset(obj, False), 'save failed ' + obj.get_path_name())


def ingest(filename, directory, name, cls, options=None):
    check(os.path.isfile(filename), 'missing ' + filename)
    task = props(u.AssetImportTask(), filename=filename, destination_path=directory,
                 destination_name=name, replace_existing=True, replace_existing_settings=True,
                 automated=True, save=False, options=options)
    tools.import_asset_tasks([task])
    obj = next((x for x in task.get_objects() if isinstance(x, cls) and x.get_name() == name), None)
    check(obj, 'import failed ' + filename)
    return obj


def material_asset(name, cls, factory):
    directory = ROOT + '/Materials'
    path = directory + '/' + name
    obj = u.load_asset(path) if assets.does_asset_exist(path) else tools.create_asset(name, directory, cls, factory())
    check(isinstance(obj, cls), 'missing or incompatible ' + path)
    return obj


def compile_or_defer(fn, obj):
    try:
        fn(obj)
    except RuntimeError as exc:
        if not any(s in str(exc).lower() for s in ('renderer', 'nullrhi', 'headless', 'commandlet')):
            raise
        u.log_warning('VENTO_TREES_V2 deferred compilation ' + str(exc))
    save(obj)


def master(kind, defaults):
    card = kind == 'Card'
    bark = kind == 'Bark'
    mat = material_asset('M_VentoTreeV2' + kind, u.Material, u.MaterialFactoryNew)
    mel.delete_all_material_expressions(mat)
    props(mat, two_sided=not bark, opacity_mask_clip_value=0.36,
          used_with_instanced_static_meshes=True,
          blend_mode=u.BlendMode.BLEND_OPAQUE if bark else u.BlendMode.BLEND_MASKED,
          shading_model=u.MaterialShadingModel.MSM_UNLIT if card else u.MaterialShadingModel.MSM_DEFAULT_LIT)
    outputs = {'BaseColor': ('COLOR', 'EMISSIVE_COLOR' if card else 'BASE_COLOR')}
    if not card:
        outputs['Normal'] = ('NORMAL', 'NORMAL')
    if not bark:
        outputs['Opacity'] = ('MASKS', 'OPACITY_MASK')
    for i, (role, (sampler, output)) in enumerate(outputs.items()):
        node = mel.create_material_expression(mat, u.MaterialExpressionTextureSampleParameter2D, -450, i * 300)
        props(node, parameter_name=role, texture=defaults[role],
              sampler_type=getattr(u.MaterialSamplerType, 'SAMPLERTYPE_' + sampler),
              sampler_source=u.SamplerSourceMode.SSM_WRAP_WORLD_GROUP_SETTINGS)
        check(mel.connect_material_property(node, 'R' if role == 'Opacity' else '',
                                            getattr(u.MaterialProperty, 'MP_' + output)), kind + role)
    compile_or_defer(mel.recompile_material, mat)
    return mat, tuple(outputs)


def materials():
    parents, result = {}, {}
    for slot in ('Bark', 'Fir', 'Snow', 'Gold') + NAMES:
        maps = {}
        for role, mode in (('BaseColor', 'TC_DEFAULT'), ('Normal', 'TC_NORMALMAP'), ('Opacity', 'TC_MASKS')):
            stem = slot + '_' + role
            tex = ingest(os.path.join(SRC, 'Textures', stem + '.png'), ROOT + '/Textures', stem, u.Texture2D)
            props(tex, compression_settings=getattr(u.TextureCompressionSettings, mode),
                  srgb=role == 'BaseColor', flip_green_channel=False)
            save(tex)
            maps[role] = tex
        kind = 'Card' if slot in NAMES else 'Bark' if slot == 'Bark' else ''
        if kind not in parents:
            parents[kind] = master(kind, maps)
        parent, roles = parents[kind]
        mi = material_asset('MI_' + slot, u.MaterialInstanceConstant, u.MaterialInstanceConstantFactoryNew)
        mel.set_material_instance_parent(mi, parent)
        mel.clear_all_material_instance_parameters(mi)
        for role in roles:
            check(mel.set_material_instance_texture_parameter_value(mi, role, maps[role]), slot + role)
        compile_or_defer(mel.update_material_instance, mi)
        result[slot] = mi
    return result


def fbx(name, index):
    return os.path.join(SRC, '%s_LOD%d.fbx' % (name, index))


def triangles(mesh):
    check(sme.get_lod_count(mesh) == mesh.get_num_lods() == 3, mesh.get_name() + ' incomplete LODs')
    counts = [mesh.get_num_triangles(i) for i in range(3)]
    check(counts[0] > counts[1] > counts[2] > 0, 'invalid triangle counts ' + str(counts))
    return counts


def reduce_mesh(mesh):
    # SourceModels isn't Python-editable in 5.9. Allocate through the native
    # source-model API without building, then apply each reduction explicitly.
    settings = []
    for fraction, size in zip((1.0, 0.23, 0.025), SIZES):
        settings.append(props(u.StaticMeshReductionSettings(), percent_triangles=fraction, screen_size=size))
    opts = props(u.StaticMeshReductionOptions(), auto_compute_lod_screen_size=False, reduction_settings=settings)
    check(sme.set_lods_with_notification(mesh, opts, False) == 3, 'source model allocation failed')
    for index in (1, 2):
        reduction = sme.get_lod_reduction_settings(mesh, index)
        props(reduction, base_lod_model=0, percent_triangles=settings[index].percent_triangles)
        sme.set_lod_reduction_settings(mesh, index, reduction)
    triangles(mesh)


def assign_slots(mesh, name, instances, authored):
    slots = list(mesh.get_editor_property('static_materials'))
    keys = []
    for slot in slots:
        candidates = [str(slot.get_editor_property(k)) for k in ('material_slot_name', 'imported_material_slot_name')]
        key = next((k for k in candidates if k in instances), None)
        check(key, 'unknown slot ' + str(candidates))
        keys.append(key)
    required = {'Bark', 'Gold'} if name in NAMES[4:] else {'Bark', 'Fir', 'Snow'}
    check(required.issubset(keys), 'missing slots on ' + name + str(keys))
    # FBX LOD import can map the single billboard section to bark by index.
    if authored and name not in keys:
        slots.append(props(u.StaticMaterial(), material_slot_name=name, material_interface=instances[name]))
        mesh.set_editor_property('static_materials', slots)
        keys.append(name)
    for i, key in enumerate(keys):
        mesh.set_material(i, instances[key])
    if authored:
        index = keys.index(name)
        sme.set_lod_material_slot(mesh, index, 2, 0)
        check(sme.get_lod_material_slot(mesh, 2, 0) == index, 'card assignment ' + name)


def tree_mesh(name, instances):
    ui = props(u.FbxImportUI(), import_mesh=True, import_materials=False, import_textures=False,
               import_as_skeletal=False, import_animations=False)
    props(ui.static_mesh_import_data, import_uniform_scale=1.0, convert_scene=True, convert_scene_unit=True,
          auto_generate_collision=False, combine_meshes=True, generate_lightmap_u_vs=False,
          normal_import_method=u.FBXNormalImportMethod.FBXNIM_IMPORT_NORMALS)
    mesh = ingest(fbx(name, 0), ROOT, 'SM_' + name, u.StaticMesh, ui)
    if sme.get_lod_count(mesh) > 1:
        check(sme.remove_lods(mesh), 'reset failed ' + name)
    method = 'import_lod'
    try:
        for index in (1, 2):
            check(sme.import_lod(mesh, index, fbx(name, index)) == index, 'failed LOD%d' % index)
        check(triangles(mesh)[2] == 4, 'expected crossed planes')
        assign_slots(mesh, name, instances, True)
    except Exception as exc:
        u.log_warning('VENTO_TREES_V2 %s import_lod: %s' % (name, exc))
        method = 'source_model_reduction'
        reduce_mesh(mesh)
        assign_slots(mesh, name, instances, False)
    check(sme.set_lod_screen_sizes(mesh, SIZES), 'screen sizes ' + name)
    sizes = sme.get_lod_screen_sizes(mesh)
    check(len(sizes) == 3 and all(abs(a-b) < 0.001 for a, b in zip(sizes, SIZES)), str(sizes))
    counts = triangles(mesh)
    save(mesh)
    u.log('VENTO_TREES_V2 %s method=%s triangles=%s' % (name, method, counts))
    return mesh


def forest():
    found = {}
    for actor in actors.get_all_level_actors():
        label = actor.get_actor_label()
        if label in OLD | NEW:
            comp = actor.get_component_by_class(HISM)
            check(label not in found and comp and comp.get_instance_count(), 'invalid forest actor ' + label)
            found[label] = actor, comp
    check(set(found) in (OLD, NEW), 'expected complete resort forest, found ' + str(list(found)))
    return found


def positions(comp):
    for i in range(comp.get_instance_count()):
        p = comp.get_instance_transform(i, True).translation
        yield p.x, p.y, p.z


def distribute(existing):
    # The saved CSV placement already excludes building footprints and includes
    # the mountain drop and root sink. Sort so regrouping cannot change the RNG.
    points = sorted(p for _, comp in existing.values() for p in positions(comp))
    rng = random.Random(592018)
    groups = {name: [] for name in NAMES}
    for point in points:
        name = rng.choice(NAMES[4:] if rng.random() < 0.15 else NAMES[:4])
        scale = rng.uniform(0.8, 1.25)
        groups[name].append(u.Transform(u.Vector(*point), u.Rotator(0, 0, rng.uniform(0, 360)),
                                        u.Vector(scale, scale, scale)))
    check(all(groups.values()), 'insufficient trees for six variants')
    return groups


def add_hism(actor):
    try:
        subsystem = u.get_engine_subsystem(u.SubobjectDataSubsystem)
        if subsystem:
            parent = subsystem.k2_gather_subobject_data_for_instance(actor)[0]
            params = u.AddNewSubobjectParams(parent_handle=parent, new_class=HISM, blueprint_context=None)
            handle, reason = subsystem.add_new_subobject(params)
            lib = u.SubobjectDataBlueprintFunctionLibrary
            comp = lib.get_object(lib.get_data(handle))
            if comp:
                return comp
            u.log_warning(str(reason))
    except Exception as exc:
        u.log_warning('VENTO_TREES_V2 subobject: ' + str(exc))
    return actor.add_component_by_class(HISM, False, u.Transform(), False)


def replace_forest(existing, groups, meshes):
    # Stage all six components before removing any existing actors.
    staged = {}
    for name, transforms in groups.items():
        actor = actors.spawn_actor_from_class(u.Actor, u.Vector(0, 0, 0))
        check(actor, 'spawn ' + name)
        actor.set_folder_path('Resort/Forest')
        comp = add_hism(actor)
        check(comp, 'HISM ' + name)
        comp.set_static_mesh(meshes[name])
        comp.set_collision_enabled(u.CollisionEnabled.NO_COLLISION)
        comp.set_cull_distances(180000, 220000)
        comp.add_instances(transforms, False, True)
        check(comp.get_instance_count() == len(transforms), 'placement ' + name)
        staged[name] = actor
    for actor, _ in existing.values():
        check(actors.destroy_actor(actor), 'failed to remove old forest')
    for name, actor in staged.items():
        actor.set_actor_label(PREFIX + 'V2_' + name)
    check(levels.save_current_level(), 'save level failed')
    check(levels.load_level(MAP), 'reload failed')
    saved = forest()
    for name, transforms in groups.items():
        _, comp = saved[PREFIX + 'V2_' + name]
        check(comp.get_editor_property('static_mesh') == meshes[name] and
              comp.get_collision_enabled() == u.CollisionEnabled.NO_COLLISION and
              comp.get_instance_count() == len(transforms), 'saved HISM mismatch ' + name)
        expected = sorted((t.translation.x, t.translation.y, t.translation.z) for t in transforms)
        check(sorted(positions(comp)) == expected, 'positions changed ' + name)


def main():
    u.SystemLibrary.execute_console_command(None, 'Interchange.FeatureFlags.Import.FBX false')
    for name in NAMES:
        for index in range(3):
            check(os.path.isfile(fbx(name, index)), 'missing ' + fbx(name, index))
    check(levels.load_level(MAP), 'load level failed')
    existing = forest()
    groups = distribute(existing)
    instances = materials()
    meshes = {name: tree_mesh(name, instances) for name in NAMES}
    replace_forest(existing, groups, meshes)
    lods = min(mesh.get_num_lods() for mesh in meshes.values())
    u.log('VENTO_TREES_V2_OK trees=%d variants=6 lods=%d' % (sum(map(len, groups.values())), lods))


main()
