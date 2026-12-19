# Suncrest groomer V2

[Builder](../../Tools/build_vento_groomer.py) · [Plain Python tests](../../Tools/test_build_vento_groomer.py)

**Ready for the lead's UE 5.9 run.** I did not launch Unreal. The mesh asset and level change will be written by the script when it runs. The generated Python buffers contain **54,352 triangles** across eight material slots.

## Placement

The map and `place_vento_resort.py` identify two outdoor actors. The low-X vehicle, `Resort_Groomer_1`, sits clear of the near corner of the garage in the r36 piste view. Its existing position is approximately (106260, 9932.54, −23259.85) cm with yaw 90°. The other vehicle, `Resort_Groomer_2`, sits farther down the row at X 108740 cm. The open-bay vehicle is geometry inside `SM_GroomerGarage`, as shown in `make_vento_station_v2.py`.

Only `Resort_Groomer_1` gets the new mesh. The builder reads its actual XY and yaw, samples the mountain triangle beneath its pivot and subtracts the built mesh's bounds bottom from snow height. It sets unit scale and disables collision on that prop only. The other groomer, garage, original mesh, piste collision, gates, strip and mountain stay untouched.

## Model and checks

The unbranded model has five road wheels and 88 cleats per side, a forward-raked wraparound cab, mirrors, work lamps, rear grilles and an exhaust. The three-section blade has pivoting-wing hardware, push arms and hydraulic cylinders. The rear assembly has flexible hoses, a guarded toothed rotor and a segmented ribbed mat. The mechanisms are static. No winch or trail was added.

| Measurement | Python geometry |
| --- | ---: |
| Length including rear finisher, excluding blade assembly | 5.20 m |
| Overall length | 6.355 m |
| Outside track width | 4.40 m |
| Blade width | 5.20 m |
| Height including beacon | 2.90 m |
| Lowest point | 0 cm, 30 cleats per side |

All eight materials exist under `/Game/AlpineWorld/Materials/Vento`. The script reuses them without modifying them. The bright steel finish stands in for aluminium and the dark sign metal defines the hydraulics.

| Slot | Material | Triangles |
| --- | --- | ---: |
| BodyPaint | M_RedPaint | 4,132 |
| Chassis | M_FrameBlack | 4,208 |
| Rubber | M_Rubber | 11,064 |
| Aluminium | M_Steel | 11,960 |
| Glass | M_Glass | 52 |
| Lights | M_LanternGlass | 384 |
| Hydraulics | M_SignMetal | 19,672 |
| Comb | M_RubberMat | 2,880 |

`python -m py_compile Tools/build_vento_groomer.py Tools/test_build_vento_groomer.py` passed. All seven tests passed with `python -B -m unittest Tools.test_build_vento_groomer -v`. They cover dimensions, ground contact, reflected tracks, closed outward-facing parts, triangle budget and slots, UE winding and UV area, and a synthetic mountain triangle.

## Headless run and tuning

From the project root in cmd.exe, use the lead's wrapper.

```bat
Docs\agent-notes\run_ue.cmd C:\AlpineWorld\Unreal\Tools\build_vento_groomer.py groomer_v2
```

The script creates or rebuilds `/Game/AlpineWorld/Props/Groomer/SM_VentoGroomerV2` using Geometry Script buffers grouped by material. It checks the built bounds, triangles, sections, slots and actor transform, logs old and new values, and saves Suncrest. Expected success line in `Saved/Logs/groomer_v2.log` after saving is `VENTO_GROOMER_V2_OK tris=54352`.

I could not verify the Python bindings at runtime, the saved asset or map, snow contact across the full footprint, or the rendered silhouette, reflections and light intensity. Inspect the near garage corner in the piste shot and the rear linkage from behind. The lights use warm emissive lantern glass and the cab uses opaque glossy glass.

- Start with `SINK_CM = 0.0`. Increase to 1–2 cm only if the cleats float on the pad. This changes the actor height without changing the mesh.
- `WING_SWEEP = 32` cm sets forward projection at the blade tips. `COMB_PITCH = 5` cm sets rib spacing.
- `STRAIGHT_STEPS = 30` per straight and `END_STEPS = 14` per half turn control cleat density. Rerun the tests after changing these counts.
