"""Rebuild the parked trail and spray actors driven by play_vento.snow()."""
import sys

import unreal as u

sys.path.insert(0, 'C:/AlpineWorld/Unreal/Tools')
try:
    from vento_trail_material import _asset, _Graph, _NOISE
finally:
    sys.path.pop(0)

EAL = u.EditorAssetLibrary
PUFF = '/Game/AlpineWorld/Materials/Vento/M_SnowPuff'
TRAILS, PUFFS, PARKED = 300, 48, u.Vector(0, 0, -60000)

# snow-clouds.js mistVS / mistFS, standard detail. Two trilinear value
# fields in the moving sphere, no texture assets or extra lighting passes.
_MIST = _NOISE + """
// play_vento scales Z by half. Transform the eye ray to sphere space
// before measuring projected radius. The parked actors have zero rotation.
float3 q = normalize(LocalCm);
float3 viewLocal = normalize(ToEye * float3(1,1,2));
float facing = saturate(dot(q,viewLocal));
float r2 = 1.0-facing*facing;
float life = 1.0-saturate(PuffDensity);
float3 p = q*float3(1.72,1.72,1.98) + Phase*float3(23.1,13.7,9.2);
p += Seconds*float3(.41,-.29,-.73) + life*float3(.53,0,-.40);
float billow = snow.volume(p);
float trail = snow.volume(p*2.31 + (billow-.5)*1.41 + float3(0,life*.96,0));
float detail = .64*billow + .36*trail;
float h = 1.0-r2 + 2.07*(detail-.53) + .50*(trail-.47);
float profile = smoothstep(-.03,.77,h)*(1.0-smoothstep(.58,1.0,r2));
float mass = profile*clamp(.79+2.39*(detail-.5),0.0,1.55);
mass *= .71+.45*smoothstep(.24,.69,trail);
// Height within the puff substitutes for missing ground clearance.
mass *= 1.0-.61*smoothstep(-.12,.87,q.z);
float alpha = min(.86,saturate(PuffDensity)*mass)*smoothstep(78.0,265.0,DepthCm);

// Model sun, sky and forward scattering once in display-linear space.
float3 normalWS = normalize(q + (billow-.5)*float3(.88,-.88,.43)
                            + (trail-.5)*float3(.43,.43,-.43));
float fold = clamp((billow-trail)*1.3,-.79,.86);
float key = .46+.49*dot(normalWS,ToSun)+.36*fold+.22*q.z+.8*(detail-.47);
float3 lit = lerp(float3(.52,.64,.83),float3(1.17,1.19,1.22),smoothstep(-.3,.8,key));
lit *= lerp(float3(.74,.82,.91),float3(1,1,1),smoothstep(-.49,.38,.78*q.z+.79*life));
float rim = smoothstep(.02,.56,h)*(1.0-smoothstep(.56,1.0,h));
float rimLight = saturate(.59+.38*q.z+.26*dot(ToSun.xy,q.xy));
float forwardLight = pow(saturate(dot(-ToEye,ToSun)),5.0);
lit += float3(.19,.174,.143)*rimLight*rim;
lit += float3(.37,.30,.18)*forwardLight*(.13+.87*rimLight);
return float4(.91*lit*(1.0+.37*(trail-.5)), alpha);
"""


