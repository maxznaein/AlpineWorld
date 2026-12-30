"""The plain boulders of the open mountains (src/open-rocks.js): broken stone sculpted fine, then cut down to a few
triangles that keep the normals and the shade of the fine one.

    python -m pip install bpy==5.3.1 numpy
    python art/open-rocks.py src/open-rocks-mesh.js

Each rock is two units wide, y up, with the snow at y = 0. After them the towers of broken glacier ice that stand beside some pistes
(src/beside.js `serac`): five blocks to a group, two units wide and one high."""
import base64, math, random, sys
import bpy, bmesh, numpy as np
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree

# Two of each stone: for the big ones and for the small.
SEEDS, FACES = (3, 8, 12, 21), (420, 130)
bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene
scene.render.engine = 'CYCLES'; scene.cycles.samples = 128
scene.world = bpy.data.worlds.new('w'); scene.world.light_settings.distance = .9
P, N, A, parts = [], [], [], []

def sculpt(seed):
    rng = random.Random(seed); at = Vector((seed * 7.3, seed * 3.1, 0)); bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=7, radius=1.4)
    dip = Vector((rng.uniform(-.22, .22), 1, rng.uniform(-.22, .22))).normalized(); turn = rng.uniform(0, 6.3)
    # A bedding plane on top and steep joints all round, no two alike.
    cuts = [(dip, rng.uniform(.62, .85))]
    for k in range(5):
        a = turn + k * 1.257 + rng.uniform(-.3, .3); t = rng.uniform(-.05, .3)
        cuts.append((Vector((math.cos(a) * math.cos(t), math.sin(t), math.sin(a) * math.cos(t))), rng.uniform(.66, .98)))
    for k in range(5):
        a, t = rng.uniform(0, 6.3), rng.uniform(.5, 1.0)
        cuts.append((Vector((math.cos(a) * math.cos(t), math.sin(t), math.sin(a) * math.cos(t))), rng.uniform(.84, .98)))
    beds = [rng.uniform(.9, 1) for _ in range(40)]
    # Upright cracks that part the stone into blocks.
    cracks = [(rng.uniform(0, 3.14), rng.uniform(-.5, .5)) for _ in range(3)]
    for v in bm.verts:
        p = v.co.copy()
        for n, o in cuts:
            over = p.dot(n) - o - .07 * noise.noise(p * 2.2 + at)
            if over > 0: p -= n * over
        # Every bed ends where it broke: ledges, and overhangs below the hard ones.
        up = p.dot(dip) * 4.2 + .35 * noise.noise(p * 1.7 + at) + 20; i = int(up); f = up - i
        out = beds[i] if f < .82 else beds[i] + (beds[i + 1] - beds[i]) * (f - .82) / .18
        side = p - dip * p.dot(dip); block = noise.cell(Vector((math.atan2(side.z, side.x) * 1.6 + i * .7, i * 1., seed)))
        p -= side * (1 - out * (.95 + .05 * block))
        for a, o in cracks:
            gap = abs(p.x * math.cos(a) + p.z * math.sin(a) - o + .08 * noise.noise(p * 2 + at))
            if gap < .06: p *= 1 - .13 * (1 - gap / .06)
        p *= 1 - .05 * max(0, noise.fractal(p * 6 + at, 1, 2, 3)) - .012 * noise.noise(p * 22)
        v.co = p
    me = bpy.data.meshes.new('fine'); bm.to_mesh(me); bm.free(); return me

