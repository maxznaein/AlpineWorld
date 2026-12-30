"""A fallen trunk half buried in the snow of the woods (src/forest-floor.js): split bark, bare wood where it has come off, splintered
ends, the stubs of its boughs, and snow along its back. The bark is modelled fine in Blender and photographed onto a light shape.

    uv run --with bpy==5.3.1 --with numpy --with pillow python art/fallen-log.py src/fallen-log-mesh.js public/assets/fallen-log.webp

Metres, lying along x, y up, with the snow at y = 0. In the picture x runs along the trunk and up runs round it, with white for the snow on top."""
import base64, math, os, sys, tempfile
import bpy, numpy as np
from mathutils import Vector, noise
from PIL import Image

HALF, W, H, BARK = 2.3, 1024, 256, 240           # BARK: rows of the picture that are bark
ROUND = 2.45                                      # how far down each side it is modelled: the rest is under the snow
bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene
scene.render.engine = 'CYCLES'; scene.cycles.samples = int(os.environ.get('SAMPLES', 64))
line = lambda x: Vector((x, .07 + .035 * math.sin(x * 1.3 + .4) - .03 * (x / HALF) ** 2, .10 * math.sin(x * .8)))
girth = lambda x: .19 - .032 * x + .05 * max(0, -x - 1.9)
n3 = lambda *p: noise.noise(Vector(p))
hold = lambda v, a=0, b=1: min(b, max(a, v))
def splinter(a, end):
    """How far the broken wood reaches past the end, by the angle round it."""
    s = abs(n3(a * 2.6, end * 7, 1)) * 1.9 + abs(n3(a * 6.5, end * 5, 4)) * .9
    return .03 + .15 * s ** 1.4 * (1.25 if math.cos(a - .5 * end) > .2 else .6)
def trunk(t, a, r=1.):
    """The trunk without its bark: t from end to end, a round it, r from the middle out."""
    end = -1 if t < .5 else 1; x = -HALF + 2 * HALF * t; q = hold((abs(2 * t - 1) - .80) / .20)
    x += end * splinter(a, end) * q ** 2; c = line(x)
    g = girth(x) * (1 + .09 * n3(x * 2.2, math.cos(a) * 1.4, math.sin(a) * 1.4) + .05 * n3(x * .9, math.cos(a) * 3, math.sin(a) * 3)) * r
    return Vector((x, c.y + g * math.cos(a), c.z + g * math.sin(a)))
def bark(x, a):
    """Height of the bark in metres, and its colour: long plates with deep cracks, off in places."""
    s = a * .19; wind = .05 * n3(x * 1.7, s * 6, 2); d, p = noise.voronoi(Vector((x * 5.5 + n3(x * 9, s * 22, 1) * .5, (s + wind) * 26, 3)))
    crack = hold((d[1] - d[0]) * 3.2); tone = noise.cell(p[0] * 7.3); grain = n3(x * 26, s * 190, 5); flake = n3(x * 34, s * 70, 8)
    off = hold((n3(x * .8, s * 3.5, 11) + .35 * n3(x * 4, s * 14, 12) - .24) * 9); off = max(off, hold((abs(x) - HALF * .90) * 9 + 1.6 * n3(x * 6, s * 18, 15)))
    high = .013 * crack ** .6 + .004 * tone + .003 * flake + .0015 * grain
    c = np.array([.150, .112, .088]) * (.55 + .5 * crack) * (.78 + .5 * tone) * (1 + .5 * flake + .3 * grain)
    lichen = hold((n3(x * 3, s * 12, 21) + .5 * n3(x * 14, s * 50, 22) - .32) * 5) * crack; c = c * (1 - .6 * lichen) + np.array([.20, .215, .165]) * .6 * lichen
    streak = n3(x * 1.6, s * 150, 31); check = hold((abs(n3(x * .9, s * 60, 33)) - .02) * 16)
    wood = np.array([.36, .275, .19]) * (.75 + .3 * streak) * (.35 + .65 * check)
    return high * (1 - off) + (.0015 * streak - .004 * (1 - check)) * off, c * (1 - off) + wood * off
def mesh(name, v, f):
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); me.polygons.foreach_set('use_smooth', [True] * len(f)); me.update()
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o); return o
quads = lambda rows, n: [(i * n + k, i * n + k + 1, (i + 1) * n + k + 1, (i + 1) * n + k) for i in range(rows - 1) for k in range(n - 1)]

