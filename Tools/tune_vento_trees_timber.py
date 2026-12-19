"""UE 5.9 editor Python. Run after the V2 trees, scanned materials and chalet imports."""
import math

import unreal as u


# Linear RGB. Lift the toe of the dark needle maps without whitening painted snow.
FIR_TINT = (0.58, 1.02, 0.80)   # r96: 1.55 green read as emerald cartoon; real snowy firs are dark and dull
CARD_FIR_TINT = (0.33, 0.58, 0.40)  # Cards already contain baked light.
LARCH_TINT = (0.61, 0.52, 0.33)
LARCH_DESAT = 0.38
PAINTED_SNOW_START = 0.035           # Blue channel of the conifer maps.
PAINTED_SNOW_FULL = 0.23
PAINTED_SNOW_TINT = (1.32, 1.26, 1.16)
SNOW_RGB = (0.73, 0.80, 0.87)
SNOW_START_Z = 0.40                 # Signed world-space normal Z, underside stays clear.
SNOW_FULL_Z = 0.92
FIR_LOAD = 0.66
LARCH_LOAD = 0.20
CARD_GAIN = 0.52                    # Display-linear gain after cancelling exposure.

# (Tint RGB, RoughnessMultiplier). Glulam's blue channel averages only 0.022.
GLULAM = ((0.35, 0.78, 2.45), 1.36)
CHALET_TIMBER = ((0.32, 0.30, 0.35), 1.32)
CHALET_TRIM = ((0.52, 0.50, 0.56), 1.30)

ROOT = '/Game/AlpineWorld/'
TREES = ROOT + 'Trees/V2/Materials/'
VENTO = ROOT + 'Materials/Vento/'
CHALET = ROOT + 'Props/Chalet/'
TAG = 'Vento TT winter colour'
LARCH_PARAM = 'TT_Larch'
USAGE = 'used_with_instanced_static_meshes'
MEL = u.MaterialEditingLibrary
MP = u.MaterialProperty


def require(ok, message):
    if not ok:
        raise RuntimeError('VENTO_TT ' + message)


def log(key, old, new):
    u.log(f'VENTO_TT {key} old={old!r} new={new!r}')


def load(path, cls):
    obj = u.load_asset(path)
    require(isinstance(obj, cls), 'Missing or incompatible ' + path)
    return obj


def instance(path, parent):
    mi = load(path, u.MaterialInstanceConstant)
    require(mi.get_editor_property('parent') == parent, 'Unexpected parent on ' + path)
    return mi


def parameter(mi, name, target):
    vector = isinstance(target, tuple)
    key = mi.get_path_name() + '.' + name

    def read():
        if vector:
            c = MEL.get_material_instance_vector_parameter_value(mi, name)
            return (c.r, c.g, c.b, c.a)
        return MEL.get_material_instance_scalar_parameter_value(mi, name)

    def matches(actual):
        if vector:
            return all(math.isclose(a, b, abs_tol=1e-5) for a, b in zip(actual, target))
        return math.isclose(actual, target, abs_tol=1e-5)

    old = read()
    if matches(old):
        return False
    mi.modify()
    if vector:
        ok = MEL.set_material_instance_vector_parameter_value(mi, name, u.LinearColor(*target))
    else:
        ok = MEL.set_material_instance_scalar_parameter_value(mi, name, target)
    require(ok, 'Cannot set ' + key)
    new = read()
    log(key, old, new)
    require(matches(new), 'Readback failed ' + key)
    return True


def shader(card):
    # TTSource is the existing sRGB-decoded texture. Blue distinguishes painted
    # snow from dark needles only on firs. Species comes from the MI, never hue.
    tint = CARD_FIR_TINT if card else FIR_TINT
    code = f"""
float3 c = saturate(TTSource.rgb);
float painted = smoothstep({PAINTED_SNOW_START}, {PAINTED_SNOW_FULL}, c.b);
float3 fir = lerp(sqrt(c) * float3{tint}, c * float3{PAINTED_SNOW_TINT}, painted);
float y = dot(c, float3(0.2126, 0.7152, 0.0722));
float3 larch = sqrt(lerp(c, y.xxx, {LARCH_DESAT})) * float3{LARCH_TINT};
float3 foliage = saturate(lerp(fir, larch, TTLarch));
"""
    if card:
        # Crossed billboard planes have no bough normals. Keep the baked snow
        # pattern. EyeAdaptationInverse with default white returns inverse exposure.
        return code + f'return foliage * {CARD_GAIN} * TTInverse.rgb;'
    return code + f"""
float up = smoothstep({SNOW_START_Z}, {SNOW_FULL_Z}, TTNormal.z);
float coverage = up * lerp({FIR_LOAD}, {LARCH_LOAD}, TTLarch);
return lerp(foliage, float3{SNOW_RGB}, coverage);
"""


def is_base(node):
    return (isinstance(node, u.MaterialExpressionTextureSampleParameter2D)
            and str(node.get_editor_property('parameter_name')) == 'BaseColor')


