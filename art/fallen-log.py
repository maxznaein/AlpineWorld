"""A fallen trunk half buried in the snow of the woods (src/open-view.js): bark, the stubs of its boughs, and the snow along its back.
Sculpted fine, then cut down to a few triangles that keep the normals and the shade of the fine one.

    python -m pip install bpy==5.3.1 numpy
    python art/fallen-log.py src/fallen-log-mesh.js

Metres, lying along x, y up, with the snow at y = 0."""
import base64, math, random, sys
import bpy, bmesh, numpy as np
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree

FACES = {'bark': 230, 'snow': 170}; HALF = 2.3
bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene
scene.render.engine = 'CYCLES'; scene.cycles.samples = 128
scene.world = bpy.data.worlds.new('w'); scene.world.light_settings.distance = .5
rng = random.Random(11)
line = lambda x: Vector((x, .07 + .035 * math.sin(x * 1.3 + .4) - .03 * (x / HALF) ** 2, .10 * math.sin(x * .8)))
girth = lambda x: .19 - .032 * x + .05 * max(0, -x - 1.9)

def grid(rows, n, at, closed):
    v = [at(i / (rows - 1), k / (n if closed else n - 1)) for i in range(rows) for k in range(n)]; w = n if closed else n - 1
    f = [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for i in range(rows - 1) for k in range(w)]
    me = bpy.data.meshes.new('g'); me.from_pydata(v, [], f); me.update(); return me
def trunk(t, u):
    # The ends are broken, not sawn: splinters, and a hollow behind them.
    x = -HALF + 2 * HALF * min(1, max(0, (t - .06) / .88)); a = 2 * math.pi * u; end = max(0, .06 - t, t - .94) / .06; c = line(x)
    r = girth(x) * (1 + .09 * noise.noise(Vector((x * 2.2, math.cos(a) * 3, math.sin(a) * 3))) + .05 * noise.noise(Vector((x * 5, math.cos(a) * 9, math.sin(a) * 9))))
    jag = .16 * noise.noise(Vector((math.cos(a) * 4, math.sin(a) * 4, x))) * (1 if t < .5 else -1)
    r *= 1 - end * .97; x += jag * (1 if t < .06 or t > .94 else 0) - math.copysign(.12, t - .5) * end
    return (x, c.y + r * math.cos(a), c.z + r * math.sin(a))
def lying(t, u):
    # Snow along the back, thin where it slid off, and thinning out to nothing at its edges.
    x = -HALF * .97 + 2 * HALF * .97 * t; c = line(x); p = Vector((x * 1.5, 3, 0)); patch = min(1, max(0, .62 + 1.5 * noise.noise(p))) * min(1, 9 * t, 9 * (1 - t))
    a = (u - .5) * 2 * (1.05 + .25 * noise.noise(Vector((x * 3, u * 2, 5)))) * (.55 + .45 * patch); edge = 1 - abs(2 * u - 1) ** 2.4
    r = girth(x) + .012 + (.03 + .13 * patch) * edge - .03 * (1 - edge) + .012 * noise.noise(Vector((x * 6, u * 5, 1)))
    if patch < .05: r = girth(x) * .8
    return (x, c.y + r * math.cos(a), c.z + r * math.sin(a))

bark = grid(200, 72, trunk, True); bm = bmesh.new(); bm.from_mesh(bark)
for x, a, long, thick in [(-1.5, .5, .42, .034), (-.7, -.8, .28, .03), (.1, .9, .5, .026), (.9, -.45, .36, .024), (1.5, .25, .6, .02), (1.9, -1.0, .3, .017)]:
    c = line(x); way = Vector((.55, math.cos(a), math.sin(a))).normalized(); side = way.cross(Vector((1, 0, 0))).normalized(); over = way.cross(side); start = c + way * girth(x) * .6; rings = []
    for i in range(9):
        s = i / 8; p = start + way * (long * s) + Vector((0, .05 * s * s, 0)) + side * .02 * math.sin(7 * s + x); r = thick * (1 - .55 * s) * (1 if i < 8 else .15)
        rings.append([bm.verts.new(p + side * r * math.cos(k * math.pi / 5) + over * r * math.sin(k * math.pi / 5)) for k in range(10)])
    for q, w in zip(rings, rings[1:]):
        for k in range(10): bm.faces.new((q[k], q[(k + 1) % 10], w[(k + 1) % 10], w[k]))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(bark); bm.free(); bark.update()
snow = grid(140, 40, lying, False)
if sum(p.normal.y for p in snow.polygons) < 0: snow.flip_normals()
P, N, A, parts, made = [], [], [], [], []
for name, fine in (('bark', bark), ('snow', snow)):
    o = bpy.data.objects.new(name, fine.copy()); scene.collection.objects.link(o); bpy.context.view_layer.objects.active = o
    m = o.modifiers.new('d', 'DECIMATE'); m.ratio = FACES[name] / (2 * len(fine.polygons)); m.use_collapse_triangulate = True
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.ops.object.modifier_apply(modifier='d')
    o.data.materials.append(bpy.data.materials.new('m')); tone = o.data.color_attributes.new('ao', 'BYTE_COLOR', 'CORNER'); o.data.color_attributes.active_color = tone
    made.append((name, fine, o))
floor = bpy.data.meshes.new('floor'); floor.from_pydata([(-9, -.02, -9), (9, -.02, -9), (9, -.02, 9), (-9, -.02, 9)], [], [(0, 3, 2, 1)]); scene.collection.objects.link(bpy.data.objects.new('floor', floor))
for name, fine, o in made:
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS'); me = o.data; tone = me.color_attributes['ao']; first = len(P)
    tree = BVHTree.FromPolygons([v.co for v in fine.vertices], [p.vertices for p in fine.polygons]); normals = [p.normal for p in fine.polygons]
    for poly in me.polygons:
        if all(me.vertices[i].co.y < -.1 for i in poly.vertices): continue
        for c in poly.loop_indices:
            co = me.vertices[me.loops[c].vertex_index].co; n = Vector()
            for q, qn, i, d in tree.find_nearest_range(co, .035):
                if normals[i].dot(poly.normal) > 0: n += normals[i]
            P.append(co.copy()); N.append((n.normalized() if n.length else poly.normal).copy()); A.append(max(.15, tone.data[c].color[0]))
    parts.append([first, len(P) - first]); print(name, 'triangles', (len(P) - first) // 3, 'shade', round(min(A[first:]), 2), round(max(A[first:]), 2))

pack = lambda a, kind: base64.b64encode(np.round(np.array(a)).astype(kind).tobytes()).decode()
open(sys.argv[1], 'w').write('// A fallen trunk in the snow, made by art/fallen-log.py. Do not edit by hand.\n'
    + f"export const LOG={{step:.0001,parts:{parts},position:'{pack(np.array(P) / .0001, '<i2')}',normal:'{pack(np.array(N) * 127, 'i1')}',shade:'{pack(np.array(A) * 255, 'u1')}'}}\n")
