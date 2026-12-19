"""Editor-only helpers shared by the rollout steps (the pieces every Suncrest place_* script copies)."""
import os

import unreal as u

from geometry import TriGround

HISM = u.HierarchicalInstancedStaticMeshComponent
eal = u.EditorAssetLibrary
actors = u.get_editor_subsystem(u.EditorActorSubsystem)
levels = u.get_editor_subsystem(u.LevelEditorSubsystem)


def need(ok, msg):
    if not ok:
        raise RuntimeError(msg)


def project_dir():
    return u.Paths.convert_relative_path_to_full(u.Paths.project_dir())


def legacy_fbx():
    u.SystemLibrary.execute_console_command(None, 'Interchange.FeatureFlags.Import.FBX false')


def find(label):
    hits = [a for a in actors.get_all_level_actors() if a.get_actor_label() == label]
    need(len(hits) == 1, 'expected exactly one actor labelled %s, found %d' % (label, len(hits)))
    return hits[0]


def mesh_world_points(actor):
    """[(x, y, z)] world-cm vertices + triangle index triples of a static-mesh actor (LOD0 section 0)."""
    mesh = actor.static_mesh_component.static_mesh
    verts, tris = u.ProceduralMeshLibrary.get_section_from_static_mesh(mesh, 0, 0)[:2]
    o = actor.get_actor_location()
    return ([(p.x + o.x, p.y + o.y, p.z + o.z) for p in verts],
            [(tris[i], tris[i + 1], tris[i + 2]) for i in range(0, len(tris), 3)])


def ground_of(mountain):
    return TriGround(*mesh_world_points(mountain))


def strip_xy(strip):
    verts, _ = mesh_world_points(strip)
    return [(x, y) for x, y, _z in verts]


def open_level(cfg):
    from config import need_value
    path = need_value(cfg, 'level')
    need(levels.load_level(path), 'load level ' + path)
    return path


def make_holder(label):
    for old in [a for a in actors.get_all_level_actors() if a.get_actor_label() == label]:
        actors.destroy_actor(old)
    holder = actors.spawn_actor_from_class(u.Actor, u.Vector(0, 0, 0))
    holder.set_actor_label(label)
    return holder


def add_hism(holder, mesh=None, transforms=None, cull=(0, 150000), collision=False):
    sub = u.get_engine_subsystem(u.SubobjectDataSubsystem)
    root = sub.k2_gather_subobject_data_for_instance(holder)[0]
    handle, why = sub.add_new_subobject(u.AddNewSubobjectParams(parent_handle=root, new_class=HISM))
    lib = u.SubobjectDataBlueprintFunctionLibrary
    comp = lib.get_object(lib.get_data(handle))
    need(comp, str(why))
    if mesh is not None:
        comp.set_static_mesh(mesh)
    if not collision:
        comp.set_collision_enabled(u.CollisionEnabled.NO_COLLISION)
    comp.set_cull_distances(*cull)
    if transforms:
        comp.add_instances(transforms, False, True)
    return comp


def import_fbx_kit(src_dir, dest, sizes_m, long_names=(), y_names=()):
    """Import <src_dir>/<name>.fbx for every name, then measure each mesh and return ({name: mesh}, {name: scale fix}) so
    the result is `expected metres`. Long names are sized on max(X, Y), y_names on Y, everything else on Z."""
    legacy_fbx()
    tasks = []
    for n in sizes_m:
        t = u.AssetImportTask()
        t.filename = os.path.join(src_dir, n + '.fbx')
        t.destination_path = dest
        t.replace_existing = t.automated = t.save = True
        o = u.FbxImportUI()
        o.import_materials = o.import_textures = o.import_as_skeletal = False
        o.static_mesh_import_data.combine_meshes = True
        t.options = o
        tasks.append(t)
    u.AssetToolsHelpers.get_asset_tools().import_asset_tasks(tasks)
    meshes, fix = {}, {}
    for n, metres in sizes_m.items():
        m = u.load_asset('%s/%s' % (dest, n))
        need(m, 'import ' + n)
        e = m.get_bounds().box_extent
        size = (max(e.x, e.y) if n in long_names else e.y if n in y_names else e.z) * 2
        fix[n] = metres * 100.0 / size
        u.log('ROLLOUTCHK %s size=%.3f fix=%.3f' % (n, size, fix[n]))
        meshes[n] = m
    return meshes, fix
