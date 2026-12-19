"""Suncrest winter light. Run via Docs/agent-notes/run_ue.cmd with an absolute script path.

Saves the level and a reusable child of the engine cloud instance. No render or capture here.
The game shot script can still rotate the movable sun after loading the level.
"""
import math

import unreal as u


MAP = '/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest'
GRADE = 'Vento_Grade'
CLOUD_PARENT = '/Engine/EngineSky/VolumetricClouds/m_SimpleVolumetricCloud_Inst'
CLOUD_DIR = '/Game/AlpineWorld/Mountains/Vento/Suncrest'
CLOUD_NAME = 'MI_Vento_HighCirrus'

ORIGIN = (0, 0, 0)                 # Non-local actors need no offset unless specified below.
SUN_LOCATION = (0, 0, 5000)        # Keep the direction widget above the start gate.
SUN_ROTATION = (0, -15, 142)       # Roll, pitch, yaw in degrees. Clear the ridge to camera left.
SUN_LUX = 40000.0                  # Direct normal illuminance before low-angle atmospheric loss.
SUN_COLOR = (255, 237, 210, 255)   # Gentle warmth in sRGB, with the rest from air transmittance.
SUN_ANGLE = 0.53                   # Solar diameter in degrees for defined, slightly soft shadows.
SHADOW_DISTANCE = 300000.0         # Centimetres, full valley on the cascaded shadow path.
SHADOW_CASCADES = 4                # Split the long range while keeping a near cascade for skis.
SHADOW_EXPONENT = 3.5              # Weight texels toward the close groomed surface.

PLANET_TOP = (0, 0, -35000)        # Put the atmosphere ground below the lowest terrain (~-285 m).
RAYLEIGH = 0.030                   # Slightly below Earth default to tame blue fill on white snow.
MIE = 0.0052                       # A little aerosol scattering to soften the sunward horizon.
MIE_ANISOTROPY = 0.82              # Concentrate the warm halo near the disc.
SKY_LOCATION = (0, 0, 3000)        # Clear of terrain at the start gate for a new sky light.
SKY_INTENSITY = 1.4                # Open shadows while retaining direction from the key.
SKY_COLOR = (255, 255, 255, 255)   # Captured atmosphere already supplies the blue.
SKY_RESOLUTION = 128               # Limit the cost of updating all six faces.

FOG_LOCATION = (51000, 0, -12000)  # Existing fog origin between the gate and the valley floor.
FOG_DENSITY = 0.0013               # Light separation between ridges over kilometres.
FOG_FALLOFF = 0.045                # Roughly halve density for each 220 m of ascent.
FOG_START = 8500.0                 # Keep the first 85 m clear for tracks, skiers and buildings.
FOG_MAX = 0.24                     # Preserve the silhouette of the furthest peaks.
FOG_LIGHT = (1150, 1650, 2350, 1)  # Cool linear radiance at the daylight exposure below.

CLOUD_BOTTOM = 6.5                 # Kilometres above the planet surface, well over the peaks.
CLOUD_HEIGHT = 0.85                # Compress the high profile into a thin veil (km).
CLOUD_TYPE = (0, 0, 1, 0)          # Only the engine's blue cirrostratus channel, no storm alpha.
CLOUD_COVERAGE = -0.28             # Reduce the stock -0.2 coverage for broad clear patches.
CLOUD_DENSITY = 0.005              # Below the stock 0.008 extinction for translucent wisps.
CLOUD_TRACE = 12.0                 # Limit kilometres marched inside the layer at grazing angles.
CLOUD_VIEW = 0.5                   # Half the normal camera ray budget for a thin layer.
CLOUD_REFLECTION = 0.2             # Less detail is needed in reflections.
CLOUD_SHADOW = 0.2                 # Limit cloud self-shadow samples even on high scalability.

GRADE_WEIGHT = 1.0                 # Use the same grade at every viewpoint.
EXPOSURE_BIAS = -11.62             # Manual EV offset, ~1/2900 linear gain for bright snow.
FILM_SLOPE = 0.9                   # Keep midtone separation on ridges and clothing.
FILM_TOE = 0.52                    # Leave detail in dark trees and chalet eaves.
FILM_SHOULDER = 0.28               # Roll bright snow toward white gradually.
SATURATION = (1.13, 1.13, 1.13, 1) # Back off the old grade's saturated blue shadows.
CONTRAST = (1.07, 1.07, 1.07, 1)   # Small global lift to local differences in the corduroy.
SHADOW_GAIN = (0.98, 1, 1.035, 1)  # Retain a slight cool shadow without a second strong blue cast.
LIGHT_GAIN = (1.04, 1.005, 0.955, 1)  # Warm sunlit edges while keeping diffuse whites near neutral.
BLOOM = 0.24                       # Mild glow confined to bright reflections and the solar disc.
BLOOM_THRESHOLD = 1.6              # Keep ordinary snow below the bloom knee.
OFF = 0.0                          # No artificial corner darkening or lens colour separation.
TOLERANCE = 1e-5                   # Allow float32 round trips and small rotation conversion errors.


