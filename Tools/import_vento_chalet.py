"""UE 5.9 commandlet. Reuse the Vento master and update only our three labels."""
from pathlib import Path
import unreal as u

root='/Game/AlpineWorld'
dest=root+'/Props/Chalet'
src=Path(u.Paths.convert_relative_path_to_full(u.Paths.project_dir()))/'SourceArt/Vento/Chalet'
lib=u.EditorAssetLibrary
mel=u.MaterialEditingLibrary
tools=u.AssetToolsHelpers.get_asset_tools()
master=u.load_asset(root+'/Materials/Vento/M_VentoPBR')
assert master
for kind in ('FBX','Texture'):
    u.SystemLibrary.execute_console_command(None,'Interchange.FeatureFlags.Import.'+kind+' false')

def props(obj,**kw):
    for k,v in kw.items():
        obj.set_editor_property(k,v)
    return obj

def asset(name,cls,factory):
    path=dest+'/'+name
    obj=u.load_asset(path) if lib.does_asset_exist(path) else tools.create_asset(name,dest,cls,factory())
    assert isinstance(obj,cls),name
    return obj

def save(obj):
    assert lib.save_loaded_asset(obj,False),obj

def ingest(path,name,options=None):
    task=props(u.AssetImportTask(),filename=str(path),destination_path=dest,destination_name=name,
               replace_existing=True,automated=True,save=False)
    if options:
        props(task,options=options)
    tools.import_asset_tasks([task])
    return task.get_objects()[0]

def texture(scan,suffix):
    name=scan+'_'+suffix+'_4k'
    path=root+'/Textures/Scanned/'+scan+'/'+name
    if lib.does_asset_exist(path):
        return u.load_asset(path)
    # The shared oak set uses Glulam overrides for colour and normals.
    if not lib.does_asset_exist(dest+'/'+name):
        tex=ingest(src.parent/'Scanned/Textures'/scan/(name+'.jpg'),name)
        mode={'diff':'TC_DEFAULT','nor_dx':'TC_NORMALMAP'}.get(suffix,'TC_MASKS')
        props(tex,compression_settings=getattr(u.TextureCompressionSettings,mode),srgb=suffix=='diff')
        save(tex)
    return u.load_asset(dest+'/'+name)

def instance(key,scan,rgb):
    mi=asset('MI_Chalet_'+key,u.MaterialInstanceConstant,u.MaterialInstanceConstantFactoryNew)
    mel.set_material_instance_parent(mi,master)
    mel.clear_all_material_instance_parameters(mi)
    for role,suffix in dict(BaseColor='diff',Normal='nor_dx',Roughness='rough',AO='ao').items():
        assert mel.set_material_instance_texture_parameter_value(mi,role,texture(scan,suffix)),role
    assert mel.set_material_instance_vector_parameter_value(mi,'Tint',u.LinearColor(*rgb,1))
    assert mel.set_material_instance_scalar_parameter_value(mi,'Tiling',1.)
    save(mi)
    return mi

def finish(key,rgb,glow=0):
    mat=asset('M_Chalet_'+key,u.Material,u.MaterialFactoryNew)
    mel.delete_all_material_expressions(mat)
    for idx,(pin,value) in enumerate([('BASE_COLOR',rgb),('ROUGHNESS',.78),('METALLIC',.76 if key=='Iron' else 0.),
                                       ('EMISSIVE_COLOR',tuple(x*glow for x in rgb))]):
        vector=isinstance(value,tuple)
        cls=u.MaterialExpressionConstant3Vector if vector else u.MaterialExpressionConstant
        node=mel.create_material_expression(mat,cls,-350,idx*165)
        if vector:
            props(node,constant=u.LinearColor(*value,1))
        else:
            props(node,r=value)
        assert mel.connect_material_property(node,'',getattr(u.MaterialProperty,'MP_'+pin))
    save(mat)
    return mat

oak='oak_veneer_01'
rock='rustic_stone_wall_02'
mats=dict(Timber=instance('Timber',oak,(.32,.22,.16)),Trim=instance('Trim',oak,(.64,.43,.28)),
          Stone=instance('Stone',rock,(1,1,1)),Slate=instance('Slate',rock,(.11,.13,.16)),
          Snow=instance('Snow','snow_02',(1,1,1)),Light=finish('Light',(1,.44,.105),3),
          Cloth=finish('Cloth',(.96,.71,.43),.55),Iron=finish('Iron',(.026,.022,.02)),
          Plaster=finish('Plaster',(.56,.48,.36)),Fir=finish('Fir',(.043,.135,.049)),
          Bloom=finish('Bloom',(.68,.018,.013)))
ui=props(u.FbxImportUI(),import_mesh=True,import_materials=False,import_textures=False,import_as_skeletal=False)
props(ui.static_mesh_import_data,convert_scene=True,convert_scene_unit=True,combine_meshes=True,
      auto_generate_collision=True,generate_lightmap_u_vs=True,
      normal_import_method=u.FBXNormalImportMethod.FBXNIM_IMPORT_NORMALS)