# The fine one, lit by an even winter sky.
R, K = 1500, 420; v, col = [], []
for i in range(R):
    for k in range(K):
        t, a = i / (R - 1), -ROUND + 2 * ROUND * k / (K - 1); p = trunk(t, a); high, c = bark(p.x, a); q = line(p.x)
        v.append(p + Vector((0, math.cos(a), math.sin(a))) * (high - .008))
        # Snow blown into the bark near the top, and packed along the foot.
        dust = hold((math.cos(a) * .9 - .62 + .9 * n3(p.x * 5, a * 2.2, 41) + .5 * n3(p.x * 22, a * 9, 42) - 14 * max(0, high - .010)) * 5); foot = hold((.045 - p.y + .03 * n3(p.x * 7, a, 44)) * 45)
        w = max(.92 * dust, foot); col.append([*(c * (1 - w) + np.array([.80, .84, .92]) * w), 1])
fine = mesh('fine', v, quads(R, K)); fine.data.color_attributes.new('tone', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.array(col, 'f').ravel())
m = bpy.data.materials.new('bark'); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; at = m.node_tree.nodes.new('ShaderNodeAttribute'); at.attribute_name = 'tone'
m.node_tree.links.new(at.outputs['Color'], b.inputs['Base Color']); b.inputs['Roughness'].default_value = 1; b.inputs['Specular IOR Level'].default_value = 0; fine.data.materials.append(m)
mesh('floor', [(-9, .0, 9), (9, .0, 9), (9, .0, -9), (-9, .0, -9)], [(0, 1, 2, 3)])
world = scene.world = bpy.data.worlds.new('sky'); world.use_nodes = True; world.node_tree.nodes['Background'].inputs['Color'].default_value = (1, 1, 1, 1)

