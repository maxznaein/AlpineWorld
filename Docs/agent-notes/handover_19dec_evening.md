# Handover, 19 Dec 2026 evening (lead: Claude)

## the owner's standing job list ("Dottie mega jobs", in order; implement + render + compare photo each)
J1 people close (faces/buff/goggles/hair, clothing seams/zips, gloves, boots/bindings) · J2 animation (carve weight, knee/pole/head, board, crash/get-up, queue shuffle, chair sway, ski school) · J3 snow (sparkle near, corduroy, tracks, powder/ice, spray timing, exposure) · J4 lighting/camera (sun, contact shadows, fog, sky, FOV/lag/speed feel) · J5 lifts (chair/gondola/button, cables, towers, stations, queues, operators, skis on footrest) · J6 world (9 distinct mountains, trees/rocks/chalets/signs/netting/gates, scale) · J7 weather/sound · J8 gameplay (manual+assist, collisions, park/tricks, off-piste, groomers/cannons, rescue) · J9 story voices, jobs, co-op · J10 optimise 4070 Ti/VR/phone/iPad, tests, build, handover.
Rules: the zip (Downloads/AlpineWorld-main.zip) is the source of truth; its snow and mechanics are "spot on", only make it look more real in Unreal 5.9. Preserve 45 runs / IDs / Suncrest 1045 m / Fall Line. No spending or large downloads without the owner's OK. No subagents ("You just cook yourself"). Never commit or push without the owner's yes.

## Done and verified this evening (markers seen, photos sent)
- Original riding physics ported: Tools/vento_physics.py (physics.js tick, on-snow part), wired into play_vento.py ski(); manual steering default, T toggles steering assist. Self-check passes; both self-tests pass.
- NPC skiers (Tools/vento_npc.py): skill levels, falls, own lines, face travel direction, plough/tuck/carve clips, move out of the player's way, mountain-rescue event (verified in -VentoAuto2).
- Chairlift riders are real seated crowd people (Tools/place_vento_chair_people.py, 133 seats, VENTO_CHAIR_PEOPLE_OK). About 170 fps offscreen at 1080p with them.
- First-person arms/poles/skis follow the camera in play; chairlift ride camera looks up the line; jumps share the piste's grooves; floating snow mounds sunk; warmer brighter grade (apply_vento_lighting_v2.py); run clock from the top gate to FINISH_X.
- Sound: Tools/make_vento_sounds.py (synthesised wind + edge hiss), place_vento_sounds.py, driven in play_vento.py. NOT heard by the lead: only checked by log.

## Pending / not verified
- 22:08 background launcher starts Astra jobs corduroy, online, physics(tricks+crash) (briefs in this folder, codex_*_brief.md). Verify and apply results.
- ChatGPT web (Chrome): online-relay job typed but NOT sent; the owner had not activated the new plan.
- HUD text never seen in a screenshot. Run clock finish not exercised by a test. the owner has not yet played Play_AlpineWorld.bat.
- Chair close-up gaps (r90): chairs blocky, skis not on the footrest bar, hills beyond too smooth. Gondola cabins have no seated people. No first-person snowboard.
- Backups: SourceArt/Vento/Backups/L_Suncrest_before_r73/r78/r88.umap. Last pushed commit a9d8f38; nothing since is committed.

