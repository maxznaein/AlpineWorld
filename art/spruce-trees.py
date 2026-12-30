"""Whole spruces for the flat trees of the lighter settings and of far slopes: the boughs of art/needles.py grown round a trunk and
photographed by Blender. Writes the six spruces of spruce.webp and ildervale-grove.webp, and the bare larch and the snag of spruce.webp;
the birches in the fourth column of ildervale-grove.webp stay.
uv run --with bpy==5.3.1 --with numpy --with pillow python art/spruce-trees.py public/assets [samples]"""
import bpy, importlib.util, math, os, random, sys, tempfile
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image
here = os.path.dirname(os.path.abspath(__file__)); spec = importlib.util.spec_from_file_location('needles', os.path.join(here, 'needles.py')); N = importlib.util.module_from_spec(spec); spec.loader.exec_module(N)
TALL, W, H = 8, 512, 1024
# Column, row, snow load, lowest boughs, widest reach (both of the height), how full.
TREES = [(0, 0, 2.7, .070, .178, 1.15), (1, 0, 2.3, .105, .150, 1.1), (2, 0, .7, .075, .200, 1.2), (0, 1, 3, .090, .195, 1.15), (1, 1, 1.5, .170, .158, 1), (2, 1, 3.4, .060, .205, 1.2)]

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

def bare(dead):
    """A larch in winter: uneven limbs that dip and turn up again, and all along them fine twigs that hang. Or a dead spruce, snapped off, with the stumps of its limbs."""
    r = random.Random(37 if dead else 12); wood, snow = N.Shape(), N.Shape(); top = .73 if dead else .985; bark = (.150, .135, .118) if dead else (.092, .073, .058)
    stem = [Vector((.05 * math.sin(i * .11 + 1) + .02 * math.sin(i * .37), 0, TALL * (.005 + (top - .005) * i / 60))) for i in range(61)]
    wood.tube(stem, [TALL * ((.0105 - .0055 * i / 60) if dead else (.0098 - .0088 * i / 60)) * (1 + .06 * r.gauss(0, 1)) for i in range(61)], lambda t: tuple(c * r.uniform(.8, 1.15) for c in bark), 12)
    if dead:
        for _ in range(7):
            a = r.random() * 6; p = stem[-1] + Vector((math.cos(a), math.sin(a), 0)) * .025; wood.tube([p - N.UP * .1, p + N.UP * r.uniform(.05, .34)], [.022, .002], lambda t: (.30, .23, .15), 5)
    def limb(p, d, long, thick, order, fall, rise):
        n = max(4, round(long / .05)); pts = [p]
        for i in range(n):
            t = i / n; d = (d + Vector((r.gauss(0, .07), r.gauss(0, .07), r.gauss(0, .05) - fall * (1 - t) + rise * t))).normalized(); pts.append(pts[-1] + d * long / n)
        tone = bark if order == 0 else ((.20, .185, .165) if dead else (.105, .084, .066)); k = r.uniform(.75, 1.25)
        wood.tube(pts, [max(.0042, thick * (1 - .8 * i / n)) for i in range(n + 1)], lambda t: tuple(c * k for c in tone), 5)
        if order == 0 and long > .25:
            # Snow lies along a limb in strips, thick in the middle and thin at both ends.
            q = 0
            while q < n * .8 - 2:
                m = min(len(pts) - 1, q + r.randint(3, 8)); run = [v + N.UP * thick * .8 for v in pts[q:m + 1]]
                if r.random() < .75: snow.tube(run, [.003 + (thick * .55 + .009) * math.sin(math.pi * (k + .15) / (m - q + .3)) * r.uniform(.8, 1.15) for k in range(len(run))], lambda t: (.7, .7, .7), 7)
                q = m + r.randint(0, 2)
        return pts
    h, turn = (.10 if dead else .15), 0
    while h < top - .012:
        f = (h - .15) / .85; turn += 2.4 + r.gauss(0, .5); at = stem[min(60, int(h / top * 60))]
        if dead: size = r.choice((.12, .2, .3, .5, .85)) * r.uniform(.7, 1.2) * (1 - .4 * f); pitch = r.gauss(-.12, .2)
        else: size = TALL * (.165 * max(0, 1 - f) ** .8 * min(1, .75 + 2 * f) + .012) * r.uniform(.55, 1.15); pitch = -.12 + .75 * f + r.gauss(0, .12)
        d = Vector((math.cos(turn) * math.cos(pitch), math.sin(turn) * math.cos(pitch), math.sin(pitch))); pts = limb(at.copy(), d, size, .008 + .012 * size, 0, .05, .10)
        q = 1.
        while q < len(pts) - 1 and not (dead and size < .3):
            p = pts[int(q)]; ax = (pts[int(q) + 1] - p).normalized(); side = ax.cross(N.UP).normalized() * r.choice((-1, 1)); t = q / len(pts)
            twig = limb(p, (ax * .6 + side * r.uniform(.3, 1) - N.UP * r.uniform(.0, .5)).normalized(), (.42 * (1 - t) + .16) * min(1, .4 + size) * r.uniform(.5, 1.2), .0055, 1, .0 if dead else .16, -.05)
            if not dead:
                for w in range(1, len(twig) - 1, r.choice((1, 1, 2))): limb(twig[w], Vector((r.gauss(0, .5), r.gauss(0, .5), -r.uniform(.3, 1))).normalized(), r.uniform(.08, .24), .0042, 2, .14, 0)
            q += r.uniform(1.6, 3) if dead else r.uniform(.6, 1.5)
        h += r.uniform(.012, .034) if dead else (.0150 - .006 * f) * r.uniform(.5, 1.5)
    made = [wood.put('wood', bpy.data.materials['wood'], True)]
    if snow.v: made.append(snow.put('snow', bpy.data.materials['snow'], True))
    return made

