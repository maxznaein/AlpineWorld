# SnowKit round 11

[Final field](../../SourceArt/Vento/SnowKit/preview_6_field.png) · [Ski tracks](../../SourceArt/Vento/SnowKit/preview_5_tracks.png) · [Look spec and placement](../../SourceArt/Vento/SnowKit/snow_look_spec.md) · [Per-file measurements](../../SourceArt/Vento/SnowKit/stats.json)

Built 31 snow meshes in ten families, each at three resolutions. [The generator](../../Tools/make_vento_snowkit.py) and all 93 FBXs, 11 Cycles PNGs, the shading spec and stats are local. The outputs are in `SourceArt/Vento/SnowKit/`. Unreal stayed closed. No SnowV4 edits, downloads or commit.

![Low sun across a bank, scoured drift and capped boulders](../../SourceArt/Vento/SnowKit/preview_6_field.png)

## Files and budgets

Each row names a base `.fbx`. Append `_LOD1` or `_LOD2` before the extension for the two lighter versions. The three sets total 739,316, 374,324 and 172,776 triangles respectively. Footprints are full-detail local bounding boxes in metres, including buried edges. Track widths include the bend. Z is relative to the placement plane.

| File stem | X × Y (m) | Z range (m) | Base tris | LOD1 | LOD2 |
| --- | ---: | ---: | ---: | ---: | ---: |
| SM_Drift_Long_A | 6.00 x 2.55 | -0.044 to 0.458 | 26496 | 12480 | 5280 |
| SM_Drift_Long_B | 8.50 x 3.95 | -0.046 to 0.668 | 26496 | 12480 | 5280 |
| SM_Drift_Long_C | 11.00 x 3.45 | -0.042 to 0.573 | 26496 | 12480 | 5280 |
| SM_Drift_Long_D | 14.00 x 4.84 | -0.045 to 1.030 | 26496 | 12480 | 5280 |
| SM_Drift_Mound_A | 1.00 x 0.81 | -0.028 to 0.201 | 19208 | 9248 | 3872 |
| SM_Drift_Mound_B | 1.85 x 1.29 | -0.028 to 0.384 | 19208 | 9248 | 3872 |
| SM_Drift_Mound_C | 2.90 x 2.30 | -0.027 to 0.570 | 19208 | 9248 | 3872 |
| SM_Drift_Mound_D | 4.00 x 2.68 | -0.029 to 0.757 | 19208 | 9248 | 3872 |
| SM_BankPiste_A | 4.00 x 1.36 | -0.034 to 0.372 | 17428 | 11316 | 6296 |
| SM_BankPiste_B | 4.00 x 1.36 | -0.073 to 0.433 | 17428 | 11316 | 6296 |
| SM_BankPiste_C | 4.00 x 1.36 | -0.087 to 0.463 | 17428 | 11316 | 6296 |
| SM_BankPiste_D | 4.00 x 1.36 | -0.042 to 0.451 | 17428 | 11316 | 6296 |
| SM_TreeWell_A | 2.54 x 2.54 | -0.169 to 0.455 | 24640 | 12096 | 5032 |
| SM_TreeWell_B | 3.60 x 3.18 | -0.173 to 0.467 | 24640 | 12096 | 5032 |
| SM_TreeWell_C | 4.82 x 3.82 | -0.171 to 0.506 | 24640 | 12096 | 5032 |
| SM_RockSnowCap_A | 1.76 x 1.98 | 0.443 to 1.658 | 24016 | 11448 | 5624 |
| SM_RockSnowCap_B | 1.69 x 1.91 | 0.688 to 1.880 | 24016 | 11448 | 5624 |
| SM_RockSnowCap_C | 2.38 x 2.15 | 0.148 to 1.340 | 24016 | 11448 | 5624 |
| SM_RockSnowCap_D | 1.76 x 1.36 | 0.411 to 1.433 | 24016 | 11448 | 5624 |
| SM_SnowShelf_A | 3.00 x 0.85 | -0.173 to 0.180 | 25340 | 10836 | 4872 |
| SM_SnowShelf_B | 4.50 x 1.09 | -0.225 to 0.223 | 25340 | 10836 | 4872 |
| SM_SnowShelf_C | 6.00 x 1.52 | -0.288 to 0.361 | 25340 | 10836 | 4872 |
| SM_SastrugiPatch_A | 6.00 x 6.00 | -0.023 to 0.357 | 29304 | 15552 | 7448 |
| SM_SastrugiPatch_B | 6.00 x 6.00 | -0.023 to 0.465 | 29304 | 15552 | 7448 |
| SM_SastrugiPatch_C | 6.00 x 6.00 | -0.023 to 0.310 | 29304 | 15552 | 7448 |
| SM_Cornice_A | 10.00 x 2.99 | -0.576 to 0.597 | 25340 | 10836 | 4872 |
| SM_Cornice_B | 10.00 x 3.88 | -0.763 to 0.757 | 25340 | 10836 | 4872 |
| SM_SnowChunks | 1.45 x 1.15 | -0.065 to 0.189 | 15360 | 9600 | 3840 |
| SM_SkiTrackStrip_A | 20.00 x 2.00 | -0.004 to 0.057 | 28944 | 16544 | 7616 |
| SM_SkiTrackStrip_B | 20.00 x 3.48 | -0.005 to 0.059 | 28944 | 16544 | 7616 |
| SM_SkiTrackStrip_C | 20.00 x 2.76 | -0.005 to 0.057 | 28944 | 16544 | 7616 |