# The light one, with its picture.
rows, n = 31, 15; ts = [.5 + .5 * math.copysign(abs(2 * i / (rows - 1) - 1) ** .85, i - rows // 2) for i in range(rows)]; aa = [-ROUND + 2 * ROUND * k / (n - 1) for k in range(n)]
P = [trunk(t, a) for t in ts for a in aa]; F = quads(rows, n); UV = [(hold(t, .001, .999), (.5 + k / (n - 1) * (BARK - 1)) / H) for t in ts for k in range(n)]
low = mesh('low', P, F); uv = low.data.uv_layers.new(name='uv')
for poly in low.data.polygons:
    for c in poly.loop_indices: uv.data[c].uv = UV[low.data.loops[c].vertex_index]
image = bpy.data.images.new('bake', W, H, float_buffer=True); image.colorspace_settings.name = 'Non-Color'; lm = bpy.data.materials.new('low'); lm.use_nodes = True
node = lm.node_tree.nodes.new('ShaderNodeTexImage'); node.image = image; lm.node_tree.nodes.active = node; low.data.materials.append(lm)
bpy.ops.object.select_all(action='DESELECT'); fine.select_set(True); low.select_set(True); bpy.context.view_layer.objects.active = low
b = scene.render.bake; b.use_selected_to_active = True; b.cage_extrusion = .05; b.max_ray_distance = .14; b.margin = 6; b.use_pass_direct = b.use_pass_indirect = b.use_pass_color = True
bpy.ops.object.bake(type='DIFFUSE'); a = np.array(image.pixels[:], 'f').reshape(H, W, 4)[..., :3]
a[BARK + 3:] = 1; a = np.where(a <= .0031308, a * 12.92, 1.055 * np.maximum(a, 1e-6) ** (1 / 2.4) - .055)
Image.fromarray((a[::-1].clip(0, 1) * 255 + .5).astype('uint8')).save(sys.argv[2], quality=86, method=6); print('picture', os.path.getsize(sys.argv[2]))

N = [low.data.vertices[i].normal.copy() for i in range(len(P))]; A = [1.] * len(P); add = lambda f, first: F.extend(tuple(first + i for i in q) for q in f)
for end, base in ((-1, 0), (1, (rows - 1) * n)):
    # Between the splinters the wood is torn, pale and uneven, out to a stump of its own in the middle.
    first = len(P); grain = lambda k, d: (.835 + .06 * d, (.60 + .10 * k / (n - 1)) * BARK / H)
    for d, reach in ((0, -.05), (1, .03)):
        for k, a in enumerate(aa):
            c = line(end * HALF); r = girth(end * HALF) * (.88 - .45 * d); x = end * (HALF + reach + .5 * splinter(a * 1.7 + .4, end) * d)
            P.append(Vector((x, c.y + r * math.cos(a), c.z + r * math.sin(a)))); N.append(Vector((end, .5 * math.cos(a), .5 * math.sin(a))).normalized()); A.append(.45 + .5 * d); UV.append(grain(k, d))
    P.append(Vector((end * (HALF + .01), line(end * HALF).y, line(end * HALF).z))); N.append(Vector((end, 0, 0))); A.append(.7); UV.append(grain(n / 2, 1))
    add([(k, k + 1, n + k + 1, n + k) if end > 0 else (n + k, n + k + 1, k + 1, k) for k in range(n - 1)] + [(n + k, n + k + 1, 2 * n) if end > 0 else (n + k + 1, n + k, 2 * n) for k in range(n - 1)], first)
for x, a, long, thick in [(-1.5, .5, .42, .034), (-.7, -.8, .28, .030), (.1, .9, .50, .026), (.9, -.45, .36, .024), (1.5, .25, .60, .020), (1.9, -1.0, .30, .017)]:
    c = line(x); way = Vector((.55, math.cos(a), math.sin(a))).normalized(); side = way.cross(Vector((1, 0, 0))).normalized(); over = way.cross(side); first = len(P)
    for i in range(5):
        s = i / 4; p = c + way * (girth(x) * .7 + long * s) + Vector((0, .05 * s * s, 0)) + side * .012 * math.sin(5 * s + x); r = thick * (1.25 - .75 * s) * (1 if i < 4 else .6)
        for k in range(6): q = side * math.cos(k * math.tau / 5) + over * math.sin(k * math.tau / 5); P.append(p + q * r); N.append(q); A.append(.62 + .3 * s); UV.append(((x + HALF) / (2 * HALF) + .10 * s, (30 + 14 * k) / H))
    f = quads(5, 6); p = [P[first + i] for i in f[0]]; out = (p[1] - p[0]).cross(p[2] - p[0]).dot(N[first + f[0][0]]) > 0; add(f if out else [q[::-1] for q in f], first)
# Snow lies along the back in long low heaps, gone where it slid off.
SR, SN = 41, 9; first = len(P); snow = []
for i in range(SR):
    x = -HALF * .95 + 2 * HALF * .95 * i / (SR - 1); patch = hold(.55 + 1.5 * n3(x * 1.35, 3, 0) + .3 * n3(x * 4, 6, 0)) * hold(min(4 * i, 4 * (SR - 1 - i)) / SR); c = line(x)
    for k in range(SN):
        u = 2 * k / (SN - 1) - 1; a = u * (1.05 + .22 * n3(x * 2.6, u, 5)) * (.45 + .55 * patch) + .12 * n3(x, 9, 2); g = girth(x) * (1 + .09 * n3(x * 2.2, math.cos(a) * 1.4, math.sin(a) * 1.4) + .05 * n3(x * .9, math.cos(a) * 3, math.sin(a) * 3))
        # Round over the edge and in under it, as snow that has settled.
        g += -.035 + (.045 + .11 * patch) * (1 - abs(u) ** 3.2) * hold(patch * 7) + .010 * n3(x * 6, u * 3, 1); snow.append(Vector((x, c.y + g * math.cos(a), c.z + g * math.sin(a))))
o = mesh('snow', snow, quads(SR, SN)); flip = sum(q.normal.y for q in o.data.polygons) < 0
P += snow; N += [q.normal * (-1 if flip else 1) for q in o.data.vertices]; A += [.80 + .2 * hold(1.4 * (1 - abs(2 * k / (SN - 1) - 1))) for _ in range(SR) for k in range(SN)]; UV += [(.5, (H - 5) / H)] * (SR * SN)
add([q[::-1] if flip else q for q in quads(SR, SN)], first)
if sum(q.normal.dot(Vector((0, q.center.y - line(q.center.x).y, q.center.z - line(q.center.x).z))) for q in low.data.polygons) < 0: raise SystemExit('the trunk is inside out')
tri = [t for q in F for t in ((q[:3], (q[0], q[2], q[3])) if len(q) == 4 else (q,)) if (P[t[1]] - P[t[0]]).cross(P[t[2]] - P[t[0]]).length > 1e-6 and max(P[i].y for i in t) > -.06]
print('corners', len(P), 'triangles', len(tri))
pack = lambda a, kind: base64.b64encode(np.round(np.array(a)).astype(kind).tobytes()).decode()
open(sys.argv[1], 'w').write('// A fallen trunk in the snow, made by art/fallen-log.py. Do not edit by hand.\n'
    + f"export const LOG={{step:.0001,snow:{first},position:'{pack(np.array(P) / .0001, '<i2')}',normal:'{pack(np.array(N) * 127, 'i1')}',shade:'{pack(np.array(A) * 255, 'u1')}',uv:'{pack(np.array(UV) * 65535, '<u2')}',index:'{pack(np.array(tri), '<u2')}'}}\n")
