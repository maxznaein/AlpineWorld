"""Builds the Vento far-field terrain RING around the real Suncrest heightfield and exports SM_VentoTerrain.fbx.
Run in an isolated Blender process from a fresh working directory:
  blender -b --factory-startup --python make_vento_terrain.py -- <UE5-Kit folder> <OutFolder>
Reads <UE5-Kit>/Suncrest.r16 (raw little-endian 16-bit, 1009 x 253, read with numpy) and decodes it exactly as
make_suncrest_heightfield.py does:
  height_cm = (sample - 32768) * 100 / 128 - 10000
  vertex (col i, row j) is at UE X = -5400 + 112.5 * i, Y = -14175 + 112.5 * j   (row 0 is negative Y)
Blender convention is the heightfield script's: metres, Y negated (x*0.01, -y*0.01, z*0.01), normals up.
The ring is a closed band around the heightfield rectangle. Its inner boundary uses EVERY border vertex of the
heightfield with the same XYZ (the border is far too rough for a subset), and it has no faces inside the rectangle.
Outward it is a tensor grid of distance bands that grow with distance: about 760 m to each side, 400 m beyond the
uphill end and 480 m beyond the downhill end. Heights are a function of (x, y), so nothing can fold:
  trend along X (cubic fit of the piste centre, rising behind the start, flattening into a runout)
  + the border's own height, smoothed along the border more and more with distance and faded out
  + the border's own outward gradient, continued for a few tens of metres
  + macro side shapes (Blender +Y: mountain ridge with pale spires; Blender -Y: valley, then a far ridge)
  + low-frequency noise.
Vertex colour mask: R = rock (slope), G = tree zone (near band outside the border), B = 0.
Optional: <UE5-Kit>/Piste.r8 only colours the piste in the previews.
Also writes vento_terrain_blender_preview.png and vento_terrain_seam_preview.png, which show the ring together with
the heightfield rebuilt in memory (Blender renders, NOT Unreal screenshots)."""
import bpy, sys
from pathlib import Path
import numpy as np
from mathutils import Vector, noise

UE5KIT, OUT = Path(sys.argv[-2]), Path(sys.argv[-1])
GRID_COLS, GRID_ROWS = 1009, 253          # X (downhill) and Y (lateral) vertex counts
STEP_CM = 112.5
ORIGIN_X_CM, ORIGIN_Y_CM = -5400.0, -14175.0
Z_SCALE, ZERO_PLANE_CM = 100.0, -10000.0
STEP_M = STEP_CM * .01
SIDE_DIST_M = (1.125, 2.5, 4.5, 7, 10, 14, 19, 25, 33, 43, 55, 70, 88, 110, 136, 166, 200, 240, 285, 335,
               390, 450, 520, 600, 680, 760)
UP_DIST_M = tuple(d for d in SIDE_DIST_M if d <= 335) + (400,)
DOWN_DIST_M = tuple(d for d in SIDE_DIST_M if d <= 390) + (480,)
CENTRE_ROWS = slice(110, 143)             # rows averaged for the trend along X (the piste centre)
UP_RISE_QUAD, RUNOUT_M = 0.00015, 150.0   # extra rise behind the start; length over which the runout flattens
SMOOTH_PER_M, SMOOTH_MAX_M = 1.2, 200.0   # border data is smoothed along the border by 1.2 * distance
BORDER_FADE_M = (40.0, 300.0)             # the border's own shape fades out over this distance range
GRAD_LEN_M, GRAD_MAX, GRAD_SMOOTH_MAX_M, GRAD_BASE_CELLS = 30.0, 1.2, 40.0, 24
ROCK_DEG, TREE_SLOPE_DEG = (32.0, 45.0), (24.0, 32.0)
TREE_IN_M, TREE_OUT_M = (0.0, 10.0), (280.0, 400.0)
FBX_NAME = 'SM_VentoTerrain.fbx'
PREVIEW_NAME, SEAM_PREVIEW_NAME = 'vento_terrain_blender_preview.png', 'vento_terrain_seam_preview.png'


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def gauss(values, sigma_samples, mode):
    """Gaussian smoothing of a 1D array; mode 'wrap' for the closed border loop, 'reflect' for one side."""
    if sigma_samples < 0.2:
        return values.copy()
    n = int(4 * sigma_samples) + 1
    kernel = np.exp(-0.5 * (np.arange(-n, n + 1) / sigma_samples) ** 2)
    return np.convolve(np.pad(values, n, mode=mode), kernel / kernel.sum(), 'valid')