def puff_material():
    mat = _asset(PUFF, u.Material, u.MaterialFactoryNew)
    graph = _Graph(mat)
    mat.set_editor_property('shading_model', u.MaterialShadingModel.MSM_UNLIT)
    mat.set_editor_property('two_sided', False)
    density = graph.node('ScalarParameter', -1600, 0, parameter_name='Density', default_value=.5,
                         use_custom_primitive_data=True, primitive_data_index=0)
    phase = graph.node('ScalarParameter', -1600, 200, parameter_name='PuffPhase', default_value=0.,
                       use_custom_primitive_data=True, primitive_data_index=1)
    mist = graph.custom('Rolling powder', -1050, 360, _MIST,
                        PuffDensity=density, Phase=phase,
                        LocalCm=graph.node('LocalPosition', -1600, 400),
                        Seconds=graph.node('Time', -1600, 600),
                        ToEye=graph.node('CameraVectorWS', -1600, 800),
                        ToSun=graph.node('SkyAtmosphereLightDirection', -1600, 1000, light_index=0),
                        DepthCm=graph.node('PixelDepth', -1600, 1200))
    # Compensate for Suncrest's daylight exposure. Feather the terrain intersection.
    rgb = graph.mask(mist, -640, 260, True)
    alpha = graph.mask(mist, -640, 540, False)
    light = graph.wire(rgb, graph.node('EyeAdaptationInverse', -340, 260))
    fade = graph.wire(alpha, graph.node('DepthFade', -340, 540, fade_distance_default=8.0), 'Opacity')
    graph.output(light, u.MaterialProperty.MP_EMISSIVE_COLOR)
    graph.output(fade, u.MaterialProperty.MP_OPACITY)
    if not EAL.save_loaded_asset(mat, False):
        raise RuntimeError('Cannot save ' + PUFF)
    return mat


def main():
    levels = u.get_editor_subsystem(u.LevelEditorSubsystem)
    if not levels.load_level('/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest'):
        raise RuntimeError('Cannot load Suncrest')
    eas = u.get_editor_subsystem(u.EditorActorSubsystem)
    trail_mat = EAL.load_asset('/Game/AlpineWorld/Materials/Vento/M_SkiTrailDecal')
    if not trail_mat:
        raise RuntimeError('Run place_vento_ski_tracks.py first')
    sphere = u.load_asset('/Engine/BasicShapes/Sphere')
    if not sphere:
        raise RuntimeError('Cannot load the puff sphere')
    mat = puff_material()
    for actor in eas.get_all_level_actors():
        label = actor.get_actor_label()
        if label.startswith(('Vento_Play_Trail_', 'Vento_Play_Puff_')) and not eas.destroy_actor(actor):
            raise RuntimeError('Cannot remove ' + label)

    def spawn(cls, label, pitch):
        actor = eas.spawn_actor_from_class(cls, PARKED, u.Rotator(roll=0, pitch=pitch, yaw=0))
        if not actor:
            raise RuntimeError('Cannot spawn ' + label)
        actor.set_actor_label(label)
        actor.set_folder_path('PlayPool')
        if actor.get_actor_label() != label:
            raise RuntimeError('Cannot label ' + label)
        return actor

    for i in range(TRAILS):
        actor = spawn(u.DecalActor, 'Vento_Play_Trail_%03d' % i, -90)
        decal = actor.decal
        decal.set_mobility(u.ComponentMobility.MOVABLE)
        decal.set_decal_material(trail_mat)
        decal.set_editor_property('decal_size', u.Vector(150, 50, 51))

    for i in range(PUFFS):
        actor = spawn(u.StaticMeshActor, 'Vento_Play_Puff_%02d' % i, 0)
        c = actor.static_mesh_component
        c.set_mobility(u.ComponentMobility.MOVABLE)
        if not c.set_static_mesh(sphere):
            raise RuntimeError('Cannot assign sphere to ' + actor.get_actor_label())
        c.set_material(0, mat)
        # Keep the seed through reload and reuse. Gameplay updates only float 0.
        c.set_default_custom_primitive_data_float(1, (i * .618033989) % 1.0)
        c.set_collision_enabled(u.CollisionEnabled.NO_COLLISION)
        c.set_cast_shadow(False)
        c.set_editor_property('receives_decals', False)
    if not levels.save_current_level():
        raise RuntimeError('Level not saved')
    u.log('VENTO_POOL_OK trails=%d puffs=%d' % (TRAILS, PUFFS))


main()