mesh=ingest(src/'SM_VentoChalet_LOD0.fbx','SM_VentoChalet',ui)
assert isinstance(mesh,u.StaticMesh)
sme=u.get_editor_subsystem(u.StaticMeshEditorSubsystem) or u.get_default_object(u.StaticMeshEditorSubsystem)
for i in (1,2):
    assert sme.import_lod(mesh,i,str(src/f'SM_VentoChalet_LOD{i}.fbx'))==i
keys=set()
for i,slot in enumerate(mesh.get_editor_property('static_materials')):
    key=str(slot.get_editor_property('material_slot_name')).split('.')[0]
    mesh.set_material(i,mats[key])
    assert mesh.get_material(i)==mats[key]
    keys.add(key)
assert keys==set(mats),keys
counts=[mesh.get_num_triangles(i) for i in range(mesh.get_num_lods())]
bounds=mesh.get_bounding_box()
u.log(f'VENTO_CHALET mesh {counts} bounds {bounds.min} {bounds.max}')
assert counts==[38992,5660,1480] and 1100<bounds.max.x-bounds.min.x<1300
save(mesh)

levels=u.get_editor_subsystem(u.LevelEditorSubsystem)
actors=u.get_editor_subsystem(u.EditorActorSubsystem)
assert levels.load_level(root+'/Mountains/Vento/Suncrest/L_Suncrest')
before=actors.get_all_level_actors()
mountain=next(a for a in before if a.get_actor_label()=='Vento_Mountain')
world=u.get_editor_subsystem(u.UnrealEditorSubsystem).get_editor_world()
ignore=[a for a in before if a!=mountain]
V=u.Vector
pad_vertices=[]
def ground(x,y):
    hit=u.SystemLibrary.line_trace_single(world,V(x,y,0),V(x,y,-50000),u.TraceTypeQuery.ECC_VISIBILITY,
                                          True,ignore,u.DrawDebugTrace.NONE,True)
    if hit and hit.to_tuple()[0]:
        return next(v.z for v in hit.to_tuple() if isinstance(v,V))
    # Headless traces can miss. Check the actual mountain pad near the sites.
    if not pad_vertices:
        vertices=u.ProceduralMeshLibrary.get_section_from_static_mesh(mountain.static_mesh_component.static_mesh,0,0)[0]
        offset=mountain.get_actor_location()
        for point in vertices:
            px,py=point.x+offset.x,point.y+offset.y
            if 112800<px<116000 and -5600<py<1550:
                pad_vertices.append((px,py,point.z+offset.z))
        assert pad_vertices
        u.log(f"VENTO_CHALET pad vertices {len(pad_vertices)}")
    px,py,pz=min(pad_vertices,key=lambda v:(v[0]-x)**2+(v[1]-y)**2)
    assert (px-x)**2+(py-y)**2<1000**2
    return pz

# Suncrest strip ends at X=102000. Face west toward station, clear of gondola and shed.
added=0
for i,(x,y,yaw) in enumerate([(114500,-3900,82),(114900,-1830,90),(114400,320,102)],1):
    label=f'Vento_Chalet_{i}'
    heights=[ground(x+dx,y+dy) for dx in (-530,0,530) for dy in (-530,0,530)]
    u.log(f'VENTO_CHALET {label} {x} {y} ground {min(heights)}..{max(heights)}')
    assert max(heights)-min(heights)<40
    pos=V(x,y,heights[4])
    rot=u.Rotator(0,0,yaw)
    matches=[a for a in before if a.get_actor_label()==label]
    assert len(matches)<=1
    if matches:
        actor=matches[0]
        assert isinstance(actor,u.StaticMeshActor)
        actor.static_mesh_component.set_static_mesh(mesh)
        actor.set_actor_location_and_rotation(pos,rot,False,True)
    else:
        actor=actors.spawn_actor_from_class(u.StaticMeshActor,pos,rot)
        assert actor,label
        actor.static_mesh_component.set_static_mesh(mesh)
        actor.set_actor_label(label)
        actor.set_folder_path('Resort/Buildings')
        added+=1
    assert actor.static_mesh_component.static_mesh==mesh
after=actors.get_all_level_actors()
assert len(after)==len(before)+added and all(a in after for a in before)
assert levels.save_current_level()
# Reopen from disk to catch unsaved actor labels, transforms or mesh references.
assert levels.load_level(root+"/Mountains/Vento/Suncrest/L_Suncrest")
reloaded=actors.get_all_level_actors()
assert len(reloaded)==len(after)
for i in range(1,4):
    found=[a for a in reloaded if a.get_actor_label()==f"Vento_Chalet_{i}"]
    assert len(found)==1 and found[0].static_mesh_component.static_mesh==mesh
    u.log(f"VENTO_CHALET saved {i} {found[0].get_actor_location()}")
u.log(f'VENTO_CHALET_OK tris={counts} added={added} actors={len(after)}')




