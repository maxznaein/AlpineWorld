"""The cloth of the Summit Wing (src/open-wing-view.js), sewn from cells and blown up with Blender's cloth simulation.

    python -m pip install bpy==5.3.1 numpy
    python art/wing.py src/wing-mesh.js [preview.png]

Coordinates are the game's: x across, y up, z back, the skier's feet at the origin."""
import base64, math, sys
import bpy, numpy as np

CELLS, SUB, UP, LOW = 18, 4, 12, 7
SPAN, RADIUS, CHORD, HANG = 1.02, 4.1, 2.0, 1.7
BLUE, YELLOW, ORANGE = (.035, .19, .62), (1., .60, .02), (.90, .16, .015)
cols = CELLS * SUB + 1

def profile():
    """Down the top of the aerofoil from the intake to the tail, and back along the belly: (along, up) in chords."""
    def half(t): return .15 * 5 * (.2969 * t**.5 - .126 * t - .3516 * t**2 + .2843 * t**3 - .1036 * t**4)
    def camber(t): return .045 * 4 * t * (1 - t)
    top = [(t, camber(t) + half(t)) for t in (((i / UP) ** 1.7) for i in range(UP + 1))]
    belly = [(t, camber(t) - half(t) * .75) for t in (1 - (1 - .07) * (i / LOW) for i in range(1, LOW + 1))]
    return top + belly
line = profile(); rows = len(line)

def point(col, along, up):
    u = col / (cols - 1) * 2 - 1; a = u * SPAN; c = CHORD * (1 - .38 * u * u)
    r = RADIUS + up * c
    return (r * math.sin(a), HANG + r * math.cos(a), -.55 * c + c * along + .12 * u * u)

bpy.ops.wm.read_factory_settings(use_empty=True)
verts = [point(i, *p) for i in range(cols) for p in line]
faces = [(i * rows + j, i * rows + j + 1, (i + 1) * rows + j + 1, (i + 1) * rows + j) for i in range(cols - 1) for j in range(rows - 1)]
mesh = bpy.data.meshes.new('wing'); mesh.from_pydata(verts, [], faces); mesh.update()
wing = bpy.data.objects.new('wing', mesh); scene = bpy.context.scene; scene.collection.objects.link(wing)
bpy.context.view_layer.objects.active = wing; wing.select_set(True)

# The ribs and the tail seam hold; the cloth between them bellies out.
pins = wing.vertex_groups.new(name='ribs')
pins.add([i * rows + j for i in range(cols) for j in range(rows) if i % SUB == 0 or j == UP], 1, 'REPLACE')
scene.gravity = (0, 0, 0); scene.frame_end = 40
cloth = wing.modifiers.new('cloth', 'CLOTH'); s = cloth.settings
s.quality = 12; s.mass = .1; s.tension_stiffness = s.compression_stiffness = 20; s.bending_stiffness = .02; s.air_damping = 4
s.vertex_group_mass = 'ribs'; s.shrink_min = -.07
s.use_pressure = True; s.uniform_pressure_force = 6
cloth.point_cache.frame_end = 40
for f in range(1, 41): scene.frame_set(f)
bpy.ops.object.modifier_apply(modifier='cloth')
mesh = wing.data