## Checks

- Blender 5.3.1, metric scene, positive Z up, global scale 1 and `FBX_SCALE_ALL`. Checked all binary FBX headers for UpAxis 2, sign +1 and UnitScaleFactor 100 cm. Read every export back into Blender and checked for one object, identity transform, exactly one `M_Snow` slot, a single `UV0`, nonzero triangle areas, 2,000–30,000 triangles and decreasing counts per level. Compared UV triangle areas with the largest axis projection in square metres.
- Compared all 45 YZ vertices at every joining bank end across variants and detail levels, with 1 µm absolute tolerance plus NumPy's default relative tolerance. Checked both free ends below grade. C starts the bank, A and B continue it and D ends it. Their centres are spaced 4 m apart.
- Caps were sampled from the corresponding Vento boulder FBXs by interior ray casts, then smoothed and tucked into the rock. Checked all four against their hosts in the [caps and wells view](../../SourceArt/Vento/SnowKit/preview_5_lineup.png). Cap C follows the larger rock C. Scale the pair together to fit smaller spaces.
- PowerShell Start-Process, ProcessorAffinity 0xFFFF, 16 threads, Cycles CPU, 960 × 540. Each preview imports the base FBXs. The combed surface, support blocks, trunk placeholders, shaders and lighting are preview aids. See the [aggregate close-up](../../SourceArt/Vento/SnowKit/preview_5_detail.png), [crest](../../SourceArt/Vento/SnowKit/preview_5_crest.png) and [ledge test](../../SourceArt/Vento/SnowKit/preview_5_shelf.png).

## Visual review

Compared the field passes side by side with the first-person, Suncrest piste and third-person targets, with the r13/r15 renders and RealSnow photos as baseline references.

1. [Pass 1](../../SourceArt/Vento/SnowKit/preview_1_field.png) showed gray shade, a heavy background shadow and an overly smooth join.
2. [Pass 2](../../SourceArt/Vento/SnowKit/preview_2_field.png) introduced blue sky fill and opened the light angle. The bright lee slopes revealed vertical streaking.
3. [Pass 3](../../SourceArt/Vento/SnowKit/preview_3_field.png) reduced the high-frequency bend on the crest, carried aggregate across the bank joints and added grain. Fine noise was too even across the shade.
4. [Pass 4](../../SourceArt/Vento/SnowKit/preview_4_field.png) added smaller wind ribs and toe mounds around the rocks and reduced the grain strength. Some glints still looked self-lit.
5. [Pass 5](../../SourceArt/Vento/SnowKit/preview_5_field.png) used light-responsive facets and a combed foreground. Lowered the paired rocks and caps into the snow to seat them.
6. [Pass 6](../../SourceArt/Vento/SnowKit/preview_6_field.png) deepened the blue fill, softened the direct intensity and added a second scale of debris. The same open-shade screen patch (x 215–268, y 172–200) moved from median sRGB (152,160,179) in pass 5 to (133,145,175). Camera framing also changed slightly. The first-person target has some darker blue pockets.

## Remaining differences

The preview has more uniform grain and cleaner track edges than the Bormio photos. The comb is more regular than the cut-up surface in the targets. It lacks moving powder, vegetation shadows and the resort's reflected light. Glints are exaggerated for stills. Their temporal stability, the proposed Unreal material, Nanite simplification, collision and in-engine placement remain untested.

The terrain overlays have open buried edges. Fit them to local slopes, particularly the 20 m tracks. A solid terrain surface limits visible depth in tree wells. The caps share the boulder pivots and need their matching rocks. LODs are separate source files, with smaller clods progressively omitted on the banks. Test transitions in the destination scene.
