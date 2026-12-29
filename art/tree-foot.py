"""The foot of a near tree (src/forest.js stem()): roots spreading into the snow, and the snow the wind has packed round them.
Sculpted fine, then cut down to a few triangles that keep the normals and the shade of the fine one.

    python -m pip install bpy==5.3.1 numpy
    python art/tree-foot.py src/tree-foot-mesh.js

One unit is the height of the tree, y up, with the snow at y = 0."""
import base64, math, sys
import bpy, numpy as np
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree

FACES = {'bark': 190, 'snow': 130}
bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene
scene.render.engine = 'CYCLES'; scene.cycles.samples = 128
scene.world = bpy.data.worlds.new('w'); scene.world.light_settings.distance = .03
# Bearing, reach and breadth of each root: no two alike.
ROOTS = [(.3, 1, .30), (1.35, .62, .24), (2.5, .9, .34), (3.5, .55, .22), (4.4, 1.05, .28), (5.5, .7, .30)]
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(min(1, max(0, (x - a) / (b - a))))
part = lambda a, b: abs((a - b + math.pi) % (2 * math.pi) - math.pi)

def trunk(a, y):
    low = 1 - smooth(-.012, .052, y); r = .0121 - .0104 * y
    r += .003 * low + .021 * low ** 2.2 * max(reach * math.exp(-(part(a, at) / wide) ** 2) for at, reach, wide in ROOTS)
    p = Vector((math.cos(a) * 3, y * 55, math.sin(a) * 3))
    return r * (1 + .10 * noise.noise(p) + .04 * noise.noise(p * 4))
def drift(a, r):
    # Deep on the windward side, scoured out behind, and running down under the slope further off.
    wind = .5 + .5 * math.cos(a - .9); p = Vector((math.cos(a) * r * 60, 7, math.sin(a) * r * 60))
    return .004 + .013 * wind * math.exp(-((r - .017) / .017) ** 2) - 13 * max(0, r - .027) ** 1.75 + .0035 * noise.noise(p)

def sheet(name, rows, at):
    n = 160; v = [at(2 * math.pi * k / n, i / (rows - 1)) for i in range(rows) for k in range(n)]
    f = [(i * n + k, (i + 1) * n + k, (i + 1) * n + (k + 1) % n, i * n + (k + 1) % n) for i in range(rows - 1) for k in range(n)]
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); me.update(); return me
def bark(a, t):
    y = -.022 + .100 * t; r = trunk(a, y); return (r * math.cos(a), y, r * math.sin(a))
def snow(a, t):
    r = .009 + .056 * t; return (r * math.cos(a), drift(a, r), r * math.sin(a))

P, N, A, parts, made = [], [], [], [], []
for name, at in (('bark', bark), ('snow', snow)):
    fine = sheet(name, 90, at); up = sum(p.normal.y if name == 'snow' else p.normal.x * p.center.x + p.normal.z * p.center.z for p in fine.polygons)
    if up < 0: fine.flip_normals()
    o = bpy.data.objects.new(name, fine.copy()); scene.collection.objects.link(o); bpy.context.view_layer.objects.active = o
    m = o.modifiers.new('d', 'DECIMATE'); m.ratio = FACES[name] / (2 * len(fine.polygons)); m.use_collapse_triangulate = True
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.ops.object.modifier_apply(modifier='d')
    o.data.materials.append(bpy.data.materials.new('m')); tone = o.data.color_attributes.new('ao', 'BYTE_COLOR', 'CORNER'); o.data.color_attributes.active_color = tone
    made.append((name, fine, o))
for name, fine, o in made:
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS'); me = o.data; tone = me.color_attributes['ao']; first = len(P)
    tree = BVHTree.FromPolygons([v.co for v in fine.vertices], [p.vertices for p in fine.polygons]); normals = [p.normal for p in fine.polygons]
    for poly in me.polygons:
        for c in poly.loop_indices:
            co = me.vertices[me.loops[c].vertex_index].co; n = Vector()
            for q, qn, i, d in tree.find_nearest_range(co, .0022): n += normals[i]
            P.append(co.copy()); N.append((n.normalized() if n.length else poly.normal).copy()); A.append(max(.12, tone.data[c].color[0]))
    parts.append([first, len(P) - first]); print(name, 'triangles', (len(P) - first) // 3, 'shade', round(min(A[first:]), 2), round(max(A[first:]), 2))

pack = lambda a, kind: base64.b64encode(np.round(np.array(a)).astype(kind).tobytes()).decode()
open(sys.argv[1], 'w').write('// The foot of a near tree, made by art/tree-foot.py. Do not edit by hand.\n'
    + f"export const FOOT={{step:.000004,parts:{parts},position:'{pack(np.array(P) / .000004, '<i2')}',normal:'{pack(np.array(N) * 127, 'i1')}',shade:'{pack(np.array(A) * 255, 'u1')}'}}\n")