# Shade of the folds and of the belly, from the light all round.
tone = mesh.color_attributes.new('ao', 'BYTE_COLOR', 'POINT'); mesh.color_attributes.active_color = tone
mesh.materials.append(bpy.data.materials.new('cloth'))
scene.render.engine = 'CYCLES'; scene.cycles.samples = 64
world = bpy.data.worlds.new('w'); scene.world = world; world.light_settings.distance = .5
bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
p = np.array([v.co for v in mesh.vertices]); n = np.array([v.normal for v in mesh.vertices]); ao = np.array([c.color[0] for c in tone.data])
if n[(cols // 2) * rows + 5][1] < 0: n = -n; 
print('billow', float(np.abs(p - np.array(verts)).max()), 'ao', ao.min(), ao.max(), 'up', n[(cols // 2) * rows + 5])

# One strip a cell, so that the colours meet at the seams; the open mouth of each cell is dark.
P, N, C, F = [], [], [], []
for k in range(CELLS):
    base = len(P); tint = ORANGE if k < 2 or k > CELLS - 3 else YELLOW if k % 6 in (2, 3) else BLUE
    for i in range(SUB + 1):
        for j in range(rows):
            v = (k * SUB + i) * rows + j; seam = .8 if i in (0, SUB) else 1
            P.append(p[v]); N.append(n[v]); C.append([255 * min(1, x) ** (1 / 2.2) * (.35 + .65 * ao[v]) * seam for x in tint])
    for i in range(SUB):
        for j in range(rows - 1):
            a = base + i * rows + j; b = a + rows; F += [a, a + 1, b, b, a + 1, b + 1]
    mouth = len(P)
    for i in range(SUB + 1):
        for j in (0, rows - 1):
            v = (k * SUB + i) * rows + j
            P.append(p[v] + [0, 0, .03]); N.append([0, 0, -1]); C.append([14, 17, 24])
    for i in range(SUB): a = mouth + 2 * i; F += [a, a + 2, a + 1, a + 1, a + 2, a + 3]
P, N, C, F = np.array(P), np.array(N), np.array(C), np.array(F)
if np.dot(np.cross(P[F[1]] - P[F[0]], P[F[2]] - P[F[0]]), N[F[0]]) < 0: F = F.reshape(-1, 3)[:, ::-1].ravel()
pack = lambda a, kind: base64.b64encode(np.round(a).astype(kind).tobytes()).decode()
open(sys.argv[1], 'w').write('// The cloth of the Summit Wing, made by art/wing.py. Do not edit by hand.\nexport const WING={step:.0002,'
    + f"position:'{pack(P / .0002, '<i2')}',normal:'{pack(N * 127, 'i1')}',color:'{pack(C, 'u1')}',index:'{pack(F, '<u2')}'}}\n")
print('vertices', len(P), 'triangles', len(F) // 3)

if len(sys.argv) > 2:
    show = bpy.data.meshes.new('show'); show.from_pydata(P.tolist(), [], F.reshape(-1, 3).tolist()); show.update()
    paint = show.color_attributes.new('c', 'BYTE_COLOR', 'POINT')
    for q, c in zip(paint.data, C): q.color_srgb = [*(c / 255), 1]
    show.normals_split_custom_set_from_vertices(N.tolist())
    m = bpy.data.materials.new('m'); m.use_nodes = True; t = m.node_tree
    a = t.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'c'; b = next(x for x in t.nodes if x.type == 'BSDF_PRINCIPLED'); b.inputs['Roughness'].default_value = .6
    t.links.new(a.outputs[0], b.inputs[0]); show.materials.append(m)
    wing.hide_render = True; scene.collection.objects.link(bpy.data.objects.new('show', show))
    from mathutils import Vector
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3; sun.rotation_euler = (-1.1, .5, 0); scene.collection.objects.link(sun)
    world.use_nodes = True; world.node_tree.nodes['Background'].inputs[0].default_value = (.5, .65, .85, 1)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scene.collection.objects.link(cam); scene.camera = cam
    scene.render.resolution_x, scene.render.resolution_y = 900, 500; scene.cycles.samples = 24; scene.view_settings.view_transform = 'Standard'
    for name, at in (('', (3, 3.2, 12)), ('-front', (-4, 3, -9))):
        cam.location = at; z = (Vector(at) - Vector((0, 4.6, 0))).normalized(); x = Vector((0, 1, 0)).cross(z).normalized(); y = z.cross(x)
        from mathutils import Matrix
        cam.matrix_world = Matrix.Translation(at) @ Matrix((x, y, z)).transposed().to_4x4()
        scene.render.filepath = sys.argv[2].replace('.png', name + '.png'); bpy.ops.render.render(write_still=True)
