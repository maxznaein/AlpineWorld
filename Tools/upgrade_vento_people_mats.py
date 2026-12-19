"""UE 5.9 editor Python. Run after place_vento_people.py. Only edits crowd materials and textures."""
import json
import math
from pathlib import Path
from typing import NamedTuple

import unreal as u


ROOT = '/Game/AlpineWorld/Characters/Crowd'
MATERIALS = ROOT + '/Materials'
TEXTURES = ROOT + '/Textures'
SOURCE = Path(u.Paths.convert_relative_path_to_full(u.Paths.project_dir())) / 'SourceArt/Vento/Crowd'
MASTER = 'M_PplV3'
NYLON = 'T_Ppl_Nylon_N.png'
KNIT = 'T_Ppl_Knit_N.png'
DEFAULT_FACE = 'T_Ppl_Face_M.png'
FACES = {DEFAULT_FACE, 'T_Ppl_Face_F.png', 'T_Ppl_Face_B.png', 'T_Ppl_Face_G.png'}
SHARED_TEXTURES = sorted(FACES | {NYLON, KNIT})
BAKE_UV = 1
SURFACE_UV = 0
NYLON_TILING = 0.50 / 0.25   # metres per authored UV unit / metres per repeat
KNIT_TILING = 5.0
RIM_POWER = 3.5
FOLD_SHADE = 0.22
WEAVE_TONE = 0.10
LENS_METALLIC = 0.95
LENS_TINT_MIX = 0.80
ROUGHNESS = {
    'Jacket': 0.74, 'Pants': 0.82, 'Glove': 0.72, 'Skin': 0.62,       # r97: the old values (.54/.67/.58/.49) shone like plastic in sun
    'Trim': 0.55, 'Headwear': 0.32, 'Beanie': 0.92, 'Lens': 0.075,
    'Boot': 0.48, 'Gear': 0.30, 'Hair': 0.72, 'Pack': 0.78, 'Emblem': 0.60,
}
# Detail normal XY gain, grazing-angle lift in linear albedo.
FABRICS = {
    'Jacket': (0.70, 0.085), 'Pants': (0.55, 0.060), 'Glove': (0.38, 0.035),
    'Pack': (0.65, 0.075), 'Beanie': (0.55, 0.12),
}
MEL = u.MaterialEditingLibrary
EAL = u.EditorAssetLibrary
TOOLS = u.AssetToolsHelpers.get_asset_tools()


class SlotJob(NamedTuple):
    mi: u.MaterialInstanceConstant
    slot: str
    person: dict
    color: u.LinearColor
    normal: u.Texture2D


def check(ok, message):
    if not ok:
        raise RuntimeError('VENTO_PPL ' + message)


def load(path, cls):
    asset = u.load_asset(path)
    check(isinstance(asset, cls), 'Missing or incompatible asset ' + path)
    return asset


def save(asset):
    check(EAL.save_loaded_asset(asset, False), 'Save failed ' + asset.get_path_name())


def linear_color(hex_color):
    def channel(i):
        s = int(hex_color[i:i + 2], 16) / 255.0
        return s / 12.92 if s <= 0.04045 else ((s + 0.055) / 1.055) ** 2.4

    return u.LinearColor(channel(1), channel(3), channel(5), 1.0)


def preflight(people):
    # Snapshot overrides before touching V3, including when rerunning the upgrade.
    jobs = []
    for name, person in sorted(people.items()):
        check(person['normal_map_uv'] == BAKE_UV, 'Unexpected bake UV on ' + name)
        check(person['face_texture'] in FACES, 'Unknown face on ' + name)
        normal = load(f"{TEXTURES}/{Path(person['normal_map']).stem}", u.Texture2D)
        for material in person['materials']:
            slot = material.removeprefix('M_Ppl_')
            check(slot in ROUGHNESS, 'Unknown slot ' + material)
            path = f'{MATERIALS}/MI_{name}_{slot}'
            mi = load(path, u.MaterialInstanceConstant)
            parent = mi.get_editor_property('parent')
            check(parent and parent.get_name() in ('M_PplV2', MASTER), 'Unexpected parent on ' + path)
            color = MEL.get_material_instance_vector_parameter_value(mi, 'Color')
            jobs.append(SlotJob(mi, slot, person, color, normal))
    check(jobs, 'Empty crowd manifest')
    for filename in SHARED_TEXTURES:
        check((SOURCE / 'Textures' / filename).is_file(), 'Missing ' + filename)
    return jobs


