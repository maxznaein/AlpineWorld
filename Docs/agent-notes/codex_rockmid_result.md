# Suncrest rock visibility · round 21

[Snow v7](../../Tools/import_vento_snow_v7.py) now predicts **74.8% rock on the three tower walls and 88.1% on steep playable walls** by surface area at rock alpha ≥ 0.5. Predicted sunlit bare rock is **sRGB (169, 151, 127)** on the towers. These are offline estimates. The saved UE material still needs v7 followed by [sparkle v1](../../Tools/apply_vento_sparkle_v1.py).

## Why r34 lost contrast

**The rock itself was too bright, and the distance fade mixed snow into even the steepest cliffs.** On tower faces ≥ 60°, the old graph still averaged 72–73% rock. Yet the central tower's simulated linear base colour there was (0.650, 0.610, 0.575), against powder (0.800, 0.871, 0.963). The revision gives (0.212, 0.185, 0.161) on those same faces. The playable wall lost contrast even though distance had almost no effect there.

I reconstructed round 18 from the [previous settings](codex_rockedge_result.md) and evaluated each stage. Values are area-weighted mean rock alpha, in percent. Each column includes all earlier stages.

| Walls | Smooth slope | With noise and red | With distance fade | With ledge snow |
| --- | ---: | ---: | ---: | ---: |
| Towers | 69.3 | 69.6 | 55.7 | 51.4 |
| Range | 42.8 | 43.7 | 35.3 | 32.4 |
| Playable | 64.7 | 66.3 | 66.3 | 61.2 |

The 1.5–3 km fade capped rock at 80%. Ledges cost another 4.3 points on the towers. Mip 7 of the AO source measured 0.750 mean and 0.121 standard deviation after box filtering. Its centred noise had little net effect. Normal averaging matters most on the range, where the median steep face is 54.4° but its wall vertices have a median of 42.7°. Tower vertex and face medians agree within 0.3°.

In the piste view, the central tower patch (1045,247)–(1071,290) went from (58,73,89) in r33 to (86,108,130) in r34. The left wall at (50,50)–(110,90) went from (29,37,45) to (64,82,97). In skier-third, the sunlit right wall at (1802,224)–(1818,236) went from (120,118,110) to (212,207,196). The lead's r35 stopgap still measured (188,185,174) there. Boxes give median sRGB with the second corner excluded. Both r35 views show bands crossing upright faces. The r34 first-person towers lack the separation between exposed faces and snowy aprons visible in both target WebPs.

## Measured geometry

I read the binary arrays from `SourceArt/Vento/SM_VentoMountain.fbx` and `SourceArt/Vento/MountainV3/SM_VentoBackdrop_v3.fbx`, reflected Y, decoded indexed corner colours and ran the two v4 reshape functions in memory. I retained the FBX normals and masks for the unchanged range. Tower walls span rings 12–117, including sloping shoulders and excluding the plinth and cap. For both terrain surfaces I defined steep walls independently of colour as faces ≥ 45° from horizontal. Vertex statistics count each incident vertex once. Slope uses acos of absolute normal Z.

| Vertex set | Count | Slope ° P10 / P50 / P90 | Red P10 / P50 / P90 | Red ≥ 0.90 |
| --- | ---: | --- | --- | ---: |
| Tower 0 | 44,520 | 39.2 / 69.2 / 86.1 | .087 / 1 / 1 | 74.0% |
| Tower 1 | 44,520 | 40.5 / 71.2 / 86.5 | .135 / 1 / 1 | 77.7% |
| Tower 2 | 44,520 | 33.6 / 65.2 / 85.4 | 0 / 1 / 1 | 67.0% |
| Range | 295,784 | 24.9 / 42.7 / 56.6 | 0 / .328 / .947 | 12.8% |
| Playable | 189,081 | 42.5 / 53.7 / 81.4 | .474 / .965 / 1 | 89.3% |
| Edited playable vertices excluding shelves | 178,442 | 44.3 / 54.7 / 82.0 | .900 / .977 / 1 | 100% |

