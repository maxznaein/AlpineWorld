"""Light and snow on the Ember Bowl that art/crater.cpp grows, and the shape of it for the game.
  uv run --offline --with bpy==5.3.1 --with numpy --with pillow python art/crater.py <heights> public/assets/crater.webp src/crater-mesh.js
The picture is the bowl from straight above, 3 m to a dot. Red and green: which way the ground leans, right and toward the skier.
Blue: bare rock, dark to pale, up to .4; snow, shaded to bright, from .6. The light that a hollow does not get is in it already.
"""
import base64, sys, tempfile
import bpy
import numpy as np
from PIL import Image
src, picture, mesh = sys.argv[1:4]
nx, nz, cell = 1200, 800, 3
h = np.fromfile(src, 'f4').reshape(nz, nx)
step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def blur(a, n):
    for _ in range(n):
        a = np.pad(a, 1, 'edge'); a = (a[1:-1, :-2] + 2 * a[1:-1, 1:-1] + a[1:-1, 2:]) / 4
        a = np.pad(a, 1, 'edge'); a = (a[:-2, 1:-1] + 2 * a[1:-1, 1:-1] + a[2:, 1:-1]) / 4
    return a
def noise(size, seed):
    g = np.random.default_rng(seed).random((nz // size + 3, nx // size + 3))
    j, i = np.meshgrid(np.arange(nz) / size, np.arange(nx) / size, indexing='ij'); a, b = i.astype(int), j.astype(int); u, v = step(0, 1, i - a), step(0, 1, j - b)
    return (g[b, a] * (1 - u) + g[b, a + 1] * u) * (1 - v) + (g[b + 1, a] * (1 - u) + g[b + 1, a + 1] * u) * v

# How much of the sky each place sees.
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
j, i = np.mgrid[:nz, :nx]
co = np.stack([(i + .5 - nx / 2) * cell, (nz / 2 - j - .5) * cell, h], -1).reshape(-1, 3).astype('f4')
k = (i + j * nx)[:-1, :-1].ravel(); faces = np.stack([k, k + nx, k + nx + 1, k + 1], -1)
me = bpy.data.meshes.new('bowl'); me.vertices.add(len(co)); me.vertices.foreach_set('co', co.ravel())
me.loops.add(faces.size); me.loops.foreach_set('vertex_index', faces.ravel().astype('i4'))
me.polygons.add(len(faces)); me.polygons.foreach_set('loop_start', np.arange(0, faces.size, 4, dtype='i4')); me.update()
ob = bpy.data.objects.new('bowl', me); scene.collection.objects.link(ob)
m = bpy.data.materials.new('sky'); m.use_nodes = True; t = m.node_tree; t.nodes.clear()
ao, glow, end = [t.nodes.new('ShaderNode' + q) for q in ('AmbientOcclusion', 'Emission', 'OutputMaterial')]
ao.samples = 8; ao.inputs['Distance'].default_value = 260
t.links.new(ao.outputs['AO'], glow.inputs['Strength']); t.links.new(glow.outputs[0], end.inputs['Surface']); me.materials.append(m)
cam = bpy.data.cameras.new('up'); cam.type = 'ORTHO'; cam.ortho_scale = nx * cell; cam.clip_end = 9000
up = bpy.data.objects.new('up', cam); up.location.z = 4000; scene.collection.objects.link(up); scene.camera = up
scene.render.engine = 'CYCLES'; scene.cycles.samples = 16; scene.cycles.use_denoising = False
scene.render.resolution_x, scene.render.resolution_y = nx, nz
scene.view_settings.view_transform = 'Raw'
scene.render.image_settings.file_format = 'PNG'; scene.render.image_settings.color_mode = 'BW'
with tempfile.TemporaryDirectory() as d:
    scene.render.filepath = d + '/sky.png'; bpy.ops.render.render(write_still=True)
    sky = np.asarray(Image.open(d + '/sky.png').convert('L')) / 255

dz, dx = np.gradient(h, cell); lean = np.hypot(dx, dz); up = 1 / np.sqrt(1 + lean ** 2)
rough = .45 * noise(9, 1) + .2 * noise(4, 2) + .35 * noise(23, 3)
# Snow slides off ribs and fills gullies, small ones and great ones, and runs on down them: what lies above and below counts too.
gz, gx = np.gradient(blur(h, 30), cell); even = np.hypot(gx, gz)
# How deep a gully is from side to side, across the way down: measured any other way every bed of lava cuts its snow into beads.
def across(far):
    j, i = np.mgrid[:nz, :nx]; e = far / np.maximum(even, .05); g = blur(h, 2)
    side = lambda s: g[np.clip(np.round(j + s * gx * e).astype(int), 0, nz - 1), np.clip(np.round(i - s * gz * e).astype(int), 0, nx - 1)]
    return (side(1) + side(-1)) / 2 - g
hollow = 7 * sum(np.clip(across(far) / far, -.9, .9) for far in (4, 9, 20))
lies = -.75 * even + .040 * hollow + .5 * (noise(23, 3) - .5)
def slid(a, far):
    x, z = np.meshgrid(np.arange(nx, dtype=float), np.arange(nz, dtype=float)); total = a.copy(); ends = [(x, z, 1), (x, z, -1)]
    for _ in range(far):
        for k, (x, z, way) in enumerate(ends):
            j, i = np.clip(np.round(z).astype(int), 0, nz - 1), np.clip(np.round(x).astype(int), 0, nx - 1); g = np.maximum(even[j, i], .05)
            ends[k] = x - way * gx[j, i] / g, z - way * gz[j, i] / g, way; total += a[j, i]
    return total / (2 * far + 1)
lies = .8 * slid(lies, 22) + .2 * slid(lies, 4) - 0.05 * np.clip(lean - even, -.8, .8) + 0.45 * (slid(noise(3, 2), 9) - .5) + .22 * (rough - .5) + .00012 * h
bare = np.quantile(lies[h > 60], .24)
snow = step(-.17, .17, lies - bare)          # a wide edge: the game frays it with the grain of the rock
beds = h / 13 + .9 * noise(60, 4) * 3
rock = .30 + .34 * (noise(5, 5) - .5) + .20 * np.sin(beds * 2 * np.pi) * step(.8, 1.4, lean) + .30 * (noise(31, 6) - .5)
shade = step(.25, 1, sky)
look = np.clip(rock, .02, 1) * (.35 + .65 * shade) * .4 * (1 - snow) + (.6 + .4 * (.25 + .75 * shade)) * snow
rgb = np.stack([.5 - .5 * dx * up, .5 - .5 * dz * up, look], -1)
Image.fromarray((np.clip(rgb, 0, 1) * 255 + .5).astype('u1')).save(picture, quality=88, method=6)

# The mesh: rings, close together where the rim is, of as many corners each.
corners = 184
rings = np.concatenate([np.linspace(.01, .22, 6), np.linspace(.25, .44, 17), np.linspace(.47, 1, 13)])
a = np.arange(corners) / corners * 2 * np.pi
x, z = [np.outer(rings * s, f(a)) for s, f in ((1750, np.sin), (1170, np.cos))]
top = h[np.clip(np.round(z / cell + nz / 2 - .5).astype(int), 0, nz - 1), np.clip(np.round(x / cell + nx / 2 - .5).astype(int), 0, nx - 1)]
open(mesh, 'w').write('// Written by art/crater.py. Rings of the Ember Bowl, and the height of each corner in metres (16 bits each, base64).\n'
    f'export const craterRings={[round(float(r), 4) for r in rings]},craterCorners={corners}\n'
    f"export const craterHeights='{base64.b64encode(np.round(top).astype('<i2').tobytes()).decode()}'\n")
print('snow', round(float(snow[h > 5].mean()), 2), 'sky', sky.min(), sky.max())