N.studio(); scene = bpy.context.scene; scene.cycles.samples = int(sys.argv[2]) if len(sys.argv) > 2 else 48; scene.cycles.max_bounces = 2
scene.render.resolution_x, scene.render.resolution_y = W * 2, H * 2
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); scene.collection.objects.link(sun); sun.data.energy = 2.3; sun.data.angle = .9; sun.rotation_euler = (.62, -.45, 0)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scene.collection.objects.link(cam); scene.camera = cam; cam.data.type = 'ORTHO'; cam.data.ortho_scale = TALL
# Seen a little from above, as the far slopes are.
tilt = math.radians(11); cam.rotation_euler = (math.pi / 2 - tilt, 0, 0); cam.location = Vector((0, -20 * math.cos(tilt), TALL / 2 + 20 * math.sin(tilt)))
only = os.environ.get('ONLY'); tiles = {}; branches = [branch(l) for l in range(4)] if not only or set(only) - set('67') else 0
with tempfile.TemporaryDirectory() as tmp:
    for k, (col, row, *form) in enumerate(TREES + [(3, 0, False), (3, 1, True)]):
        if only and str(k) not in only: continue
        made = tree(branches, k, *form) if k < 6 else bare(*form); scene.render.filepath = os.path.join(tmp, 'a.png'); bpy.ops.render.render(write_still=True)
        for o in made: bpy.data.objects.remove(o)
        a = np.asarray(Image.open(scene.render.filepath).convert('RGBA')).astype(float) / 255; a = np.concatenate([a[..., :3] ** 2.2 * a[..., 3:], a[..., 3:]], 2).reshape(H, 2, W, 2, 4).mean((1, 3))
        al = a[..., 3:]; a = np.concatenate([np.where(al > 0, (a[..., :3] / np.maximum(al, 1e-4)) ** (1 / 2.2), 0), al], 2)
        tiles[col, row] = Image.fromarray(N.ready(a, .7 if k == 6 else 1.4), 'RGBA'); q = a[a[..., 3] > .31]  # bare twigs let the sky through, far off too
        print('tree', k, 'cover', round(float((a[..., 3] > .31).mean()), 3), 'mean', (q[:, :3].mean(0) * 255).round(), flush=True)
for name in ('spruce', 'ildervale-grove'):
    f = os.path.join(here, '../public/assets', name + '.webp'); i = Image.open(f).convert('RGBA')
    for (c, r), t in tiles.items():
        if c < 3 or name == 'spruce': i.paste(t, (c * W, r * H))
    i.save(os.path.join(sys.argv[1], name + '.webp'), quality=88, method=6, exact=True)
