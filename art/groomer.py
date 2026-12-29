"""The snow groomer that stands in the villages, as seen on every setting but close by on High (src/homestead.js).

    python -m pip install bpy==5.3.1 numpy
    python art/groomer.py src/groomer-mesh.js [picture.png]

Metres, y up, the blade towards +z."""
import base64, math, sys
import bpy, numpy as np
from mathutils import Vector, Matrix

bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene
scene.render.engine = 'CYCLES'; scene.cycles.samples = 96
scene.world = bpy.data.worlds.new('w'); scene.world.light_settings.distance = 1.2
PAINT = ['#b8402c', '#2b2e33', '#8b949b', '#33505c', '#e9b04a', '#edf3ff', '#5b6268']
RED, BLACK, STEEL, GLASS, LAMP, SNOW, GREY = range(7)
made = []

def part(verts, faces, paint, bevel=0):
    me = bpy.data.meshes.new('p'); me.from_pydata(verts, [], faces); me.materials.append(bpy.data.materials.new('m'))
    o = bpy.data.objects.new('p', me); scene.collection.objects.link(o); bpy.context.view_layer.objects.active = o
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    if bevel:
        m = o.modifiers.new('b', 'BEVEL'); m.width = bevel; m.segments = 1; m.limit_method = 'ANGLE'; m.angle_limit = .6
        bpy.ops.object.modifier_apply(modifier='b')
    made.append((o, paint)); return o

def slab(side, x0, x1, paint, bevel=0, taper=0):
    """A side view, (z, y) all round, given a width; `taper` draws it in towards the top."""
    top, low = max(y for z, y in side), min(y for z, y in side); n = len(side); c = (x0 + x1) / 2
    at = lambda x, y: c + (x - c) * (1 - taper * (y - low) / (top - low))
    v = [(at(x, y), y, z) for x in (x0, x1) for z, y in side]
    return part(v, [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], paint, bevel)

def box(x, y, z, w, h, d, paint, bevel=0): return slab([(z - d / 2, y - h / 2), (z + d / 2, y - h / 2), (z + d / 2, y + h / 2), (z - d / 2, y + h / 2)], x - w / 2, x + w / 2, paint, bevel)

def rod(a, b, r, paint, n=6):
    a, b = Vector(a), Vector(b); d = (b - a).normalized(); u = d.orthogonal().normalized(); w = d.cross(u)
    v = [tuple(p + (u * math.cos(t) + w * math.sin(t)) * r) for p in (a, b) for t in (i * math.tau / n for i in range(n))]
    return part(v, [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], paint)

def loop(z0, z1, y0, y1, n=5):
    """A track seen from the side: flat below, round over the end wheels, sloping up at the front."""
    r = (y1 - y0) / 2; c = (y0 + y1) / 2
    return [(z1 + r * math.sin(t), c - r * math.cos(t)) for t in (i * math.pi / n for i in range(n + 1))] + [(z0 - r * math.sin(t), c + r * math.cos(t)) for t in (i * math.pi / n for i in range(n + 1))]

for s in (-1, 1):
    a, b = sorted((s * .92, s * 1.92)); slab(loop(-1.72, 1.72, .02, 1.0), a, b, BLACK, .03)
    # Steel cleats across the belt, standing out from it.
    for k in range(9):
        z = -1.7 + k * .425
        for y in (.0, 1.03): box(s * 1.42, y + .01, z, 1.08, .07, .09, STEEL)
    for t in (.7, 1.57, 2.44):
        for e in (-1, 1): box(s * 1.42, .51 - .52 * math.cos(t), e * (1.72 + .52 * math.sin(t)), 1.08, .09, .09, STEEL)
    for k in range(5): rod((s * 1.9, .5, -1.6 + k * .8), (s * 1.97, .5, -1.6 + k * .8), .33 if k in (0, 4) else .26, GREY, 9)
    # A guard over each track, with the snow that fell on it.
    slab([(-2.25, 1.12), (2.0, 1.12), (2.25, .98), (2.25, 1.05), (2.02, 1.21), (-2.25, 1.21)], *sorted((s * .9, s * 1.98)), RED)
    slab([(-2.1, 1.2), (.2, 1.2), (0, 1.29), (-1.95, 1.3)], *sorted((s * 1.12, s * 1.9)), SNOW)
    box(s * .74, 1.62, 2.28, .3, .2, .07, LAMP); rod((s * .98, 2.35, 1.5), (s * 1.42, 2.4, 1.62), .025, BLACK, 4); box(s * 1.45, 2.3, 1.62, .1, .42, .22, BLACK, .02)
    rod((s * .55, .75, 2.1), (s * .8, .62, 3.0), .09, STEEL); rod((s * .5, .8, -2.1), (s * .55, .55, -3.0), .08, STEEL)

