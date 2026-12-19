"""Read-only: is the ski-trail decal material wired up? Marker VENTO_DECALCHK_DONE."""
import unreal as u
mel = u.MaterialEditingLibrary
m = u.load_asset('/Game/AlpineWorld/Materials/Vento/M_SkiTrailDecal')
for p in (u.MaterialProperty.MP_OPACITY, u.MaterialProperty.MP_BASE_COLOR):
    e = mel.get_material_property_input_node(m, p); chain = []
    while e:
        chain.append(e.get_class().get_name()); ins = mel.get_inputs_for_material_expression(m, e); e = next((i for i in ins if i), None)
    u.log('DECALCHK %s <- %s' % (p, ' <- '.join(chain)))
u.log('VENTO_DECALCHK_DONE')
