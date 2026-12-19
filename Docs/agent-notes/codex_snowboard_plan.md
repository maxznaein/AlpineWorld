# Snowboarding on Suncrest

The reference game in `AlpineWorld-main.zip` already supports a board. Keep the same course, controls, gates, timing, scoring and run lifecycle. The work below is a checklist for Unreal. No gameplay changes were made.

## Available now

- `SourceArt/Vento/Crowd` has `SK_Ppl_D_WomanBoarder` and `SK_Ppl_M_StockyBoarder`, their separate LOD1 FBXs, normals and colours in `people.json`. Their component scales are 0.92 and 0.97. Both main meshes, materials and `Anims/A_Ppl_SnowboardRide` are in `/Game/AlpineWorld/Characters/Crowd`.
- The single 2.4 s in-place loop links heel and toe turns in a left-foot-forward stance. The crowd rig drives the board with `ik_hand_gun`. The detailed hero and first-person rig carry skis and poles.

## Needed for a playable rider

1. Carry the saved sport and outfit through selection, spawn, restart, HUD, ghosts and multiplayer appearance. Keep ski and board technique progress separate, from side slip through skidded turns, linked turns, carving and race carving. See `src/main.js`, `save.js`, `technique.js` and `race-protocol.js` in the ZIP.
2. Use the existing `physics.js` board branch of `spawn` and `tick`. Preserve its turn response, edge grip, drag, powder planing, low-speed push and switch direction. Brake by skidding across the hill on the uphill edge. The learner wedge input becomes a heel-edge side slip. Keep the same jumps, landings, falls, lifts and finish rules, with board grabs and slides from `tricks.js`.
3. Build a detailed pole-free rider, soft boots, bindings, detachable deck and matching first-person view. Follow `stance.js` and `rider.js` for one 163 × 24.6 cm deck, binding centres 56.2 cm apart and both boots locked to its roll. Blend glide, push, heel/toe turns, edge release, tuck, side slip, stop, switch, air, landing, fall, recovery and lift poses from the shared rider state.
4. Compare identical input runs against the ZIP's physics, stance, technique, tricks and snow-flow tests. Check both edges, switch braking, stops on a slope, gate results, replay and saved progression.

## Snow spray and stops

Use `src/snow-flow.js` edgeOrigin and loading, `snow-curl.js` and `powder.js` as guides. Drive Niagara from the loaded trailing edge, reversing with switch. Leave one wide board track or two ski grooves. Emit a light ribbon on a carve, then a low, dense fan on a braking skid or twin fans behind a snowplough. Scale by contact, speed, slip, pressure and snow looseness. Cut emission airborne and at rest, letting existing particles fade.

Use `SourceArt/Vento/SnowV4/SnowSpray_Flipbook4x4.png` as straight-alpha SubUV, 2048² with sixteen 512² cells. Play once from top left, row by row. Anchor each frame at (0.50, 0.86), aim the plume up and out, and keep the fading last row. Check that spray leaves both ski tails or the board edge readable in chase view.
