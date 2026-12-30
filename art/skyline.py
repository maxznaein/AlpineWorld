"""The skyline round an open mountain: art/skyline.cpp grows the range, this puts snow and light on it and renders all of it
in one picture laid out as the sky shader reads it (src/alpine.js `uv`): 216 degrees across, from below the horizon to the sky.
  uv run --offline --with bpy==5.3.1 --with numpy --with pillow python art/skyline.py <heights> <out.webp> [width] [samples] [crater]
With the heights of art/crater.cpp as the last one, the Ember Bowl, under the snow of public/assets/crater.webp, stands straight ahead (karnvoss.webp: seed 12, 2.3 km, 2048, 24).
"""
import bpy, sys, math, os, zlib
import numpy as np
src, out = sys.argv[1:3]
W = int(sys.argv[3]) if len(sys.argv) > 3 else 2048
samples = int(sys.argv[4]) if len(sys.argv) > 4 else 48
H, wide, eye = W * 3 // 8, 3.769911, .62
low, high = [((v - .5) * 1.413716 - .043) / 1.14 for v in (0, 1)]
h = np.fromfile(src, 'f4'); n = int(len(h) ** .5); h = h.reshape(n, n) / 1000; span = 44
crater = sys.argv[5:]
if crater:
    # Twice as large and twice as far off as the one in the game, and the ranges low round it.
    y, x = (np.mgrid[:n, :n] + .5) / n * span - span / 2; k_ = 2.2; y0, x0 = 8.6, .3
    i, j = [((a / k_ * 1000 / 3) + b).astype(int) for a, b in ((x - x0, 600), (y0 - y, 400))]
    in_it = (i >= 0) & (i < 1200) & (j >= 0) & (j < 800); bowl = np.zeros((n, n), 'f4')
    bowl[in_it] = np.fromfile(crater[0], 'f4').reshape(800, 1200)[j[in_it], i[in_it]] * k_ / 1000
    off = np.clip((abs(np.arctan2(x - x0, y)) - .30) / .30, 0, 1); h = np.maximum(h * (.45 + .55 * off * off * (3 - 2 * off)), bowl)

# A fan of the ground, finer than the picture: nearer rows closer together.
A, R = int(W * 1.5), 1000
az = np.linspace(-wide / 2, wide / 2, A); r = 1.3 * (20.5 / 1.3) ** np.linspace(0, 1, R)
r[0] = .02; r, az = np.meshgrid(r, az, indexing='ij'); x, y = r * np.sin(az), r * np.cos(az)
# Low hills in front of the mountains, with brooks between them: a flat floor reads as a frozen lake.
def bumps(x, y, seed):
    g = np.random.default_rng(seed).random((256, 256)); i, j = np.floor(x).astype(int), np.floor(y).astype(int); a, b = x - i, y - j; a, b = a * a * (3 - 2 * a), b * b * (3 - 2 * b)
    q = lambda k, l: g[(j + l) % 256, (i + k) % 256]
    return (q(0, 0) * (1 - a) + q(1, 0) * a) * (1 - b) + (q(0, 1) * (1 - a) + q(1, 1) * a) * b
# Another valley before every mountain.
own_ = zlib.crc32(os.path.basename(out).encode()) % 200
fold = lambda x, y, size, k, n: sum(bumps(x * 2 ** o / size + k, y * 2 ** o / size + k + 26, o + k) * .5 ** o for o in range(n)) / (2 - .5 ** (n - 1))
def ground(x, y):
    u, v = [(q + span / 2) / span * n - .5 for q in (x, y)]
    i, j = u.astype(int), v.astype(int); a, b = u - i, v - j; r = np.hypot(x, y)
    z = (h[j, i] * (1 - a) + h[j, i + 1] * a) * (1 - b) + (h[j + 1, i] * (1 - a) + h[j + 1, i + 1] * a) * b
    hill = sum((1 - abs(2 * bumps(x * 2 ** o / 1.4 + 31 + own_, y * 2 ** o / 1.4 + 57, o) - 1)) * .5 ** o for o in range(6)) / 2
    return z + .62 * np.clip(hill - .42, 0, 1) * np.clip((r - 1.3) / 1.2, 0, 1) * np.clip(1 - z / .5, 0, 1)