def icefall(seed):
    # What a glacier breaks into where it goes over a step: tall blocks, split along flat faces, each leaning its own way.
    rng = random.Random(seed); bm = bmesh.new()
    for k in range(5):
        a = k * 1.257 + rng.uniform(-.4, .4); far = 0 if k == 0 else rng.uniform(.62, .95); r = rng.uniform(.42, .6); h = (2.6 if k == 0 else rng.uniform(.8, 2.1)); at = Vector((k * 5.1, seed * 3.7, 0))
        turn = rng.uniform(0, 6.3); cuts = []
        for q in range(6):
            b = turn + q * 1.047 + rng.uniform(-.28, .28); t = rng.uniform(-.10, .16); cuts.append((Vector((math.cos(b) * math.cos(t), math.sin(t), math.sin(b) * math.cos(t))), r * rng.uniform(.72, 1)))
        # The top has snapped off at a slant, and a corner or two with it.
        b = rng.uniform(0, 6.3); cuts.append((Vector((math.cos(b) * .38, 1, math.sin(b) * .38)).normalized(), h * .9))
        b += rng.uniform(1.5, 4.5); cuts.append((Vector((math.cos(b), .9, math.sin(b))).normalized(), h * .62 + r * .35))
        lean = Vector((rng.uniform(-.20, .20), rng.uniform(-.20, .20))); new = bmesh.ops.create_icosphere(bm, subdivisions=6, radius=1)['verts']
        for v in new:
            p = Vector((v.co.x * r * 1.5, v.co.y * h * 1.3, v.co.z * r * 1.5))
            for n, o in cuts:
                over = p.dot(n) - o - .035 * noise.noise(p * 2.4 + at)
                if over > 0: p -= n * over
            # A year's snow to a layer: the soft ones have melted back, and here and there it has cracked right across.
            y = p.y * 5.2 + .5 * noise.noise(p * 1.2 + at); f = y - math.floor(y); soft = noise.cell(Vector((math.floor(y), seed, k)))
            side = 1 - .11 * abs(soft) * math.sin(math.pi * f) - .10 * max(0, 1 - abs(f - .5) * 9) * (soft > .45) - .05 * max(0, noise.fractal(p * 5 + at, 1, 2, 3))
            p.x *= side; p.z *= side
            v.co = p + Vector((math.cos(a) * far + lean.x * p.y, 0, math.sin(a) * far * .8 + lean.y * p.y))
    # Pieces have broken out of the edges, and the winter's snow lies in a cushion on whatever is level.
    bm.normal_update()
    for v in bm.verts:
        p, n = v.co, v.normal; chip = noise.cell(Vector((p.x * 3.1 + seed, p.y * 2.3, p.z * 3.1)))
        if n.y < .5 and chip > .35: v.co = p - Vector((n.x, 0, n.z)) * .07
    bm.normal_update()
    for v in bm.verts:
        up = min(1, max(0, (v.normal.y - .45) / .4)); v.co += Vector((0, 1, 0)) * up * (.13 + .05 * noise.noise(v.co * 3))
    me = bpy.data.meshes.new('fine'); bm.to_mesh(me); bm.free(); return me

