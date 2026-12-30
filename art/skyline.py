"""The skyline round an open mountain: art/skyline.cpp grows the range, this puts snow and light on it and renders all of it
in one picture laid out as the sky shader reads it (src/alpine.js `uv`): 216 degrees across, from below the horizon to the sky.
  uv run --offline --with bpy==5.3.1 --with numpy --with pillow python art/skyline.py <heights> <out.webp> [width] [samples] [crater]
With the heights of art/crater.cpp as the last one, the Ember Bowl, under the snow of public/assets/crater.webp, stands straight ahead (karnvoss.webp: seed 12, 2.3 km, 2048, 24).
"""
import bpy, sys, math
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
r, az = np.meshgrid(r, az, indexing='ij'); x, y = r * np.sin(az), r * np.cos(az)
u, v = [(q + span / 2) / span * n - .5 for q in (x, y)]
i, j = u.astype(int), v.astype(int); a, b = u - i, v - j
z = (h[j, i] * (1 - a) + h[j, i + 1] * a) * (1 - b) + (h[j + 1, i] * (1 - a) + h[j + 1, i + 1] * a) * b
# Low hills in front of the mountains, with brooks between them: a flat floor reads as a frozen lake.
def bumps(x, y, seed):
    g = np.random.default_rng(seed).random((256, 256)); i, j = np.floor(x).astype(int), np.floor(y).astype(int); a, b = x - i, y - j; a, b = a * a * (3 - 2 * a), b * b * (3 - 2 * b)
    q = lambda k, l: g[(j + l) % 256, (i + k) % 256]
    return (q(0, 0) * (1 - a) + q(1, 0) * a) * (1 - b) + (q(0, 1) * (1 - a) + q(1, 1) * a) * b
hill = sum((1 - abs(2 * bumps(x * 2 ** o / 1.4 + 31, y * 2 ** o / 1.4 + 57, o) - 1)) * .5 ** o for o in range(6)) / 2
z = z + .62 * np.clip(hill - .42, 0, 1) * np.clip((r - 1.3) / 1.2, 0, 1) * np.clip(1 - z / .5, 0, 1)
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

# Land right up to the skier: nothing under the horizon may be see-through.
floor = bpy.data.meshes.new('floor'); floor.from_pydata([(-6, -6, -.005), (6, -6, -.005), (6, 6, -.005), (-6, 6, -.005)], [], [(0, 1, 2, 3)])
scene.collection.objects.link(bpy.data.objects.new('floor', floor))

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
    own = node('Attribute', attribute_name='bowl').outputs['Fac']; lies = node('MapRange', interpolation_type='SMOOTHSTEP'); lies.inputs[1].default_value = .44; lies.inputs[2].default_value = .56
    L(val('ADD', own, val('MULTIPLY', val('SUBTRACT', chip, .5), .7)), lies.inputs[0]); q = node('MixRGB'); L(val('GREATER_THAN', own, 0), q.inputs[0]); L(ramp, q.inputs[1]); L(lies.outputs[0], q.inputs[2]); ramp = q.outputs[0]
rock = node('MixRGB'); rock.inputs[1].default_value, rock.inputs[2].default_value = ((.045, .036, .038, 1), (.20, .155, .14, 1)) if crater else ((.15, .13, .115, 1), (.44, .37, .31, 1)) if 'vento' in out else ((.035, .04, .05, 1), (.16, .165, .18, 1)); L(val('MULTIPLY_ADD', bed, 1.8, -.4), rock.inputs[0])
col = node('MixRGB'); col.inputs[2].default_value = (.86, .89, .93, 1); L(ramp, col.inputs[0]); L(rock.outputs[0], col.inputs[1])
# Woods on the low ground, on the slopes more than on the flat meadows: bare snow down there reads as a lake of cloud.
low_ = node('MapRange', interpolation_type='SMOOTHSTEP'); low_.inputs[1].default_value, low_.inputs[2].default_value = .6, .2; L(val('MULTIPLY_ADD', drift, .5, val('ADD', pos.outputs[2], -.25)), low_.inputs[0])
lean = node('SeparateXYZ'); L(geo.outputs['Normal'], lean.inputs[0])
patch = val('ADD', val('MULTIPLY_ADD', noise(5, 6), .8, val('MULTIPLY', val('SUBTRACT', 1, lean.outputs[2]), 4)), val('MULTIPLY', val('SUBTRACT', noise(60, 3), .5), .35))
trees = node('MapRange', interpolation_type='SMOOTHSTEP'); trees.inputs[1].default_value, trees.inputs[2].default_value = .57, .62; L(patch, trees.inputs[0])
wood = node('MixRGB'); wood.inputs[2].default_value = (.022, .036, .036, 1); L(val('MULTIPLY', val('MULTIPLY', low_.outputs[0], trees.outputs[0]), .9), wood.inputs[0]); L(col.outputs[0], wood.inputs[1])
bs = node('BsdfDiffuse'); L(wood.outputs[0], bs.inputs[0])
soft = node('Bump'); soft.inputs['Strength'].default_value = 1; soft.inputs['Distance'].default_value = .02; L(drift, soft.inputs['Height'])
nm = node('MixRGB'); L(ramp, nm.inputs[0]); L(bump.outputs[0], nm.inputs[1]); L(soft.outputs[0], nm.inputs[2]); L(nm.outputs[0], bs.inputs['Normal'])
o = node('OutputMaterial'); L(bs.outputs[0], o.inputs[0]); me.materials.append(m); floor.materials.append(m)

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
