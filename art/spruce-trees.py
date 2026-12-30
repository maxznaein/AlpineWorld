"""Whole spruces for the flat trees of the lighter settings and of far slopes: the boughs of art/needles.py grown round a trunk and
photographed by Blender. Writes the six spruces of spruce.webp and ildervale-grove.webp; their fourth columns (larch, snag, birch) stay.
uv run --with bpy==5.3.1 --with numpy --with pillow python art/spruce-trees.py public/assets [samples]"""
import bpy, importlib.util, math, os, random, sys, tempfile
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image
here = os.path.dirname(os.path.abspath(__file__)); spec = importlib.util.spec_from_file_location('needles', os.path.join(here, 'needles.py')); N = importlib.util.module_from_spec(spec); spec.loader.exec_module(N)
TALL, W, H = 8, 512, 1024
# Column, row, snow load, lowest boughs, widest reach (both of the height), how full.
TREES = [(0, 0, 2.7, .125, .150, 1.1), (1, 0, 2.3, .215, .113, 1), (2, 0, .7, .135, .180, 1.15), (0, 1, 3, .19, .175, 1.1), (1, 1, 1.5, .315, .125, .9), (2, 1, 3.4, .085, .187, 1.2)]

def branch(load):
    """A bough with its flat spray and its hanging shoots, as one mesh to plant many times."""
    parts = []
    for side in (0, 1):
        before = set(bpy.data.objects); N.bough(load, side); parts += [o for o in bpy.data.objects if o not in before]
    seen = bpy.context.evaluated_depsgraph_get(); out = []
    for o in parts:
        out.append(bpy.data.meshes.new_from_object(o.evaluated_get(seen)))
    for o in parts: bpy.data.objects.remove(o)
    return out

def tree(branches, k, load, low, reach, full):
    r = random.Random(90 + k); scene = bpy.context.scene; wood = N.Shape(); lean = r.uniform(-.004, .004)
    stem = [Vector((lean * TALL * (i / 40) ** 2 * 3, 0, TALL * (.005 + .985 * i / 40))) for i in range(41)]
    wood.tube(stem, [TALL * (.0092 - .0086 * i / 40) for i in range(41)], lambda t: (.098, .072, .054), 12)
    made = [wood.put('stem', bpy.data.materials['wood'], True)]; h, turn = low, r.random() * 6
    def plant(h, a, long):
        h = max(h, low); at = stem[min(40, int(h * 40))]; f = (h - low) / (1 - low); pitch = math.radians(-24 + 46 * f ** 1.3 + r.gauss(0, 6) - 3 * load * (1 - f))
        m = Matrix.Translation(Vector((at.x, 0, h * TALL))) @ Matrix.Rotation(a, 4, 'Z') @ Matrix.Rotation(-pitch, 4, 'Y') @ Matrix.Rotation(r.gauss(0, .18), 4, 'X') @ Matrix.Diagonal((long / 1.4, long / 1.4 * r.uniform(.85, 1.15) * r.choice((-1, 1)), long / 1.4, 1))
        for me in branches[max(0, min(3, round(load + r.gauss(0, .55))))]:
            o = bpy.data.objects.new('b', me); o.matrix_world = m; scene.collection.objects.link(o); made.append(o)
    while h < .985:
        f = (h - low) / (1 - low); n = max(3, round((6.2 - 2.4 * f) * full)); size = reach * TALL * ((1 - f) ** .82 * min(1, .72 + f * 2.6) + .035)
        for j in range(n):
            if r.random() < .05: continue
            plant(min(.985, h + r.gauss(0, .006)), turn + math.tau * j / n + r.gauss(0, .22), size * r.uniform(.70, 1.10))
        turn += 1.1 + r.random(); h += (.030 - .015 * f) * r.uniform(.8, 1.25)
    return made

N.studio(); scene = bpy.context.scene; scene.cycles.samples = int(sys.argv[2]) if len(sys.argv) > 2 else 48; scene.cycles.max_bounces = 2
scene.render.resolution_x, scene.render.resolution_y = W * 2, H * 2
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); scene.collection.objects.link(sun); sun.data.energy = 2.3; sun.data.angle = .9; sun.rotation_euler = (.62, -.45, 0)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scene.collection.objects.link(cam); scene.camera = cam; cam.data.type = 'ORTHO'; cam.data.ortho_scale = TALL
# Seen a little from above, as the far slopes are.
tilt = math.radians(11); cam.rotation_euler = (math.pi / 2 - tilt, 0, 0); cam.location = Vector((0, -20 * math.cos(tilt), TALL / 2 + 20 * math.sin(tilt)))
branches = [branch(l) for l in range(4)]; only = os.environ.get('ONLY'); tiles = {}
with tempfile.TemporaryDirectory() as tmp:
    for k, (col, row, load, low, reach, full) in enumerate(TREES):
        if only and str(k) not in only: continue
        made = tree(branches, k, load, low, reach, full); scene.render.filepath = os.path.join(tmp, 'a.png'); bpy.ops.render.render(write_still=True)
        for o in made: bpy.data.objects.remove(o)
        a = np.asarray(Image.open(scene.render.filepath).convert('RGBA')).astype(float) / 255; a = np.concatenate([a[..., :3] ** 2.2 * a[..., 3:], a[..., 3:]], 2).reshape(H, 2, W, 2, 4).mean((1, 3))
        al = a[..., 3:]; a = np.concatenate([np.where(al > 0, (a[..., :3] / np.maximum(al, 1e-4)) ** (1 / 2.2), 0), al], 2)
        tiles[col, row] = Image.fromarray(N.ready(a, 1.4), 'RGBA'); q = a[a[..., 3] > .31]
        print('tree', k, 'cover', round(float((a[..., 3] > .31).mean()), 3), 'mean', (q[:, :3].mean(0) * 255).round(), flush=True)
for name in ('spruce', 'ildervale-grove'):
    f = os.path.join(here, '../public/assets', name + '.webp'); i = Image.open(f).convert('RGBA')
    for (c, r), t in tiles.items(): i.paste(t, (c * W, r * H))
    i.save(os.path.join(sys.argv[1], name + '.webp'), quality=88, method=6, exact=True)
