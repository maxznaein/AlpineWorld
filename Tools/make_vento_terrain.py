"""Builds the Vento terrain around the Suncrest strip and exports SM_VentoTerrain.fbx.
Run in an isolated Blender process from a fresh working directory:
  blender -b --factory-startup --python make_vento_terrain.py -- <KitFolder> <OutFolder>
Reads <KitFolder>/strip.json (UE cm: X downhill, Y lateral, Z up; Blender Y is negated, as in the kit's piste.py).
The terrain is lofted from the strip's own edge points, so it lines up with SM_Suncrest.fbx. The course is never rescaled.
Vertex colour mask: R = rock, G = tree zone, B = groomed shoulder next to the piste.
Also writes vento_terrain_blender_preview.png (a Blender render, NOT an Unreal screenshot)."""
import bpy, json, math, sys
from pathlib import Path
from mathutils import Vector, noise

KIT, OUT = Path(sys.argv[-2]), Path(sys.argv[-1])
STRIP_ROWS, STRIP_COLS = 1021, 33
ROW_STEP_M = 2            # terrain row spacing along the strip
OUTSIDE_STEP_M = 8        # row spacing above the start and below the finish
ABOVE_START_M, BELOW_FINISH_M = 400, 480
MID_COLS = (5, 11, 16, 21, 27)   # strip columns sampled for the cover under the piste
UNDER_STRIP_M = 0.30      # terrain sits this far below the strip surface
EDGE_DROP_M = 0.05        # terrain edge sits this far below the strip edge
SIDE_DIST_M = (1.5, 3, 5, 8, 12, 17, 23, 30, 40, 52, 66, 82, 100, 122, 148, 178, 212, 250,
               292, 338, 388, 442, 500, 560, 620, 690, 760)
SMOOTH_WINDOW_M = 40


