# Suncrest lighting v2

**Lead action before rendering** — In [render_vento_shots.py, lines 24–27](../../Tools/render_vento_shots.py#L24-L27), change the final sun tuple from `(-15, 134)` to `(-15, 142)` for `target_piste_to_base`, `piste_corduroy_close`, `skier_third` and `fp_eye_height`. Keep the camera rotations, `set_sun` and `r.DefaultFeature.AutoExposure 0` as they are. The volume overrides the project exposure default. I left the shot script unchanged. Without this edit those four shots rotate the saved sun back behind the ridge.

I estimated the horizon by intersecting the source mountain and V3 backdrop FBX mesh edges with vertical planes toward the sun. At the piste camera the ridge rises about **17.9°** at yaw 134° and **10.7°** at yaw 142°. The new direction keeps the sun 15° high, front-left, with about 4° of terrain clearance. This estimate excludes trees, buildings and game LODs.

## Visual comparison

In `r29_piste_people.png` the foreground lies in a continuous shadow. In `r28_station_up.png` sunlit snow is already near the target. Median display luma in the lower-left patch (8–32% across, 82–97% down) is **116/255** and **229/255** respectively. Raising exposure across both views would risk losing the station snow detail.

The first-person and third-person targets show left-side rim light, bright grooves and small highlights. The Suncrest piste concept has distinct blue cast shadows and progressively paler ridges. The RealSnow frames and Bormio photos show cool open shade, warm exposed rock and long stretches of clear sky with occasional high streaks. The grade reduces the previous blue tint and preserves cool shade. Bloom can spread existing glints. Their number and sharpness still depend on the snow normals and roughness.

## Apply

Run from the project root in Command Prompt.

```bat
Docs\agent-notes\run_ue.cmd C:\AlpineWorld\Unreal\Tools\apply_vento_lighting_v2.py vento_lighting_v2
```

[apply_vento_lighting_v2.py](../../Tools/apply_vento_lighting_v2.py) loads `L_Suncrest`, reuses actors by class and creates missing ones. Multiple matches stop the run to avoid editing the wrong actor. The script saves a dedicated cloud material instance at `/Game/AlpineWorld/Mountains/Vento/Suncrest/MI_Vento_HighCirrus`, then saves the level. The instance isolates the engine material’s blue cirrostratus channel, its closest high, thin profile. No engine asset is edited. The skylight uses real-time scene capture in game. The commandlet does no explicit capture or material recompilation.

Check `Saved/Logs/vento_lighting_v2.log` for `VENTO_LIGHT` old/new lines and the final `VENTO_LIGHTING_V2_OK`. The 3 km cascade range applies on the conventional shadow path. The project enables virtual shadow maps by default, so check the actual piste shadows in game.

## Five first-render adjustments

| Setting | Direction |
|---|---|
| `SUN_ROTATION` yaw 142° | If terrain still shades the piste, try 144–146°. Move toward 140° to shift the disc farther left. Mirror changes in the four shot tuples. |
| `EXPOSURE_BIAS` −11.5 EV | Measure diffuse sunlit snow away from glints. Aim for 217–235/255 (85–92%) with groove detail. Raise by 0.25 EV if too dark, lower by 0.25 EV if whites flatten or channels clip. |
| `SKY_INTENSITY` 1.4 | Raise by 0.1 for blocked skiers or deep shade. Lower by 0.1 if cast shadows lose definition. |
| `FOG_DENSITY` 0.0013 | Raise toward 0.0016 if ridges merge. Lower toward 0.0010 if the station looks veiled. |
| `CLOUD_COVERAGE` −0.28 | Move toward −0.20 if the sky stays empty, toward −0.35 if streaks join into a sheet. |

## Verification and limits

`py_compile` passed. An in-memory mock exercised creation, repeated runs, switching from an HDRI, grade overrides, logging and failures for duplicate actors, a missing cloud parameter and a failed level save. I did not run Unreal or change the map. Persistence, capture in offscreen game mode, cloud visibility and cost, shadow quality, exposure, clipping and sparkle still need a render. Check chalet windows too, since fixed emissive materials may appear dimmer at daylight exposure.

All 66 distinct property names have corresponding native names in the installed 5.9 headers after normalizing spelling. The Python bindings were unavailable outside Unreal. These are the names to verify at runtime, including the less familiar ones and those without a confirmed project write.

| Object | Python properties |
|---|---|
| Directional light | `cast_shadows`, `cast_cloud_shadows`, `cascade_distribution_exponent`, `use_temperature` |
| Sky atmosphere | `transform_mode`, `rayleigh_scattering_scale`, `mie_scattering_scale`, `mie_anisotropy` |
| Sky light | `source_type`, `cubemap_resolution`, `real_time_capture` |
| Height fog | `fog_inscattering_luminance`, `fog_height_falloff`, `fog_max_opacity`, `start_distance`, `enable_volumetric_fog` |
| Cloud and material instance | `material`, `parent`, `layer_bottom_altitude`, `layer_height`, `tracing_max_distance`, `view_sample_count_scale`, `reflection_view_sample_count_scale_value`, `shadow_view_sample_count_scale`, `shadow_reflection_view_sample_count_scale_value`, `use_per_sample_atmospheric_light_transmittance` |
| Volume | `enabled`, `blend_weight` |
| Post-process settings | `auto_exposure_method`, `auto_exposure_apply_physical_camera_exposure`, `film_shoulder`, `color_gain_highlights`, `bloom_threshold`, `scene_fringe_intensity` |
| Corresponding flags | `override_auto_exposure_method`, `override_auto_exposure_apply_physical_camera_exposure`, `override_film_shoulder`, `override_color_gain_highlights`, `override_bloom_threshold`, `override_scene_fringe_intensity` |

Also untested in Python are `SkyAtmosphereTransformMode.PLANET_TOP_AT_COMPONENT_TRANSFORM`, `SkyLightSourceType.SLS_CAPTURED_SCENE` and `AutoExposureMethod.AEM_MANUAL`. The installed cloud asset contains `Layout_CloudType`, `Cloud_GlobalCoverage` and `Cloud_GlobalDensity`. The script checks parameter availability and reads back the values before saving.
