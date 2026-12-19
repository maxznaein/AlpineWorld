# Suncrest chase skier

[Placement script](../../Tools/place_vento_hero.py) · [Snowboard plan](codex_snowboard_plan.md)

**Ready for the lead's UE 5.9 run.** I ran `python -m py_compile Tools/place_vento_hero.py` and checked the FBX data offline. I did not launch Unreal or Blender, import assets into the project, change the level or game logic, download files or commit. The success marker has not been observed.

From the project root in cmd.exe, after any crowd placement pass, run

```bat
Docs\agent-notes\run_ue.cmd C:\AlpineWorld\Unreal\Tools\place_vento_hero.py r25_hero
```

Look in `Saved/Logs/r25_hero.log` for `HEROCHK` and then `VENTO_HERO_OK` after the level save. The `HEROCHK paste` lines give camera entries for `render_vento_shots.py` using each measured snow height.

## What the script changes

It imports the 117,912-triangle `SK_VentoSkier`, all four full-body clips and a private crowd stop into `/Game/AlpineWorld/Characters/VentoHero`. It builds 23 slot materials from the rider palette, face and ski albedos and six green-flipped fabric and gear normals. The orange shell, navy pack, dark boots and lime topsheets follow the [outfit](../../SourceArt/Vento/Reference/target_rider_outfit.webp) and [carve](../../SourceArt/Vento/Reference/target_skier_third_person.webp) references.

The [old chase shot](../../SourceArt/Vento/Renders/r35_skier_third.png) and [piste shot](../../SourceArt/Vento/Renders/r36_piste.png) show a side view with buried tails. The script replaces only `Vento_Person_0_*` and refreshes its four exact hero labels on reruns. It measures forward from the bind pose, rotates +Y to downhill +X and follows the local pitch and cross-slope. Each visual actor has collision disabled and saved single-node playback at 1×. The strip and mountain supply heights only. Gates, piste collision and other people stay untouched.

## Offline measurements

I read the binary FBXs, checked matching bone hierarchies and slot names, and exercised the placement math with the source transforms and Kit `strip.json` triangles using stand-ins for Unreal types. These estimates use 30 fps. Foot height is the ankle joint above snow. Clearance is the lowest edge on each ski across the loop.

| Actor | X, Y in cm | Clip | Seconds | Foot height cm | Clearance cm |
|---|---|---|---:|---:|---:|
| Vento_Hero | 94900, −945 | CarveRight | 1.167 | 17.87–17.92 | 0.25–0.37 |
| Vento_HeroDemo_1 | 97500, −1150 | CarveLeft | 1.167 | 17.82 | 0.25–0.26 |
| Vento_HeroDemo_2 | 98700, −500 | Tuck | 0.967 | 16.65–16.66 | 0.25–0.29 |
| Vento_HeroDemo_3 | 100000, −650 | A_Ppl_Snowplough | 2.400 | 17.24–17.30 | 0.25–0.57 |

Idle is imported too (1.967 s). **There is no full-body snowplough or linked parallel-turn transition.** Tuck shows parallel skis. The carves are separate stance loops. The crowd wedge holds a braking pose without deceleration. On the hero mesh the original wedge put each shovel up to 1.8 cm across centre. Opening each foot by 3° on the private import left at least 6.39 cm between the tips.

The skis measure 170 cm with a bind bottom of −7.6 cm. The script checks both edges at 101 stations per ski per frame against the higher of the strip and mountain. The carves retain 17.9–19.7° of authored edge angle and Tuck lies flat. At (94500, −865, −20900), pitch −8°, yaw 0°, assuming 1920 × 1080 and 90° horizontal FOV, CarveRight projects the tails at least 78 px apart versus 63 px for CarveLeft. The shorter projected ski spans 88 px with 20 px in the rear quarter. The topsheet median RGB was (126, 209, 2) against (215, 214, 206) in a nearby r35 snow patch. Dark graphics and sidewalls add contrast.

## Render checks and tuning

Verify import, material shading, saved playback after reload, pole and glove alignment on the borrowed stop, loop seams and both tails through a full cycle. Projection cannot verify body occlusion, shadows, snow displacement or actual exposure. Check the hero first, then each demo. The script logs actual offsets and rejects crossing tips, buried or floating contact estimates and poor framing before replacing actors.

Tune `CLEARANCE` from 0.25 cm in 0.1 cm steps if rendered snow clips or the edges float. Check `PLOUGH_OPEN` at 3° per ankle, SkiTop roughness 0.38 and the `SHOTS` start phases of 0.25, 0.25, 0.75 and 0.25. Demo cameras start 400 cm back, 80 cm right and 205 cm above local snow. The requested chase camera stays fixed.