def import_texture(filename):
    path = SOURCE / 'Textures' / filename
    task = u.AssetImportTask()
    task.filename = str(path)
    task.destination_path = TEXTURES
    task.destination_name = path.stem
    task.automated = True
    task.replace_existing = True
    task.save = False
    TOOLS.import_asset_tasks([task])
    tex = next((obj for obj in task.get_objects()
                if isinstance(obj, u.Texture2D) and obj.get_name() == path.stem), None)
    check(tex, 'Import failed ' + filename)
    normal = filename in (NYLON, KNIT)
    compression = u.TextureCompressionSettings
    tex.set_editor_property('compression_settings', compression.TC_NORMALMAP if normal else compression.TC_DEFAULT)
    tex.set_editor_property('srgb', not normal)
    tex.set_editor_property('flip_green_channel', normal)
    save(tex)
    return tex


def build_master(bake, shared):
    path = MATERIALS + '/' + MASTER
    if EAL.does_asset_exist(path):
        mat = load(path, u.Material)
        MEL.delete_all_material_expressions(mat)
    else:
        mat = TOOLS.create_asset(MASTER, MATERIALS, u.Material, u.MaterialFactoryNew())
        check(mat, 'Cannot create ' + path)

    def node(kind, inputs=None, **properties):
        expr = MEL.create_material_expression(mat, getattr(u, 'MaterialExpression' + kind), 0, 0)
        check(expr, 'Cannot create ' + kind)
        for key, value in properties.items():
            expr.set_editor_property(key, value)
        for pin, source in (inputs or {}).items():
            src, channel = source if isinstance(source, tuple) else (source, '')
            check(MEL.connect_material_expressions(src, channel, expr, pin),
                  f'Cannot connect {src.get_name()}.{channel} to {kind}.{pin}')
        return expr

    def output(prop, src):
        check(MEL.connect_material_property(src, '', prop), 'Cannot connect ' + str(prop))

    def scalar(name, default=0.0):
        return node('ScalarParameter', parameter_name=name, default_value=default)

    def vector(name, default=1.0):
        return node('VectorParameter', parameter_name=name, default_value=u.LinearColor(default, default, default, 1))

    def sample(name, tex, uv, sampler):
        return node('TextureSampleParameter2D', {'UVs': uv}, parameter_name=name, texture=tex, sampler_type=sampler)

    def mul(a, b):
        return node('Multiply', {'A': a, 'B': b})

    def add(a, b):
        return node('Add', {'A': a, 'B': b})

    def mix(a, b, alpha):
        return node('LinearInterpolate', {'A': a, 'B': b, 'Alpha': alpha})

    uv0 = node('TextureCoordinate', coordinate_index=SURFACE_UV)
    uv1 = node('TextureCoordinate', coordinate_index=BAKE_UV)
    tiled = mul(uv0, scalar('DetailTiling', NYLON_TILING))
    normal = sample('Normal', bake, uv1, u.MaterialSamplerType.SAMPLERTYPE_NORMAL)
    detail = sample('DetailNormal', shared[NYLON], tiled, u.MaterialSamplerType.SAMPLERTYPE_NORMAL)
    face = sample('FaceAlbedo', shared[DEFAULT_FACE], uv0, u.MaterialSamplerType.SAMPLERTYPE_COLOR)

    # UDN blend. Keep the bake's Z so zero detail reproduces the original normal.
    xy = node('Constant3Vector', constant=u.LinearColor(1, 1, 0, 1))
    slope = mul(mul(detail, xy), scalar('DetailStrength'))
    output(u.MaterialProperty.MP_NORMAL, node('Normalize', {'': add(normal, slope)}))

    # The detail sample is already signed. JacketMask.B is white outside folds.
    weave = mul((detail, 'R'), scalar('WeaveTone'))
    cavity = node('OneMinus', {'': (node('VertexColor'), 'B')})
    shade = node('OneMinus', {'': mul(cavity, scalar('FoldShade'))})
    base = mix(vector('Color', 0.5), vector('LensTint'), scalar('LensMix'))
    cloth = mul(base, add(shade, weave))
    fresnel = node('Fresnel', exponent=RIM_POWER, base_reflect_fraction=0.0)
    lit = add(cloth, mul(fresnel, scalar('RimStrength')))
    # The face already contains skin colour. Multiplying by the V2 placeholder would double-tint it.
    albedo = mix(lit, mul(face, vector('SkinTint')), scalar('UseFace'))
    output(u.MaterialProperty.MP_BASE_COLOR, node('Saturate', {'': albedo}))
    output(u.MaterialProperty.MP_ROUGHNESS, scalar('Rough', ROUGHNESS['Jacket']))
    output(u.MaterialProperty.MP_METALLIC, scalar('Metallic'))
    mat.set_editor_property('tangent_space_normal', True)
    mat.set_editor_property('used_with_skeletal_mesh', True)
    MEL.layout_material_expressions(mat)
    save(mat)
    return mat


