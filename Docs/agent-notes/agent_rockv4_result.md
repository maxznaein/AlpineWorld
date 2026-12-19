# RockV4: Dolomite cliff, snow-on-rock, scree, boulders, cliff slabs

Generator: `Tools/make_vento_rockv4.py`. It is a single file: the textures use numpy and OpenCV under system Python, and the meshes and previews use Blender 5.3. The file is 807 lines, over the 800-line soft limit, because the agent owns only this one file. Every output is in `SourceArt/Vento/RockV4`. Unreal was not launched, and nothing was imported into Unreal.

    python Tools/make_vento_rockv4.py textures      # 2048 maps + numpy previews
    python Tools/make_vento_rockv4.py metrics       # vs SnowV3/LimestoneRock
    blender -b --factory-startup --python Tools/make_vento_rockv4.py -- meshes | verify | render

(Blender was run through PowerShell `Start-Process` with ProcessorAffinity 0xFFFF.)

## Files and expected UV scale

| Set | Files | Tile | Unreal coords |
|---|---|---|---|
| Dolomite cliff | `DolomiteCliff_{BaseColor,NormalGL,Roughness,AO,Height}.png` | 8 m | WorldPosition(cm) x 0.00125, or UV0(m) x 0.125 |
| Snow on rock | `SnowOnRock_Mask.png` (L8). `SnowOnRock_Channels.png`: R = mask, G = up-facing term, B = crack term | 8 m (same UV as the cliff) | same as the cliff |
| Scree / talus | `ScreeTalus_{BaseColor,NormalGL,Roughness,AO,Height}.png` | 4 m | WorldPosition(cm) x 0.0025, or UV0(m) x 0.25 |

* All maps are 2048x2048 and tile seamlessly; every feature is FFT-periodic or wraps.
* BaseColor is sRGB. The other maps are linear.
* Height is a 16-bit PNG in which 0..1 covers 0.418 m for the cliff and 0.309 m for scree (see `*_Height_range_m.txt`).
* NormalGL: G > 0 faces the top of the image, which is world up on a cliff.
* BaseColor is already calibrated pale cream-grey, mean sRGB (166, 161, 152) for the cliff. Remove the `vec(.80,.68,.54)` tint in `M_VentoTerrain`; that multiply is a large part of the current flat tan look.
* To switch the material to V4, change the Rock period from 6 to 8 m in `import_vento_snow_v3.py` and point the file names at RockV4.

**Probable existing bug (not my file).** `import_vento_snow_v3.py` imports NormalGL maps with `flip_green_channel=False`, then sends G to bitangent (0,0,-1) for X/Y projections and (0,1,0) for the Z projection. With V = -z, GL green points toward +Z (X/Y projections) and -Y (Z projection). As a result, the vertical slope of every rock and snow normal is inverted: ledges shade as if lit from below. To fix it, negate G there or set `flip_green_channel=True`. I have not tested this in Unreal.

## SnowOnRock: Unreal node recipe

The mask is a priority map: 1 means the texel holds snow first (ledge tops, bedding notches, joints, upward-facing facets) and 0 means it never does (drip lips, overhang undersides). It is rank-equalised, so on a vertical face the snow covers about SnowAmount - 0.06 of the area.

* `M` = SnowOnRock_Mask, sampled with the same triplanar coordinates and weights as the Rock layer.
* `Nz` = world normal Z. In `M_VentoTerrain` use `mask(n,'z')` (the DDX/DDY geometric normal). On meshes use `VertexNormalWS.z`. Do not use PixelNormalWS, because that creates a loop.

Nodes:

1. T1 = Multiply(Add(Add(M, Param SnowAmount = 0.3), -1), 8)
2. T2 = Multiply(Saturate(Multiply(Subtract(Nz, 0.55), 3)), 2): flat tops are fully white.
3. T3 = Multiply(Min(Nz, 0), 4): no snow under overhangs.
4. S = Saturate(T1 + T2 + T3)

Use Lerp(rock, snow, S) for BaseColor, Roughness and Normal (renormalise the Normal after the lerp). In `M_VentoTerrain`, use `rockf * (1 - S)`.

The Blender previews implement exactly this formula with A = 0.30.

## Meshes

Verified by re-importing every FBX in Blender (`-- verify`: all 16 OK).

