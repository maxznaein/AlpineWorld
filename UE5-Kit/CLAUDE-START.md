# AlpineWorld UE5 • Phase 1 • Vento / Suncrest

## Claude Code brief

Build one repeatable lap. Start at Suncrest’s sunny upper station, descend through changing snow, brake in a protected run-out, board a return chair and unload for the next run. The skier must feel convincing on grey terrain before art goes in. Keep the browser game separate. Target Windows, PC VR and a native phone build. Treat standalone VR as a separate mobile-class profile. Defer consoles, multiplayer, other pistes and resort progression.

First inspect the project, installed UE minor version, plugins, source control and available hardware. Preserve existing work. Make an isolated branch, record the engine version and check in small playable steps. If missing, add Enhanced Input, OpenXR for VR and a small C++ movement module with Blueprint-tunable Data Assets. Do not commit DerivedDataCache, Intermediate or Saved. Use the editor or supported Unreal tooling for binary assets. Report any editor, signing or hardware steps you cannot actually run.

## 1 • Establish scale and the route

Use the accompanying Suncrest.csv, sampled from AlpineWorld web 05, makeCourse(0,0,{},'free'), seed 131. Import as a DataTable with Name as the row key and six float fields. Sort numerically by DownhillM. One UE unit is one centimetre.

- Map the centre point to FVector(DownhillM, RightM, HeightM) * 100. Use RightM ± HalfWidthM and the matching edge heights at each section. Positive X is downhill. Positive Y is rider right at the start. Positive Z is up.
- Check the first centre at (0,0,0). At 510 m it is (510,5.5122,-109.4351) metres. The finish is (1020,-0.2149,-228.2745) metres. Width spans 23.4–42.34 m. The horizontal station axis is 1,020 m, the sampled 3D centreline about 1,060 m. Vento is a fictional Dolomites resort. Do not place it at surveyed coordinates.
- Import the included baked terrain following IMPORT.md. The CSV is a check on the raster, not a replacement for it. Blend the corridor into a separate distant backdrop. Add surveyed-looking banks, rollers and cuttings by hand. Use a high-resolution continuous collision surface on the piste. Avoid overlapping Landscape and piste collision. Visual corduroy gets no collision. Generate fewer spline control points from the samples and compare the finished centre and edge elevations against the table. Avoid 1,021 ticking spline actors.
- Add a separate, flattening run-out beyond the timing line. Measure stopping distance at maximum test speed on the lowest-grip surface, then add at least 25% margin before the lift queue. Keep unload traffic, towers and station walls outside the braking lane.

## 2 • Ski feel before scenery

Implement USkiMovementComponent with a fixed 1/120 s simulation step and interpolated rendering. Bound catch-up during stalls, log overruns and sweep all travelled segments. Use SI units inside the solver. Convert at engine boundaries. Expose lateral input, independent brake, tuck, jump and optional Steering Assist. Keep manual steering the default. Support keyboard, analogue stick, touch and VR controllers through the same input actions.

- Sample the normal and contact under each ski near tip, boot and tail using a cached local surface or short probes. Use a capsule sweep for obstacles. Chaos handles queries, impacts and optional short crash ragdolls. Free-simulating two skis constrained to a ragdoll is too unstable as the primary controller.
- Project gravity onto the snow plane. Resolve velocity into along-ski and across-ski components. Integrate glide losses, quadratic aerodynamic drag, lateral edge force and braking. Tuck reduces drag. Rotate the skis gradually through an edge change. Preserve momentum across the fall line.
- Use R ≈ sidecut radius × cos(edge angle) as a first carving target on firm snow. Clamp to a plausible equipment range. Requested lateral force is mass × speed² / R. Limit it by available snow shear and normal load, blend toward a skid when exceeded and dissipate slip energy. Track actual curvature separately. Avoid singularities at low speed. Calibrate against filmed turns and logged radii. Edge grip and glide friction are separate parameters.
- Share one surface lookup among physics, sound, animation and rendering. Tune groomed snow, scraped ice and soft margins. Ice has low edge hold, soft snow gives higher resistance and deeper displacement. Do not change physics when graphics quality changes.
- Leave the ground on loss of support. Preserve takeoff velocity, apply gravity and sweep for landing. Judge impact from velocity into the landing normal, pitch mismatch and available knee travel. Glances slide along a barrier, hard frontal hits trigger a fall, and recovery checks for an unoccupied safe spot. Never disable fence collision to free a pinned rider.
- Log speed, slope, edge angle, slip, turn radius, contact loads, surface ID, airtime and solver overruns. Add snowboard stance and a single effective edge using this same solver after the ski baseline passes. Give it distinct toe and heel transitions.