# Belly, bonnet and engine deck.
slab([(-2.3, .55), (2.05, .55), (2.3, .9), (2.3, 1.72), (1.7, 1.86), (-2.25, 1.86), (-2.42, 1.7), (-2.42, .8)], -.92, .92, RED, .05)
slab([(-2.3, 1.84), (-.62, 1.84), (-.62, 2.28), (-2.1, 2.2), (-2.3, 2.1)], -.86, .86, RED, .06, .06)
for k in range(5): box(0, 1.98, -2.33, 1.2, .035, .05, BLACK) if k == 0 else box(0, 1.1 + k * .13, -2.44, 1.3, .05, .05, BLACK)
slab([(-2.05, 2.19), (-.75, 2.27), (-.8, 2.37), (-1.9, 2.32)], -.7, .7, SNOW, .03)
rod((.62, 2.1, -.95), (.62, 2.92, -.95), .065, GREY); box(.62, 2.94, -.98, .12, .04, .2, GREY)
# The cab: red frame, glass set into it and leaning forward over the bonnet.
cab = [(-.55, 1.84), (1.62, 1.84), (1.98, 2.1), (1.55, 2.86), (-.45, 2.86)]
slab(cab, -1.0, 1.0, RED, .04, .16)
slab([(-.38, 2.0), (.42, 2.0), (.42, 2.74), (-.33, 2.74)], -.985, .985, GLASS, 0, .115); slab([(.52, 2.0), (1.6, 2.0), (1.76, 2.12), (1.42, 2.74), (.52, 2.74)], -.985, .985, GLASS, 0, .115)
front = [(-.88, 2.13, 1.985), (.88, 2.13, 1.985), (.78, 2.78, 1.62), (-.78, 2.78, 1.62)]; part(front + [(x, y, z - .06) for x, y, z in front], [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], GLASS)
rod((0, 2.12, 2.0), (.32, 2.6, 1.74), .015, BLACK, 4)
slab([(-.58, 2.84), (1.72, 2.84), (1.76, 2.92), (-.58, 2.93)], -.9, .9, BLACK, .02); slab([(-.5, 2.92), (1.0, 2.92), (.9, 3.0), (-.4, 3.0)], -.78, .78, SNOW, .03)
for x in (-.6, -.2, .2, .6): box(x, 2.93, 1.7, .2, .13, .1, LAMP)
# A curved blade with its wings swung forward, on two rams.
arc = [(3.02 + .16 * math.cos(t * 1.5), .5 + .5 * t) for t in (-.88, -.45, 0, .5, 1.05)]; shape = arc + [(z - .09, y) for z, y in reversed(arc)]
slab([(z - .1, y) for z, y in shape], -2.35, 2.35, STEEL)
for s in (-1, 1):
    v = [(s * x, y, z - .1 + dz) for x, dz in ((2.33, 0), (3.12, .32)) for z, y in shape]; n = len(shape)
    part(v, [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], STEEL)
box(0, .1, 3.0, 4.7, .09, .16, BLACK)
# The tiller behind, under its hood, and the comb that leaves the corduroy.
slab([(-3.3, .12), (-2.72, .12), (-2.66, .4), (-2.82, .66), (-3.16, .66), (-3.34, .42)], -2.3, 2.3, RED, .04)
slab([(-3.6, .02), (-3.3, .1), (-3.28, .24), (-3.6, .09)], -2.28, 2.28, BLACK)
slab([(-3.1, .65), (-2.86, .65), (-2.9, .74), (-3.08, .74)], -1.9, 1.7, SNOW)

