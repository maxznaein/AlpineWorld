"""Patch the saved Suncrest snow graphs and daylight grade after the snow and light jobs."""
import math

import unreal as u


MAP = '/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest'
PISTE = '/Game/AlpineWorld/Materials/Vento/M_VentoPisteV2'
TERRAIN = '/Game/AlpineWorld/Materials/M_VentoTerrain'
GRADE = 'Vento_Grade'
GLINT_TAG = 'Vento v1 snow facets'
GROOVE_TAG = 'Vento v1 troughs'

CELL_CM = 2.5                       # 40 x 40 cells per square metre of world XY
DIAMETER_CM = (0.06, 0.16)
FACET_ROUGHNESS = (0.09, 0.16)
HALF_DOT = (0.985, 0.995)           # Hemisphere cap, mean weight 1% away from the rim
FADE_CM = (500.0, 1400.0)
FILTER_SIGMA_PX = 0.65              # Smooth across pixel and cell boundaries
FULL_NORMAL_COVERAGE = 0.0025       # Resolve the dominant lobe above this coverage
GROOVE_PIVOT = 0.88                 # Linear luminance of the bright groomed ridges
GROOVE_GAIN = 0.36
GROOVE_FLOOR = 0.92

SUN_INDEX = 0
SOURCE_ANGLE = 0.60                 # Degrees
SOURCE_SOFT_ANGLE = 0.45
EXPOSURE_BIAS = -12.35              # Half a stop below lighting v2
BLOOM_INTENSITY = 0.38
BLOOM_THRESHOLD = 2.2               # Reserve the broad glow for the disc and hot highlights
LENS_FLARE = 0.0

MEL = u.MaterialEditingLibrary
NORMAL = u.MaterialProperty.MP_NORMAL
ROUGH = u.MaterialProperty.MP_ROUGHNESS
BASE = u.MaterialProperty.MP_BASE_COLOR

GROOVE_CODE = f"""
float trough = max(0.0, {GROOVE_PIVOT} - dot(GroomedRGB, float3(0.2126,0.7152,0.0722)));
return GroomedRGB * max({GROOVE_FLOOR}, 1.0 - {GROOVE_GAIN} * trough);
"""


