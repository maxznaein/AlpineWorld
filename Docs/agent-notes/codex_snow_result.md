# Vento snow V3 handoff

All 20 PNGs are in SourceArt/Vento/SnowV3. Each of PowderOffPiste, GroomedPiste, LimestoneRock and SnowOnRock has 2048 square _BaseColor, _NormalGL, _Roughness and _Sparkle maps. Use sRGB for colour only. Normals are tangent-space OpenGL. Flip green once for a DirectX convention. Sparkle gives sparse candidate facets for view-dependent highlights.

- PowderOffPiste covers 8 m square. Lower roughness marks crust.
- GroomedPiste covers 5.12 m square with ridges along V. Keep U at that scale for 8 cm pitch.
- SkiTracks_BaseColor and SkiTracks_NormalGL are separate 1024 x 4096 RGBA decal maps covering 2.56 x 10.24 m. Use colour alpha for both if normal compression drops alpha. Clamp UVs. Preview alignment uses the left half of the piste repeated twice along V.
- LimestoneRock uses the local marble_cliff_03 4K diffuse, AO, displacement, DX normal and roughness scan. _Cavity is white in recesses. SnowOnRock_Dusting is white where snow settles. Match UVs with image top uphill. SnowOnRock_NormalGL already incorporates the cliff relief, so blend by mask. On rotated faces account for world slope separately.

## Review

Compared all three references, nine Bormio stills and r7_rocks_station in Previews/References.jpg. Pass1 had wave-like bands. Pass2 broke them up and increased drift relief. Pass3 added worn lanes, tighter crescents and steeper drift shoulders. Pass4 tuned fine slopes and crust sparkle at full resolution. See Check4.jpg for the Bormio foreground comparison, Materials.jpg for ledges and track detail, Tracks.jpg for the complete curve. Earlier preview sheets are retained snapshots.

Rebuild the final pass and checks from the project root in cmd.exe with
`start "" /affinity FFFF /wait /b python Tools/make_vento_snow_v3.py`.
Append refs to regenerate the reference sheet only.

Reopened all PNGs. Dimensions passed. Normal length error below 0.007. Dominant piste frequency measured 64 cycles. Corrected a faint alpha residue and verified all four decal borders are transparent with opaque interiors. Mean wrap differences across both axes ranged from 0.54 to 1.34 times ordinary neighbour differences across the 18 tiles. No large seam spikes.

NumPy previews use a fixed light and cool sky fill. The photos show distant terrain, so close grain and ripple scale are estimates. The target's moving glints, cast shadows, perspective and spray need scene lighting or effects. Repetition can show on long runs, especially the cliff fractures. Tracks simulate depth with shading. No Unreal launch, material edits, downloads or commit.
