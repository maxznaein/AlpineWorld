"""Lighting grade, snow + rock material rebuild, material usage flags (Suncrest: set_vento_light.py,
import_vento_snow_v3.py, assign_vento_prop_materials.py rock part, fix_vento_material_usage.py)."""
import os
import runpy

import unreal as u

import ue_helpers as h
from config import need_value
from geometry import hex_rgb, kelvin_to_rgb
from snow_patch import patched_snow_source, rock_mi_name

MAT = '/Game/AlpineWorld/Materials/Vento'
PILOT_MI_ROCK_TINT = (1.5, 1.45, 1.35)  # MI_Rock 'Tint' in assign_vento_prop_materials.py


def light(cfg):
    h.open_level(cfg)
    L = dict(cfg['defaults']['light'])
    L.update(cfg['light'])
    by = {a.get_actor_label(): a for a in h.actors.get_all_level_actors()}
    need = [k for k in ('Sun', 'HeightFog', 'SkyLight') if k not in by]
    h.need(not need, 'level lacks actors ' + ', '.join(need))
    sun = by['Sun']
    c = sun.get_component_by_class(u.DirectionalLightComponent)
    rgb = L.get('sun_color_rgb') or kelvin_to_rgb(L['sun_kelvin'])
    c.set_editor_property('intensity', float(L['sun_intensity']))
    c.set_editor_property('light_color', u.Color(*rgb, 255))
    c.set_editor_property('light_source_angle', L['sun_source_angle'])
    roll, pitch, yaw = L.get('sun_rotation_rpy') or (0, -L['sun_elevation_bible'], L['sun_azimuth_bible'] + L['yaw_offset_from_bible'])
    sun.set_actor_rotation(u.Rotator(roll, pitch, yaw), False)
    fog = by['HeightFog'].get_component_by_class(u.ExponentialHeightFogComponent)
    fog.set_editor_property('fog_density', L.get('fog_density', L['fog_density_bible'] * L['fog_density_scale']))
    if L.get('fog_color'):
        fog.set_editor_property('fog_inscattering_color', u.LinearColor(*[x / 255 for x in hex_rgb(L['fog_color'])], 1))
    sky = by['SkyLight'].get_component_by_class(u.SkyLightComponent)
    sky.set_editor_property('intensity', L['sky_intensity'])
    sky.set_editor_property('light_color', u.Color(*L['sky_color'], 255))
    label = cfg['prefix'] + '_Grade'
    for old in [a for a in h.actors.get_all_level_actors() if a.get_actor_label() == label]:
        h.actors.destroy_actor(old)
    pp = h.actors.spawn_actor_from_class(u.PostProcessVolume, u.Vector(0, 0, 0))
    pp.set_actor_label(label)
    pp.set_editor_property('unbound', True)
    s, g = pp.get_editor_property('settings'), L['grade']

    def setp(k, v):
        s.set_editor_property(k, v)
        s.set_editor_property('override_' + k, True)
    sat, con, sg = g['saturation'], g['contrast'], g['shadow_gain']
    setp('auto_exposure_bias', 0.0)
    setp('bloom_intensity', L['bloom'])
    setp('color_saturation', u.Vector4(sat, sat, sat, 1.0))
    setp('color_contrast', u.Vector4(con, con, con, 1.0))
    setp('color_gain_shadows', u.Vector4(*sg, 1.0))
    setp('vignette_intensity', L['vignette'])
    setp('film_slope', 0.9)
    setp('film_toe', 0.55)
    pp.set_editor_property('settings', s)
    h.need(h.levels.save_current_level(), 'save level')
    u.log('ROLLOUT_LIGHT_SET %s rgb=%s rot=%s' % (cfg['key'], rgb, (roll, pitch, yaw)))


def rock_instance(cfg):
    """MI_Rock_<Prefix>: copy of Suncrest's MI_Rock with Tint scaled by this resort's light rock colour."""
    A = cfg['art']
    if rock_mi_name(cfg) == 'MI_Rock':
        return u.load_asset(MAT + '/MI_Rock')
    path = '%s/%s' % (MAT, rock_mi_name(cfg))
    if not h.eal.does_asset_exist(path):
        h.need(h.eal.duplicate_asset(MAT + '/MI_Rock', path) is not None, 'duplicate MI_Rock')
    mi = u.load_asset(path)
    pilot = hex_rgb(cfg['defaults']['snow']['pilot_rock_light'])
    mine = hex_rgb(A['rock_light'])
    tint = [t * m / p for t, m, p in zip(PILOT_MI_ROCK_TINT, mine, pilot)]
    u.MaterialEditingLibrary.set_material_instance_vector_parameter_value(mi, 'Tint', u.LinearColor(*tint, 1))
    h.eal.save_loaded_asset(mi)
    return mi


def snow(cfg, suncrest_dir):
    """Rebuild piste/powder/terrain materials for this level, then point the mountain + backdrop + strip at them."""
    src = patched_snow_source(cfg, suncrest_dir)
    exec(compile(src, 'import_vento_snow_v3[%s]' % cfg['key'], 'exec'), {'__name__': 'rollout_snow'})
    h.open_level(cfg)
    terrain = u.load_asset('/Game/AlpineWorld/Materials/M_%sTerrain' % cfg['prefix'])
    h.need(terrain, 'terrain material missing after rebuild')
    for key in ('mountain_label', 'backdrop_label'):
        comp = h.find(need_value(cfg, key)).static_mesh_component
        comp.set_material(0, terrain)
        h.need(comp.get_material(0) == terrain, 'terrain assignment ' + key)
    h.need(h.levels.save_current_level(), 'save level')
    u.log('ROLLOUT_SNOW_OK ' + cfg['key'])


def usage(suncrest_dir):
    """Materials are shared across resorts: run Suncrest's own idempotent script unchanged."""
    runpy.run_path(os.path.join(suncrest_dir, 'fix_vento_material_usage.py'), run_name='rollout_usage')