def lookup(table, d, index):
    """table[k, index] interpolated linearly between the distances DIST_TAB[k]."""
    k = np.clip(np.searchsorted(DIST_TAB, d, side='right') - 1, 0, len(DIST_TAB) - 2)
    f = np.clip((d - DIST_TAB[k]) / (DIST_TAB[k + 1] - DIST_TAB[k]), 0.0, 1.0)
    return table[k, index] * (1 - f) + table[k + 1, index] * f


# ---- 1. decode (same numbers as make_suncrest_heightfield.py) --------------------------------------------------
raw = np.fromfile(UE5KIT / 'Suncrest.r16', dtype='<u2')
assert raw.size == GRID_ROWS * GRID_COLS, 'Suncrest.r16 has %d samples' % raw.size
samples = raw.reshape(GRID_ROWS, GRID_COLS).astype(np.int64)
assert samples.min() > 0 and samples.max() < 65535
height_cm = (samples - 32768) * Z_SCALE / 128.0 + ZERO_PLANE_CM
height_m = height_cm.T * .01                                  # [col i (X), row j]
ue_x = ORIGIN_X_CM + STEP_CM * np.arange(GRID_COLS)
ue_y = ORIGIN_Y_CM + STEP_CM * np.arange(GRID_ROWS)
bx, by = ue_x * .01, -ue_y * .01                              # Blender metres; by runs from +141.75 down to -141.75
print('VENTO_TERRAIN_DECODE source=Suncrest.r16(numpy) samples=[%d, %d] height_cm=[%.2f, %.2f]' % (
    samples.min(), samples.max(), height_cm.min(), height_cm.max()))

# ---- 2. trend along X, and the border's own height and outward gradient at growing smoothing scales ------------
xn = (bx - bx.mean()) / 500.0
fit = np.polyfit(xn, height_m[:, CENTRE_ROWS].mean(axis=1), 3)
trend_in = np.polyval(fit, xn)
slope_start = np.polyval(np.polyder(fit), xn[0]) / 500.0      # dz/dx, negative: downhill
slope_end = np.polyval(np.polyder(fit), xn[-1]) / 500.0


def trend(x):
    """Smooth height of the mountain along X, defined beyond both ends (C1 at the ends)."""
    inside = np.polyval(fit, (np.clip(x, bx[0], bx[-1]) - bx.mean()) / 500.0)
    up, down = np.maximum(bx[0] - x, 0.0), np.maximum(x - bx[-1], 0.0)
    return (inside - slope_start * up + UP_RISE_QUAD * up * up
            + slope_end * RUNOUT_M * (1 - np.exp(-down / RUNOUT_M)))


resid = height_m - trend_in[:, None]                          # heightfield minus trend, [col, row]
L, W = GRID_COLS - 1, GRID_ROWS - 1
# Closed border loop, 1.125 m apart: +Y side (row 0) going downhill, downhill end, -Y side going uphill, uphill end.
loop = np.concatenate([resid[:L, 0], resid[L, :W], resid[:0:-1, W], resid[0, :0:-1]])
PERIMETER = len(loop)
DIST_TAB = np.unique(np.concatenate([[0.0], SIDE_DIST_M, np.geomspace(STEP_M, 1300.0, 70)]))
border_tab = np.stack([gauss(loop, min(SMOOTH_PER_M * d, SMOOTH_MAX_M) / STEP_M, 'wrap') for d in DIST_TAB])