| Mesh | LOD0 tris | LOD1 tris | Size m (x,y,z) |
|---|---:|---:|---|
| SM_VentoBoulderV4_A | 9,000 | 2,250 | 1.20 x 0.90 x 0.80 |
| B | 12,000 | 3,000 | 1.62 x 1.41 x 1.17 |
| C | 14,000 | 3,500 | 2.06 x 1.58 x 1.10 |
| D | 16,000 | 4,000 | 2.45 x 1.73 x 1.31 |
| E | 18,000 | 4,500 | 2.64 x 2.25 x 1.96 |
| F | 19,500 | 4,874 | 3.05 x 1.92 x 1.83 |
| SM_VentoCliffSlabV4_A / B / C / D | 20,000 each | n/a | 8.0 wide x 5.2-6.6 deep x 6.3-9.8 tall |

* All meshes export with FBX_SCALE_ALL in metres and have one slot, `M_Rock`.
* The origin is at the bottom centre of the bounding box (min Z = 0).
* UV0 is a dominant-axis planar projection with 1 UV = 1 m. The median measured UV area per projected m² is 1.000.
* Sharp edges are split above 38 degrees on boulders and 45 degrees on slabs.
* LOD1 files (`*_LOD1.fbx`) keep the LOD0 pivot, so their own minimum Z sits 0 to 3 cm above zero.

**Boulders.**

* Shape: a box trimmed by 6 to 9 random fracture planes, then sharp-remeshed.
* Surface detail: tilted bedding with notched bedding lines, two scales of facet planes with about 20% open cracks, and 18 to 34 conchoidal chips on the hull edges. The result is decimated to the target triangle count.

**Slabs.**

* Construction: an open-back height sheet facing -Y.
* Geometry: dipping beds whose 0 to 1 m outward offsets give ledges and overhangs, through-going joints, large oblique fracture planes, and broad bulges.
* Edges: the sides and a jagged crest fold 1.2 m or more back into the mountain, so sink them into the terrain.

## Verification

Seam: wrap-edge difference divided by mean adjacent-pixel difference, where about 1 means seamless. Coherence: structure tensor at 16 px; flutes score high. AC peak: highest normalised autocorrelation beyond 48 px, which measures repetition.

| Set | seam colour / normal | normal length mean (p1) | anisotropy | local coherence | AC peak lum / nx |
|---|---|---|---|---|---|
| V3 LimestoneRock | 0.991 / 1.177 | 1.000 (0.9955) | 0.097 | 0.524 | 0.490 / 0.393 |
| V4 DolomiteCliff | 1.030 / 0.947 | 1.000 (0.9955) | 0.064 | 0.227 | 0.269 / 0.225 |
| V4 ScreeTalus | 0.971 / 1.003 | 1.000 (0.9953) | 0.012 | 0.221 | 0.130 / 0.097 |

**Iteration log.** I compared the previews with `target_first_person`, `target_suncrest_piste` and the Bormio photos:

1. Horizontal carpet streaks: the anisotropic noise axis was inverted.
2. Crazy-paving facets.
3. Vertical flutes from un-band-limited noise.
4. Masonry look, from thin beds and staggered per-bed joints. Fixed with massive beds and through-going joints.
5. Crackle net. Fixed by fading the small facets out at their cell borders.
6. Snow too sparse and speckled. Fixed with rank equalisation and clumping.
7. Scree looked like paving. Fixed with domed and sunk stones.
8. Flat-topped slabs. Fixed with a jagged folded crest and fracture planes.
9. Repeated tiles on slabs. Fixed with world box projection.

Previews are in `SourceArt/Vento/RockV4/Previews`:

* Numpy shading: `cliff_shaded_lowsun`, `cliff_snow_30` / `_55`, `cliff_2x2_shaded`, `scree_shaded_lowsun`.
* Cycles CPU, 960x540, sun at about 13 degrees: `render_cliff`, `render_ledges`, `render_boulders`.

## What still differs from the targets

* **Wide view.** The slab wall still reads somewhat blocky and stacked: regular bed steps and rectangular blocks. The close-up (`render_ledges`) is the convincing view.
* **Distant towers.** The slabs are near-piste detail and do not change the distant towers. Their regular flutes come from MountainV3 geometry, which needs a mesh change by its owner.
* **Lighting.** The previews are cooler and greyer than the warm cream-orange towers in the targets. They use a flat blue world, not a sky model, and no haze.
* **Scree.** Only the numpy shading shows scree clearly. In the Cycles previews the ground is mostly preview snow, and scree was not shown in a cliff-base layout.
* **Slab artefacts.** Small stair-step aliasing shows on a few diagonal ledges, from the 4 cm grid before decimation.
* **Tile repetition.** An 8 m tile on UV0 repeats identically across slabs. Use world-aligned triplanar coordinates, or an offset per instance.
* **Not checked:** Unreal import, the in-engine look, performance, collision and vegetation. No vegetation or lichen geometry was made; lichen exists only as specks in BaseColor.
