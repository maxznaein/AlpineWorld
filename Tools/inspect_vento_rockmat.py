import unreal as u
mel = u.MaterialEditingLibrary
for n in ('MI_Rock', 'MI_StoneWall', 'MI_Glulam'):
    mi = u.load_asset('/Game/AlpineWorld/Materials/Vento/' + n)
    if not mi: u.log('MATCHK %s missing' % n); continue
    u.log('MATCHK %s parent=%s' % (n, mi.get_editor_property('parent')))
    for k in ('BaseColor', 'Normal', 'Roughness', 'AO'):
        try: u.log('MATCHK   tex %s=%s' % (k, mel.get_material_instance_texture_parameter_value(mi, k)))
        except Exception as e: u.log('MATCHK   tex %s err %s' % (k, e))
    for k in ('Tiling', 'Metallic', 'PackedORM', 'Masked', 'Card', 'RoughnessMultiplier'):
        try: u.log('MATCHK   scalar %s=%s' % (k, mel.get_material_instance_scalar_parameter_value(mi, k)))
        except Exception as e: u.log('MATCHK   scalar %s err' % k)
for p in ('SM_VentoRock_A',):
    m = u.load_asset('/Game/AlpineWorld/Props/Rocks/' + p); u.log('MATCHK %s mat0=%s' % (p, m.get_material(0)))
for p in ('SM_PisteMarker_Blue', 'SM_LiftTower_A'):
    d = '/Game/AlpineWorld/Props/PisteProps/' if 'Piste' in p else '/Game/AlpineWorld/Props/Lift/'
    m = u.load_asset(d + p); u.log('MATCHK %s mat0=%s slots=%s' % (p, m.get_material(0), [str(x.material_slot_name) for x in m.static_materials]))