# Woods cover the low ground up to a ragged tree line, but for meadows on the flats and chutes down the slopes.
def woods(x, y, z):
    e = .03; lean = np.hypot(ground(x + e, y) - ground(x - e, y), ground(x, y + e) - ground(x, y - e)) / (2 * e)
    return 1.5 * (fold(x, y, 1.5, 3 + own_, 6) - .5) + .45 * np.clip(lean, 0, .5) - .45 * np.clip((1.8 - np.hypot(x, y)) / .5, 0, 1) - .45 * np.clip((z - .30) / .25, 0, 2) - .8 * np.clip(lean - .75, 0, 1) - .045
z = ground(x, y); wild = woods(x, y, z)
co = np.stack([x, y, z - (x * x + y * y) / 12742], -1).reshape(-1, 3).astype('f4')
k = (np.arange((R - 1) * A).reshape(R - 1, A)[:, :-1]).ravel()
faces = np.stack([k, k + 1, k + A + 1, k + A], -1)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
me = bpy.data.meshes.new('range')
me.vertices.add(len(co)); me.vertices.foreach_set('co', co.ravel())
me.loops.add(faces.size); me.loops.foreach_set('vertex_index', faces.ravel().astype('i4'))
me.polygons.add(len(faces)); me.polygons.foreach_set('loop_start', np.arange(0, faces.size, 4, dtype='i4'))
if crater:
    from PIL import Image
    snow = np.asarray(Image.open('public/assets/crater.webp').convert('RGB'))[:, :, 2] / 255
    i, j = (co[:, 0] - x0) / k_ * 1000 / 3 + 600, (y0 - co[:, 1]) / k_ * 1000 / 3 + 400; ok = (i >= 0) & (i < 1200) & (j >= 0) & (j < 800)
    tone = np.full(len(co), -1, 'f4'); tone[ok] = snow[j[ok].astype(int), i[ok].astype(int)]; tone[co[:, 2] < .02] = -1
    me.attributes.new('bowl', 'FLOAT', 'POINT').data.foreach_set('value', tone)
me.update(); me.polygons.foreach_set('use_smooth', np.ones(len(faces), bool))
ob = bpy.data.objects.new('range', me); scene.collection.objects.link(ob)

me.attributes.new('wood', 'FLOAT', 'POINT').data.foreach_set('value', np.clip(wild / .05 + .5, 0, 1).ravel().astype('f4'))
# The trees themselves, one spruce every dozen metres near by and wider apart far off, where a tree is less than a dot.
g = np.random.default_rng(5); rows, q = [], 1.32
while q < 11:
    gap = min(max(.0032 * q, .011), .03); k = int(wide * q / gap); rows.append((q + gap * g.random(k), (np.arange(k) + g.random(k)) / k * wide - wide / 2, np.full(k, gap))); q += gap