def glint_code(piste):
    # Keep the strip's original light gate. On terrain the gate must follow the
    # same interpolated VertexNormalWS as v7, even under grazing sunlight.
    geometry = """float3 geo = cross(dx, dy);
geo *= (geo.z < 0.0 ? -1.0 : 1.0) * rsqrt(max(dot(geo,geo), 1e-16));""" if piste else (
        'float3 geo = normalize(Parameters.TangentToWorld[2]);')
    snow = '1.0' if piste else '(1.0 - saturate(RockMask)) * (1.0 - saturate(PisteMask))'
    local = 'TransformWorldVectorToTangent(Parameters.TangentToWorld, facet)' if piste else 'facet'
    return f"""
float4 original = float4(SnowN, SnowR);
float3 dx = ddx(PosCm), dy = ddy(PosCm);
{geometry}
float3 eye = EyeCm - PosCm;
float rangeCm = length(eye);
float weight = {snow} * (1.0 - smoothstep({FADE_CM[0]}, {FADE_CM[1]}, rangeCm));
weight *= smoothstep(0.0, 0.12, dot(geo, ToSun));
float3 hv = ToSun + eye / max(rangeCm, 0.001);
if (weight <= 0.0 || dot(hv,hv) < 1e-6) return original;
float3 H = normalize(hv);

// Covariance of the pixel footprint on the snow plane, including foreshortening.
float2 jx = float2(dx.x,dy.x) * {FILTER_SIGMA_PX};
float2 jy = float2(dx.y,dy.y) * {FILTER_SIGMA_PX};
float xx = dot(jx,jx), yy = dot(jy,jy), xy = dot(jx,jy);
float cell = {CELL_CM};
float2 grid = PosCm.xy / cell;
float2 home = floor(grid);
// Fade unresolved grazing footprints before the bounded kernel loses support.
float span = sqrt(max(xx,yy)) / cell;
weight *= 1.0 - smoothstep(0.40, 0.75, span);
if (weight <= 0.0) return original;

float peak = 0.0;
float coverage = 0.0;
float3 grains = 0.0;
// Visit only cells touched by four standard deviations, at most a 3x3 patch.
float2 reach = 4.0 * sqrt(float2(xx,yy) + {DIAMETER_CM[1] ** 2 / 16}) / cell;
int2 lo = max(-1, int2(floor(frac(grid)-reach)));
int2 hi = min( 1, int2(floor(frac(grid)+reach)));
[loop] for (int y = lo.y; y <= hi.y; ++y)
[loop] for (int x = lo.x; x <= hi.x; ++x)
{{
    float2 id = home + float2(x,y);
    // Integer hash of the absolute cell only. No frame, screen or camera seed.
    uint4 h = uint4(asuint(int2(id)), 0x924ea521u, 0x75bd231du);
    h = h * 1664525u + 1013904223u;
    h.x += h.y*h.w; h.y += h.z*h.x; h.z += h.x*h.y; h.w += h.y*h.z;
    h ^= h >> 16u;
    h.x += h.y*h.w; h.y += h.z*h.x; h.z += h.x*h.y; h.w += h.y*h.z;
    float4 rnd = float4(h >> 8u) / 16777216.0;
    float2 delta = (id - grid + 0.15 + 0.70*rnd.xy) * cell;
    float radius = 0.5 * lerp({DIAMETER_CM[0]}, {DIAMETER_CM[1]}, float(h.x & 255u)/255.0);
    // Gaussian approximation to a disc convolved with the pixel, scaled by disc area.
    float varR = 0.25 * radius*radius;
    float a = xx + varR, b = yy + varR;
    float det = max(a*b - xy*xy, 1e-12);
    float d2 = dot(delta, float2(b,a)*delta - xy*delta.yx) / det;
    if (d2 >= 16.0) continue;
    float sn, cs;
    sincos(6.2831853 * rnd.z, sn, cs);
    float3 grain = float3(float2(cs,sn) * sqrt(saturate(1.0-rnd.w*rnd.w)), rnd.w);
    float alignment = smoothstep({HALF_DOT[0]}, {HALF_DOT[1]}, dot(grain,H));
    float area = saturate(0.5 * radius*radius * rsqrt(det) * exp(-0.5*d2));
    // Omitted cells begin at 1.15 cell widths. Taper before the window shifts.
    float window = 1.0 - smoothstep(0.90, 1.15, max(abs(delta.x),abs(delta.y))/cell);
    float w = weight * alignment * area * window;
    float r = lerp({FACET_ROUGHNESS[0]}, {FACET_ROUGHNESS[1]}, float(h.y & 255u)/255.0);
    coverage += w;
    grains += w * grain;
    peak += w / (r*r*r*r);
}}
if (coverage <= 0.0) return original;
// Approximate the filtered GGX peak (proportional to roughness^-4). Keep the
// narrow lobe near H. Only the engine's lit BRDF produces the solar highlight.
float r0 = max(0.01, SnowR);
float rough = rsqrt(sqrt(peak + saturate(1.0-coverage)/(r0*r0*r0*r0)));
float3 facet = normalize(lerp(H, grains/coverage, 0.10));
float resolve = smoothstep(0.0, {FULL_NORMAL_COVERAGE}, coverage);
return float4(normalize(lerp(SnowN, {local}, resolve)), rough);
"""


def need(value, message):
    if not value:
        raise RuntimeError(message)
    return value


def describe(value):
    if isinstance(value, u.Object):
        return value.get_path_name()
    return str(value).replace('\n', ' ')


def record(key, old, new):
    u.log('VENTO_SPARKLE_V1 %s old=%s new=%s' % (key, describe(old), describe(new)))


def check(key, actual, expected):
    ok = (math.isclose(actual, expected, abs_tol=1e-5) if isinstance(expected, float)
          else actual == expected)
    need(ok, f'{key} expected {expected}, got {actual}')