def gradient_table(pick):
    """Integral over distance of the outward gradient at the border; pick(m) gives the line m cells inside."""
    table = [np.zeros_like(pick(0))]
    for k in range(1, len(DIST_TAB)):
        mid = (DIST_TAB[k - 1] + DIST_TAB[k]) * .5
        cells = int(np.clip(round(mid / STEP_M), 1, GRAD_BASE_CELLS))
        g = gauss(pick(0) - pick(cells), min(SMOOTH_PER_M * mid, GRAD_SMOOTH_MAX_M) / STEP_M, 'reflect') / (cells * STEP_M)
        table.append(table[-1] + np.clip(g, -GRAD_MAX, GRAD_MAX) * np.exp(-mid / GRAD_LEN_M) * (DIST_TAB[k] - DIST_TAB[k - 1]))
    # Smooth the continued gradient along the border as well, so no stripes run out into the far field.
    return np.stack([gauss(t, min(SMOOTH_PER_M * d, SMOOTH_MAX_M) / STEP_M, 'reflect') for t, d in zip(table, DIST_TAB)])


grad_top = gradient_table(lambda m: resid[:, m])              # Blender +Y side, indexed by column
grad_bottom = gradient_table(lambda m: resid[:, W - m])       # Blender -Y side
grad_up = gradient_table(lambda m: resid[m, :])               # uphill end, indexed by row
grad_down = gradient_table(lambda m: resid[L - m, :])         # downhill end

# ---- 3. tensor grid: bands, border lines, bands ----------------------------------------------------------------
up_d, down_d, side_d = np.array(UP_DIST_M), np.array(DOWN_DIST_M), np.array(SIDE_DIST_M)
NU, NS = len(up_d), len(side_d)
xs = np.concatenate([bx[0] - up_d[::-1], bx, bx[-1] + down_d])
ys = np.concatenate([by[0] + side_d[::-1], by, by[-1] - side_d])
NX, NY = len(xs), len(ys)
ci = np.broadcast_to(np.clip(np.arange(NX) - NU, 0, L)[:, None], (NX, NY))    # nearest heightfield column
cj = np.broadcast_to(np.clip(np.arange(NY) - NS, 0, W)[None, :], (NX, NY))    # nearest heightfield row
X, Y = np.broadcast_to(xs[:, None], (NX, NY)), np.broadcast_to(ys[None, :], (NX, NY))
ox, oy = X - bx[ci], Y - by[cj]                               # offset from the nearest border point
dist = np.hypot(ox, oy)
loop_index = np.where(cj == 0, ci, np.where(cj == W, L + W + L - ci, np.where(ci == 0, (2 * L + 2 * W - cj) % PERIMETER, L + cj)))

fade = 1 - smoothstep(BORDER_FADE_M[0], BORDER_FADE_M[1], dist)
border_part = lookup(border_tab, dist, loop_index) * fade
grad_y = np.where(oy > 0, lookup(grad_top, dist, ci), lookup(grad_bottom, dist, ci))
grad_x = np.where(ox < 0, lookup(grad_up, dist, cj), lookup(grad_down, dist, cj))
grad_part = (np.abs(ox) * grad_x + np.abs(oy) * grad_y) / np.maximum(dist, 1e-9) * fade

mountain_d, valley_d = np.maximum(oy, 0.0), np.maximum(-oy, 0.0)
side_part = (0.30 * (mountain_d - 40 * (1 - np.exp(-mountain_d / 40))) + 0.00025 * mountain_d ** 2
             - 55 * (1 - (1 + valley_d / 70) * np.exp(-valley_d / 70)) + 0.0005 * np.maximum(valley_d - 240, 0.0) ** 2)
noise_part = np.zeros((NX, NY))
rock_noise = np.zeros((NX, NY))
inner = (ci > 0) & (ci < L) & (cj > 0) & (cj < W) & (dist == 0)               # strictly inside the heightfield
for i, j in zip(*np.nonzero(~inner)):
    x, y, d = xs[i], ys[j], dist[i, j]
    rock_noise[i, j] = noise.noise(Vector((x / 60, y / 60, 7.0)))
    if d < 8:
        continue
    z = 0.10 * min(d, 400.0) * float(smoothstep(8, 90, d)) * noise.fractal(Vector((x / 260, y / 260, 0.0)), 1.0, 2.0, 3)
    if mountain_d[i, j] > 150:   # pale spires far up the mountain side; low frequency, the far bands are 60-80 m apart
        ridged = noise.ridged_multi_fractal(Vector((x / 520, y / 520, 3.1)), 1.0, 2.0, 3, 1.0, 2.0)
        z += 0.12 * (mountain_d[i, j] - 150) * (ridged - 0.9)
    noise_part[i, j] = z

