# Suncrest: what is built, what is left

Built by `Tools/setup_suncrest.py` (headless, re-runnable):
- Folders `/Game/AlpineWorld/{Mountains/Vento/Suncrest, Materials, UI, Data}`
- Map `L_Suncrest`: Sun (movable, 2 shadow cascades, 120 m), SkyAtmosphere, SkyLight (real-time), HeightFog, PlayerStart at (0,0,200) cm
- `M_Snow` (flat colour + roughness), `WBP_RunHUD` (empty widget asset)

Terrain data (checked): `..\Kit\UE5-Kit-Snow06\` from AlpineWorld-Snow-06.zip.
`verify.py` result: 1021 centreline points, max elevation error 0.0255 m.
Centreline end: 1020 m downhill, -228.27 m → 102000 cm / 228.28 m drop.

## A. Landscape from heightmap (works now, editor window)
1. Open `L_Suncrest`. Landscape mode → Manage → Import from file → `Suncrest-height16.png`.
2. Section size 63 quads, 2×2 sections/component, 8×2 components → 1009 × 253 vertices. Resampling/fit off.
3. Scale X 112.5, Y 112.5, Z 100. Location so the first vertex is at (-5400, -14175) cm and zero height at Z -10000
   (if the pivot is the centre: (51300, 0, -10000)).
4. Material: assign `M_Snow`. Piste layer later from `Piste-mask8.png` (sRGB off, mask compression).
5. Check: trace down at (0,0) → ~0 cm; at (102000, -21.49) → ~ -22827 cm. Flag centre errors >10 cm.

## B. SM_Suncrest.fbx (when AlpineWorld-Kit.zip arrives)
1. Extract the zip to `C:\Users\Maxna\AlpineWorldUnreal\Kit\AlpineWorld-Kit\`.
2. Import `SM_Suncrest.fbx` into `/Game/AlpineWorld/Mountains/Vento/Suncrest`, Import Uniform Scale 1.0, no auto LOD changes.
3. Verify bounds: X extent ≈ 102000 cm (compare against the Landscape/CSV above).
4. Static Mesh editor → Collision Complexity = Use Complex Collision As Simple; trace at the start and finish points.
5. Gates: import the Kit's gates CSV and check 15 gates against the web game (Suncrest Vento: 15 gates, 1045, 228.28046).
   Use either the Landscape or the FBX as the ground, not both overlapping.
