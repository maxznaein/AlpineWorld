"""Headless via Docs/agent-notes/run_ue.cmd with absolute script path."""
import os
import unreal as u

ROOT = '/Game/AlpineWorld'
VENTO = ROOT + '/Mountains/Vento'
MAP = VENTO + '/Suncrest/L_Suncrest'
DEST = VENTO + '/V3'
NAME = 'SM_VentoBackdrop_v3'
PATH = DEST + '/' + NAME
GROUND = DEST + '/SM_VentoMountain_v3'
SRC = os.path.join(u.Paths.convert_relative_path_to_full(u.Paths.project_dir()),
                   'SourceArt','Vento','MountainV3',NAME+'.fbx')
assets = u.EditorAssetLibrary
levels = u.get_editor_subsystem(u.LevelEditorSubsystem)
actors = u.get_editor_subsystem(u.EditorActorSubsystem)
sme = u.get_editor_subsystem(u.StaticMeshEditorSubsystem) or u.get_default_object(u.StaticMeshEditorSubsystem)


def props(obj, **settings):
    for key,value in settings.items():
        obj.set_editor_property(key,value)
    return obj


def component(label):
    matches = [a for a in actors.get_all_level_actors() if a.get_actor_label()==label]
    assert len(matches)==1, (label,len(matches))
    return matches[0].static_mesh_component


def counts(mesh):
    return [mesh.get_num_triangles(i) for i in range(mesh.get_num_lods())]


def reduce(mesh):
    rows = [props(u.StaticMeshReductionSettings(),percent_triangles=p,screen_size=size)
            for p,size in [(1.,1.),(.25,.35)]]
    options = props(u.StaticMeshReductionOptions(),auto_compute_lod_screen_size=False,
                    reduction_settings=rows)
    assert sme.set_lods_with_notification(mesh,options,False)==2
    settings = sme.get_lod_reduction_settings(mesh,1)
    sme.set_lod_reduction_settings(mesh,1,props(settings,base_lod_model=0,percent_triangles=.25))
    n = counts(mesh)
    u.log('MOUNTAIN_LODS %s %s'%(mesh.get_name(),n))
    assert len(n)==2 and abs(n[1]/n[0]-.25)<.005, n


def backdrop():
    u.SystemLibrary.execute_console_command(None,'Interchange.FeatureFlags.Import.FBX false')
    ui = props(u.FbxImportUI(),import_mesh=True,import_materials=False,
               import_textures=False,import_as_skeletal=False)
    props(ui.static_mesh_import_data,import_uniform_scale=1.,convert_scene=True,
          convert_scene_unit=True,auto_generate_collision=False,combine_meshes=True,
          generate_lightmap_u_vs=False,vertex_color_import_option=u.VertexColorImportOption.REPLACE,
          normal_import_method=u.FBXNormalImportMethod.FBXNIM_IMPORT_NORMALS)
    task = props(u.AssetImportTask(),filename=SRC,destination_path=DEST,destination_name=NAME,
                 replace_existing=True,automated=True,save=False,options=ui)
    u.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])
    assert task.imported_object_paths, 'FBX import failed'
    mesh = u.load_asset(PATH)
    bounds = mesh.get_bounding_box()
    assert abs(bounds.min.x+845000)<2 and abs(bounds.max.x-955000)<2
    assert abs(mesh.get_num_triangles(0)-1579260)<1000, counts(mesh)
    bs = props(sme.get_lod_build_settings(mesh,0),distance_field_resolution_scale=0.,
               build_reversed_index_buffer=False)
    sme.set_lod_build_settings(mesh,0,bs)
    mesh.set_material(0,mat)
    reduce(mesh)
    assert assets.save_asset(PATH,False)
    return mesh


mat = u.load_asset(ROOT+'/Materials/M_VentoTerrain')
assert mat and os.path.isfile(SRC)
original = u.load_asset(VENTO+'/SM_VentoMountain')
assert original.get_num_triangles(0)==844440
check_only = os.environ.get('VENTO_CHECK_V3') == '1'
if check_only or os.environ.get('VENTO_BIND_V3') == '1':
    near,far = u.load_asset(GROUND),u.load_asset(PATH)
else:
    far = backdrop()
    # Duplicate the installed surface so LOD0, physical material and ground traces stay exact.
    near = assets.load_asset(GROUND) if assets.does_asset_exist(GROUND) else assets.duplicate_asset(VENTO+'/SM_VentoMountain',GROUND)
    assert near and near.get_num_triangles(0)==844440
    near.set_material(0,mat)
    reduce(near)
    assert assets.save_asset(GROUND,False)

# Keep the map unlocked during the long reductions.
assert near and far and len(counts(near))==len(counts(far))==2
if not check_only:
    for mesh in (near,far):
        settings = sme.get_lod_build_settings(mesh,0)
        u.log('V3_DISTANCE_SCALE %s %s'%(mesh.get_name(),settings.distance_field_resolution_scale))
        if settings.distance_field_resolution_scale!=0:
            sme.set_lod_build_settings(mesh,0,props(settings,distance_field_resolution_scale=0.))
            assert assets.save_loaded_asset(mesh,False)
assert levels.load_level(MAP)
ground,sky = component('Vento_Mountain'),component('Vento_Backdrop')
assert ground.static_mesh in (original,near)
if not check_only:
    for comp,mesh in ((ground,near),(sky,far)):
        comp.get_owner().modify()
        comp.modify()
        comp.set_static_mesh(mesh)
        comp.set_material(0,mat)
        assert comp.static_mesh==mesh and comp.get_material(0)==mat
        assert sme.get_lod_build_settings(mesh,0).distance_field_resolution_scale==0
    sky.set_collision_profile_name('NoCollision')
    sky.set_collision_enabled(u.CollisionEnabled.NO_COLLISION)
    sky.get_owner().set_actor_enable_collision(False)
    assert sky.get_collision_enabled()==u.CollisionEnabled.NO_COLLISION
    assert levels.save_current_level(), 'level locked or save failed'

for comp,mesh in ((ground,near),(sky,far)):
    assert mesh and comp.static_mesh==mesh and comp.get_material(0)==mat
    n = counts(mesh)
    assert len(n)==2 and abs(n[1]/n[0]-.25)<.005
    assert sme.get_lod_build_settings(mesh,0).distance_field_resolution_scale==0
assert sky.get_collision_enabled()==u.CollisionEnabled.NO_COLLISION
assert str(sky.get_collision_profile_name())=='NoCollision'
assert not sky.get_owner().get_actor_enable_collision()
assert near.get_num_triangles(0)==original.get_num_triangles(0)
assert near.get_editor_property('body_setup').get_editor_property('collision_trace_flag')==original.get_editor_property('body_setup').get_editor_property('collision_trace_flag')
u.log('VENTO_MOUNTAIN_V3_OK mountain=%s backdrop=%s'%(counts(near),counts(far)))