## 3 • People, cameras and sound

Start with an athletic skeletal rig. Use a MetaHuman or similarly detailed hero for close PC views only if the rig fits the clothing and profiling allows it. Bake lighter skeletal LODs, groom cards, simplified materials and reduced bones. Hide covered body sections. Fit helmet, lens, buff, padded clothing, glove grips, bindings and straps. Use authored joint correctives before runtime cloth.

Drive an Animation Blueprint from the solver. Blend neutral, traverse, left/right carve, skid, tuck, landing, fall and recovery clips. Add outside-ski loading, hip angulation, counter-rotation, head lead, timed pole plants and independent knee absorption. Use IK Rig/Control Rig selectively to align feet with bindings and hands to poles. Use sideways stance and balancing arms on a board. Prevent root motion from overriding the physics trajectory.

Add an instructor with a delayed line of children, varied adult skiers, a boarder, walkers and seated passengers. Use time-delayed trajectories, personal spacing and off-piste queue paths. Reduce distant update rates with Animation Budget Allocator or equivalent. Reserve full IK for nearby people. Use MetaSounds or crossfaded loops driven by wind speed, slip, texture, tower passage and impact. Respect mute and volume.

Give flat screens a damped look-ahead chase view, collision sweeps and optional mild speed FOV. VR has a separate tracked view. No copied chase-camera bob, head-bone roll, artificial zoom or forced crash spins.

## 4 • Snow, light and weather

Start with a movable Directional Light, Sky Atmosphere, Sky Light and Exponential Height Fog on PC. Use a baked cubemap and simple fog on inexpensive paths. Use one master snow material with scalable instances. Layer macro wind drift, tangent-aligned groomer ridges, fine grain, compressed track edges and a smoother exposed ice response. Use oblique winter sun and a bright sky fill. Check that near-white snow retains ridges and blue-grey contact shadows in both sun and forest shade. Set an exposure range and inspect a calibrated grey reference. Limit glitter by distance and pixel footprint to prevent shimmer in motion.

On PC, write a bounded local render target for two grooves, edge berms and fading compression. Keep physics sampling on the CPU. On mobile use short pooled ribbons with a strict lifetime. Emit Niagara spray from the loaded edge according to displaced snow and lateral slip. A clean carve produces a thin ribbon, a hard stop produces a fan and ice produces little powder. Cap translucent screen coverage.

Create sunny Vento at −6 °C and an overcast flurry preset. Blend sun, sky, fog range, wind, flakes and sound together. Change grip only as the underlying surface state changes. A passing cloud should not instantly turn snow into ice. Use varied snow-loaded firs, rocky outcrops, one lit timber chalet and readable piste markers. Keep sight lines through corners.

## 5 • Return lift

The web reference uses 4.1 m/s and roughly 31 m chair spacing. Its chair covers only stations 52–388 m. For this lap extend the line to connect the finish and start deliberately, retaining the original piste. Use a detachable chair model if carriers slow independently at stations.

Build tower anchors and sampled sagging spans, two return arcs and one shared distance clock. Place carriers by arc length and account for reduced station speed through a travel-time lookup. Keep minimum separation. Align loaded and empty spans, suspension, damped swing, wheel sounds and individually swinging passenger legs. Implement approach, queue, board, bar down, ascent, bar up, unload, clear and retry states. Include a skip and accessible auto-board. Check clearance with the chair loaded and legs extended. In VR attach the tracking origin to the seat and retain head tracking.

## 6 • Rendering paths and budgets

These are proposed performance targets. Test cooked builds on named devices before claiming support. Use device profiles, material quality switches and separate renderer configurations where needed. Renderer changes can require restarting, shader compilation and separate cooks.

