"""Writes the Vento forest as a list of tree positions for place_vento_resort.py.
Reads SourceArt/Vento/SM_VentoMountain.fbx (make_vento_mountain.py) and its `Mask` colour (R rock, G tree zone,
B groomed piste) and picks mesh vertices in the tree zone with Poisson-disc spacing, so every tree stands on a vertex
of the mesh that Unreal also uses.
Run in an isolated Blender process:
  blender -b --factory-startup --python make_vento_tree_points.py -- <SM_VentoMountain.fbx> <out.csv>
CSV columns: type, x_cm, y_cm, z_cm, yaw_deg, scale. Unreal cm on the mesh itself (Unreal Y = -Blender Y);
the actor offset (Vento_Mountain sits 10 cm down) is applied by the placement script, not here."""
import bpy, sys, time
from pathlib import Path
import numpy as np

FBX, OUT = Path(sys.argv[-2]), Path(sys.argv[-1])
T0 = time.time()
SEED = 7
MAX_TREES = 25000
SPACING_M = (7.0, 9.0)                 # each tree keeps a random radius in this range clear of the next
TREE_G, ROCK_R, PISTE_B = 0.5, 0.5, 0.2
# Same pads and gondola as make_vento_mountain.py (Blender metres): name, centre x, y, size x, y; plus a clear margin.
PADS = [('summit_station', -40.0, 0.0, 40.0, 30.0), ('gondola_top', -40.0, 78.0, 30.0, 24.0),
        ('base_station', 1100.0, 24.0, 120.0, 80.0), ('car_park_road', 1290.0, 10.0, 160.0, 50.0),
        ('groomer_shed', 1075.0, -85.0, 50.0, 30.0), ('beginner_shelf', 850.0, -150.0, 150.0, 80.0)]
PAD_MARGIN_M = 8.0
GONDOLA = ((1085.0, 60.0), (-40.0, 78.0))
GONDOLA_CLEAR_M = 10.0 + 6.0           # 20 m corridor (half 10 m) plus a crown margin
TYPES = (('SM_Conifer_A', 0.25), ('SM_Conifer_B', 0.25), ('SM_Conifer_C', 0.25), ('SM_Larch_A', 0.25))

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
bpy.ops.import_scene.fbx(filepath=str(FBX))
objs = [o for o in bpy.data.objects if o.type == 'MESH']
assert len(objs) == 1, 'expected one mesh in the FBX, got %d' % len(objs)
obj = objs[0]
mesh = obj.data
mw = np.array(obj.matrix_world)
co = np.empty(len(mesh.vertices) * 3)
mesh.vertices.foreach_get('co', co)
co = co.reshape(-1, 3) @ mw[:3, :3].T + mw[:3, 3]

attr = mesh.color_attributes.get('Mask')
assert attr is not None, 'no Mask colour; layers: %s' % [a.name for a in mesh.color_attributes]
rgba = np.empty(len(attr.data) * 4)
attr.data.foreach_get('color', rgba)
rgba = rgba.reshape(-1, 4)
if attr.domain == 'CORNER':
    loop_vert = np.empty(len(mesh.loops), dtype=np.int64)
    mesh.loops.foreach_get('vertex_index', loop_vert)
    sums = np.zeros((len(co), 3))
    np.add.at(sums, loop_vert, rgba[:, :3])
    counts = np.bincount(loop_vert, minlength=len(co))[:, None]
    mask = sums / np.maximum(counts, 1)
else:
    mask = rgba[:, :3]
r, g, b = mask[:, 0], mask[:, 1], mask[:, 2]

x, y = co[:, 0], co[:, 1]
keep = (g > TREE_G) & (r <= ROCK_R) & (b <= PISTE_B)
for _, cx, cy, sx, sy in PADS:
    keep &= ~((np.abs(x - cx) < sx / 2 + PAD_MARGIN_M) & (np.abs(y - cy) < sy / 2 + PAD_MARGIN_M))
(ax, ay), (bx, by) = GONDOLA
dx, dy = bx - ax, by - ay
t = np.clip(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1)
keep &= np.hypot(x - (ax + t * dx), y - (ay + t * dy)) > GONDOLA_CLEAR_M
cand = np.nonzero(keep)[0]
print('TREE_CANDIDATES verts=%d mask_g_max=%.2f tree_zone=%d after_rock_piste_pads_gondola=%d' % (
    len(co), g.max(), int((g > TREE_G).sum()), len(cand)))

# Poisson-disc by dart throwing in random order over the candidate vertices; a hash grid finds neighbours.
rng = np.random.default_rng(SEED)
cand = cand[rng.permutation(len(cand))]
radius = rng.uniform(*SPACING_M, size=len(cand))
cell = SPACING_M[1]
grid = {}
picked = []
for i, rad in zip(cand, radius):
    px, py = x[i], y[i]
    gx, gy = int(np.floor(px / cell)), int(np.floor(py / cell))
    ok = True
    for nx in (gx - 1, gx, gx + 1):
        for ny in (gy - 1, gy, gy + 1):
            for qx, qy, qr in grid.get((nx, ny), ()):
                if (qx - px) ** 2 + (qy - py) ** 2 < max(rad, qr) ** 2:
                    ok = False
                    break
            if not ok:
                break
        if not ok:
            break
    if ok:
        grid.setdefault((gx, gy), []).append((px, py, rad))
        picked.append(i)
        if len(picked) >= MAX_TREES:
            break
picked = np.array(picked, dtype=np.int64)

names = [n for n, _ in TYPES]
kind = rng.choice(len(names), size=len(picked), p=[w for _, w in TYPES])
yaw = rng.uniform(0, 360, size=len(picked))
scale = rng.uniform(0.8, 1.2, size=len(picked))
OUT.parent.mkdir(parents=True, exist_ok=True)
with open(OUT, 'w', newline='') as f:
    f.write('type,x_cm,y_cm,z_cm,yaw_deg,scale\n')
    for k, i, w, s in zip(kind, picked, yaw, scale):
        f.write('%s,%.1f,%.1f,%.1f,%.1f,%.3f\n' % (names[k], x[i] * 100, -y[i] * 100, co[i, 2] * 100, w, s))
counts = {n: int((kind == j).sum()) for j, n in enumerate(names)}
print('TREE_POINTS_OK trees=%d %s capped=%s x_cm=[%.0f, %.0f] y_cm=[%.0f, %.0f] z_cm=[%.0f, %.0f] csv=%s t=%.0fs' % (
    len(picked), ' '.join('%s=%d' % kv for kv in counts.items()), len(picked) >= MAX_TREES,
    x[picked].min() * 100, x[picked].max() * 100, -y[picked].max() * 100, -y[picked].min() * 100,
    co[picked, 2].min() * 100, co[picked, 2].max() * 100, OUT, time.time() - T0))
