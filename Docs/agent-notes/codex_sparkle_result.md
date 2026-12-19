# Suncrest glow, snow and chase camera

## Paste into `Tools/render_vento_shots.py`

Replace the existing `skier_third` entry with this line. The shot script is unchanged.

```python
         ('skier_third', (94500, -865, -20958), (-6, 0, 0), (-15, 142)),
```

`Tools/place_vento_people.py` places `Vento_Person_0_A_ManCarver` at yaw 0, facing downhill along +X. I found one matching pair of doubles for X and Y in the saved `L_Suncrest.umap`. The XYZ triple reads (94900, -945, -21118.295) cm. I moved back 400 cm, right 80 cm and up 160 cm from the actor origin, rounding Z to whole centimetres. The lateral offset leaves the skier just left of centre. Looking straight downhill at shoulder height about 120 cm above the origin gives pitch `atan2(120 - 160.295, 400) ≈ -5.75°`. Roll stays level and the shot keeps its sun rotation. The reference faces the skier. I followed the requested rear chase direction.

**Check camera clearance first.** Row 945 of `../Kit/AlpineWorld-Kit/strip.json` interpolates to Z ≈ -20971.85 at Y = -865. The camera is 1.60 m above the hero origin but only **14 cm above the uphill snow**. Check for near-plane clipping and any in-game eye offset.

## Apply after the snow and lighting jobs

`Tools/apply_vento_sparkle_v1.py` loads Suncrest, patches the two existing materials, updates the grade and sun, then saves both assets and the level. Rerunning updates the tagged nodes. Reapply after an importer rebuild or a lighting reset. The script logs old and new values and emits `VENTO_SPARKLE_V1_OK` only after successful saves.

- **Snow.** `Tools/import_vento_snow_v6.py` builds both graphs. Its `surface('Piste')` assembles the name `M_VentoPisteV2`. The patch keeps the strip's tangent-space normals and the terrain's world-space normals. Terrain coverage uses the existing roughness blend's rock alpha and vertex blue, giving powder weight `(1 - rock) × (1 - piste)`.
- **Glints.** Each 25 mm world XY cell has one jittered grain with a fixed normal, 0.6–1.6 mm diameter and 0.09–0.16 facet roughness. A soft half-vector gate follows the live atmosphere sun. The shader filters subpixel area across neighbouring cells and fades to the original normal and roughness from 5 to 14 m. Grazing footprints fade earlier when unresolved. Back-facing slopes lose the effect. Direct specular lighting handles cast shadows. The patch leaves emissive untouched.
- **Grooves and glow.** In the lower centre of `r32_piste.png` (25–75% across, 85–95% down), median sRGB was (226, 225, 220). The first-person reference's mixed sun/shade patch measures (179, 181, 204), so I used it to judge contrast across the shadow boundary. The script darkens groomed troughs by at most 8% before the powder edge blend. Manual bias moves from -11.85 to -12.35 EV. Bloom intensity rises from 0.24 to 0.38 and threshold from 1.6 to 2.2 to limit spill onto snow. Sun diameter is 0.60°, source soft angle 0.45°, lens flare off. Sun lux stays unchanged.

## Verification

`python -m py_compile Tools/apply_vento_sparkle_v1.py` passed. The installed DXC compiled the three custom HLSL variants in standalone SM6 pixel shader wrappers. A CPU check across 100 m² and five view elevations gave 15.5–16.6 candidates/m² above half alignment weight, before filtering and occlusion. Mock graph tests using the v6 and v7 builder functions passed first and repeat application, including reuse of the rock mask and preservation of emissive.

Unreal was not launched. Editor property bindings, material translation, saves and final framing remain unverified. In a rendered downhill pan, check highlight headroom, the disc halo, groove contrast, sparkle stability and fade. In cast shade, check for residual sky reflections from the altered facets. The material has no direct shadow-map read. No spray effect was added.