def smoothstep(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def lerp(a, b, t):
    return a + (b - a) * t


for o in list(bpy.data.objects):   # factory startup adds a cube, a light and a camera
    bpy.data.objects.remove(o)

strip = json.loads((KIT / 'strip.json').read_text())
assert len(strip) == STRIP_ROWS and all(len(r) == STRIP_COLS for r in strip)
# Blender metres. Column 0 is UE Y = -HalfWidth, which is Blender +Y ("left" here).
pts = [[(p[0] * .01, -p[1] * .01, p[2] * .01) for p in row] for row in strip]

rows = []  # each: x, inside, left edge (y, z), right edge (y, z), mid [(y, z)]
y_l0, y_r0 = pts[0][0][1], pts[0][-1][1]
for x in range(-ABOVE_START_M, 0, OUTSIDE_STEP_M):
    z = 0.12 * -x - 0.00012 * x * x            # rises behind the start
    rows.append(dict(x=float(x), inside=False, l=(y_l0, z), r=(y_r0, z),
                     mid=[(lerp(y_l0, y_r0, j / 32), z) for j in MID_COLS]))
for i in range(0, STRIP_ROWS, ROW_STEP_M):
    row = pts[i]
    ends = i in (0, STRIP_ROWS - 1)
    rows.append(dict(x=row[0][0], inside=True,
                     l=(row[0][1], row[0][2] - EDGE_DROP_M), r=(row[-1][1], row[-1][2] - EDGE_DROP_M),
                     mid=[(row[j][1], row[j][2] - (0.02 if ends else UNDER_STRIP_M)) for j in MID_COLS]))
end = pts[-1]
end_slope = (pts[-1][16][2] - pts[-11][16][2]) / 10.0
for x in range(OUTSIDE_STEP_M, BELOW_FINISH_M + 1, OUTSIDE_STEP_M):
    z = end[16][2] + end_slope * 60 * (1 - math.exp(-x / 60))   # runout flattens
    rows.append(dict(x=end[0][0] + x, inside=False, l=(end[0][1], z), r=(end[-1][1], z),
                     mid=[(end[j][1], z) for j in MID_COLS]))

for r in rows:  # smoothed centre height and edge positions for the far field
    near = [q for q in rows if abs(q['x'] - r['x']) <= SMOOTH_WINDOW_M]
    r['zs'] = sum((q['l'][1] + q['r'][1]) * .5 for q in near) / len(near)
    r['yls'] = sum(q['l'][0] for q in near) / len(near)
    r['yrs'] = sum(q['r'][0] for q in near) / len(near)


def side_point(r, side, d):
    """side +1 = Blender +Y (mountain side, rises), -1 = valley side (drops, then a far ridge)."""
    y_edge, z_edge = r['l'] if side > 0 else r['r']
    y_smooth = r['yls'] if side > 0 else r['yrs']
    t = smoothstep(0, 40, d)
    y = lerp(y_edge, y_smooth, t) + side * d
    z = lerp(z_edge, r['zs'], t) + 0.5 * (1 - math.exp(-d / 2.5))       # small snow bank
    if side > 0:
        z += 0.30 * d + 0.00025 * d * d
        # Pale spires far up the slope. Low frequency: the far columns are 50-70 m apart.
        ridged = noise.ridged_multi_fractal(Vector((r['x'] / 520, y / 520, 3.1)), 1.0, 2.0, 3, 1.0, 2.0)
        z += 0.12 * max(0.0, d - 150) * (ridged - 0.9)
    else:
        z += -40 * (1 - math.exp(-d / 80)) + 0.0005 * max(0.0, d - 220) ** 2
    amp = 0.10 * min(d, 400) * smoothstep(8, 90, d)
    z += amp * noise.fractal(Vector((r['x'] / 260, y / 260, 0.0)), 1.0, 2.0, 3)
    return y, z


verts, dist = [], []
for r in rows:
    line = [side_point(r, 1, d) + (d,) for d in reversed(SIDE_DIST_M)]
    line.append(r['l'] + (0.0,))
    line += [m + (0.0,) for m in r['mid']]
    line.append(r['r'] + (0.0,))
    line += [side_point(r, -1, d) + (d,) for d in SIDE_DIST_M]
    for y, z, d in line:
        verts.append((r['x'], y, z))
        dist.append(d)
cols = len(SIDE_DIST_M) * 2 + 2 + len(MID_COLS)
faces = [(i, i + 1, i + cols + 1, i + cols)   # same winding as the kit's strip: normals up
         for i in range(len(verts) - cols) if i % cols < cols - 1]

mesh = bpy.data.meshes.new('Vento_Terrain')
mesh.from_pydata(verts, [], faces)
mesh.update()
assert min(p.normal.z for p in mesh.polygons) > 0, 'a face points down'
obj = bpy.data.objects.new('Vento_Terrain', mesh)
bpy.context.scene.collection.objects.link(obj)
bpy.context.scene.unit_settings.system = 'METRIC'
for p in mesh.polygons:
    p.use_smooth = True

uv = mesh.uv_layers.new(name='World10m')   # 1 UV unit = 10 m, for tiling textures later
for loop in mesh.loops:
    v = mesh.vertices[loop.vertex_index].co
    uv.data[loop.index].uv = (v.x / 10, v.y / 10)

mask = []
for v, d in zip(mesh.vertices, dist):
    slope = math.degrees(math.acos(max(-1.0, min(1.0, v.normal.z))))
    rock = smoothstep(32, 45, slope + 6 * noise.noise(Vector((v.co.x / 25, v.co.y / 25, 7.0))))
    trees = (1 - rock) * smoothstep(12, 30, d) * (1 - smoothstep(300, 420, d)) * (1 - smoothstep(24, 32, slope))
    mask.append((rock, trees, 1 - smoothstep(0, 6, d), 1.0))
col = mesh.color_attributes.new(name='Mask', type='BYTE_COLOR', domain='CORNER')
for loop in mesh.loops:
    col.data[loop.index].color = mask[loop.vertex_index]

# Alignment check against every strip row, including the ones the terrain skips.
inside = [r for r in rows if r['inside']]
poke = -1e9
for i in range(STRIP_ROWS):
    a, b = inside[min(i // ROW_STEP_M, len(inside) - 1)], inside[min(i // ROW_STEP_M + 1, len(inside) - 1)]
    t = (i % ROW_STEP_M) / ROW_STEP_M
    poke = max(poke, lerp(a['l'][1], b['l'][1], t) - pts[i][0][2], lerp(a['r'][1], b['r'][1], t) - pts[i][-1][2])
print('VENTO_TERRAIN verts=%d quads=%d rows=%d cols=%d max_edge_above_strip_m=%.4f' % (len(verts), len(faces), len(rows), cols, poke))
assert poke <= 0, 'terrain edge rises above the strip edge by %.4f m' % poke

OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action='DESELECT')
obj.select_set(True)
bpy.context.view_layer.objects.active = obj
fbx = str(OUT / 'SM_VentoTerrain.fbx')
bpy.ops.export_scene.fbx(filepath=fbx, use_selection=True, global_scale=1, apply_unit_scale=True,
                         apply_scale_options='FBX_SCALE_UNITS', axis_forward='-Y', axis_up='Z',
                         bake_anim=False, add_leaf_bones=False, mesh_smooth_type='FACE', colors_type='LINEAR')
dims = obj.dimensions
zs = [v[2] for v in verts]
print('VENTO_TERRAIN_FBX %s dims_m=(%.2f, %.2f, %.2f) x=[%.1f, %.1f] z=[%.2f, %.2f]' % (
    fbx, dims.x, dims.y, dims.z, verts[0][0], verts[-1][0], min(zs), max(zs)))

# ---- Blender preview render (clearly not an Unreal screenshot) ----
SNOW, ROCK, TREE = (0.86, 0.90, 0.95), (0.55, 0.50, 0.44), (0.20, 0.30, 0.22)
for loop in mesh.loops:
    rock, trees, _, _ = mask[loop.vertex_index]
    c = [lerp(lerp(SNOW[k], TREE[k], trees * 0.8), ROCK[k], rock) for k in range(3)]
    col.data[loop.index].color = (*c, 1.0)
sm = bpy.data.meshes.new('Strip_Preview')
sm.from_pydata([p for row in pts for p in row], [],
               [(i, i + 1, i + 34, i + 33) for i in range(STRIP_ROWS * STRIP_COLS - 33) if i % 33 < 32])
so = bpy.data.objects.new('Strip_Preview', sm)
bpy.context.scene.collection.objects.link(so)
cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam'))
cam.data.lens, cam.data.clip_end = 24, 5000
cam.location = (-60, 0, 22)
cam.rotation_euler = (Vector((300, 0, -75)) - Vector(cam.location)).to_track_quat('-Z', 'Y').to_euler()
bpy.context.scene.collection.objects.link(cam)
scene = bpy.context.scene
scene.camera = cam
if scene.world:
    scene.world.color = (0.55, 0.68, 0.85)
scene.view_settings.view_transform = 'Standard'
scene.render.engine = 'BLENDER_WORKBENCH'
scene.display.shading.light = 'STUDIO'
scene.display.shading.color_type = 'VERTEX'
scene.display.shading.show_shadows = True
scene.display.shading.show_cavity = True
scene.render.resolution_x, scene.render.resolution_y = 1920, 1080
scene.render.filepath = str(OUT / 'vento_terrain_blender_preview.png')
bpy.ops.render.render(write_still=True)
print('VENTO_TERRAIN_PREVIEW ' + scene.render.filepath)
