"""Import the Fable crowd (SourceArt/Vento/Crowd), colour them from people.json and place carving skiers on the Suncrest piste.
Run: Docs/agent-notes/run_ue.cmd <abs path> name   Marker VENTO_PEOPLE_PLACED."""
import json, math, os, random
import unreal as u

MAP = '/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest'
DIR = '/Game/AlpineWorld/Characters/Crowd'
MATD = DIR + '/Materials'
SRC = os.path.join(u.Paths.convert_relative_path_to_full(u.Paths.project_dir()), 'SourceArt', 'Vento', 'Crowd')
eal, actors, levels = u.EditorAssetLibrary, u.get_editor_subsystem(u.EditorActorSubsystem), u.get_editor_subsystem(u.LevelEditorSubsystem)
mel = u.MaterialEditingLibrary
tools = u.AssetToolsHelpers.get_asset_tools()
u.SystemLibrary.execute_console_command(None, 'Interchange.FeatureFlags.Import.FBX false')
PEOPLE = json.load(open(os.path.join(SRC, 'people.json')))
USE = ['A_ManCarver', 'B_WomanSkier', 'C_ManTourer', 'D_WomanBoarder', 'E_TeenSkier']
CLIPS = {'A_ManCarver': 'CarveLeft', 'B_WomanSkier': 'CarveRight', 'C_ManTourer': 'Tuck', 'D_WomanBoarder': 'SnowboardRide', 'E_TeenSkier': 'Snowplough'}
SLOTCOL = {'Jacket': 'Jacket', 'Pants': 'Pants', 'Glove': None, 'Skin': 'SkinTint', 'Trim': 'Accent', 'Headwear': 'Headwear',
           'Lens': 'Lens', 'Boot': 'Boot', 'Gear': 'Gear', 'Hair': 'Hair'}

def need(ok, msg):
    if not ok: raise RuntimeError(msg)

def srgb(h):
    h = h.lstrip('#'); c = [int(h[i:i+2], 16)/255.0 for i in (0, 2, 4)]
    return u.LinearColor(*[(x/12.92 if x <= .04045 else ((x+.055)/1.055)**2.4) for x in c], 1.0)

def master():
    path = MATD + '/M_PplFlat'
    if eal.does_asset_exist(path): return u.load_asset(path)
    m = tools.create_asset('M_PplFlat', MATD, u.Material, u.MaterialFactoryNew())
    c = mel.create_material_expression(m, u.MaterialExpressionVectorParameter, -500, 0)
    c.set_editor_property('parameter_name', 'Color'); c.set_editor_property('default_value', u.LinearColor(.5, .5, .5, 1))
    mel.connect_material_property(c, '', u.MaterialProperty.MP_BASE_COLOR)
    r = mel.create_material_expression(m, u.MaterialExpressionScalarParameter, -500, 250)
    r.set_editor_property('parameter_name', 'Rough'); r.set_editor_property('default_value', .7)
    mel.connect_material_property(r, '', u.MaterialProperty.MP_ROUGHNESS)
    eal.save_loaded_asset(m); return m

def person_material(name, slot, colour, rough, mm):
    path = '%s/MI_%s_%s' % (MATD, name, slot)
    mi = u.load_asset(path) if eal.does_asset_exist(path) else tools.create_asset('MI_%s_%s' % (name, slot), MATD, u.MaterialInstanceConstant, u.MaterialInstanceConstantFactoryNew())
    mel.set_material_instance_parent(mi, mm)
    mel.set_material_instance_vector_parameter_value(mi, 'Color', colour)
    mel.set_material_instance_scalar_parameter_value(mi, 'Rough', rough)
    eal.save_loaded_asset(mi); return mi

