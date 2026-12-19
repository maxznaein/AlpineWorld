import unreal as u
u.get_editor_subsystem(u.LevelEditorSubsystem).load_level('/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest')
for a in u.get_editor_subsystem(u.EditorActorSubsystem).get_all_level_actors():
    c = a.get_class().get_name()
    if c in ('DirectionalLight','SkyLight','SkyAtmosphere','ExponentialHeightFog','PostProcessVolume','VolumetricCloud','SkyLightComponent') or 'Sky' in c or 'Fog' in c or 'Light' in c or 'PostProcess' in c:
        props = {}
        for comp in a.get_components_by_class(u.ActorComponent):
            for k in ('intensity','light_color','source_angle','lower_hemisphere_color','fog_density','fog_height_falloff','fog_inscattering_color','start_distance','indirect_lighting_intensity','volumetric_scattering_intensity','temperature','use_temperature'):
                try: props[comp.get_name()+'.'+k] = str(comp.get_editor_property(k))
                except Exception: pass
        rot = a.get_actor_rotation()
        u.log('LIGHTCHK %s %s rot=(%.0f,%.0f,%.0f) %s' % (c, a.get_actor_label(), rot.pitch, rot.yaw, rot.roll, props))
        if c == 'PostProcessVolume':
            s = a.get_editor_property('settings')
            for k in ('auto_exposure_method','auto_exposure_bias','auto_exposure_min_brightness','auto_exposure_max_brightness','bloom_intensity','color_saturation','color_contrast','color_gamma','override_auto_exposure_bias'):
                try: u.log('LIGHTCHK   pp.%s=%s' % (k, s.get_editor_property(k)))
                except Exception as e: pass