## Revised graph and coverage

The slope ramp starts at 35°, just above the highest blue-painted vertex at 34.74°. It reaches full strength at 55°, near the edited wall median. Red ramps smoothly from 0.32 to 0.90 and brings full exposure forward to 44° on painted walls, close to their lower decile. Gentle surfaces stay snowy. The two oblique world-space noise fields shift the transition using interpolated normals and paint. No face-normal threshold or camera fade drives rock. Ledge snow can remove up to 55% on shoulders and falls smoothly to zero by 63°. Vertical beds retain subtle colour variation.

I evaluated the edited `rock_cover` with NumPy equivalents of the graph nodes. Each triangle contributed three equally weighted samples at permutations of (2/3, 1/6, 1/6), with interpolated position, normalized interpolated normal, colour and bilinear wrapped AO mip 7. I used the piste camera for the earlier distance fade and weighted samples by 3D triangle area. The last two columns measure area above each threshold. The first three report mean alpha including partial blends.

| Wall set | r34 | r35 | Revised | ≥ 50% rock | ≥ 90% rock |
| --- | ---: | ---: | ---: | ---: | ---: |
| Tower 0 | 51.5% | 61.2% | 75.6% | 75.3% | 69.1% |
| Tower 1 | 54.4% | 63.1% | 78.6% | 78.4% | 73.3% |
| Tower 2 | 46.2% | 56.1% | 68.5% | 68.2% | 61.7% |
| All towers | 51.4% | 60.7% | 75.1% | **74.8%** | 69.0% |
| Range | 32.4% | 53.2% | 62.7% | 63.8% | 46.2% |
| SM_VentoBackdrop_v4, towers and range | 32.9% | 53.4% | 63.0% | **64.1%** | 46.8% |
| SM_VentoMountain_v4 | 61.2% | 84.5% | 86.5% | **88.1%** | 75.7% |

Tower snow counts matched the saved v4 log exactly (4,828 / 5,730 / 7,321). The mountain's offline quad split produced 1,240,577 triangles versus 1,217,933 in the UE log. Switching every diagonal gave 1,224,435 triangles and changed area above 50% rock by less than 0.01 percentage point. These estimates cover LOD0 surfaces, including hidden faces. Screen coverage, reduced LODs, texture compression and imported colours may differ.

## Colour and checks

The measured linear cliff texture mean was (0.394, 0.363, 0.320). With 56% source, lift (0.51, 0.43, 0.37), gain 0.34, runoff depth 0.38 and strata depth 0.12, the sampled mean bare tower colour is (0.208, 0.181, 0.156). At 40,000 lux, bias −12.35, linearized sun (255,244,226) and assumed incidence × transmission of 0.70, I applied the UE 5.9 film curve per channel then sRGB. Predicted bare rock is **(169,151,127) towers, (170,152,128) range and (175,157,133) playable**.

For shade I interpolated in inverse-film space between r33 and r34 using the change in modelled steep-wall albedo. Expect roughly **(49,68,90)** on the right wall and **(64,79,96)** on the hazier central tower. The r34 skier-third shaded snow reference at (1010,400)–(1070,420) measured (61,94,129). Shade is less certain because the views include different sky visibility, haze and normal shading.

`python -m py_compile Tools/import_vento_snow_v7.py` passed. The mask stayed bounded. All sampled points with blue ≥ 0.02 on 61,723 piste-adjacent triangles stayed free of rock. The standalone piste and powder graphs and terrain snow layers are unchanged. A mocked graph passed first and repeat application of sparkle's groove and facet functions, preserving the rock alpha, vertex blue and emissive links.

No Unreal or Blender launch, asset writes, downloads, explicit material recompilation or commit. UE shader compilation and the revised appearance remain unverified. After v7 and sparkle, check for `VENTO_SNOW_V7_OK` and `VENTO_SPARKLE_V1_OK` and compare the same patches.
