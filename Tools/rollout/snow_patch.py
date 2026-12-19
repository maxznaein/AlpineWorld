"""Builds a per-resort copy of Suncrest's import_vento_snow_v3.py in memory (the original is never edited). No `unreal`
import so tests can run it outside the editor."""
import os

from config import need_value
from geometry import hex_rgb

PILOT_TINT = (.80, .68, .54)            # Suncrest rock albedo multiplier in import_vento_snow_v3.py

PATCHES = (  # (Suncrest literal, replacement template); each literal must occur exactly once
    ("level = root+'/Mountains/Vento/Suncrest/L_Suncrest'", "level = %(level)r"),
    ("a.get_actor_label()=='Suncrest_Strip'", "a.get_actor_label()==%(strip)r"),
    ("material(mats,'M_Vento'+key+'V2')", "material(mats,'M_%(prefix)s'+key+'V2')"),
    ("'M_VentoTerrain'", "'M_%(prefix)sTerrain'"),
    ("vec(.80,.68,.54)", "vec(%(tint)s)"),
    ("r=23.4/5.12,g=1020/5.12", "r=%(w)r/5.12,g=%(l)r/5.12"),
    ("swap = key=='Piste' and axis=='z'", "swap = key=='Piste' and axis=='z' and %(along_x)s"),
    ("'SourceArt/Vento/SnowV3'", "%(src)r"),
    ("dest = root+'/Textures/Vento/SnowV3'", "dest = root+'/Textures/%(prefix)s/SnowV3'"),
)


def patched_snow_source(cfg, suncrest_dir):
    """Return Suncrest's import_vento_snow_v3.py with its hardcoded values swapped for this resort's. Original untouched."""
    A, S = cfg['art'], cfg['defaults']['snow']
    if A['rock_light'] == S['pilot_rock_light']:
        tint = ','.join(str(x) for x in PILOT_TINT)
    else:
        tint = ','.join('%.3f' % (c / 255) for c in hex_rgb(A['rock_light']))
    vals = dict(level=need_value(cfg, 'level'), strip=need_value(cfg, 'strip_label'), prefix=cfg['prefix'], tint=tint,
                w=need_value(cfg, 'layout', 'strip_width_m'), l=need_value(cfg, 'layout', 'strip_length_m'), along_x=bool(need_value(cfg, 'layout', 'piste_along_x')),
                src=S['src_dir'])
    with open(os.path.join(suncrest_dir, 'import_vento_snow_v3.py'), encoding='utf8') as f:
        src = f.read()
    for old, new in PATCHES:
        if src.count(old) != 1:
            raise RuntimeError('Suncrest snow script changed: %r occurs %d times' % (old, src.count(old)))
        src = src.replace(old, new % vals)
    return src




def rock_mi_name(cfg):
    """MI_Rock for the pilot rock colour, MI_Rock_<Prefix> for every other resort."""
    if cfg['art']['rock_light'] == cfg['defaults']['snow']['pilot_rock_light']:
        return 'MI_Rock'
    return 'MI_Rock_' + cfg['prefix']
