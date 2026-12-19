"""Add vertex wind to the V2 foliage and card masters after importing trees."""
import unreal as u

mel = u.MaterialEditingLibrary
ROOT = '/Game/AlpineWorld/Trees/V2/Materials/M_VentoTreeV2'
WPO = u.MaterialProperty.MP_WORLD_POSITION_OFFSET
TAG = 'Vento V3 crown sway'
# Local mesh coordinates are pivot-relative even on a HISM. Units are cm.
CODE = """
float h = saturate(LocalPos.z / 1500.0);
float phase = Seed * 6.2831853;
float t = Seconds * Speed;
float wave = 0.72*sin(t*1.35 + phase) + 0.28*sin(t*2.31 + phase*1.7);
float flutter = sin(t*9.3 + phase + dot(LocalPos, float3(.027,.019,.011)));
float amplitude = clamp(Strength, 0.0, 40.0) * h*h;
return amplitude * (float3(.90,.27,0)*wave + float3(.01,.035,.025)*flutter);
"""


def require(ok, msg):
    if not ok:
        raise RuntimeError(msg)


def build(mat):
    def node(kind, x, y, **props):
        obj = mel.create_material_expression(mat, getattr(u, 'MaterialExpression' + kind), x, y)
        for key, value in props.items():
            obj.set_editor_property(key, value)
        return obj

    wind = mel.get_material_property_input_node(mat, WPO)
    if wind:
        require(isinstance(wind, u.MaterialExpressionCustom) and
                str(wind.get_editor_property('description')) == TAG, 'Unknown WPO on ' + mat.get_name())
        wind.set_editor_property('code', CODE)
    else:
        sources = {
            'LocalPos': node('PreSkinnedPosition', -1050, 900),
            'Seconds': node('Time', -1050, 1100),
            'Seed': node('PerInstanceRandom', -1050, 1300),
            'Strength': node('ScalarParameter', -1050, 1500, parameter_name='WindStrength', default_value=8.0),
            'Speed': node('ScalarParameter', -1050, 1700, parameter_name='WindSpeed', default_value=1.0),
        }
        inputs = []
        for name in sources:
            pin = u.CustomInput()
            pin.set_editor_property('input_name', name)
            inputs.append(pin)
        wind = node('Custom', -500, 1050, description=TAG, code=CODE,
                    output_type=u.CustomMaterialOutputType.CMOT_FLOAT3, inputs=inputs)
        for name, source in sources.items():
            require(mel.connect_material_expressions(source, '', wind, name), 'connect ' + name)
        require(mel.connect_material_property(wind, '', WPO), 'connect WPO')
    require(mel.get_material_property_input_node(mat, WPO) == wind, 'WPO validation')
    u.log('VENTO_WIND_V3 validated WPO ' + mat.get_name())


materials = [u.load_asset(ROOT + suffix) for suffix in ('', 'Card')]
for material in materials:
    build(material)
for material in materials:
    require(u.EditorAssetLibrary.save_loaded_asset(material, False), 'save ' + material.get_name())
    u.log('VENTO_WIND_V3 saved ' + material.get_name())
u.log('VENTO_FOREST_V3_OK wind masters=2')
