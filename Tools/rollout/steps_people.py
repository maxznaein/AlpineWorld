"""Fable crowd skiers on the piste (Suncrest: place_vento_people.py). Kit + people.json are shared across resorts."""
import json
import os

import unreal as u

import ue_helpers as h
from config import need_value

USE = ['A_ManCarver', 'B_WomanSkier', 'C_ManTourer', 'D_WomanBoarder', 'E_TeenSkier']
CLIPS = {'A_ManCarver': 'CarveLeft', 'B_WomanSkier': 'CarveRight', 'C_ManTourer': 'Tuck', 'D_WomanBoarder': 'SnowboardRide', 'E_TeenSkier': 'Snowplough'}
SLOTCOL = {'Jacket': 'Jacket', 'Pants': 'Pants', 'Glove': None, 'Skin': 'SkinTint', 'Trim': 'Accent', 'Headwear': 'Headwear',
           'Lens': 'Lens', 'Boot': 'Boot', 'Gear': 'Gear', 'Hair': 'Hair'}
tools = u.AssetToolsHelpers.get_asset_tools()
mel = u.MaterialEditingLibrary


def srgb(hx):
    hx = hx.lstrip('#')
    c = [int(hx[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return u.LinearColor(*[(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4) for x in c], 1.0)


def master(matd):
    path = matd + '/M_PplFlat'
    if h.eal.does_asset_exist(path):
        return u.load_asset(path)
    m = tools.create_asset('M_PplFlat', matd, u.Material, u.MaterialFactoryNew())
    for cls, name, default, y, prop in ((u.MaterialExpressionVectorParameter, 'Color', u.LinearColor(.5, .5, .5, 1), 0, u.MaterialProperty.MP_BASE_COLOR),
                                        (u.MaterialExpressionScalarParameter, 'Rough', .7, 250, u.MaterialProperty.MP_ROUGHNESS)):
        c = mel.create_material_expression(m, cls, -500, y)
        c.set_editor_property('parameter_name', name)
        c.set_editor_property('default_value', default)
        mel.connect_material_property(c, '', prop)
    h.eal.save_loaded_asset(m)
    return m


def person_material(matd, name, slot, colour, rough, mm):
    path = '%s/MI_%s_%s' % (matd, name, slot)
    mi = u.load_asset(path) if h.eal.does_asset_exist(path) else tools.create_asset(
        'MI_%s_%s' % (name, slot), matd, u.MaterialInstanceConstant, u.MaterialInstanceConstantFactoryNew())
    mel.set_material_instance_parent(mi, mm)
    mel.set_material_instance_vector_parameter_value(mi, 'Color', colour)
    mel.set_material_instance_scalar_parameter_value(mi, 'Rough', rough)
    h.eal.save_loaded_asset(mi)
    return mi


def import_all(dest, src, people):
    h.legacy_fbx()
    skel, meshes = None, {}
    for name in USE:
        t = u.AssetImportTask()
        t.filename, t.destination_path = os.path.join(src, people[name]['fbx']), dest
        t.replace_existing = t.automated = t.save = True
        o = u.FbxImportUI()
        o.import_mesh, o.import_materials, o.import_textures, o.import_animations = True, False, False, False
        o.import_as_skeletal = True
        o.mesh_type_to_import = u.FBXImportType.FBXIT_SKELETAL_MESH
        if skel:
            o.skeleton = skel
        t.options = o
        tools.import_asset_tasks([t])
        mesh = u.load_asset('%s/%s' % (dest, os.path.splitext(people[name]['fbx'])[0]))
        h.need(mesh, 'import ' + name)
        skel = skel or mesh.skeleton
        meshes[name] = mesh
    anims = {}
    for clip in sorted(set(CLIPS.values())):
        t = u.AssetImportTask()
        t.filename, t.destination_path = os.path.join(src, 'Anims', 'A_Ppl_%s.fbx' % clip), dest + '/Anims'
        t.replace_existing = t.automated = t.save = True
        o = u.FbxImportUI()
        o.import_mesh, o.import_materials, o.import_textures, o.import_animations = False, False, False, True
        o.mesh_type_to_import = u.FBXImportType.FBXIT_ANIMATION
        o.skeleton = skel
        o.anim_sequence_import_data.import_uniform_scale = 1.0
        t.options = o
        tools.import_asset_tasks([t])
        anims[clip] = u.load_asset('%s/Anims/A_Ppl_%s' % (dest, clip))
        h.need(anims[clip], 'anim ' + clip)
    mm = master(dest + '/Materials')
    for name in USE:
        p, mesh = people[name], meshes[name]
        mats = list(mesh.materials)
        for i, sm in enumerate(mats):
            slot = str(sm.material_slot_name).replace('M_Ppl_', '')
            key = SLOTCOL.get(slot, 'Accent')
            col = srgb(p['colours_srgb'][key]) if key else u.LinearColor(.02, .02, .02, 1)
            if slot == 'Skin':
                col = u.LinearColor(.55, .33, .24, 1)
            if slot == 'Lens':
                col = u.LinearColor(.45, .30, .08, 1) if p['colours_srgb'][key] else col
            sm.set_editor_property('material_interface', person_material(dest + '/Materials', name, slot, col, .35 if slot in ('Lens', 'Boot') else .75, mm))
            mats[i] = sm
        mesh.set_editor_property('materials', mats)
        h.eal.save_loaded_asset(mesh)
    return meshes, anims


def people(cfg):
    spots = need_value(cfg, 'layout', 'people', 'spots')
    kit = cfg['defaults']['kits']['crowd']
    src = os.path.join(h.project_dir(), kit['src'])
    with open(os.path.join(src, 'people.json'), encoding='utf8') as f:
        data = json.load(f)
    h.open_level(cfg)
    meshes, anims = import_all(kit['dest'], src, data)
    ground = h.ground_of(h.find(need_value(cfg, 'mountain_label')))
    tag = cfg['prefix'] + '_Person_'
    for old in [a for a in h.actors.get_all_level_actors() if a.get_actor_label().startswith(tag)]:
        h.actors.destroy_actor(old)
    for i, (name, x, y, yaw) in enumerate(spots):
        z = ground(x, y)
        h.need(z is not None, 'no ground %d,%d' % (x, y))
        a = h.actors.spawn_actor_from_class(u.SkeletalMeshActor, u.Vector(x, y, z - 3), u.Rotator(roll=0, pitch=0, yaw=yaw))
        a.set_actor_label('%s%d_%s' % (tag, i, name))
        s = data[name]['component_scale']
        a.set_actor_scale3d(u.Vector(s, s, s))
        c = a.skeletal_mesh_component
        c.set_skeletal_mesh_asset(meshes[name])
        c.set_animation_mode(u.AnimationMode.ANIMATION_SINGLE_NODE)
        c.set_animation(anims[CLIPS[name]])
        c.play(True)
        if hasattr(c, 'set_play_rate'):
            c.set_play_rate(0.85 + 0.07 * i)
    h.need(h.levels.save_current_level(), 'save level')
    u.log('ROLLOUT_PEOPLE_PLACED %s n=%d' % (cfg['key'], len(spots)))