ground = bpy.data.meshes.new('g'); ground.from_pydata([(-9, 0, -9), (9, 0, -9), (9, 0, 9), (-9, 0, 9)], [], [(0, 3, 2, 1)]); ground.materials.append(bpy.data.materials.new('g')); snow = bpy.data.objects.new('g', ground); scene.collection.objects.link(snow)
P, N, A, C = [], [], [], []
for o, paint in made:
    me = o.data; tone = me.color_attributes.new('ao', 'BYTE_COLOR', 'CORNER'); me.color_attributes.active_color = tone
    bpy.context.view_layer.objects.active = o; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS'); me.calc_loop_triangles()
    for t in me.loop_triangles:
        if all(me.vertices[i].co.y < .001 for i in t.vertices): continue
        for i in t.loops: P.append(tuple(me.vertices[me.loops[i].vertex_index].co)); N.append(tuple(t.normal)); A.append(max(.12, me.color_attributes['ao'].data[i].color[0])); C.append(paint)
P, N = np.array(P), np.array(N); print('triangles', len(P) // 3, 'from', P.min(0).round(2), 'to', P.max(0).round(2))
pack = lambda a, kind: base64.b64encode(np.round(np.array(a)).astype(kind).tobytes()).decode()
# Flat faces: the normal and the paint stand once for each triangle.
open(sys.argv[1], 'w').write('// The plain snow groomer, made by art/groomer.py. Do not edit by hand.\n'
    + f"export const GROOMER={{step:.0002,paint:{PAINT},position:'{pack(P / .0002, '<i2')}',normal:'{pack(N[::3] * 127, 'i1')}',shade:'{pack(np.array(A) * 255, 'u1')}',tone:'{pack(C[::3], 'u1')}'}}\n")

if len(sys.argv) > 2:
    lin = lambda h: [((int(h[i:i + 2], 16) / 255 + .055) / 1.055) ** 2.4 for i in (1, 3, 5)]
    for o, _ in made: o.hide_render = True
    me = bpy.data.meshes.new('s'); me.from_pydata([tuple(p) for p in P], [], [(i, i + 1, i + 2) for i in range(0, len(P), 3)]); ink = me.color_attributes.new('c', 'FLOAT_COLOR', 'POINT')
    for i in range(len(P)): ink.data[i].color = [c * (.4 + .6 * A[i]) for c in lin(PAINT[C[i]])] + [1]
    m = bpy.data.materials.new('p'); m.use_nodes = True; t = m.node_tree; q = t.nodes.new('ShaderNodeVertexColor'); q.layer_name = 'c'; d = t.nodes.new('ShaderNodeBsdfDiffuse')
    t.links.new(q.outputs[0], d.inputs[0]); t.links.new(d.outputs[0], next(x for x in t.nodes if x.type == 'OUTPUT_MATERIAL').inputs[0]); me.materials.append(m); scene.collection.objects.link(bpy.data.objects.new('s', me))
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3; sun.rotation_euler = (-.9, .7, 0); scene.collection.objects.link(sun)
    scene.world.use_nodes = True; scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.4, .5, .7, 1)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scene.collection.objects.link(cam); scene.camera = cam; eye = Vector((7, 3.6, 8)); cam.data.lens = 40
    z = (eye - Vector((0, 1.2, 0))).normalized(); x = Vector((0, 1, 0)).cross(z).normalized(); cam.matrix_world = Matrix.Translation(eye) @ Matrix((x, z.cross(x), z)).transposed().to_4x4()
    scene.render.resolution_x, scene.render.resolution_y = 1100, 700; scene.cycles.samples = 24; scene.view_settings.view_transform = 'Standard'; scene.render.filepath = sys.argv[2]; bpy.ops.render.render(write_still=True)
