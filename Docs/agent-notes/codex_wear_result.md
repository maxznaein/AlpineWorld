# Round 50 / Skied-on Suncrest

Added `Tools/place_vento_piste_wear.py` for UE 5.9. **Offline checks passed. Unreal was not launched.** The level and assets on disk are unchanged.

## Headless run for the lead

From the project root in cmd.exe, run

```bat
Docs\agent-notes\run_ue.cmd C:\AlpineWorld\Unreal\Tools\place_vento_piste_wear.py vento_wear
```

Expected marker after the level saves is `VENTO_WEAR_OK decals=346` in `Saved/Logs/vento_wear.log`.

The script plans against `Suncrest_Strip` before removing previous `Vento_Wear_*` decals. It rebuilds three translucent deferred decal materials and four shared instances under `/Game/AlpineWorld/Materials/Vento/` (`M_VentoWear_*` and `MI_VentoWear_*`). All new actors go in `PisteWear`. Only wear decals are replaced. No edits to collision, gates, the strip, its material or other actors.

Scrapes use the local slope normal derived from world-position gradients to smooth the corduroy. World noise breaks up their margins. Separate bright, rough, bumpy decals collect near selected downhill ends. Thin cuts bow in both directions and fade at the tips. Noise is filtered by pixel size to reduce distant shimmer. Sort orders are −3 for scrapes, −2 for piles and −1 for scratches, below the trails' default 0.

## Offline verification

`python -m py_compile Tools/place_vento_piste_wear.py` passed. An in-memory test used the project's `Ground` helper with triangulated `../Kit/AlpineWorld-Kit/strip.json` and mocked editor calls. Two runs gave identical labels, transforms, sizes, material choices and sort orders, with no duplicates.

| X range in cm | Scrapes | Piles | Scratches | Total |
|---|---:|---:|---:|---:|
| 20,000–85,000 | 104 | 44 | 54 | 202 |
| Above 85,000 to the strip end at 102,000 | 72 | 30 | 42 | 144 |
| Total | 176 | 74 | 96 | 346 |

The source strip ends before the requested 106,000 cm ceiling. The lower section gets about 2.7 times as many decals per metre. Of 346 centres, 253 fell in the middle third. Across 26,642 samples on rotated footprints, the closest point was 15.47% of the strip width from a bank. Maximum corner height difference from the decal centre was 135.54 cm rounded up, within the 150 cm projection depth. All 74 piles fell downhill of their parent scrapes. Simulated missing rows, a non-decal label conflict, failed wiring and a failed save each raised an error.

## Tuning and remaining checks

| Control | Starting values and effect |
|---|---|
| Placement | `SEED = 5017`, `ZONES` sets scrape and scratch counts, `EDGE = .15` per side, yaw ±35°. Scrape boxes are 150–400 × 300–800 cm. |
| Scrapes | `VARIANTS` strengths .62 / .87, `SURFACE` linear RGB (.795, .855, .935), roughness .64. Reduce strengths first if patches look stamped at 30 m. Fraying uses 64 cm noise over three levels. |
| Loose snow | `PILE_FRACTION = .42`, `PILE_STRENGTH = .74`, roughness .88. Pile centres sit 38–46% of the scrape length downhill from its centre. Clumps and chips use 22 and 6 cm noise. |
| Scratches | Strengths .24 / .32, roughness .57, bend factor .84. Increase the distance multiplier 19 to narrow the cut. |

UE Python bindings, shader compilation, actual imported mesh placement, level persistence and rendering remain unverified. Compare the chase and board views with `r55_far_chase.png` and `r56_board_line.png`. Check that the ridges soften without obvious outlines at 30 m, fresh tracks stay visible across wear, and small piles stay stable in motion. Check for projection onto nearby decal receivers and depth discontinuities around skiers. The script leaves existing receivers untouched.