for seed, make, count in [(q, sculpt, FACES) for q in SEEDS] + [(q, icefall, (1100,)) for q in (2, 5, 9)]:
    if make is icefall and seed == 2: rocks = len(parts)
    fine = make(seed); tree = BVHTree.FromPolygons([v.co for v in fine.vertices], [p.vertices for p in fine.polygons]); normals = [n.normal for n in fine.vertices]
    size = max(max(abs(v.co.x), abs(v.co.z)) for v in fine.vertices)
    top = max(v.co.y for v in fine.vertices)
    for faces in count:
        o = bpy.data.objects.new('rock', fine.copy()); scene.collection.objects.link(o)
        bpy.context.view_layer.objects.active = o; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
        m = o.modifiers.new('d', 'DECIMATE'); m.ratio = faces / len(o.data.polygons); m.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier='d'); me = o.data
        floor = bpy.data.meshes.new('floor'); floor.from_pydata([(-6, -.12, -6), (6, -.12, -6), (6, -.12, 6), (-6, -.12, 6)], [], [(0, 1, 2, 3)])
        snow = bpy.data.objects.new('floor', floor); scene.collection.objects.link(snow)
        me.materials.append(bpy.data.materials.new('m')); tone = me.color_attributes.new('ao', 'BYTE_COLOR', 'CORNER'); me.color_attributes.active_color = tone
        bpy.ops.object.bake(type='AO', target='VERTEX_COLORS'); first = len(P)
        # Corners take the light of the fine stone round them, but stay sharp across a real edge.
        for poly in me.polygons:
            if all(me.vertices[i].co.y < (-.8 if make is sculpt else -.25 * top) for i in poly.vertices): continue
            for c in poly.loop_indices:
                co = me.vertices[me.loops[c].vertex_index].co; n = Vector()
                for q, qn, i, d in tree.find_nearest_range(co.lerp(poly.center, .4), .07): n += qn
                n = ((n.normalized() if n.length else poly.normal) * .5 + poly.normal * .5).normalized()
                P.append(Vector((co.x / size, co.y * (.74 if make is sculpt else 1) / top, co.z / size))); N.append(n); A.append(max(.1, tone.data[c].color[0]))
        parts.append([first, len(P) - first]); bpy.data.objects.remove(snow); bpy.data.objects.remove(o)
        print('rock', seed, 'triangles', (len(P) - first) // 3, 'shade', round(min(A[first:]), 2), round(max(A[first:]), 2))

pack = lambda a, kind: base64.b64encode(np.round(np.array(a)).astype(kind).tobytes()).decode()
open(sys.argv[1], 'w').write('// The plain boulders and the ice towers, made by art/open-rocks.py. Do not edit by hand.\n'
    + f"export const ROCKS={{step:.00005,parts:{parts},ice:{rocks},position:'{pack(np.array(P) / .00005, '<i2')}',normal:'{pack(np.array(N) * 127, 'i1')}',shade:'{pack(np.array(A) * 255, 'u1')}'}}\n")

if len(sys.argv) > 2:
    for k, (a, n) in enumerate(parts):
        me = bpy.data.meshes.new('s'); me.from_pydata([p * 1 for p in P[a:a + n]], [], [(i, i + 1, i + 2) for i in range(0, n, 3)]); paint = me.color_attributes.new('c', 'FLOAT_COLOR', 'POINT')
        for i in range(n):
            up, dim = N[a + i].y, A[a + i]; snowy = min(1, max(0, (up - .5) / .32)) * min(1, dim * 1.5)
            paint.data[i].color = [c * (.45 + .75 * dim) * (1 - snowy) + .85 * snowy for c in (.17, .165, .16)] + [1]
        me.normals_split_custom_set_from_vertices([tuple(v) for v in N[a:a + n]])
        m = bpy.data.materials.new('p'); m.use_nodes = True; t = m.node_tree; q = t.nodes.new('ShaderNodeVertexColor'); q.layer_name = 'c'
        d = t.nodes.new('ShaderNodeBsdfDiffuse'); t.links.new(q.outputs[0], d.inputs[0]); t.links.new(d.outputs[0], next(x for x in t.nodes if x.type == 'OUTPUT_MATERIAL').inputs[0]); me.materials.append(m)
        o = bpy.data.objects.new('s', me); o.location = ((k // 2 - 1.5) * 2.5, 0, (k % 2) * 2.6); scene.collection.objects.link(o)
    me = bpy.data.meshes.new('g'); me.from_pydata([(-20, -.1, -20), (20, -.1, -20), (20, -.1, 20), (-20, -.1, 20)], [], [(0, 3, 2, 1)]); scene.collection.objects.link(bpy.data.objects.new('g', me))
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3; sun.rotation_euler = (-.9, .7, 0); scene.collection.objects.link(sun)
    scene.world.use_nodes = True; scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.4, .5, .7, 1)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scene.collection.objects.link(cam); scene.camera = cam; eye = Vector((0, 4, 13)); cam.data.lens = 42
    from mathutils import Matrix
    z = (eye - Vector((0, .3, 1))).normalized(); x = Vector((0, 1, 0)).cross(z).normalized(); cam.matrix_world = Matrix.Translation(eye) @ Matrix((x, z.cross(x), z)).transposed().to_4x4()
    scene.render.resolution_x, scene.render.resolution_y = 1200, 560; scene.cycles.samples = 24; scene.view_settings.view_transform = 'Standard'
    scene.render.filepath = sys.argv[2]; bpy.ops.render.render(write_still=True)