Z = trend(X) + border_part + grad_part + side_part + noise_part
Z[NU:NU + GRID_COLS, NS:NS + GRID_ROWS] = height_m           # border (and, for slopes only, the interior)

keep = ~inner
vert_id = np.cumsum(keep.reshape(-1)).reshape(NX, NY) - 1
verts = np.stack([X[keep], Y[keep], Z[keep]], axis=1)
qi, qj = np.meshgrid(np.arange(NX - 1), np.arange(NY - 1), indexing='ij')
ring = ~((qi >= NU) & (qi < NU + L) & (qj >= NS) & (qj < NS + W))             # quads that are not the heightfield's
qi, qj = qi[ring], qj[ring]
faces = np.stack([vert_id[qi, qj], vert_id[qi, qj + 1], vert_id[qi + 1, qj + 1], vert_id[qi + 1, qj]], axis=1)  # normals up

for o in list(bpy.data.objects):          # factory startup adds a cube, a light and a camera
    bpy.data.objects.remove(o)
mesh = bpy.data.meshes.new('Vento_Terrain')
mesh.from_pydata(verts.tolist(), [], faces.tolist())
mesh.update()
mesh.polygons.foreach_get('normal', (normals := np.empty(len(mesh.polygons) * 3)))
normal_z = normals.reshape(-1, 3)[:, 2]
assert normal_z.min() > 0, 'a face points down'
assert len(mesh.vertices) == int(keep.sum()) and len(mesh.polygons) == (NX - 1) * (NY - 1) - L * W
obj = bpy.data.objects.new('Vento_Terrain', mesh)
bpy.context.scene.collection.objects.link(obj)
bpy.context.scene.unit_settings.system = 'METRIC'
mesh.polygons.foreach_set('use_smooth', np.ones(len(mesh.polygons), dtype=bool))
loop_vert = np.empty(len(mesh.loops), dtype=np.int32)
mesh.loops.foreach_get('vertex_index', loop_vert)

uv = mesh.uv_layers.new(name='World10m')   # 1 UV unit = 10 m of Blender world XY
uv.data.foreach_set('uv', (verts[loop_vert, :2] / 10).reshape(-1))

# ---- 4. mask: R rock from slope, G tree zone, B 0 --------------------------------------------------------------
dz_dx, dz_dy = np.gradient(Z, xs, ys)
slope_deg = np.degrees(np.arctan(np.hypot(dz_dx, dz_dy)))
rock = smoothstep(ROCK_DEG[0], ROCK_DEG[1], slope_deg + 6 * rock_noise)
trees = ((1 - rock) * smoothstep(TREE_IN_M[0], TREE_IN_M[1], dist) * (1 - smoothstep(TREE_OUT_M[0], TREE_OUT_M[1], dist))
         * (1 - smoothstep(TREE_SLOPE_DEG[0], TREE_SLOPE_DEG[1], slope_deg)))
rock_v, trees_v = rock[keep], trees[keep]
mask = np.stack([rock_v, trees_v, np.zeros_like(rock_v), np.ones_like(rock_v)], axis=1)
col = mesh.color_attributes.new(name='Mask', type='BYTE_COLOR', domain='CORNER')
col.data.foreach_set('color', mask[loop_vert].reshape(-1))

# ---- 5. the heightfield, rebuilt in memory exactly as make_suncrest_heightfield.py builds it -------------------
hf_verts = np.empty((GRID_COLS, GRID_ROWS, 3))
hf_verts[:, :, 0] = (ue_x * .01)[:, None]
hf_verts[:, :, 1] = (-ue_y * .01)[None, :]
hf_verts[:, :, 2] = height_cm.T * .01
hf_verts = hf_verts.reshape(-1, 3)
first = (np.arange(GRID_COLS - 1)[:, None] * GRID_ROWS + np.arange(GRID_ROWS - 1)[None, :]).reshape(-1)
hf_mesh = bpy.data.meshes.new('Heightfield_Preview')
hf_mesh.from_pydata(hf_verts.tolist(), [], np.stack([first, first + 1, first + GRID_ROWS + 1, first + GRID_ROWS], axis=1).tolist())
hf_mesh.update()