tr, ta, gap = [np.concatenate(q) for q in zip(*rows)]; tx, ty = tr * np.sin(ta), tr * np.cos(ta); tz = ground(tx, ty)
keep = woods(tx, ty, tz) + .10 * (g.random(len(tx)) - .5) > 0
if crater: keep &= (abs(tx - x0) / k_ > 1.8) | (abs(ty - y0) / k_ > 1.2)
tx, ty, tz, tr, gap = [q[keep] for q in (tx, ty, tz, tr, gap)]; T = len(tx)
tall = (.016 + .014 * g.random(T)) * (1 + .8 * np.clip((gap - .011) / .019, 0, 1)); fat = np.maximum(tall * .19, gap * .42); turn = g.random(T) * 6.28
foot = tz - (tx * tx + ty * ty) / 12742 - .002; S_ = 5; ring = turn[:, None] + np.arange(S_) * 2 * np.pi / S_
tc = np.concatenate([np.stack([tx, ty, foot + tall], -1)[:, None], np.stack([tx[:, None] + fat[:, None] * np.cos(ring), ty[:, None] + fat[:, None] * np.sin(ring), np.repeat(foot[:, None], S_, 1)], -1)], 1).reshape(-1, 3).astype('f4')
at = np.arange(T)[:, None] * (S_ + 1); k = np.arange(S_); tf = np.stack([np.repeat(at, S_, 1), at + 1 + k, at + 1 + (k + 1) % S_], -1).reshape(-1, 3)
fir = bpy.data.meshes.new('trees'); fir.vertices.add(len(tc)); fir.vertices.foreach_set('co', tc.ravel()); fir.loops.add(tf.size); fir.loops.foreach_set('vertex_index', tf.ravel().astype('i4'))
fir.polygons.add(len(tf)); fir.polygons.foreach_set('loop_start', np.arange(0, tf.size, 3, dtype='i4'))
# Snow on some boughs more than on others.
tone_ = np.repeat(g.random(T) ** 2, S_ + 1); fir.attributes.new('tone', 'FLOAT', 'POINT').data.foreach_set('value', tone_.astype('f4')); fir.update()
scene.collection.objects.link(bpy.data.objects.new('trees', fir)); print('trees', T)

m = bpy.data.materials.new('winter'); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); L = t.links.new
def node(kind, **k):
    q = t.nodes.new('ShaderNode' + kind)
    for a, b in k.items(): setattr(q, a, b)
    return q
def val(op, a, b, c=None):
    q = node('Math', operation=op)
    for s, w in zip(q.inputs, (a, b, c)):
        if w is None: continue
        if isinstance(w, (int, float)): s.default_value = w
        else: L(w, s)
    return q.outputs[0]
geo = node('NewGeometry')
def noise(scale, detail=8, stretch=(1, 1, 1), tilt=(0, 0, 0)):
    k = node('Mapping', vector_type='TEXTURE'); k.inputs['Scale'].default_value = [1 / v for v in stretch]; k.inputs['Rotation'].default_value = tilt; L(geo.outputs['Position'], k.inputs[0])
    q = node('TexNoise'); q.inputs['Scale'].default_value = scale; q.inputs['Detail'].default_value = detail; L(k.outputs[0], q.inputs['Vector']); return q.outputs[0]
# Level beds would stripe the whole range: they dip, are broken by chips, and ribs run down between the gullies.
bed, chip, drift, rib = noise(2.6, 9, (1, 1, 2.2), (.5, .38, 0)), noise(9, 9), noise(3.5, 6), noise(5, 8, (1, 1, .22))
# Beds, ribs and chips of rock stand out of the wall; snow lies where it is flat enough, higher up on steeper ground, and fills the gullies.
bump = node('Bump'); bump.inputs['Strength'].default_value = 1; bump.inputs['Distance'].default_value = .045
L(val('ADD', val('MULTIPLY', bed, .32), val('MULTIPLY_ADD', rib, .75, val('MULTIPLY', chip, .5))), bump.inputs['Height'])
xyz = node('SeparateXYZ'); L(bump.outputs[0], xyz.inputs[0]); pos = node('SeparateXYZ'); L(geo.outputs['Position'], pos.inputs[0])
flat = val('ADD', xyz.outputs[2], val('MULTIPLY', val('SUBTRACT', drift, .5), .5))
ramp = node('MapRange', interpolation_type='SMOOTHSTEP'); ramp.inputs[1].default_value = .43; ramp.inputs[2].default_value = .58; L(flat, ramp.inputs[0])
ramp = ramp.outputs[0]
if crater:
    # Its own gullies decide a part of it, how steep it is the rest: painted snow alone lies in stripes.
    own = node('Attribute', attribute_name='bowl').outputs['Fac']
    L(val('ADD', flat, val('MULTIPLY', val('GREATER_THAN', own, 0), val('ADD', val('MULTIPLY_ADD', own, .42, -.42), val('MULTIPLY', noise(1.6, 7), .34)))), ramp.node.inputs[0])