def set_value(obj, key, value):
    old = obj.get_editor_property(key)
    obj.set_editor_property(key, value)
    actual = obj.get_editor_property(key)
    name = obj.get_path_name() + '.' + key
    record(name, old, actual)
    check(name, actual, value)


def node(mat, kind, x, y, **values):
    expr = need(MEL.create_material_expression(mat, getattr(u, 'MaterialExpression' + kind), x, y),
                'create ' + kind)
    record(mat.get_name() + '.expression', None, expr)
    for key, value in values.items():
        set_value(expr, key, value)
    return expr


def inputs(mat, expr):
    names = MEL.get_material_expression_input_names(expr)
    sources = MEL.get_inputs_for_material_expression(mat, expr)
    return dict(zip(names, sources))


def wire(mat, source, dest, pin, output=''):
    key = dest.get_path_name() + '.' + pin
    old = inputs(mat, dest)[pin]
    need(MEL.connect_material_expressions(source, output, dest, pin), 'wire ' + key)
    check(key, inputs(mat, dest)[pin], source)
    record(key, old, describe(source) + ('.' + output if output else ''))


def custom(mat, tag, code, size, sources, x, y):
    expr = node(mat, 'Custom', x, y, description=tag, code=code, output_type=size)
    pins = []
    for name in sources:
        pin = u.CustomInput()
        pin.set_editor_property('input_name', name)
        pins.append(pin)
    old = list(MEL.get_material_expression_input_names(expr))
    expr.set_editor_property('inputs', pins)
    names = list(MEL.get_material_expression_input_names(expr))
    record(expr.get_path_name() + '.inputs', old, names)
    check(tag, names, list(sources))
    for name, (source, output) in sources.items():
        wire(mat, source, expr, name, output)
    return expr


def tagged(expr, tag):
    return isinstance(expr, u.MaterialExpressionCustom) and expr.get_editor_property('description') == tag


def grooves(mat):
    blend = MEL.get_material_property_input_node(mat, BASE)
    need(isinstance(blend, u.MaterialExpressionLinearInterpolate), 'Expected piste edge blend')
    groomed = inputs(mat, blend)['A']
    if tagged(groomed, GROOVE_TAG):
        set_value(groomed, 'code', GROOVE_CODE)
        return
    need(isinstance(groomed, u.MaterialExpressionTextureSample) and
         groomed.get_editor_property('texture').get_name() == 'GroomedPiste_BaseColor',
         'Expected groomed base colour on edge blend A')
    darker = custom(mat, GROOVE_TAG, GROOVE_CODE, u.CustomMaterialOutputType.CMOT_FLOAT3,
                    {'GroomedRGB': (groomed, 'RGB')}, -1100, -350)
    wire(mat, darker, blend, 'A')