def need(ok, msg):
    if not ok:
        raise RuntimeError(msg)


def describe(value):
    if isinstance(value, u.Object):
        return value.get_path_name()
    return ' '.join(str(value).splitlines())


def record(key, before, after):
    u.log('VENTO_LIGHT %s old=%s new=%s' % (key, before, describe(after)))


def check(key, actual, expected):
    if isinstance(expected, float):
        ok = math.isclose(actual, expected, rel_tol=TOLERANCE, abs_tol=TOLERANCE)
    elif isinstance(expected, (u.Color, u.LinearColor, u.Vector4, u.Rotator, u.Vector)):
        fields = {u.Color: 'rgba', u.LinearColor: 'rgba', u.Vector4: 'xyzw', u.Vector: 'xyz',
                  u.Rotator: ('roll', 'pitch', 'yaw')}[type(expected)]
        ok = all(math.isclose(getattr(actual, k), getattr(expected, k), abs_tol=TOLERANCE)
                 for k in fields)
    else:
        ok = actual == expected
    need(ok, '%s expected %s, got %s' % (key, describe(expected), describe(actual)))


def apply(obj, **values):
    for name, value in values.items():
        key = obj.get_class().get_name() + '.' + name
        before = describe(obj.get_editor_property(name))
        obj.set_editor_property(name, value)
        actual = obj.get_editor_property(name)
        record(key, before, actual)
        check(key, actual, value)


def find_or_spawn(actors, cls, label, location=ORIGIN):
    matches = [a for a in actors.get_all_level_actors() if isinstance(a, cls)]
    if matches:
        actor, *others = matches
        need(not others, 'Ambiguous %s actors: %s' % (
            cls.__name__, [a.get_actor_label() for a in matches]))
    else:
        actor = actors.spawn_actor_from_class(cls, u.Vector(*location))
        need(actor, 'spawn ' + label)
        record(cls.__name__, None, actor)
        record(actor.get_name() + '.location', None, actor.get_actor_location())
    if not matches or label == GRADE:
        old = actor.get_actor_label()
        actor.set_actor_label(label)
        record(actor.get_name() + '.label', old, actor.get_actor_label())
        check('label', actor.get_actor_label(), label)
    return actor


def component(actor, cls):
    result = actor.get_component_by_class(cls)
    need(result, 'missing ' + cls.__name__ + ' on ' + actor.get_actor_label())
    return result


def position(actor, coords):
    old = describe(actor.get_actor_location())
    target = u.Vector(*coords)
    actor.set_actor_location(target, False, False)
    record(actor.get_name() + '.location', old, actor.get_actor_location())
    check(actor.get_name() + '.location', actor.get_actor_location(), target)


def cirrus():
    # The component controls altitude and cost. Coverage and cloud type live in the material.
    assets, mel = u.EditorAssetLibrary, u.MaterialEditingLibrary
    parent = u.load_asset(CLOUD_PARENT)
    need(parent, 'load ' + CLOUD_PARENT)
    path = CLOUD_DIR + '/' + CLOUD_NAME
    if assets.does_asset_exist(path):
        mi = u.load_asset(path)
        need(isinstance(mi, u.MaterialInstanceConstant), 'unexpected asset at ' + path)
        need(mi.get_editor_property('parent') == parent, 'unexpected cloud parent at ' + path)
    else:
        mi = u.AssetToolsHelpers.get_asset_tools().create_asset(
            CLOUD_NAME, CLOUD_DIR, u.MaterialInstanceConstant, u.MaterialInstanceConstantFactoryNew())
        need(mi, 'create ' + path)
        record('cloud_instance', None, mi)
        before = describe(mi.get_editor_property('parent'))
        mel.set_material_instance_parent(mi, parent)
        record(CLOUD_NAME + '.parent', before, mi.get_editor_property('parent'))
        check('cloud parent', mi.get_editor_property('parent'), parent)

    for kind, name, value in [('vector', 'Layout_CloudType', u.LinearColor(*CLOUD_TYPE)),
                              ('scalar', 'Cloud_GlobalCoverage', CLOUD_COVERAGE),
                              ('scalar', 'Cloud_GlobalDensity', CLOUD_DENSITY)]:
        names = getattr(mel, 'get_%s_parameter_names' % kind)(parent)
        need(name in map(str, names), 'missing engine cloud parameter ' + name)
        get = getattr(mel, 'get_material_instance_%s_parameter_value' % kind)
        set_value = getattr(mel, 'set_material_instance_%s_parameter_value' % kind)
        before = describe(get(mi, name))
        need(set_value(mi, name, value), 'set cloud ' + name)
        actual = get(mi, name)
        record(CLOUD_NAME + '.' + name, before, actual)
        check(name, actual, value)
    return mi