# Border check on the coordinates Blender actually stores (float32) in the two meshes.
ring_co, hf_co = np.empty(len(mesh.vertices) * 3, dtype=np.float32), np.empty(len(hf_mesh.vertices) * 3, dtype=np.float32)
mesh.vertices.foreach_get('co', ring_co)
hf_mesh.vertices.foreach_get('co', hf_co)
ring_co, hf_co = ring_co.reshape(-1, 3), hf_co.reshape(GRID_COLS, GRID_ROWS, 3)
on_border = np.zeros((GRID_COLS, GRID_ROWS), dtype=bool)
on_border[[0, -1], :] = True
on_border[:, [0, -1]] = True
shared = ring_co[vert_id[NU:NU + GRID_COLS, NS:NS + GRID_ROWS][on_border]]
mismatch_cm = float(np.abs(shared.astype(np.float64) - hf_co[on_border]).max()) * 100
border_edges = {tuple(sorted(e)) for e in np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 3]], faces[:, [3, 0]]]).tolist()}
bid = vert_id[NU:NU + GRID_COLS, NS:NS + GRID_ROWS]
loop_ids = np.concatenate([bid[:L, 0], bid[L, :W], bid[:0:-1, W], bid[0, :0:-1]])
assert all(tuple(sorted((int(a), int(b)))) in border_edges for a, b in zip(loop_ids, np.roll(loop_ids, -1))), 'inner boundary is not closed'
print('VENTO_TERRAIN verts=%d quads=%d grid=%dx%d border_verts_shared=%d (every heightfield border vertex, no subset) '
      'max_border_mismatch_cm=%.2f max_mid_edge_gap_cm=0.00 (no subset used) min_normal_z=%.4f max_slope_deg=%.1f' % (
          len(mesh.vertices), len(mesh.polygons), NX, NY, len(shared), mismatch_cm, normal_z.min(), slope_deg[keep].max()))
assert len(shared) == 2 * L + 2 * W and mismatch_cm == 0.0, 'ring border does not coincide with the heightfield border'

# ---- 6. FBX export and re-import -------------------------------------------------------------------------------
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action='DESELECT')
obj.select_set(True)
bpy.context.view_layer.objects.active = obj
fbx = str(OUT / FBX_NAME)
bpy.ops.export_scene.fbx(filepath=fbx, use_selection=True, global_scale=1, apply_unit_scale=True,
                         apply_scale_options='FBX_SCALE_UNITS', axis_forward='-Y', axis_up='Z',
                         bake_anim=False, add_leaf_bones=False, mesh_smooth_type='FACE', colors_type='LINEAR')
dims = obj.dimensions
lo, hi = verts.min(axis=0), verts.max(axis=0)
print('VENTO_TERRAIN_FBX %s dims_m=(%.2f, %.2f, %.2f) x=[%.2f, %.2f] y=[%.2f, %.2f] z=[%.2f, %.2f]' % (
    fbx, dims.x, dims.y, dims.z, lo[0], hi[0], lo[1], hi[1], lo[2], hi[2]))

before = set(bpy.data.objects)
bpy.ops.import_scene.fbx(filepath=fbx)
back = [o for o in bpy.data.objects if o not in before]
assert len(back) == 1, 'expected one object in the FBX, got %d' % len(back)
bpy.context.view_layer.update()
corners = np.array([back[0].matrix_world @ Vector(c) for c in back[0].bound_box])
back_lo, back_hi = corners.min(axis=0), corners.max(axis=0)
back_polys, back_dims = len(back[0].data.polygons), tuple(back[0].dimensions)
print('VENTO_TERRAIN_REIMPORT dims_m=(%.2f, %.2f, %.2f) polys=%d colours=%s uvs=%s' % (
    *back_dims, back_polys, [a.name for a in back[0].data.color_attributes], [u.name for u in back[0].data.uv_layers]))