def facets(mat, piste):
    check(mat.get_name() + '.tangent_space_normal', mat.get_editor_property('tangent_space_normal'), piste)
    normal = need(MEL.get_material_property_input_node(mat, NORMAL), 'Missing normal')
    rough = need(MEL.get_material_property_input_node(mat, ROUGH), 'Missing roughness')
    code = glint_code(piste)
    if isinstance(normal, u.MaterialExpressionComponentMask):
        existing, = inputs(mat, normal).values()
        need(tagged(existing, GLINT_TAG) and list(inputs(mat, rough).values()) == [existing],
             'Unexpected or partial glint graph on ' + mat.get_name())
        set_value(existing, 'code', code)
        return
    need(isinstance(normal, u.MaterialExpressionNormalize), 'Expected normalized snow normal')
    sources = {'SnowN': (normal, ''), 'SnowR': (rough, '')}
    if piste:
        need(isinstance(rough, u.MaterialExpressionComponentMask), 'Expected piste roughness mask')
    else:
        # Follow the actual blend from the importer, including any rock mask revisions.
        need(isinstance(rough, u.MaterialExpressionLinearInterpolate), 'Expected terrain rock blend')
        outer = inputs(mat, rough)
        need(isinstance(outer['A'], u.MaterialExpressionLinearInterpolate), 'Expected terrain snow blend')
        vc = inputs(mat, outer['A'])['Alpha']
        need(isinstance(vc, u.MaterialExpressionVertexColor), 'Expected vertex B piste mask')
        sources.update(RockMask=(need(outer['Alpha'], 'Missing rock mask'), ''), PisteMask=(vc, 'B'))
    y = 1100 if piste else 4750
    sources.update(PosCm=(node(mat, 'WorldPosition', -1450, y), ''),
                   EyeCm=(node(mat, 'CameraPositionWS', -1450, y+200), ''),
                   ToSun=(node(mat, 'SkyAtmosphereLightDirection', -1450, y+400, light_index=SUN_INDEX), ''))
    glints = custom(mat, GLINT_TAG, code, u.CustomMaterialOutputType.CMOT_FLOAT4, sources, -950, y)
    for prop, rgb, old in [(NORMAL, True, normal), (ROUGH, False, rough)]:
        mask = node(mat, 'ComponentMask', -450, y if rgb else y+240, r=rgb, g=rgb, b=rgb, a=not rgb)
        wire(mat, glints, mask, MEL.get_material_expression_input_names(mask)[0])
        key = mat.get_name() + '.' + str(prop)
        need(MEL.connect_material_property(mask, '', prop), 'connect ' + key)
        check(key, MEL.get_material_property_input_node(mat, prop), mask)
        record(key, old, mask)


def daylight(volume, sun):
    settings = volume.get_editor_property('settings')
    values = dict(auto_exposure_method=u.AutoExposureMethod.AEM_MANUAL,
                  auto_exposure_apply_physical_camera_exposure=False,
                  auto_exposure_bias=EXPOSURE_BIAS, bloom_intensity=BLOOM_INTENSITY,
                  bloom_threshold=BLOOM_THRESHOLD, lens_flare_intensity=LENS_FLARE)
    values.update({'override_' + key: True for key in values})
    old = {key: settings.get_editor_property(key) for key in values}
    for key, value in values.items():
        settings.set_editor_property(key, value)
    volume.set_editor_property('settings', settings)
    saved = volume.get_editor_property('settings')
    for key, value in values.items():
        actual = saved.get_editor_property(key)
        record(GRADE + '.' + key, old[key], actual)
        check(key, actual, value)
    set_value(sun, 'light_source_angle', SOURCE_ANGLE)
    set_value(sun, 'light_source_soft_angle', SOURCE_SOFT_ANGLE)


def main():
    levels = u.get_editor_subsystem(u.LevelEditorSubsystem)
    need(levels.load_level(MAP), 'load ' + MAP)
    actors = u.get_editor_subsystem(u.EditorActorSubsystem).get_all_level_actors()
    grades = [a for a in actors if isinstance(a, u.PostProcessVolume) and a.get_actor_label() == GRADE]
    suns = [a for a in actors if isinstance(a, u.DirectionalLight)]
    need(len(grades) == len(suns) == 1, 'Expected one Vento_Grade and one directional light')
    sun = need(suns[0].get_component_by_class(u.DirectionalLightComponent), 'Missing sun component')
    need(sun.get_editor_property('atmosphere_sun_light') and sun.get_editor_property('cast_shadows'),
         'Expected a shadow-casting atmosphere sun')
    check('sun index', sun.get_editor_property('atmosphere_sun_light_index'), SUN_INDEX)
    strip, terrain = u.load_asset(PISTE), u.load_asset(TERRAIN)
    need(isinstance(strip, u.Material) and isinstance(terrain, u.Material), 'Missing Vento snow materials')
    grooves(strip)
    facets(strip, True)
    facets(terrain, False)
    daylight(grades[0], sun)
    for mat in (strip, terrain):
        need(u.EditorAssetLibrary.save_loaded_asset(mat, False), 'save ' + mat.get_path_name())
    need(levels.save_current_level(), 'save ' + MAP)
    u.log('VENTO_SPARKLE_V1_OK')


main()