## the owner's full spec (reworded by the owner, 19 Dec ~19:20; "continue, do not restart")
Take all day/night, do it properly, research real skiing photos/videos (posture, carve lines, tracks, spray). Snowboard stop = big scraped band; skier = two clean lines only, no massive thing behind the skis.
1 Graphics/people: real snow/mountains/trees/light, human players/NPCs, customisation (gender/appearance/clothing), carve animation, cutscene camera/staging.
2 Physics: manual steering default + Steering Assist toggle, real ski/board, collisions without clipping, crash/get up/recover gear, park jumps/rails/flips/tricks.
3 World/lifts: interconnected slopes/lifts, distinct mountains, honest difficulty (Black Diamond steep), off-piste forest powder, living NPCs (ski school, skill levels, crashes), gondola parallax/speed fix, smooth button lift.
4 Weather/resort: dynamic weather, snow cannons at low coverage, groomers parked/active/drivable (hotel phase), Christmas/Halloween.
5 Story: longer clear story for younger players, natural voices (dad/player/mum/NPC) + subtitles, levelling gear/outfits, side quests/Ski Passes unlock mountains, post-story hotel.
6 Phone/music/UGC: GTA-style phone, music heard nearby, map creator, outfit designer.
7 Online/safety: leaderboards (Fastest / Highest Jump, ski and board separate), offline single, online join by code (six-player race codes -> co-op jobs), text chat, moderation (1-week profanity, permanent predatory). Jobs/random events unlock things (injured person -> mountain rescue: DONE in Unreal).
8 Optimise phone/iPad/PC/VR/consoles later.

## Added after the note above (19:00-19:30)
- Sound verified by log only (sounds=['Carve','Wind'], AUTO_OK, ~160 fps).
- Camera speed feel in play_vento.py camera(): FOV +12 and chase pull-back with speed, slight bank into turns. Being tested (r93).
- place_vento_chair_people.py now also stands 1-3 people in each gondola cabin (IdleBoots clip). Being run (r93_liftpeople.log).
- 19:45: gondola cabin people removed again (glass material M_Lift52_Glass is opaque, nobody visible; line commented in place_vento_chair_people.py). Chair riders stay (133).
- Chairlift ride shows the first-person rig (hands, dangling skis), camera pitch -6 (r96_auto2_2). AUTO_OK and AUTO2_OK after sound + camera changes.
- Next gaps seen in renders: close fir trees look like cardboard shards; no seat/bar around the player on the lift; blocky chairs; far hills smooth.
- 20:15: chair footrests raised to z=-268 and deepened in fix_vento_lift_wires_riders.py chair(); lifts rebuilt (VENTO_LIFT_WIRES_OK) then place_vento_chair_people.py re-run (always in that order). r97_chair_people.png: skis rest on the bars. Backup L_Suncrest_before_r97.umap.
- Astra launchers armed: bdyl4g9di (22:08:30: corduroy, online, physics) and b806y2xje (22:09:30: lifts, people; briefs codex_lifts_brief.md, codex_people_brief.md). The lifts brief's footrest numbers predate this fix: tell Astra's result to keep z=-268.
- the owner asked (voice, unconfirmed) about "DLSS 5": not looked into; needs the NVIDIA plugin download, so ask the owner before fetching.
- 21:00: records (fastest_s, highest_jump_m per ski/board) in play_vento.py -> Saved/vento_records.json, AUTO_OK. People roughness raised (no visible change). Fir tint dulled. Third launcher bw1nywb2t (22:10:30 trees3). Full audit: Docs/agent-notes/spec_checklist.md.
- 21:35: ski school (vento_npc.py: instructor Person_8 leads 3 pupils, 4.5 m apart, same turns), NPCs pass beside park kickers (N['park']), weather key V (Clear/Hazy/Flat light; test flags -VentoWeather1/2, -VentoSchool), all AUTO_OK (r101, r102). the owner (voice): ChatGPT on Chrome resets soon, use it -> after 22:08 check Chrome tab 276012241 and send the typed online job if the limit is gone.
- 20:05 (PC clock; earlier times in this note were guesses and run ahead): snow lances (Tools/place_vento_cannons.py, 11, VENTO_CANNONS_OK; headless editor cannot line-trace, use the Ground mesh class) and woven see-through net (Tools/weave_vento_net.py rebuilds M_Net masked, backup M_Net_before_r106.uasset), r106_net.png. Backup L_Suncrest_before_r103.umap.
- Zip audit added to spec_checklist.md: the zip already has story, online resort, jobs, leaderboards, rails, button lift, weather in JS, so PORT those (as physics was), do not invent. Extracted src at scratchpad zipsrc/ (temporary); the zip itself is at Downloads/AlpineWorld-main.zip (unchanged, dated 18 Dec).