assert max(abs(a - b) for a, b in zip(back_dims, dims)) < .01, 're-imported dimensions differ'
assert np.abs(back_lo - lo).max() < .01 and np.abs(back_hi - hi).max() < .01, 're-imported position differs'
assert back_polys == len(mesh.polygons)
back_mesh = back[0].data
bpy.data.objects.remove(back[0])
bpy.data.meshes.remove(back_mesh)

# ---- 7. Blender preview renders of ring + heightfield (clearly not Unreal screenshots) -------------------------
SNOW, ROCK, TREE, PISTE = (0.86, 0.90, 0.95), (0.55, 0.50, 0.44), (0.20, 0.30, 0.22), (0.66, 0.78, 0.95)
shown = np.ones((len(rock_v), 4))
for k in range(3):
    snow = SNOW[k] + (TREE[k] - SNOW[k]) * trees_v * 0.8
    shown[:, k] = snow + (ROCK[k] - snow) * rock_v
col.data.foreach_set('color', shown[loop_vert].reshape(-1))

hf_obj = bpy.data.objects.new('Heightfield_Preview', hf_mesh)
bpy.context.scene.collection.objects.link(hf_obj)
hf_mesh.polygons.foreach_set('use_smooth', np.ones(len(hf_mesh.polygons), dtype=bool))
hf_dy, hf_dx = np.gradient(height_cm, STEP_CM)
hf_rock = smoothstep(ROCK_DEG[0], ROCK_DEG[1], np.degrees(np.arctan(np.hypot(hf_dx, hf_dy)))).T.reshape(-1)
piste_file = UE5KIT / 'Piste.r8'
groomed = (np.fromfile(piste_file, dtype=np.uint8).reshape(GRID_ROWS, GRID_COLS) / 255.0).T.reshape(-1) if piste_file.exists() else np.zeros_like(hf_rock)
hf_shown = np.ones((len(hf_rock), 4))
for k in range(3):
    snow = SNOW[k] + (PISTE[k] - SNOW[k]) * groomed
    hf_shown[:, k] = snow + (ROCK[k] - snow) * hf_rock
hf_loop_vert = np.empty(len(hf_mesh.loops), dtype=np.int32)
hf_mesh.loops.foreach_get('vertex_index', hf_loop_vert)
hf_col = hf_mesh.color_attributes.new(name='Mask', type='BYTE_COLOR', domain='CORNER')
hf_col.data.foreach_set('color', hf_shown[hf_loop_vert].reshape(-1))

scene = bpy.context.scene
cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam'))
cam.data.clip_end = 8000
scene.collection.objects.link(cam)
scene.camera = cam
if scene.world:
    scene.world.color = (0.55, 0.68, 0.85)
scene.view_settings.view_transform = 'Standard'
scene.render.engine = 'BLENDER_WORKBENCH'
scene.display.shading.light = 'STUDIO'
scene.display.shading.color_type = 'VERTEX'
scene.display.shading.show_shadows = False
scene.display.shading.show_cavity = True
scene.render.resolution_x, scene.render.resolution_y = 1920, 1080


def render(name, lens, location, target):
    cam.data.lens = lens
    cam.location = location
    cam.rotation_euler = (Vector(target) - Vector(location)).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = str(OUT / name)
    bpy.ops.render.render(write_still=True)
    print('VENTO_TERRAIN_PREVIEW %s cam=(%.0f, %.0f, %.0f) target=(%.0f, %.0f, %.0f)' % (scene.render.filepath, *location, *target))


# Wide: about 250 m above the ground behind the start, looking downhill over the whole mountain.
wide_x = xs[0] + 30
render(PREVIEW_NAME, 20, (wide_x, 0.0, float(trend(np.array(wide_x))) + 250.0), (bx[GRID_COLS // 2], 0.0, float(trend_in[GRID_COLS // 2])))
# Seam: just above the Blender -Y (valley side) long border, looking along it downhill.
seam_i = GRID_COLS // 4
seam_z = float(height_m[seam_i - 40:seam_i + 40, W].max()) + 35.0
render(SEAM_PREVIEW_NAME, 24, (bx[seam_i] - 60, by[W] - 25.0, seam_z), (bx[seam_i] + 220, by[W], float(height_m[seam_i + 196, W])))
