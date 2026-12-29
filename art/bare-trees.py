"""The bare trees of the open mountains close to (src/open-view.js): a larch in winter and a dead snag, in the shape of their pictures in
public/assets/spruce.webp, which they stand in for near the rider. Blender works out the shade the boughs throw on one another.

    python -m pip install bpy==5.3.1 numpy
    python art/bare-trees.py src/bare-trees-mesh.js

One unit is the height of the picture, y up, with the foot at y = 0."""
import base64, math, random, sys
import bpy, numpy as np
from mathutils import Vector, noise

bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene
scene.render.engine = 'CYCLES'; scene.cycles.samples = 96
scene.world = bpy.data.worlds.new('w'); scene.world.light_settings.distance = .05
UP = Vector((0, 1, 0))

class Build:
    def __init__(self): self.v, self.f, self.kind = [], [], []
    def tube(self, line, radii, sides, rough=0):
        rows = []
        for i, p in enumerate(line):
            way = (line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]).normalized(); a = way.cross(UP if abs(way.y) < .9 else Vector((1, 0, 0))).normalized(); b = way.cross(a); row = []
            for k in range(sides):
                t = 2 * math.pi * k / sides; q = a * math.cos(t) + b * math.sin(t); r = radii[i] * (1 + rough * noise.noise(Vector((q.x * 2, p.y * 40, q.z * 2))))
                row.append(len(self.v)); self.v.append(p + q * r)
            rows.append(row)
        for q, w in zip(rows, rows[1:]):
            for k in range(sides): self.f.append((q[k], q[(k + 1) % sides], w[(k + 1) % sides], w[k])); self.kind.append(0)
    def spike(self, p, way, r):
        # A twig: three thin faces to a point.
        a = way.cross(UP + Vector((.1, 0, .2))).normalized() * r; b = way.normalized().cross(a); i = len(self.v)
        self.v += [p + a, p - a * .5 + b * .87, p - a * .5 - b * .87, p + way]
        for k in range(3): self.f.append((i + k, i + (k + 1) % 3, i + 3)); self.kind.append(0)
    def snow(self, line, wide, high):
        # A ridge of snow along the top of a bough.
        rows = []
        for i, p in enumerate(line):
            way = (line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]).normalized(); side = way.cross(UP).normalized(); end = 0 if i in (0, len(line) - 1) else 1
            rows.append([len(self.v) + k for k in range(3)]); w = wide * (.25 + .75 * end); self.v += [p - side * w, p + UP * high * (.2 + .8 * end), p + side * w]
        for q, w in zip(rows, rows[1:]):
            for k in range(2): self.f.append((q[k], w[k], w[k + 1], q[k + 1])); self.kind.append(1)

def bough(b, rng, y, a, long, r, rise, droop, joints, r0, twigs, snowy):
    out = Vector((math.cos(a), 0, math.sin(a))); side = Vector((-out.z, 0, out.x)); bend = rng.uniform(-.12, .12); start = Vector((0, y, 0)) + out * r0 * .5
    at = lambda s: start + out * long * s + UP * long * (rise * s - droop * s * s) + side * long * bend * math.sin(3 * s)
    line = [at(i / joints) for i in range(joints + 1)]; radii = [r * (1 - .8 * i / joints) for i in range(joints + 1)]; b.tube(line, radii, 3)
    for k in range(twigs):
        s = .2 + .8 * (k + rng.random() * .7) / twigs; way = out * rng.uniform(.25, .7) + side * (1 if k % 2 else -1) * rng.uniform(.25, .9) - UP * rng.uniform(.35, 1.0)
        b.spike(at(min(s, 1)), way.normalized() * long * rng.uniform(.26, .44) * (1.15 - .4 * s), r * .72)
    if rng.random() < snowy:
        s = rng.uniform(.1, .4); e = rng.uniform(.65, 1); b.snow([at(s + (e - s) * i / 2) + UP * r * .5 for i in range(3)], r * rng.uniform(1.4, 2.0), r * rng.uniform(1.6, 2.6))

