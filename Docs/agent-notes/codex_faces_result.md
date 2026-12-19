# Round 19 · Vento crowd materials

Delivered `Tools/upgrade_vento_people_mats.py` for the UE 5.9 editor. Unreal stayed closed, so the project assets and renders are unchanged. The script expects the existing crowd from `place_vento_people.py`. Running placement again restores V2, so apply the upgrade after placement.

## What the script changes when run

- Imports four sRGB face albedos and two detail normal maps into `/Game/AlpineWorld/Characters/Crowd/Textures`. Nylon and knit use normal-map compression, linear sampling and flipped green. It reuses each person's existing UV1 bake.
- Creates or rebuilds `Materials/M_PplV3` with skeletal mesh usage enabled. It snapshots the current `Color` of each instance before rebuilding, reparents the existing assets, reads back the parameters and saves each instance. It leaves V2, meshes, animations and levels alone.
- Uses untiled UV0 for faces. The source generator writes the head coordinates into UV layer 0 and creates a separate bake layer. On Skin, `UseFace = 1` selects the painted face multiplied by the person's linearized `SkinTint`. The original V2 skin colour stays available with the switch off. H uses the dark beard, K the grey beard, four people use M and eight use F.
- Adds the UV0 detail normal's scaled XY to the UV1 bake and normalizes the result. A small colour variation follows the weave. Jacket and pants also use the blue vertex channel for fold shading. A Fresnel term lifts fabric edges in base colour so they still respond to scene lighting.
- Mixes the manifest lens tint into the existing lens colour to break up V2's common tan. The mirrored finish depends on scene reflections.

Each saved instance gets a `VENTO_PPL MI_…` log line. Expect 135 lines, a count summary and finally `VENTO_PEOPLE_MATS_OK`. Errors raise and stop the run. Earlier saves persist if a later step fails.

## Starting values to tune at 3–10 m

| Surface | Roughness | Detail XY gain | Fresnel lift |
| --- | ---: | ---: | ---: |
| Jacket | 0.54 | 0.70 | 0.085 |
| Pants | 0.67 | 0.55 | 0.060 |
| Glove | 0.58 | 0.38 | 0.035 |
| Pack | 0.70 | 0.65 | 0.075 |
| Beanie | 0.89 | 0.55 | 0.120 |

- Nylon repeats twice per UV0 unit for a nominal 0.25 m tile. Knit repeats five times. If the weave shimmers in motion, reduce `DetailStrength` and `WeaveTone` (0.10). Check `FoldShade` (0.22) on the red jacket. A white vertex channel leaves folds unshaded.
- The rim exponent is 3.5. Reduce `RimStrength` if dark garments show pale outlines against snow. Check helmet roughness 0.32 against the beanie, and skin roughness 0.49 in sun and shade.
- Lens metallic is 0.95, roughness 0.075 and tint mix 0.80. Check for a readable sky/snow reflection before tuning the tint. Raise roughness if highlights flicker.

## Verification and limits

`py_compile` passed with UE 5.9's bundled Python 3.13. The manifest matched all 135 on-disk instance filenames across 14 people. All 14 baked texture assets were present and all six shared PNGs passed file checks.

An in-memory editor API stand-in exercised an initial upgrade and a rerun. Both preserved synthetic colour overrides and assigned the expected bakes, 14 faces, 14 mirrored lenses, 43 nylon slots and four knit hats (D, H, I, K). A simulated instance save failure raised before the success marker.

I compared the supplied r33 skier and r31 station views with both target images. The people occupy much less of the frame than in the references. No new render was made. Actual editor import, graph compilation, saved overrides after reload, UV and tangent alignment, vertex colour availability, reflection quality and the 3–10 m appearance remain unverified. The face switch is a scalar blend, so the shader may still sample unused textures. This pass adds no facial geometry or moving cloth folds.