def stage(mat, card):
    """Insert once on the original RGB wire. Subsequent runs edit only our code."""
    prop = MP.MP_EMISSIVE_COLOR if card else MP.MP_BASE_COLOR
    key = mat.get_path_name()
    output = MEL.get_material_property_input_node(mat, prop)
    source_type = u.MaterialExpressionEyeAdaptationInverse if card else u.MaterialExpressionPixelNormalWS
    pins = ['TTSource', 'TTLarch', 'TTInverse' if card else 'TTNormal']
    code = shader(card)
    created = is_base(output)
    if created:
        require(MEL.get_material_property_input_node_output_name(mat, prop) in ('', 'RGB'),
                'Expected RGB on ' + key)
        mat.modify()

        def node(cls, x, y, **props):
            obj = MEL.create_material_expression(mat, cls, x, y)
            require(obj, 'Cannot create ' + cls.__name__)
            for name, value in props.items():
                obj.set_editor_property(name, value)
            log(obj.get_path_name(), None, (cls.__name__, x, y, props))
            return obj

        species = node(u.MaterialExpressionScalarParameter, -780, -430,
                       parameter_name=LARCH_PARAM, default_value=0.0)
        aux = node(source_type, -780, -240)
        inputs = []
        for name in pins:
            pin = u.CustomInput()
            pin.set_editor_property('input_name', name)
            inputs.append(pin)
        custom = node(u.MaterialExpressionCustom, -280, -380, description=TAG,
                      output_type=u.CustomMaterialOutputType.CMOT_FLOAT3)
        old_pins = list(MEL.get_material_expression_input_names(custom))
        custom.set_editor_property('inputs', inputs)
        log(custom.get_path_name() + '.inputs', old_pins, pins)
        for name, source in zip(pins, (output, species, aux)):
            require(MEL.connect_material_expressions(source, '', custom, name), 'Connect ' + name)
            log(custom.get_path_name() + '.' + name, None, source.get_path_name())
        require(MEL.connect_material_property(custom, '', prop), 'Connect ' + key)
        log(key + '.' + str(prop), output.get_path_name(), custom.get_path_name())
    else:
        custom = output
        require(isinstance(custom, u.MaterialExpressionCustom)
                and custom.get_editor_property('description') == TAG, 'Unknown colour graph ' + key)

    require(MEL.get_material_property_input_node(mat, prop) == custom
            and list(MEL.get_material_expression_input_names(custom)) == pins,
            'Unexpected colour connection ' + key)
    base, selector, aux = MEL.get_inputs_for_material_expression(mat, custom)
    require(custom.get_editor_property('output_type') == u.CustomMaterialOutputType.CMOT_FLOAT3
            and is_base(base) and isinstance(selector, u.MaterialExpressionScalarParameter)
            and str(selector.get_editor_property('parameter_name')) == LARCH_PARAM
            and isinstance(aux, source_type), 'Invalid colour inputs ' + key)
    old = custom.get_editor_property('code')
    if old != code:
        mat.modify()
        custom.set_editor_property('code', code)
        new = custom.get_editor_property('code')
        log(custom.get_path_name() + '.code', old, new)
        require(new == code, 'Shader code readback failed ' + key)
    return created or old != code


def main():
    require(0 <= SNOW_START_Z < SNOW_FULL_Z <= 1 and
            0 <= PAINTED_SNOW_START < PAINTED_SNOW_FULL <= 1, 'Invalid snow thresholds')
    require(all(0 <= v <= 1 for v in (FIR_LOAD, LARCH_LOAD, LARCH_DESAT)), 'Invalid blend amount')
    pbr = load(VENTO + 'M_VentoPBR', u.Material)
    require('Tint' in map(str, MEL.get_vector_parameter_names(pbr))
            and 'RoughnessMultiplier' in map(str, MEL.get_scalar_parameter_names(pbr)),
            'Missing PBR controls')
    wood = [(instance(path, pbr), settings) for path, settings in (
        (VENTO + 'MI_Glulam', GLULAM), (CHALET + 'MI_Chalet_Timber', CHALET_TIMBER),
        (CHALET + 'MI_Chalet_Trim', CHALET_TRIM))]
    trees = []
    for card, names in ((False, ('Fir', 'Snow', 'Gold')),
                        (True, ('Spire', 'Drift', 'Ridge', 'Frost', 'Amber', 'Ochre'))):
        mat = load(TREES + 'M_VentoTreeV2' + ('Card' if card else ''), u.Material)
        require(mat.get_editor_property(USAGE), 'Missing HISM usage ' + mat.get_name())
        keep = [MP.MP_OPACITY_MASK, MP.MP_WORLD_POSITION_OFFSET]
        if not card:
            keep.append(MP.MP_NORMAL)
        wires = {p: MEL.get_material_property_input_node(mat, p) for p in keep}
        children = [(instance(TREES + 'MI_' + n, mat), n in ('Gold', 'Amber', 'Ochre'))
                    for n in names]
        trees.append((mat, card, wires, children))

    # Validate all changes before the first package save. Never clear overrides.
    changed = []
    for mat, card, wires, children in trees:
        if stage(mat, card):
            changed.append(mat)
        require(mat.get_editor_property(USAGE) and all(
            MEL.get_material_property_input_node(mat, p) == node for p, node in wires.items()),
            'Lost usage or tree connection ' + mat.get_name())
        for mi, larch in children:
            if parameter(mi, LARCH_PARAM, float(larch)):
                changed.append(mi)
    for mi, (tint, roughness) in wood:
        tinted = parameter(mi, 'Tint', (*tint, 1.0))
        roughened = parameter(mi, 'RoughnessMultiplier', roughness)
        if tinted or roughened:
            changed.append(mi)
    for obj in changed:
        require(u.EditorAssetLibrary.save_loaded_asset(obj, False), 'Save failed ' + obj.get_path_name())
        u.log('VENTO_TT saved ' + obj.get_path_name())
    u.log('VENTO_TREES_TIMBER_OK')


main()