def larch():
    b, rng = Build(), random.Random(4); trunk = lambda y: .0098 * (1 - y / 1.0) ** .8 + .0009
    b.tube([Vector((.002 * math.sin(9 * y), y, .002 * math.cos(7 * y))) for y in [i * .977 / 11 for i in range(12)]], [trunk(i * .977 / 11) for i in range(12)], 7, .22)
    y, a = .135, 0
    while y < .955:
        # Thin at the top, broadest a third of the way up, and never two boughs from one place.
        k = (y - .135) / .82; long = (.115 - .085 * k ** 1.35) * rng.uniform(.62, 1.08)
        a += 2.4 + rng.uniform(-.4, .4); bough(b, rng, y, a, long, .0030 * (1 - .5 * k), rng.uniform(.12, .32), rng.uniform(.35, .75), 2, trunk(y), 7 if k < .7 else 5, .7); y += rng.uniform(.011, .020)
    return b
def snag():
    b, rng = Build(), random.Random(9); trunk = lambda y: .0104 * (1 - .55 * y / .74)
    ys = [i * .70 / 9 for i in range(10)]; line = [Vector((.004 * math.sin(6 * y), y, .003 * math.sin(4 * y + 1))) for y in ys]
    b.tube(line + [Vector((.004, .722, .001)), Vector((.007, .742, .003))], [trunk(y) for y in ys] + [.0042, .0004], 12, .34)
    y, a = .06, 0
    while y < .69:
        a += 2.4 + rng.uniform(-.7, .7); long = rng.choice([.018, .03, .045, .06, .09]) * rng.uniform(.8, 1.15)
        bough(b, rng, y, a, long + trunk(y), .0030, rng.uniform(-.35, .3), rng.uniform(-.1, .2), 2, trunk(y), 4 if long > .028 else 1, .5); y += rng.uniform(.008, .019)
    return b

pack = lambda a, kind: base64.b64encode(np.round(np.array(a)).astype(kind).tobytes()).decode(); out = []
for name, b in (('larch', larch()), ('snag', snag())):
    me = bpy.data.meshes.new(name); me.from_pydata(b.v, [], b.f); me.update(); o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    me.materials.append(bpy.data.materials.new('m')); tone = me.color_attributes.new('ao', 'BYTE_COLOR', 'CORNER'); me.color_attributes.active_color = tone
    for p in me.polygons: p.use_smooth = True
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    me = o.data; tone = me.color_attributes['ao']; me.calc_loop_triangles(); P, N, A, first = [], [], [], 0
    for kind in (0, 1):
        if kind: first = len(P)
        for t in me.loop_triangles:
            if b.kind[t.polygon_index] != kind: continue
            up = me.polygons[t.polygon_index].normal; flip = kind and up.y < 0
            for i in (reversed(t.loops) if flip else t.loops):
                n = me.corner_normals[i].vector; P.append(me.vertices[me.loops[i].vertex_index].co.copy()); N.append((-n if flip else n).copy()); co = P[-1]; A.append(min(1, max(.2, tone.data[i].color[0]) * (1 if kind else .86 + .75 * noise.noise(Vector((math.atan2(co.z, co.x) * 2.3, co.y * 5, 3))))))
    bpy.data.objects.remove(o); print(name, 'triangles', len(P) // 3, 'of them snow', (len(P) - first) // 3, 'wide', round(max(abs(p.x) for p in P), 3), 'shade', round(float(np.mean(A)), 2))
    out.append(f"{{snow:{first},position:'{pack(np.array(P) / .00004, '<i2')}',normal:'{pack(np.array(N) * 127, 'i1')}',shade:'{pack(np.array(A) * 255, 'u1')}'}}")
open(sys.argv[1], 'w').write('// Bare trees close to, made by art/bare-trees.py. Do not edit by hand.\n// step: metres of a tree one metre high; the larch, then the snag.\nexport const BARE={step:.00004,trees:[' + ',\n'.join(out) + ']}\n')
