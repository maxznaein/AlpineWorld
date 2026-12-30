"""The spruce boughs near the rider: every needle modelled, snow lying on the shoots, lit and photographed by Blender.
Eight pictures in one: snow loads 0 to 3 across; the bough from above in the first row, from the side with its hanging shoots in the
second. The first row of texels is the bottom of a picture (src/tree-forms.js reads it so).
uv run --with bpy==5.3.1 --with numpy --with pillow python art/needles.py public/assets/needles.webp [samples]"""
import bpy, math, os, random, sys, tempfile
import numpy as np
from mathutils import Matrix, Vector, noise
from PIL import Image, ImageFilter
W, H = 768, 512                       # one picture; it shows 1.5 m by 1 m
SAMPLES = int(sys.argv[2]) if len(sys.argv) > 2 else 64
UP = Vector((0, 0, 1))

def material(name, rough, sheen=0, scatter=0):
    m = bpy.data.materials.new(name); m.use_nodes = True; n = m.node_tree; b = n.nodes['Principled BSDF']
    a = n.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'tone'; n.links.new(a.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = rough; b.inputs['Specular IOR Level'].default_value = sheen; b.inputs['Subsurface Weight'].default_value = scatter
    b.inputs['Subsurface Radius'].default_value = (.03, .03, .03); return m

class Shape:
    def __init__(s): s.v, s.f, s.c = [], [], []
    def tube(s, pts, radii, tone, sides):
        k, n = len(s.v), len(pts); side = None
        for i, p in enumerate(pts):
            d = (pts[min(n - 1, i + 1)] - pts[max(0, i - 1)]).normalized()
            side = (side or d.orthogonal()); side = (side - d * side.dot(d)).normalized(); other = d.cross(side)
            for j in range(sides):
                a = math.tau * j / sides; s.v.append(p + (side * math.cos(a) + other * math.sin(a)) * radii[i]); s.c.append(tone(i / (n - 1)))
        for i in range(n - 1):
            for j in range(sides): a, b = k + i * sides + j, k + i * sides + (j + 1) % sides; s.f.append((a, b, b + sides, a + sides))
    def put(s, name, mat, smooth):
        me = bpy.data.meshes.new(name); me.from_pydata(s.v, [], s.f); c = me.color_attributes.new('tone', 'FLOAT_COLOR', 'POINT')
        c.data.foreach_set('color', np.array([(*q, 1) for q in s.c], 'f').ravel()); me.materials.append(mat)
        me.polygons.foreach_set('use_smooth', [smooth] * len(me.polygons)); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o

def bough(load, side):
    r = random.Random(410 + 17 * load + (5 if side else 0)); wood, green, shoots = Shape(), Shape(), []
    def shoot(p, d, long, order, droop):
        step = .012; n = max(3, round(long / step)); pts = [p.copy()]; turn = Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(0, .5))) * .035
        for i in range(n):
            if not order: d = Vector((1, .07 * math.sin(i * .11 + load), .05 * math.sin(i * .09 + 2 * load) if side else 0)).normalized(); p = p + d * long / n; pts.append(p.copy()); continue
            d = (d + turn * .5 + Vector((r.gauss(0, .03), r.gauss(0, .03), r.gauss(0, .02))) - UP * droop).normalized(); p = p + d * long / n; pts.append(p.copy())
        thick = (.0085, .0036, .0020)[order]; wood.tube(pts, [thick * (1 - .75 * i / n) for i in range(n + 1)], lambda t: (.13 - .03 * t, .070, .036), 6)
        shoots.append((pts, order)); a = r.random() * 6
        young = r.random() < .5; own = r.uniform(.78, 1.22)
        for i in range(int(long / (.0019 if order else .0026))):
            t = i * (.0019 if order else .0026) / long; q = t * n; j = min(n - 1, int(q)); at = pts[j].lerp(pts[j + 1], q - j); ax = (pts[j + 1] - pts[j]).normalized(); a += 2.39996 + r.gauss(0, .25)
            out = ax.orthogonal().normalized(); out = Matrix.Rotation(a, 3, ax) @ out
            # They comb upward and to the sides: few point straight down.
            out = (out + UP * .28).normalized(); lean = r.uniform(.55, .95) - .35 * t ** 6
            needle = (ax * math.cos(lean) + out * math.sin(lean)).normalized(); size = r.uniform(.021, .030) * (1 - .35 * t ** 5) * (.82 if order == 0 else 1)
            tip = t > .72 and young; lit = own * r.uniform(.62, 1.35); tone = (.060 * lit, .118 * lit, .050 * lit) if tip else (.026 * lit, .064 * lit, .036 * lit)
            bend = (ax * .22 - UP * .06) * size; mid = at + needle * size * .55 + bend * .25; end = at + needle * size + bend
            green.tube([at, mid, end], [.00125, .00115, .00022], lambda _t, c=tone: c, 4)
        return pts
    flat = not side; limb = shoot(Vector((.02, 0, 0)), Vector((1, 0, 0)), 1.37, 0, 0)
    total = len(limb); q, s = 3., 1
    while q < total - 5:
        u = q / total; at = limb[int(q)]; s = -s
        if flat:
            long = .60 * min(1, .42 + u * 2.4) * (1 - u) ** .62 * r.uniform(.62, 1.08); a = r.uniform(.72, 1.02); d = Vector((math.cos(a), s * math.sin(a), r.uniform(-.06, .16))); fall = .006
        else:
            up = r.random() < .16; long = (.15 if up else .72) * min(1, .5 + u * 1.7) * (1 - u) ** .5 * r.uniform(.45, 1.05); a = r.uniform(.75, 1.15); d = Vector((math.cos(a), s * r.uniform(.05, .5), math.sin(a) * (.8 if up else -1))); fall = 0 if up else .020
        pts = shoot(at, d.normalized(), long, 1, fall); k, w = 3. + 2 * r.random(), 1
        while k < len(pts) - 3:
            w = -w; ax = (pts[int(k) + 1] - pts[int(k)]).normalized(); across = (UP if flat else Vector((0, 1, 0))).cross(ax).normalized()
            shoot(pts[int(k)], (ax * .72 + across * w * .70 + Vector((0, 0, r.uniform(-.05, .12)))).normalized(), (.33 * long * (1 - .75 * k / len(pts)) + .035) * r.uniform(.6, 1.1), 2, fall * .6); k += r.uniform(2.0, 3.6)
        q += r.uniform(1.5, 3.1)
    wood.put('wood', bpy.data.materials['wood'], True); green.put('needles', bpy.data.materials['needle'], False)
    # Snow lies in lumps along the shoots, most where they are thick, and lets the ends stand free.
    balls = bpy.data.meshes.new('snow'); V, F = [], []; want = (.24, .42, .54, .64)[load] * (.72 if side else 1)
    import bmesh
    unit = bmesh.new(); bmesh.ops.create_icosphere(unit, subdivisions=2, radius=1); uv = [v.co.copy() for v in unit.verts]; uf = [[v.index for v in f.verts] for f in unit.faces]; unit.free()
    for pts, order in shoots:
        for i in range(len(pts) - (2 if order == 0 else max(2, len(pts) // 4))):
            p, t = pts[i], i / len(pts); level = .5 + .62 * noise.noise(p * 13 + Vector((load * 9, 3, 1))) + .34 * noise.noise(p * 23)
            steep = abs((pts[i + 1] - p).normalized().z); have = want * (1.35 if order == 0 else 1) - level - .55 * max(0, steep - .35)
            if have < 0: continue
            size = min(1, .35 + have * 4) * (.027, .021, .016)[order] * (.7 + .12 * load) * (1 - .35 * t); c = p + Vector((r.gauss(0, .003), r.gauss(0, .003), .008 + size * .40)); k = len(V)
            V += [c + Vector((v.x * size * 1.12, v.y * size * 1.12, v.z * size * .72)) for v in uv]; F += [[k + j for j in f] for f in uf]
    if V:
        balls.from_pydata(V, [], F); o = bpy.data.objects.new('snow', balls); bpy.context.scene.collection.objects.link(o)
        m = o.modifiers.new('one', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = .0042; m.use_smooth_shade = True
        for scale, strength in ((.035, .010), (.010, .0045)):
            tex = bpy.data.textures.new('lumps', 'CLOUDS'); tex.noise_scale = scale; tex.noise_depth = 3; d = o.modifiers.new('lumps', 'DISPLACE'); d.texture = tex; d.strength = strength; d.mid_level = .55; d.texture_coords = 'GLOBAL'
        s2 = o.modifiers.new('soft', 'SMOOTH'); s2.iterations = 2; balls.materials.append(bpy.data.materials['snow'])

def photograph(load, side, path):
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    for block in (bpy.data.meshes, bpy.data.textures):
        for x in list(block): block.remove(x)
    bough(load, side); scene = bpy.context.scene
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scene.collection.objects.link(cam); cam.data.type = 'ORTHO'; cam.data.ortho_scale = 1.5; scene.camera = cam
    cam.location = (.75, -4, -.19) if side else (.75, 0, 4); cam.rotation_euler = (math.pi / 2, 0, 0) if side else (0, 0, 0)
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); scene.collection.objects.link(sun); sun.data.energy = 1.5; sun.data.angle = .9; sun.rotation_euler = (.35, -.35, 0)
    scene.render.filepath = path; bpy.ops.render.render(write_still=True)

def ready(a, more):
    """Thicker needles, and the green running on under the clear texels so that no edge is dark."""
    rgb, al = np.where(a[..., 3:] > .001, a[..., :3], 0), a[..., 3:]
    for r in (1, 2, 4, 8, 16):
        b = np.asarray(Image.fromarray((np.concatenate([rgb * (al > .02), (al > .02) * 1.], 2) * 255).astype('uint8'), 'RGBA').filter(ImageFilter.BoxBlur(r))).astype(float) / 255
        rgb = np.where((al <= .02) & (b[..., 3:] > .01) & (rgb.sum(2, keepdims=True) == 0), b[..., :3] / np.maximum(b[..., 3:], .01), rgb)
    return (np.concatenate([rgb, al * more], 2).clip(0, 1) * 255 + .5).astype('uint8')

def studio():
    bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene
    scene.render.engine = 'CYCLES'; scene.cycles.samples = SAMPLES; scene.cycles.use_denoising = False; scene.cycles.max_bounces = 5; scene.render.film_transparent = True; scene.cycles.filter_width = 1.1
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = W, H, 100; scene.view_settings.view_transform = 'Standard'
    scene.render.image_settings.file_format = 'PNG'; scene.render.image_settings.color_mode = 'RGBA'
    scene.world = bpy.data.worlds.new('sky'); scene.world.use_nodes = True; bg = scene.world.node_tree.nodes['Background']; bg.inputs[0].default_value = (.80, .90, 1, 1); bg.inputs[1].default_value = .62
    material('wood', .9); material('needle', .55, .35)
    snow = bpy.data.materials.new('snow'); snow.use_nodes = True; b = snow.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (.68, .70, .73, 1); b.inputs['Roughness'].default_value = .8; b.inputs['Specular IOR Level'].default_value = .1
    for m in bpy.data.materials: m.use_fake_user = True

if __name__ == '__main__':
    studio()
    out = Image.new('RGBA', (W * 4, H * 2)); only = os.environ.get('ONLY')
    with tempfile.TemporaryDirectory() as tmp:
        for load in range(4):
            for side in (0, 1):
                if only and only != f'{load}{side}': continue
                f = os.path.join(tmp, 'a.png'); photograph(load, side, f); i = Image.open(f).convert('RGBA'); a = np.array(i); q = a[a[..., 3] > 82]
                print('picture', load, side, 'cover', round(float((a[..., 3] > 82).mean()), 3), 'mean', q[:, :3].mean(0).round(), 'p10/90', np.percentile(q[:, 1], [10, 90]), flush=True)
                out.paste(i.transpose(Image.Transpose.FLIP_TOP_BOTTOM), (W * load, H * side))
    out.save(sys.argv[1], quality=90, method=6)
    print('bytes', os.path.getsize(sys.argv[1]))
    # Medium settings: the same boughs at half the size, the right way up, in boughs.webp beside it.
    a = np.asarray(out.transpose(Image.Transpose.FLIP_TOP_BOTTOM)).astype(float) / 255; a = np.concatenate([a[..., :3] * a[..., 3:], a[..., 3:]], 2).reshape(H, 2, W * 2, 2, 4).mean((1, 3)); al = a[..., 3:]
    Image.fromarray(ready(np.concatenate([np.where(al > 0, a[..., :3] / np.maximum(al, .0001), 0), al], 2), 1.45), 'RGBA').save(os.path.join(os.path.dirname(sys.argv[1]), 'boughs.webp'), quality=90, method=6, exact=True)