rock = node('MixRGB'); rock.inputs[1].default_value, rock.inputs[2].default_value = ((.045, .036, .038, 1), (.20, .155, .14, 1)) if crater else ((.15, .13, .115, 1), (.44, .37, .31, 1)) if 'vento' in out else ((.12, .05, .032, 1), (.40, .21, .13, 1)) if 'sereclast' in out else ((.16, .085, .062, 1), (.50, .32, .235, 1)) if 'purliven' in out else ((.035, .04, .05, 1), (.16, .165, .18, 1)); L(val('MULTIPLY_ADD', bed, 1.8, -.4), rock.inputs[0])
col = node('MixRGB'); col.inputs[2].default_value = (.86, .89, .93, 1); L(ramp, col.inputs[0]); L(rock.outputs[0], col.inputs[1])
# Under the trees and beyond the last of them the ground is dark as well.
far = node('MapRange'); far.inputs[1].default_value, far.inputs[2].default_value, far.inputs[3].default_value, far.inputs[4].default_value = 7, 11, .35, .85; ln = node('VectorMath', operation='LENGTH'); L(geo.outputs['Position'], ln.inputs[0]); L(ln.outputs['Value'], far.inputs[0])
wood = node('MixRGB'); wood.inputs[2].default_value = (.030, .044, .046, 1); L(val('MULTIPLY', val('MULTIPLY', node('Attribute', attribute_name='wood').outputs['Fac'], far.outputs[0]), val('MULTIPLY_ADD', noise(60, 3), .8, .6)), wood.inputs[0]); L(col.outputs[0], wood.inputs[1])
bs = node('BsdfDiffuse'); L(wood.outputs[0], bs.inputs[0])
soft = node('Bump'); soft.inputs['Strength'].default_value = 1; soft.inputs['Distance'].default_value = .02; L(drift, soft.inputs['Height'])
nm = node('MixRGB'); L(ramp, nm.inputs[0]); L(bump.outputs[0], nm.inputs[1]); L(soft.outputs[0], nm.inputs[2]); L(nm.outputs[0], bs.inputs['Normal'])
o = node('OutputMaterial'); L(bs.outputs[0], o.inputs[0]); me.materials.append(m)
m = bpy.data.materials.new('spruce'); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); L = t.links.new
q = node('MixRGB'); q.inputs[1].default_value, q.inputs[2].default_value = (.018, .030, .028, 1), (.24, .28, .32, 1); L(node('Attribute', attribute_name='tone').outputs['Fac'], q.inputs[0])
bs = node('BsdfDiffuse'); L(q.outputs[0], bs.inputs[0]); o = node('OutputMaterial'); L(bs.outputs[0], o.inputs[0]); fir.materials.append(m)

sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 3.4; sun.angle = .01; sun.color = (1, .95, .87)
so = bpy.data.objects.new('sun', sun); so.rotation_euler = (math.radians(58), 0, math.radians(-62)); scene.collection.objects.link(so)
w = bpy.data.worlds.new('sky'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.36, .52, .80, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .62; scene.world = w
cam = bpy.data.cameras.new('eye'); cam.type = 'PANO'; cam.panorama_type = 'EQUIRECTANGULAR'
cam.latitude_min, cam.latitude_max, cam.longitude_min, cam.longitude_max = low, high, -wide / 2, wide / 2
cam.clip_start, cam.clip_end = .01, 100
co_ = bpy.data.objects.new('eye', cam); co_.location = (0, 0, eye); co_.rotation_euler = (math.pi / 2, 0, 0); scene.collection.objects.link(co_); scene.camera = co_
scene.render.engine = 'CYCLES'; c = scene.cycles; c.samples = samples; c.use_denoising = False; c.max_bounces = 2; c.use_adaptive_sampling = True; c.adaptive_threshold = .03
scene.render.film_transparent = True; scene.render.resolution_x, scene.render.resolution_y = W, H
scene.view_settings.view_transform = 'Standard'; f = scene.render.image_settings; f.file_format, f.color_mode, f.quality = 'WEBP', 'RGBA', 88; scene.render.filepath = out
bpy.ops.render.render(write_still=True)