| Target | Starting path | Target frame time |
|---|---|---|
| Capable PC | DX12 deferred. Test Nanite on opaque cliffs/buildings, Lumen and Virtual Shadow Maps independently. TSR if it preserves snow detail. | 1080p 60 Hz, 16.67 ms |
| Laptop | Conventional mesh LODs, instancing, short shadow distance, baked lighting or inexpensive skylight and sun. Disable Lumen first. | 900p 60 Hz or explicit 30 Hz fallback |
| PC VR | OpenXR, desktop forward with MSAA and instanced stereo where supported. Use conventional LODs and baked or simple direct lighting. | Native 90 Hz, 11.11 ms or headset-selected 80 Hz, 12.5 ms |
| Standalone VR | Mobile forward, multiview and fixed foveation where supported. Minimise translucent particles, draw calls, skeletal meshes and shadow casters. | 72 Hz, 13.89 ms where supported |
| Phone | Mobile forward, static light where practical, simple directional shadows, compressed texture mips, mesh LODs, instancing and resolution scaling. | Sustained 30 Hz, 33.33 ms. Offer 60 only after testing. |

Do not rely on Lumen, Nanite, hardware ray tracing, Virtual Shadow Maps, strand hair, dense foliage overdraw, live cloth or volumetric clouds for the VR or phone baseline. Some high-end devices expose advanced paths, but feature availability does not guarantee stable stereo rendering or a thermally sustainable phone build. PC VR and standalone VR are distinct products for performance testing. Preserve silhouettes, turn response, collision, readability and audio across tiers. Build a mobile-ready art fallback from day one. Shipping iOS builds requires compatible Apple tooling, signing and a Mac build path. A native UE mobile package does not run in Safari.

## 7 • Release checklist

- [ ] Record UE version, commit, device, OS, GPU, driver, renderer, resolution, quality, runtime and refresh rate. Test packaged builds outside the editor. Warm shaders, then capture cold start and repeat laps separately.
- [ ] Replay identical time-stamped inputs at 30/60/90/120 render FPS. Compare speed, position, gate times, landing and stopping. Investigate more than 1% finish-time variation on a clean replay or a changed collision outcome. Confirm manual steering never self-centres toward the piste. Verify assist persistence.
- [ ] Test traverse, linked turns, emergency stop, tuck, crest jump, flat landing, ice skid, powder entry, a side brush and a frontal impact against tree, chalet, tower, net, sign and skier. Inspect tunnels, foot sliding, floating gear, head clipping and recovered rider clearance.
- [ ] Complete 10 consecutive laps, including missed chair, station stop/restart, unload, skip, reset, both weather states and equipment swaps. Confirm no orphan passengers or growing object counts.
- [ ] PC and laptop. Use stat unit, stat gpu, Unreal Insights and GPU profiles. Log median, p95 and p99 frame times, hitches, peak VRAM and RAM. Target p95 inside the selected budget, investigate recurring stutters and report CPU and GPU bottlenecks separately.
- [ ] VR. Test seated and standing with clear space, recenter, tracking loss, pause, controllers, UI depth and lift transitions. Verify real-world scale, stable horizon, 1:1 tracked movement and an optional comfort vignette. Start with short gentle descents, offer instant exit and stop at any discomfort. Test native refresh, dropped and reprojected frames using runtime tools. Reprojection is not proof of native performance. Fast downhill movement can cause discomfort even with perfect timing.
- [ ] Phone. Test actual lower-tier and recent Android devices plus a signed iPhone build if supported. Run unplugged for 20–30 minutes. Compare the first and last five minutes of frame times, thermal state, memory and battery use. Check multitouch steer/brake/jump, safe areas, readability in bright light, suspend/resume and interruptions. Reduce overdraw, shadow range and resolution before reducing control fidelity.
- [ ] Deliver builds, a short lap video, profiler traces, a list of tested devices and a list of untested claims. Keep console work for platform access and a later certification plan.


## 8 • Milestones and references

1. Import and trace the surface. Save a validation log. Build a fall-line glide, single turn and stop. Check the mobile and stereo renderer configurations before art production.
2. Complete a playable lap with collision, a chair and the three snow states. Use a timed input replay to spot regressions.
3. Add people and motion, snow effects and weather. Check every effect in the real phone and VR renderers.
4. Profile on devices. Report measured failures and remaining blockers. Defer console work.

Read ASSETS.md before importing art. No purchases. Check feature support against the actual UE version in the project.

- [Epic Lumen technical details](https://dev.epicgames.com/documentation/en-us/unreal-engine/lumen-technical-details-in-unreal-engine)
- [Epic XR best practices](https://dev.epicgames.com/documentation/en-us/unreal-engine/xr-best-practices-in-unreal-engine)