def grade(volume):
    apply(volume, enabled=True, unbound=True, blend_weight=GRADE_WEIGHT)
    settings = volume.get_editor_property('settings')
    values = dict(auto_exposure_method=u.AutoExposureMethod.AEM_MANUAL,
                  auto_exposure_apply_physical_camera_exposure=False,
                  auto_exposure_bias=EXPOSURE_BIAS,
                  film_slope=FILM_SLOPE, film_toe=FILM_TOE, film_shoulder=FILM_SHOULDER,
                  color_saturation=u.Vector4(*SATURATION), color_contrast=u.Vector4(*CONTRAST),
                  color_gain_shadows=u.Vector4(*SHADOW_GAIN), color_gain_highlights=u.Vector4(*LIGHT_GAIN),
                  bloom_intensity=BLOOM, bloom_threshold=BLOOM_THRESHOLD,
                  vignette_intensity=OFF, scene_fringe_intensity=OFF)
    values.update({'override_' + name: True for name in values})
    # Snapshot before mutation because the Python struct may reference the live volume.
    old = {name: describe(settings.get_editor_property(name)) for name in values}
    for name, value in values.items():
        settings.set_editor_property(name, value)
    volume.set_editor_property('settings', settings)
    saved = volume.get_editor_property('settings')
    for name, value in values.items():
        actual = saved.get_editor_property(name)
        record(GRADE + '.' + name, old[name], actual)
        check(name, actual, value)


def main():
    levels = u.get_editor_subsystem(u.LevelEditorSubsystem)
    actors = u.get_editor_subsystem(u.EditorActorSubsystem)
    need(levels.load_level(MAP), 'load ' + MAP)
    sun = find_or_spawn(actors, u.DirectionalLight, 'Sun', SUN_LOCATION)
    air = find_or_spawn(actors, u.SkyAtmosphere, 'SkyAtmosphere', PLANET_TOP)
    sky = find_or_spawn(actors, u.SkyLight, 'SkyLight', SKY_LOCATION)
    fog = find_or_spawn(actors, u.ExponentialHeightFog, 'HeightFog', FOG_LOCATION)
    cloud = find_or_spawn(actors, u.VolumetricCloud, 'Vento_Cirrus')
    volume = find_or_spawn(actors, u.PostProcessVolume, GRADE)

    apply(component(sun, u.DirectionalLightComponent), mobility=u.ComponentMobility.MOVABLE,
          atmosphere_sun_light=True, intensity=SUN_LUX, use_temperature=False,
          light_color=u.Color(*SUN_COLOR), light_source_angle=SUN_ANGLE, cast_shadows=True,
          dynamic_shadow_distance_movable_light=SHADOW_DISTANCE, dynamic_shadow_cascades=SHADOW_CASCADES,
          cascade_distribution_exponent=SHADOW_EXPONENT, cast_cloud_shadows=False)
    old = describe(sun.get_actor_rotation())
    rotation = u.Rotator(*SUN_ROTATION)
    sun.set_actor_rotation(rotation, False)
    record('Sun.rotation', old, sun.get_actor_rotation())
    check('Sun.rotation', sun.get_actor_rotation(), rotation)

    position(air, PLANET_TOP)
    apply(component(air, u.SkyAtmosphereComponent),
          transform_mode=u.SkyAtmosphereTransformMode.PLANET_TOP_AT_COMPONENT_TRANSFORM,
          rayleigh_scattering_scale=RAYLEIGH, mie_scattering_scale=MIE, mie_anisotropy=MIE_ANISOTROPY)
    capture = component(sky, u.SkyLightComponent)
    apply(capture, mobility=u.ComponentMobility.MOVABLE)
    # UE locks SourceType while real-time capture is active. Preserve the old HDRI asset.
    source = u.SkyLightSourceType.SLS_CAPTURED_SCENE
    if capture.get_editor_property('source_type') != source:
        apply(capture, real_time_capture=False, source_type=source)
    apply(capture, cubemap_resolution=SKY_RESOLUTION,
          intensity=SKY_INTENSITY, light_color=u.Color(*SKY_COLOR), real_time_capture=True)
    position(fog, FOG_LOCATION)
    apply(component(fog, u.ExponentialHeightFogComponent), enable_volumetric_fog=False,
          fog_density=FOG_DENSITY, fog_height_falloff=FOG_FALLOFF, start_distance=FOG_START,
          fog_max_opacity=FOG_MAX, fog_inscattering_luminance=u.LinearColor(*FOG_LIGHT))
    grade(volume)

    material = cirrus()
    apply(component(cloud, u.VolumetricCloudComponent), material=material,
          layer_bottom_altitude=CLOUD_BOTTOM, layer_height=CLOUD_HEIGHT,
          tracing_max_distance=CLOUD_TRACE, view_sample_count_scale=CLOUD_VIEW,
          reflection_view_sample_count_scale_value=CLOUD_REFLECTION,
          shadow_view_sample_count_scale=CLOUD_SHADOW,
          shadow_reflection_view_sample_count_scale_value=CLOUD_SHADOW,
          use_per_sample_atmospheric_light_transmittance=False)
    need(u.EditorAssetLibrary.save_loaded_asset(material, only_if_is_dirty=False), 'save ' + CLOUD_NAME)
    need(levels.save_current_level(), 'save ' + MAP)
    u.log('VENTO_LIGHTING_V2_OK')


main()