def import_all():
    skel = None; meshes = {}
    for name in USE:
        t = u.AssetImportTask(); t.filename = os.path.join(SRC, PEOPLE[name]['fbx']); t.destination_path = DIR
        t.replace_existing = True; t.automated = True; t.save = True
        o = u.FbxImportUI(); o.import_mesh = True; o.import_materials = False; o.import_textures = False; o.import_animations = False
        o.import_as_skeletal = True; o.mesh_type_to_import = u.FBXImportType.FBXIT_SKELETAL_MESH
        if skel: o.skeleton = skel
        t.options = o
        tools.import_asset_tasks([t])
        mesh = u.load_asset('%s/%s' % (DIR, os.path.splitext(PEOPLE[name]['fbx'])[0])); need(mesh, 'import ' + name)
        skel = skel or mesh.skeleton
        meshes[name] = mesh
    anims = {}
    for clip in sorted(set(CLIPS.values())):
        t = u.AssetImportTask(); t.filename = os.path.join(SRC, 'Anims', 'A_Ppl_%s.fbx' % clip); t.destination_path = DIR + '/Anims'
        t.replace_existing = True; t.automated = True; t.save = True
        o = u.FbxImportUI(); o.import_mesh = False; o.import_materials = False; o.import_textures = False; o.import_animations = True
        o.mesh_type_to_import = u.FBXImportType.FBXIT_ANIMATION; o.skeleton = skel
        o.anim_sequence_import_data.import_uniform_scale = 1.0
        t.options = o
        tools.import_asset_tasks([t])
        a = u.load_asset('%s/Anims/A_Ppl_%s' % (DIR, clip)); need(a, 'anim ' + clip)
        anims[clip] = a
        u.log('PEOPLECHK anim %s len=%.2fs' % (clip, a.get_editor_property('sequence_length')))
    mm = master()
    for name in USE:
        p = PEOPLE[name]; mesh = meshes[name]
        mats = list(mesh.materials)
        for i, sm in enumerate(mats):
            slot = str(sm.material_slot_name).replace('M_Ppl_', '')
            key = SLOTCOL.get(slot, 'Accent')
            col = srgb(p['colours_srgb'][key]) if key else u.LinearColor(.02, .02, .02, 1)
            if slot == 'Skin': col = u.LinearColor(.55, .33, .24, 1)
            if slot == 'Lens': col = u.LinearColor(.45, .30, .08, 1) if p['colours_srgb'][key] else col
            mi = person_material(name, slot, col, .35 if slot in ('Lens', 'Boot') else .75, mm)
            sm.set_editor_property('material_interface', mi); mats[i] = sm
        mesh.set_editor_property('materials', mats)
        eal.save_loaded_asset(mesh)
    return meshes, anims

class Ground:
    CELL = 1000.0
    def __init__(self, mountain):
        mesh = mountain.static_mesh_component.static_mesh
        verts, tris = u.ProceduralMeshLibrary.get_section_from_static_mesh(mesh, 0, 0)[:2]
        o = mountain.get_actor_location()
        self.v = [(p.x+o.x, p.y+o.y, p.z+o.z) for p in verts]
        self.t = [(tris[i], tris[i+1], tris[i+2]) for i in range(0, len(tris), 3)]
        self.cells = {}
        for k, tri in enumerate(self.t):
            xs = [self.v[i][0] for i in tri]; ys = [self.v[i][1] for i in tri]
            for gx in range(int(min(xs)//self.CELL), int(max(xs)//self.CELL)+1):
                for gy in range(int(min(ys)//self.CELL), int(max(ys)//self.CELL)+1):
                    self.cells.setdefault((gx, gy), []).append(k)
    def __call__(self, x, y):
        for k in self.cells.get((int(x//self.CELL), int(y//self.CELL)), ()):
            (x0, y0, z0), (x1, y1, z1), (x2, y2, z2) = (self.v[i] for i in self.t[k])
            d = (y1-y2)*(x0-x2)+(x2-x1)*(y0-y2)
            if d == 0: continue
            a = ((y1-y2)*(x-x2)+(x2-x1)*(y-y2))/d; b = ((y2-y0)*(x-x2)+(x0-x2)*(y-y2))/d; c = 1-a-b
            if min(a, b, c) >= -1e-6: return a*z0+b*z1+c*z2
        return None

def main():
    need(levels.load_level(MAP), 'load level')
    meshes, anims = import_all()
    mountain = next(a for a in actors.get_all_level_actors() if a.get_actor_label() == 'Vento_Mountain')
    ground = Ground(mountain)
    for old in [a for a in actors.get_all_level_actors() if a.get_actor_label().startswith('Vento_Person_')]:
        actors.destroy_actor(old)
    # hero skier 9 m ahead of the shot camera (94000,-768) and a loose group of others down the piste
    spots = [('A_ManCarver', 94900, -945, 0), ('B_WomanSkier', 97800, -150, 10), ('C_ManTourer', 101500, 420, -5),
             ('D_WomanBoarder', 99800, -1500, 8), ('E_TeenSkier', 104500, -300, 0), ('A_ManCarver', 108000, 650, 12),
             ('B_WomanSkier', 90800, 900, -8), ('E_TeenSkier', 86000, -1200, 5)]
    for i, (name, x, y, yaw) in enumerate(spots):
        z = ground(x, y); need(z is not None, 'no ground %d,%d' % (x, y))
        a = actors.spawn_actor_from_class(u.SkeletalMeshActor, u.Vector(x, y, z - 3), u.Rotator(0, yaw, 0))
        a.set_actor_label('Vento_Person_%d_%s' % (i, name))
        s = PEOPLE[name]['component_scale']; a.set_actor_scale3d(u.Vector(s, s, s))
        c = a.skeletal_mesh_component
        c.set_skeletal_mesh_asset(meshes[name])
        c.set_animation_mode(u.AnimationMode.ANIMATION_SINGLE_NODE)
        c.set_animation(anims[CLIPS[name]])
        c.play(True)                                     # looping single-node animation
        if hasattr(c, 'set_play_rate'): c.set_play_rate(0.85 + 0.07*i)   # de-sync the loops
    need(levels.save_current_level(), 'save')
    u.log('VENTO_PEOPLE_PLACED n=%d' % len(spots))

main()