def upgrade(master, shared, job):
    mi, slot, person, color, normal = job
    beanie = slot == 'Headwear' and person['headwear'] == 'beanie'
    surface = 'Beanie' if beanie else slot
    strength, rim = FABRICS.get(surface, (0.0, 0.0))
    scalars = {
        'Rough': ROUGHNESS[surface],
        'Metallic': LENS_METALLIC if slot == 'Lens' else 0.0,
        'LensMix': LENS_TINT_MIX if slot == 'Lens' else 0.0,
        'UseFace': float(slot == 'Skin'),
        'DetailStrength': strength,
        'DetailTiling': KNIT_TILING if beanie else NYLON_TILING,
        'WeaveTone': WEAVE_TONE if surface in FABRICS else 0.0,
        'FoldShade': FOLD_SHADE if slot in ('Jacket', 'Pants') else 0.0,
        'RimStrength': rim,
    }
    vectors = {'Color': color}
    textures = {'Normal': normal}
    if slot == 'Skin':
        textures['FaceAlbedo'] = shared[person['face_texture']]
        vectors['SkinTint'] = linear_color(person['colours_srgb']['SkinTint'])
    if slot == 'Lens':
        vectors['LensTint'] = linear_color(person['colours_srgb']['Lens'])
    if surface in FABRICS:
        textures['DetailNormal'] = shared[KNIT if beanie else NYLON]

    name = mi.get_name()
    mi.modify()
    MEL.set_material_instance_parent(mi, master)
    check(mi.get_editor_property('parent') == master, 'Parent failed ' + name)
    for key, value in vectors.items():
        check(MEL.set_material_instance_vector_parameter_value(mi, key, value), f'{name}.{key}')
    for key, value in textures.items():
        check(MEL.set_material_instance_texture_parameter_value(mi, key, value), f'{name}.{key}')
    for key, value in scalars.items():
        check(MEL.set_material_instance_scalar_parameter_value(mi, key, value), f'{name}.{key}')

    # The editor setters can report success even if a parameter name was wrong.
    for key, value in vectors.items():
        actual = MEL.get_material_instance_vector_parameter_value(mi, key)
        check(all(math.isclose(getattr(actual, c), getattr(value, c), abs_tol=1e-6) for c in 'rgba'),
              f'Vector mismatch {name}.{key}')
    for key, value in textures.items():
        check(MEL.get_material_instance_texture_parameter_value(mi, key) == value, f'Texture mismatch {name}.{key}')
    for key, value in scalars.items():
        actual = MEL.get_material_instance_scalar_parameter_value(mi, key)
        check(math.isclose(actual, value, abs_tol=1e-6), f'Scalar mismatch {name}.{key}')
    save(mi)
    u.log(f"VENTO_PPL {name} surface={surface} rough={scalars['Rough']} detail={strength} "
          f"rim={rim} metallic={scalars['Metallic']} textures={[t.get_name() for t in textures.values()]}")


def main():
    people = json.loads((SOURCE / 'people.json').read_text(encoding='utf-8'))
    jobs = preflight(people)
    shared = {filename: import_texture(filename) for filename in SHARED_TEXTURES}
    master = build_master(jobs[0].normal, shared)
    for job in jobs:
        upgrade(master, shared, job)
    u.log(f'VENTO_PPL saved {len(jobs)} instances for {len(people)} people')
    u.log('VENTO_PEOPLE_MATS_OK')


main()
