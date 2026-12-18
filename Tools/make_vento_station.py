"""Builds the Vento gondola base station kit and a hero render that recreates the owner's concept image
(SourceArt/Vento/Reference/target_gondola_queue.webp).
Run in an isolated Blender process (pinned to the P-cores on this PC) from a fresh working directory:
  blender -b --factory-startup --python make_vento_station.py -- <OutFolder> [final] [norender]
Assets (each its own FBX + an _LOD1 FBX at ~50 % triangles, project FBX conventions, metres, origin ground centre,
min Z = 0): SM_VentoStation, SM_GondolaCabin_Red, SM_QueueStanchion, SM_QueueBelt, SM_Turnstile, SM_RubberMat,
SM_FenceRail, SM_StationBullwheel. Material slot names are the fixed M_* names Unreal maps later.
The station is designed in 'world' coordinates around the hero camera (camera at (0,-30,1.6) looking +Y), then
rotated/centred into its own asset frame for export and put back for the render.
Textures: scanned CC0 sets in SourceArt/Vento/Scanned (used once SOURCES.txt exists), else the tileable sets in
SourceArt/Vento/Textures, else procedural. Copper is procedural with real standing-seam geometry.
Outputs: vento_station_hero.png (Cycles CPU render, NOT an Unreal screenshot) and vento_station_side_by_side.png."""
import bpy, sys, math, random, time
from pathlib import Path
import numpy as np
from mathutils import Vector, Matrix, noise

T_START = time.time()
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = Path(ARGS[0]) if ARGS else Path(r'C:\AlpineWorld\Unreal\SourceArt\Vento\Station')
OPTS = {a.lower() for a in ARGS[1:]}
FINAL, NO_RENDER = 'final' in OPTS, 'norender' in OPTS
RES = (1920, 1080) if FINAL else (960, 540)
SAMPLES = 160 if FINAL else 40
THREADS = 16

VENTO = Path(r'C:\AlpineWorld\Unreal\SourceArt\Vento')
REF_IMG = VENTO / 'Reference' / 'target_gondola_queue.webp'
SCAN = VENTO / 'Scanned'
SCAN_READY = (SCAN / 'SOURCES.txt').exists()
CODEX_TEX = VENTO / 'Textures'
HDRI_NAMES = ('horn-koppe_snow', 'snowy_hillside', 'alps_field', 'passendorf_snow')

CAM_LOC, CAM_LENS, CAM_PITCH_DEG, CAM_YAW_DEG = Vector((0.0, -30.0, 1.6)), 28.0, 2.5, -4.0
SUN_DIR = Vector((0.50, 0.70, -0.52)).normalized()        # direction the sunlight travels (from behind-left)
FBX_KW = dict(use_selection=True, global_scale=1, apply_unit_scale=True, apply_scale_options='FBX_SCALE_UNITS',
              axis_forward='-Y', axis_up='Z', bake_anim=False, add_leaf_bones=False, mesh_smooth_type='FACE')
UP = Vector((0, 0, 1))


def log(*a):
    print('[%6.1fs]' % (time.time() - T_START), *a, flush=True)


def smooth(e0, e1, x):
    t = min(max((x - e0) / (e1 - e0), 0.0), 1.0)
    return t * t * (3 - 2 * t)


# ==== mesh builder ==================================================================================================
def auto_uv(pts):
    n = Vector()
    for i, p in enumerate(pts):
        q = pts[(i + 1) % len(pts)]
        n += Vector(((p[1] - q[1]) * (p[2] + q[2]), (p[2] - q[2]) * (p[0] + q[0]), (p[0] - q[0]) * (p[1] + q[1])))
    ax = max(range(3), key=lambda k: abs(n[k]))
    if ax == 2:
        return [(p[0], p[1]) for p in pts]
    if ax == 0:
        return [(p[1], p[2]) for p in pts]
    return [(p[0], p[2]) for p in pts]


def frame_from(ax):
    ref = UP if abs(ax.z) < 0.9 else Vector((1, 0, 0))
    n = ax.cross(ref).normalized()
    return n, ax.cross(n)


class MB:
    """Accumulates polygons with material slot names and per-loop UVs (metres)."""

    def __init__(self):
        self.verts, self.faces, self.mats, self.uvs, self.smooth, self.slots = [], [], [], [], [], []

    def slot(self, name):
        if name not in self.slots:
            self.slots.append(name)
        return self.slots.index(name)

    def v(self, p):
        self.verts.append((float(p[0]), float(p[1]), float(p[2])))
        return len(self.verts) - 1

    def face(self, idx, mat, uv=None, smooth_=False):
        self.faces.append(tuple(idx)); self.mats.append(self.slot(mat)); self.uvs.append(uv); self.smooth.append(smooth_)

    def poly(self, pts, mat, smooth_=False):
        self.face([self.v(p) for p in pts], mat, None, smooth_)

    def box8(self, b, t, mat, smooth_=False):
        ib, it = [self.v(p) for p in b], [self.v(p) for p in t]
        self.face([ib[3], ib[2], ib[1], ib[0]], mat)
        self.face(it, mat)
        for k in range(4):
            k2 = (k + 1) % 4
            self.face([ib[k], ib[k2], it[k2], it[k]], mat, None, smooth_)

    def obox(self, c, xdir, size, mat, M=None):
        """Box centred at c, local x along horizontal xdir, z up."""
        x = Vector((xdir[0], xdir[1], 0)).normalized()
        y = UP.cross(x)
        hx, hy, hz = size[0] / 2, size[1] / 2, size[2] / 2
        c = Vector(c)
        P = lambda a, b, h: (M @ (c + x * a + y * b + UP * h)) if M else (c + x * a + y * b + UP * h)
        base = [(-hx, -hy), (hx, -hy), (hx, hy), (-hx, hy)]
        self.box8([P(a, b, -hz) for a, b in base], [P(a, b, hz) for a, b in base], mat)

    def loft(self, rings, mats, cap0=None, cap1=None, closed=True, smooth_=True):
        """rings ordered along an axis, each ring CCW seen from the axis tip; mats per band or one name."""
        n = len(rings[0])
        idx = [[self.v(p) for p in r] for r in rings]
        cent = [sum(r, Vector()) / n for r in rings]
        L = [0.0]
        for k in range(1, len(rings)):
            L.append(L[-1] + (cent[k] - cent[k - 1]).length)
        per = [0.0]
        for i in range(1, n + 1):
            per.append(per[-1] + (rings[0][i % n] - rings[0][i - 1]).length)
        for k in range(len(rings) - 1):
            mat = mats[k] if isinstance(mats, (list, tuple)) else mats
            for i in range(n if closed else n - 1):
                i2 = (i + 1) % n
                uv = [(L[k], per[i]), (L[k], per[i + 1]), (L[k + 1], per[i + 1]), (L[k + 1], per[i])]
                self.face([idx[k][i], idx[k][i2], idx[k + 1][i2], idx[k + 1][i]], mat, uv, smooth_)
        if cap0:
            self.face(list(reversed(idx[0])), cap0)
        if cap1:
            self.face(idx[-1], cap1)
        return idx

    def cyl(self, p0, p1, r0, r1, mat, n=12, caps=True, smooth_=True):
        p0, p1 = Vector(p0), Vector(p1)
        ax = (p1 - p0).normalized()
        N, B = frame_from(ax)
        ang = [2 * math.pi * i / n for i in range(n)]
        rings = [[c + (N * math.cos(t) + B * math.sin(t)) * r for t in ang] for c, r in ((p0, r0), (p1, r1))]
        self.loft(rings, mat, mat if caps else None, mat if caps else None, True, smooth_)

    def ellipsoid(self, c, rx, ry, rz, mat, nu=14, nv=8, zmin=-1.0):
        c = Vector(c)
        rings = []
        for j in range(1, nv):
            s = -1 + 2 * j / nv
            if s < zmin:
                continue
            rr = math.sqrt(max(0.0, 1 - s * s))
            rings.append([c + Vector((rx * rr * math.cos(2 * math.pi * i / nu), ry * rr * math.sin(2 * math.pi * i / nu), rz * s))
                          for i in range(nu)])
        self.loft(rings, mat, mat, mat)

    def sweep(self, pts, wid, dep, mat, side_ref, caps=True, closed=False, round_n=0, smooth_=None):
        m = len(pts)
        rings = []
        for k, p in enumerate(pts):
            if closed:
                T = (pts[(k + 1) % m] - pts[k - 1]).normalized()
            else:
                T = (pts[min(k + 1, m - 1)] - pts[max(k - 1, 0)]).normalized()
            N = (side_ref - T * side_ref.dot(T)).normalized()
            B = T.cross(N)
            w, d = wid[k] / 2, dep[k] / 2
            if round_n:
                prof = [(d * math.cos(2 * math.pi * i / round_n), w * math.sin(2 * math.pi * i / round_n)) for i in range(round_n)]
            else:
                prof = [(-d, -w), (d, -w), (d, w), (-d, w)]
            rings.append([p + N * x + B * y for x, y in prof])
        if closed:
            rings.append(rings[0])
        sm = bool(round_n) if smooth_ is None else smooth_
        self.loft(rings, mat, mat if caps and not closed else None, mat if caps and not closed else None, True, sm)

    def add_mesh(self, me, M, mat):
        base = len(self.verts)
        for vtx in me.vertices:
            self.v(M @ vtx.co)
        for p in me.polygons:
            self.face([base + i for i in p.vertices], mat)

    def tris(self):
        return sum(len(f) - 2 for f in self.faces)

    def build(self, name):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.verts, [], self.faces)
        for s in self.slots:
            me.materials.append(get_mat(s))
        me.polygons.foreach_set('material_index', self.mats)
        me.polygons.foreach_set('use_smooth', self.smooth)
        uvl = me.uv_layers.new(name='UVMap')
        data = []
        for fi, f in enumerate(self.faces):
            uv = self.uvs[fi] or auto_uv([self.verts[i] for i in f])
            for t in uv:
                data.extend((t[0], t[1]))
        uvl.data.foreach_set('uv', data)
        me.validate(clean_customdata=False)
        me.update()
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob


# ==== materials =====================================================================================================
_IMG = {}


def load_img(path, noncolor):
    key = (str(path), noncolor)
    if key not in _IMG:
        im = bpy.data.images.load(str(path), check_existing=True)
        if noncolor:
            im.colorspace_settings.name = 'Non-Color'
        _IMG[key] = im
    return _IMG[key]


def scan_maps(name):
    if not SCAN_READY:
        return None
    d = SCAN / 'Textures' / name
    res = {}
    for k in ('diff', 'nor_dx', 'rough', 'ao', 'disp'):
        for ext in ('jpg', 'png', 'exr'):
            p = d / f'{name}_{k}_4k.{ext}'
            if p.exists() and p.stat().st_size > 1000:
                res[k] = p
                break
    return res if 'diff' in res else None


def codex_maps(key):
    names = (('diff', 'BaseColor'), ('nor_dx', 'Normal'), ('orm', 'ORM'), ('opacity', 'Opacity'))
    res = {k: CODEX_TEX / f'T_{key}_{s}.png' for k, s in names}
    res = {k: p for k, p in res.items() if p.exists() and p.stat().st_size > 1000}
    return res if 'diff' in res else None


def is_socket(x):
    return isinstance(x, bpy.types.NodeSocket)


def feed(nt, sock, val):
    if is_socket(val):
        nt.links.new(val, sock)
    elif isinstance(val, (tuple, list)) and len(val) == 3 and sock.type == 'RGBA':
        sock.default_value = (*val, 1.0)
    else:
        sock.default_value = val


def new_mat(name):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs[0], out.inputs['Surface'])
    return m, nt, bsdf, out


def setin(node, key, val):
    if key in node.inputs:
        node.inputs[key].default_value = val


def mix_rgb(nt, fac, a, b, blend='MIX'):
    n = nt.nodes.new('ShaderNodeMix')
    n.data_type, n.blend_type = 'RGBA', blend
    ins = [s for s in n.inputs if s.type == 'RGBA']
    feed(nt, n.inputs[0], fac); feed(nt, ins[0], a); feed(nt, ins[1], b)
    return [s for s in n.outputs if s.type == 'RGBA'][0]


def math_n(nt, op, a, b=0.0, clamp=False):
    n = nt.nodes.new('ShaderNodeMath')
    n.operation, n.use_clamp = op, clamp
    feed(nt, n.inputs[0], a); feed(nt, n.inputs[1], b)
    return n.outputs[0]


def maprange(nt, val, a, b, c, d):
    n = nt.nodes.new('ShaderNodeMapRange')
    feed(nt, n.inputs['Value'], val)
    n.inputs['From Min'].default_value, n.inputs['From Max'].default_value = a, b
    n.inputs['To Min'].default_value, n.inputs['To Max'].default_value = c, d
    return n.outputs['Result']


def tex_vec(nt, tile_m, mode='UV', rot=0.0, scale_xyz=None):
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = scale_xyz or (1 / tile_m, 1 / tile_m, 1 / tile_m)
    mp.inputs['Rotation'].default_value = (0, 0, rot)
    nt.links.new(tc.outputs['UV' if mode == 'UV' else 'Object'], mp.inputs['Vector'])
    return mp.outputs['Vector']


def img_tex(nt, path, vec, noncolor, box=False):
    n = nt.nodes.new('ShaderNodeTexImage')
    n.image = load_img(path, noncolor)
    if box:
        n.projection, n.projection_blend = 'BOX', 0.3
    nt.links.new(vec, n.inputs['Vector'])
    return n


def normal_dx(nt, path, vec, strength, box=False):
    t = img_tex(nt, path, vec, True, box)
    sep = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(t.outputs['Color'], sep.inputs[0])
    com = nt.nodes.new('ShaderNodeCombineColor')
    nt.links.new(sep.outputs[0], com.inputs[0]); nt.links.new(math_n(nt, 'SUBTRACT', 1.0, sep.outputs[1]), com.inputs[1])
    nt.links.new(sep.outputs[2], com.inputs[2])
    nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = strength
    nt.links.new(com.outputs[0], nm.inputs['Color'])
    return nm.outputs['Normal']


def bump(nt, height, distance, strength=1.0, normal=None):
    b = nt.nodes.new('ShaderNodeBump')
    b.inputs['Distance'].default_value, b.inputs['Strength'].default_value = distance, strength
    feed(nt, b.inputs['Height'], height)
    if normal is not None:
        nt.links.new(normal, b.inputs['Normal'])
    return b.outputs['Normal']


def bevel(nt, radius, normal=None):
    b = nt.nodes.new('ShaderNodeBevel')
    b.samples = 6
    b.inputs['Radius'].default_value = radius
    if normal is not None:
        nt.links.new(normal, b.inputs['Normal'])
    return b.outputs['Normal']


def pbr(name, maps, tile_m, mode='UV', tint=None, rough_mul=1.0, rough_add=0.0, metallic=0.0, nstr=1.0,
        bump_d=0.0, bevel_r=0.0, rot=0.0, ao_fac=0.6):
    """Image-based PBR material from a scanned ('diff','nor_dx','rough','ao','disp') or codex ('orm') set."""
    m, nt, bsdf, out = new_mat(name)
    box = mode == 'BOX'
    vec = tex_vec(nt, tile_m, mode, rot)
    col = img_tex(nt, maps['diff'], vec, False, box).outputs['Color']
    if 'ao' in maps:
        col = mix_rgb(nt, ao_fac, col, img_tex(nt, maps['ao'], vec, True, box).outputs['Color'], 'MULTIPLY')
    if tint is not None:
        col = mix_rgb(nt, 1.0, col, tint, 'MULTIPLY')
    nt.links.new(col, bsdf.inputs['Base Color'])
    rough = None
    if 'rough' in maps:
        rough = img_tex(nt, maps['rough'], vec, True, box).outputs['Color']
    elif 'orm' in maps:
        sep = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(img_tex(nt, maps['orm'], vec, True, box).outputs['Color'], sep.inputs[0])
        rough = sep.outputs[1]
        if metallic is None:
            nt.links.new(sep.outputs[2], bsdf.inputs['Metallic'])
    if rough is not None:
        nt.links.new(math_n(nt, 'ADD', math_n(nt, 'MULTIPLY', rough, rough_mul), rough_add, True), bsdf.inputs['Roughness'])
    if metallic is not None:
        setin(bsdf, 'Metallic', metallic)
    nrm = normal_dx(nt, maps['nor_dx'], vec, nstr, box) if ('nor_dx' in maps and not box) else None
    if 'disp' in maps and bump_d > 0:
        nrm = bump(nt, img_tex(nt, maps['disp'], vec, True, box).outputs['Color'], bump_d, 1.0, nrm)
    if bevel_r > 0:
        nrm = bevel(nt, bevel_r, nrm)
    if nrm is not None:
        nt.links.new(nrm, bsdf.inputs['Normal'])
    if 'opacity' in maps:
        nt.links.new(img_tex(nt, maps['opacity'], vec, True, box).outputs['Color'], bsdf.inputs['Alpha'])
    return m, nt, bsdf, col


def uv_component(nt, axis):
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['UV'], sep.inputs[0])
    return sep.outputs[axis]


def stripe_mask(nt, coord, period, width):
    """1 on thin lines every `period` metres of a UV coordinate, 0 elsewhere."""
    f = math_n(nt, 'FRACT', math_n(nt, 'DIVIDE', coord, period))
    d = math_n(nt, 'ABSOLUTE', math_n(nt, 'SUBTRACT', f, 0.5))
    return maprange(nt, d, 0.5 - width / period, 0.5, 0.0, 1.0)


def mat_copper(name):
    m, nt, bsdf, out = new_mat(name)
    u = uv_component(nt, 0)
    panel = math_n(nt, 'FLOOR', math_n(nt, 'DIVIDE', u, 0.62))
    wn = nt.nodes.new('ShaderNodeTexWhiteNoise'); wn.noise_dimensions = '1D'
    nt.links.new(panel, wn.inputs['W'])
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 0.35; nz.inputs['Detail'].default_value = 6
    nt.links.new(tex_vec(nt, 1.0, 'OBJECT'), nz.inputs['Vector'])
    streak = nt.nodes.new('ShaderNodeTexNoise'); streak.inputs['Scale'].default_value = 1.0; streak.inputs['Detail'].default_value = 4
    nt.links.new(tex_vec(nt, 1.0, 'UV', scale_xyz=(3.0, 0.15, 1.0)), streak.inputs['Vector'])
    base = mix_rgb(nt, maprange(nt, nz.outputs['Fac'], 0.35, 0.7, 0.0, 1.0), (0.98, 0.47, 0.30), (0.82, 0.32, 0.18))
    base = mix_rgb(nt, maprange(nt, wn.outputs['Value'], 0.0, 1.0, 0.0, 0.28), base, (0.95, 0.42, 0.26))
    patina = maprange(nt, streak.outputs['Fac'], 0.58, 0.75, 0.0, 0.22)
    base = mix_rgb(nt, patina, base, (0.30, 0.20, 0.12))
    nt.links.new(base, bsdf.inputs['Base Color'])
    setin(bsdf, 'Metallic', 0.82)
    nt.links.new(maprange(nt, nz.outputs['Fac'], 0.3, 0.7, 0.24, 0.36), bsdf.inputs['Roughness'])
    setin(bsdf, 'Anisotropic', 0.3); setin(bsdf, 'Anisotropic Rotation', 0.25)
    tg = nt.nodes.new('ShaderNodeTangent'); tg.direction_type = 'UV_MAP'
    if 'Tangent' in bsdf.inputs:
        nt.links.new(tg.outputs['Tangent'], bsdf.inputs['Tangent'])
    nt.links.new(bevel(nt, 0.012, bump(nt, streak.outputs['Fac'], 0.004)), bsdf.inputs['Normal'])
    return m


def mat_wood(name, slats):
    maps = scan_maps('oak_veneer_01') or codex_maps('Glulam')
    tint = (1.0, 0.70, 0.40) if maps and 'rough' in maps else (1.0, 0.92, 0.80)
    if maps:
        m, nt, bsdf, col = pbr(name, maps, 1.2, tint=tint, rough_mul=0.8, nstr=0.6, bevel_r=0.02, metallic=0.0)
    else:
        m, nt, bsdf, out = new_mat(name)
        col = (0.62, 0.34, 0.13)
        setin(bsdf, 'Roughness', 0.5)
    v = uv_component(nt, 1)
    line = stripe_mask(nt, v, 0.12 if slats else 0.045, 0.018 if slats else 0.004)
    dark = (0.18, 0.10, 0.05) if slats else (0.40, 0.24, 0.12)
    nt.links.new(mix_rgb(nt, math_n(nt, 'MULTIPLY', line, 0.85 if slats else 0.5), col, dark), bsdf.inputs['Base Color'])
    setin(bsdf, 'Coat Weight', 0.15)
    return m


def mat_simple(name, color, rough=0.5, metallic=0.0, coat=0.0, bevel_r=0.0, sheen=0.0, emission=None, estr=0.0):
    m, nt, bsdf, out = new_mat(name)
    setin(bsdf, 'Base Color', (*color, 1.0)); setin(bsdf, 'Roughness', rough); setin(bsdf, 'Metallic', metallic)
    setin(bsdf, 'Coat Weight', coat); setin(bsdf, 'Coat Roughness', 0.05); setin(bsdf, 'Sheen Weight', sheen)
    if emission:
        setin(bsdf, 'Emission Color', (*emission, 1.0)); setin(bsdf, 'Emission Strength', estr)
    if bevel_r > 0:
        nt.links.new(bevel(nt, bevel_r), bsdf.inputs['Normal'])
    return m, nt, bsdf


def mat_glass(name):
    m, nt, bsdf, out = new_mat(name)
    nt.nodes.remove(bsdf)
    tr = nt.nodes.new('ShaderNodeBsdfTransparent'); tr.inputs['Color'].default_value = (0.70, 0.80, 0.82, 1)
    gl = nt.nodes.new('ShaderNodeBsdfGlossy') if hasattr(bpy.types, 'ShaderNodeBsdfGlossy') else nt.nodes.new('ShaderNodeBsdfAnisotropic')
    gl.inputs['Roughness'].default_value = 0.02
    lw = nt.nodes.new('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = 0.25
    mix = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(maprange(nt, lw.outputs['Fresnel'], 0.0, 1.0, 0.10, 0.85), mix.inputs[0])
    nt.links.new(tr.outputs[0], mix.inputs[1]); nt.links.new(gl.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs['Surface'])
    return m


def mat_interior(name):
    m, nt, bsdf, out = new_mat(name)
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 0.25
    nt.links.new(tex_vec(nt, 1.0, 'OBJECT'), nz.inputs['Vector'])
    em = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(mix_rgb(nt, maprange(nt, nz.outputs['Fac'], 0.45, 0.62, 0.0, 1.0), (0.10, 0.05, 0.02), (1.0, 0.60, 0.28)), em.inputs['Color'])
    em.inputs['Strength'].default_value = 1.5
    nt.links.new(em.outputs[0], out.inputs['Surface'])
    return m


def mat_snow(name, corduroy=False):
    maps = scan_maps('snow_02') or codex_maps('Snow')
    if maps:
        m, nt, bsdf, col = pbr(name, maps, 2.5, mode='BOX', tint=(0.97, 0.99, 1.04), rough_mul=0.9, metallic=0.0, bump_d=0.03)
    else:
        m, nt, bsdf = mat_simple(name, (0.86, 0.90, 0.96), 0.55)
    setin(bsdf, 'Subsurface Weight', 0.12); setin(bsdf, 'Subsurface Radius', (0.4, 0.6, 1.0)); setin(bsdf, 'Subsurface Scale', 0.05)
    if corduroy:
        tc = nt.nodes.new('ShaderNodeTexCoord')
        sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Object'], sep.inputs[0])
        wob = nt.nodes.new('ShaderNodeTexNoise'); wob.inputs['Scale'].default_value = 0.4
        nt.links.new(tc.outputs['Object'], wob.inputs['Vector'])
        xw = math_n(nt, 'ADD', sep.outputs[0], math_n(nt, 'MULTIPLY', wob.outputs['Fac'], 0.06))
        ridge = math_n(nt, 'ABSOLUTE', math_n(nt, 'SUBTRACT', math_n(nt, 'FRACT', math_n(nt, 'DIVIDE', xw, 0.085)), 0.5))
        nt.links.new(bump(nt, ridge, 0.03, 1.0, bsdf.inputs['Normal'].links[0].from_socket if bsdf.inputs['Normal'].links else None),
                     bsdf.inputs['Normal'])
    return m


def mat_rubber(name):
    maps = codex_maps('RubberMat')
    if maps:
        m, nt, bsdf, col = pbr(name, maps, 1.0, rough_mul=1.0, metallic=0.0, bevel_r=0.004)
    else:
        m, nt, bsdf = mat_simple(name, (0.02, 0.02, 0.022), 0.8)
        u, v = uv_component(nt, 0), uv_component(nt, 1)
        du = math_n(nt, 'SUBTRACT', math_n(nt, 'FRACT', math_n(nt, 'DIVIDE', u, 0.05)), 0.5)
        dv = math_n(nt, 'SUBTRACT', math_n(nt, 'FRACT', math_n(nt, 'DIVIDE', v, 0.05)), 0.5)
        r2 = math_n(nt, 'ADD', math_n(nt, 'MULTIPLY', du, du), math_n(nt, 'MULTIPLY', dv, dv))
        nt.links.new(math_n(nt, 'GREATER_THAN', r2, 0.07), bsdf.inputs['Alpha'])
    return m


def mat_stone(name):
    maps = scan_maps('rustic_stone_wall_02') or codex_maps('Stone')
    if maps:
        m, nt, bsdf, col = pbr(name, maps, 2.6, tint=(1.05, 1.0, 0.92), metallic=0.0, nstr=1.2, bump_d=0.05, bevel_r=0.02)
    else:
        m, nt, bsdf = mat_simple(name, (0.42, 0.38, 0.32), 0.85)
    return m


def mat_rock(name):
    maps = scan_maps('rock_face_03') or scan_maps('marble_cliff_03') or codex_maps('Dolomite')
    if maps:
        m, nt, bsdf, col = pbr(name, maps, 120.0, mode='BOX', tint=(1.45, 1.30, 1.10), metallic=0.0)
    else:
        m, nt, bsdf = mat_simple(name, (0.62, 0.58, 0.52), 0.9)
        col = bsdf.inputs['Base Color'].default_value[:3]
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(geo.outputs['Normal'], sep.inputs[0])
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 0.02; nz.inputs['Detail'].default_value = 8
    nt.links.new(geo.outputs['Position'], nz.inputs['Vector'])
    snowf = maprange(nt, math_n(nt, 'ADD', sep.outputs[2], math_n(nt, 'MULTIPLY', nz.outputs['Fac'], 0.5)), 0.62, 0.85, 0.0, 1.0)
    streak = nt.nodes.new('ShaderNodeTexNoise'); streak.inputs['Scale'].default_value = 1.0; streak.inputs['Detail'].default_value = 5
    nt.links.new(tex_vec(nt, 1.0, 'OBJECT', scale_xyz=(1 / 9.0, 1 / 9.0, 1 / 160.0)), streak.inputs['Vector'])
    col = mix_rgb(nt, maprange(nt, streak.outputs['Fac'], 0.3, 0.7, 0.0, 1.0), mix_rgb(nt, 1.0, col, (0.55, 0.52, 0.5), 'MULTIPLY'), col)
    nt.links.new(mix_rgb(nt, snowf, col, (0.92, 0.94, 0.98)), bsdf.inputs['Base Color'])
    out = [n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'][0]
    haze_shader(nt, bsdf, out, 800.0, 4000.0, 0.38)
    return m


def haze_shader(nt, bsdf, out, d0, d1, fmax):
    cam = nt.nodes.new('ShaderNodeCameraData')
    em = nt.nodes.new('ShaderNodeEmission'); em.inputs['Color'].default_value = (0.50, 0.66, 0.95, 1)
    em.inputs['Strength'].default_value = 1.0
    mix = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(maprange(nt, cam.outputs['View Distance'], d0, d1, 0.0, fmax), mix.inputs[0])
    nt.links.new(bsdf.outputs[0], mix.inputs[1]); nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs['Surface'])


def mat_foliage(name, dark, light, snow):
    m, nt, bsdf = mat_simple(name, dark, 0.8)
    out = [n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'][0]
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(geo.outputs['Normal'], sep.inputs[0])
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 1.5; nz.inputs['Detail'].default_value = 6
    nt.links.new(geo.outputs['Position'], nz.inputs['Vector'])
    col = mix_rgb(nt, nz.outputs['Fac'], dark, light)
    sf = maprange(nt, math_n(nt, 'ADD', sep.outputs[2], math_n(nt, 'MULTIPLY', nz.outputs['Fac'], 0.6)), 0.75, 0.95, 0.0, snow)
    nt.links.new(mix_rgb(nt, sf, col, (0.85, 0.88, 0.93)), bsdf.inputs['Base Color'])
    nt.links.new(bump(nt, nz.outputs['Fac'], 0.3), bsdf.inputs['Normal'])
    haze_shader(nt, bsdf, out, 120.0, 1200.0, 0.45)
    return m


ASSET_MATS = ('M_Copper', 'M_Glulam', 'M_Stone', 'M_Glass', 'M_GlassInterior', 'M_Steel', 'M_RedPaint', 'M_RubberMat',
              'M_Snow', 'M_Timber', 'M_SignMetal', 'M_EmissiveGreen')
SCENE_COLOURS = {   # scene-only (render) materials: colour, roughness, sheen
    'P_Pants': ((0.025, 0.025, 0.03), 0.8, 0.3), 'P_PantsLight': ((0.55, 0.52, 0.47), 0.8, 0.3),
    'P_Boot': ((0.05, 0.05, 0.05), 0.4, 0.0), 'P_Skin': ((0.55, 0.36, 0.27), 0.6, 0.0),
    'P_HelmetW': ((0.80, 0.80, 0.80), 0.3, 0.0), 'P_HelmetK': ((0.03, 0.03, 0.035), 0.3, 0.0),
    'P_Goggle': ((0.6, 0.25, 0.05), 0.1, 0.0), 'P_PackGrey': ((0.08, 0.08, 0.09), 0.7, 0.2),
    'P_PackTeal': ((0.04, 0.22, 0.24), 0.7, 0.2), 'P_Ski': ((0.06, 0.06, 0.07), 0.3, 0.0),
    'P_SkiW': ((0.75, 0.75, 0.78), 0.3, 0.0), 'P_SkiPurple': ((0.25, 0.12, 0.40), 0.3, 0.0),
    'J_Yellow': ((0.62, 0.36, 0.03), 0.75, 0.4), 'J_Purple': ((0.36, 0.28, 0.58), 0.75, 0.4),
    'J_Orange': ((0.70, 0.16, 0.03), 0.75, 0.4), 'J_Olive': ((0.10, 0.17, 0.07), 0.75, 0.4),
    'J_Blue': ((0.03, 0.14, 0.40), 0.75, 0.4), 'J_White': ((0.72, 0.70, 0.64), 0.75, 0.4),
    'J_Maroon': ((0.30, 0.03, 0.07), 0.75, 0.4), 'J_Red': ((0.55, 0.02, 0.02), 0.75, 0.4),
    'S_Dark': ((0.01, 0.01, 0.01), 0.9, 0.0), 'S_Cable': ((0.05, 0.05, 0.05), 0.5, 0.0),
    'S_Bark': ((0.08, 0.05, 0.03), 0.9, 0.0),
}


def build_material(name):
    if name == 'M_Copper':
        return mat_copper(name)
    if name == 'M_Glulam':
        return mat_wood(name, False)
    if name == 'M_Timber':
        return mat_wood(name, True)
    if name == 'M_Stone':
        return mat_stone(name)
    if name == 'M_Glass':
        return mat_glass(name)
    if name == 'M_GlassInterior':
        return mat_interior(name)
    if name == 'M_Steel':
        m, nt, bsdf = mat_simple(name, (0.80, 0.80, 0.82), 0.16, 1.0, bevel_r=0.006)
        setin(bsdf, 'Anisotropic', 0.6)
        tg = nt.nodes.new('ShaderNodeTangent'); tg.direction_type, tg.axis = 'RADIAL', 'Z'
        if 'Tangent' in bsdf.inputs:
            nt.links.new(tg.outputs['Tangent'], bsdf.inputs['Tangent'])
        return m
    if name == 'M_RedPaint':
        return mat_simple(name, (0.50, 0.012, 0.016), 0.28, 0.0, coat=0.8, bevel_r=0.01)[0]
    if name == 'M_RubberMat':
        return mat_rubber(name)
    if name == 'M_Snow':
        return mat_snow(name)
    if name == 'S_Corduroy':
        return mat_snow(name, corduroy=True)
    if name == 'M_SignMetal':
        return mat_simple(name, (0.30, 0.27, 0.23), 0.30, 1.0, bevel_r=0.008)[0]
    if name == 'M_EmissiveGreen':
        return mat_simple(name, (0.02, 0.2, 0.05), 0.3, 0.0, emission=(0.12, 1.0, 0.30), estr=9.0)[0]
    if name == 'S_Rock':
        return mat_rock(name)
    if name == 'S_Spruce':
        return mat_foliage(name, (0.010, 0.030, 0.016), (0.025, 0.055, 0.030), 0.55)
    if name == 'S_Larch':
        return mat_foliage(name, (0.42, 0.15, 0.02), (0.72, 0.36, 0.05), 0.15)
    c, r, sh = SCENE_COLOURS.get(name, ((0.5, 0.5, 0.5), 0.5, 0.0))
    return mat_simple(name, c, r, sheen=sh)[0]


def get_mat(name):
    return bpy.data.materials.get(name) or build_material(name)


# ==== station design (world coordinates around the hero camera) =====================================================
EDGE_CPS = [  # x, y, fascia-bottom z, rise of the roof behind the edge (m)
    (-16.0, 0.0, 9.2, 2.2), (-12.0, -1.0, 7.8, 3.0), (-7.0, -3.0, 6.8, 3.6), (-2.0, -6.0, 5.2, 4.6),
    (1.5, -10.0, 6.0, 4.0), (5.0, -15.0, 7.0, 3.0), (9.0, -17.5, 10.0, 2.0), (14.0, -19.0, 14.0, 1.4),
    (20.0, -19.6, 15.2, 1.0), (26.0, -19.8, 15.4, 0.8)]
D_BACK = Vector((0.42, 0.91, 0.0)).normalized()    # roof plan depth direction (constant, so the plan never folds)
ROOF_DEPTH, SEAM_SPACING, SEAM_HALF_W, SEAM_H = 26.0, 0.62, 0.03, 0.032
GLASS_V, INTERIOR_V, MULLION_STEP = 0.16, 0.50, 1.55


def catmull(P, t):
    n = len(P)
    i = min(int(t), n - 2)
    f = t - i
    p0, p1, p2, p3 = P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, n - 1)]
    return 0.5 * (2 * p1 + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (-p0 + 3 * p1 - 3 * p2 + p3) * f ** 3)


class Edge:
    def __init__(self, cps, n=4000):
        P = [np.array(c, float) for c in cps]
        ts = np.linspace(0, len(P) - 1, n)
        self.pts = np.array([catmull(P, t) for t in ts])
        d = np.hypot(np.diff(self.pts[:, 0]), np.diff(self.pts[:, 1]))
        self.s = np.concatenate([[0.0], np.cumsum(d)])
        self.S = float(self.s[-1])
        self.cpu = [float(self.s[int(round(k * (n - 1) / (len(P) - 1)))] / self.S) for k in range(len(P))]

    def at(self, u):
        s = min(max(u, 0.0), 1.0) * self.S
        return [float(np.interp(s, self.s, self.pts[:, c])) for c in range(4)]

    def u_of_x(self, x):
        return float(np.interp(x, self.pts[:, 0], self.s) / self.S)


EDGE = Edge(EDGE_CPS)


def depth_at(u):
    return ROOF_DEPTH * (0.35 + 0.65 * smooth(0.0, 0.16, u))


def rise(v):
    a = min(v / 0.55, 1.0)
    return 1 - (1 - a) ** 2.5 - 0.22 * smooth(0.62, 1.0, v)


def thick(v):
    return 0.40 + 0.85 * smooth(0.0, 0.22, v)


def plan_pt(u, v):
    e = EDGE.at(u)
    return Vector((e[0], e[1], 0.0)) + D_BACK * (v * depth_at(u))


def roof_pt(u, v, top=True):
    e = EDGE.at(u)
    p = plan_pt(u, v)
    p.z = e[2] + e[3] * rise(v) + (thick(v) if top else 0.0)
    return p


def roof_normal(u, v):
    h = 1e-3
    pu = roof_pt(min(u + h, 1), v) - roof_pt(max(u - h, 0), v)
    pv = roof_pt(u, min(v + h, 1)) - roof_pt(u, max(v - h, 0))
    return pu.cross(pv).normalized()


def build_roof(mb):
    nu, nv = max(60, int(EDGE.S / 0.34)), 34
    us = [i / nu for i in range(nu + 1)]
    vs = [(j / nv) ** 1.5 for j in range(nv + 1)]
    T = [[mb.v(roof_pt(u, v, True)) for v in vs] for u in us]
    B = [[mb.v(roof_pt(u, v, False)) for v in vs] for u in us]
    arc = [u * EDGE.S for u in us]
    dep = [[v * depth_at(u) for v in vs] for u in us]
    for i in range(nu):
        for j in range(nv):
            uv = [(arc[i], dep[i][j]), (arc[i + 1], dep[i + 1][j]), (arc[i + 1], dep[i + 1][j + 1]), (arc[i], dep[i][j + 1])]
            mb.face([T[i][j], T[i + 1][j], T[i + 1][j + 1], T[i][j + 1]], 'M_Copper', uv, True)
            mb.face([B[i][j + 1], B[i + 1][j + 1], B[i + 1][j], B[i][j]], 'M_Timber', [(d, a) for a, d in reversed(uv)], True)
        th0, th1 = thick(0), thick(1)
        mb.face([B[i][0], B[i + 1][0], T[i + 1][0], T[i][0]], 'M_Copper', [(arc[i], 0), (arc[i + 1], 0), (arc[i + 1], th0), (arc[i], th0)])
        mb.face([T[i][nv], T[i + 1][nv], B[i + 1][nv], B[i][nv]], 'M_Copper', [(arc[i], th1), (arc[i + 1], th1), (arc[i + 1], 0), (arc[i], 0)])
    for j in range(nv):
        mb.face([B[0][j + 1], B[0][j], T[0][j], T[0][j + 1]], 'M_Copper')
        mb.face([B[nu][j], B[nu][j + 1], T[nu][j + 1], T[nu][j]], 'M_Copper')


def build_roof_seams(mb):
    """Raised standing seams (triangular ridges) running front-to-back over the roof and down the fascia."""
    nvs = 26
    vs = [(j / nvs) ** 1.5 for j in range(nvs + 1)]
    du = SEAM_HALF_W / EDGE.S
    for k in range(1, int(EDGE.S / SEAM_SPACING)):
        u = k * SEAM_SPACING / EDGE.S
        rows = []
        for v in vs:
            rows.append((roof_pt(u - du, v), roof_pt(u, v) + roof_normal(u, v) * SEAM_H, roof_pt(u + du, v)))
        idx = [[mb.v(p) for p in row] for row in rows]
        for a, b in zip(idx[:-1], idx[1:]):
            mb.face([a[0], a[1], b[1], b[0]], 'M_Copper', None, True)
            mb.face([a[1], a[2], b[2], b[1]], 'M_Copper', None, True)


def bez(p0, p1, p2, t):
    return p0 * (1 - t) ** 2 + p1 * (2 * (1 - t) * t) + p2 * t * t


def glulam_tree(mb, u, v, h0, targets):
    base = plan_pt(u, v)
    trunk = [base + UP * z for z in np.linspace(0.0, h0 + 0.8, 5)]
    mb.sweep(trunk, [1.6] * 5, [1.1] * 5, 'M_Glulam', D_BACK)
    for ut in targets:
        p0 = base + UP * h0
        p2 = roof_pt(ut, v, False) + UP * 0.35
        p1 = Vector((p0.x, p0.y, p0.z + 0.72 * (p2.z - p0.z)))
        pts = [bez(p0, p1, p2, t) for t in np.linspace(0, 1, 22)]
        horiz = p2 - p0
        horiz.z = 0
        side = horiz.normalized().cross(UP)
        mb.sweep(pts, list(np.linspace(1.25, 0.70, 22)), list(np.linspace(1.0, 0.70, 22)), 'M_Glulam', side)


def stone_range():
    return EDGE.u_of_x(6.6), EDGE.u_of_x(15.5)


def build_columns(mb):
    c = EDGE.cpu
    us0, _ = stone_range()
    glulam_tree(mb, c[1] + 0.012, 0.11, 2.6, [c[0] + 0.012, c[2] - 0.01])
    glulam_tree(mb, c[3] - 0.005, 0.11, 2.8, [c[2] + 0.035, c[5] - 0.035])
    glulam_tree(mb, us0 - 0.012, 0.06, 2.8, [c[4] + 0.015, c[6] + 0.02])
    for ub in (0.14, 0.36, 0.58, 0.80, 0.95):
        glulam_tree(mb, ub, 0.80, 3.0, [ub - 0.06, min(ub + 0.06, 0.995)])


def wall_strip(mb, us, v, mat, z0=0.06, inset=0.05):
    base = [plan_pt(u, v) for u in us]
    tops = [roof_pt(u, v, False).z - inset for u in us]
    b = [mb.v((p.x, p.y, z0)) for p in base]
    t = [mb.v((p.x, p.y, z)) for p, z in zip(base, tops)]
    arc = [u * EDGE.S for u in us]
    for k in range(len(us) - 1):
        uv = [(arc[k], z0), (arc[k + 1], z0), (arc[k + 1], tops[k + 1]), (arc[k], tops[k])]
        mb.face([b[k], b[k + 1], t[k + 1], t[k]], mat, uv)
    return base, tops


def build_glass_wing(mb):
    c = EDGE.cpu
    u0, u1 = c[1] + 0.03, c[3] + 0.05
    n = max(2, int((u1 - u0) * EDGE.S / MULLION_STEP))
    us = list(np.linspace(u0, u1, n + 1))
    base, tops = wall_strip(mb, us, GLASS_V, 'M_Glass')
    wall_strip(mb, list(np.linspace(u0, u1, 3 * n + 1)), INTERIOR_V, 'M_GlassInterior', 0.0, 0.0)
    for k, p in enumerate(base):
        t = base[min(k + 1, n)] - base[max(k - 1, 0)]
        mb.obox((p.x, p.y, tops[k] / 2), t, (0.09, 0.18, tops[k]), 'M_SignMetal')
    for z in (0.12, 2.75, 5.5, 8.25):
        for k in range(n):
            if z < min(tops[k], tops[k + 1]) - 0.1:
                a, b = base[k], base[k + 1]
                mid = (a + b) / 2
                mb.obox((mid.x, mid.y, z), b - a, ((b - a).length, 0.14, 0.09), 'M_SignMetal')
    for u in (u0, u1):   # side glass and interior floor
        p0, p1 = plan_pt(u, GLASS_V), plan_pt(u, INTERIOR_V)
        z0 = min(roof_pt(u, GLASS_V, False).z, roof_pt(u, INTERIOR_V, False).z) - 0.05
        mb.poly([(p0.x, p0.y, 0.06), (p1.x, p1.y, 0.06), (p1.x, p1.y, z0), (p0.x, p0.y, z0)], 'M_Glass')
    fl = [(plan_pt(u, GLASS_V), plan_pt(u, INTERIOR_V)) for u in us]
    for (a0, b0), (a1, b1) in zip(fl[:-1], fl[1:]):
        mb.poly([(a0.x, a0.y, 0.1), (a1.x, a1.y, 0.1), (b1.x, b1.y, 0.1), (b0.x, b0.y, 0.1)], 'M_Timber')


def text_mesh(body, size, extrude):
    cu = bpy.data.curves.new('tmp_text', 'FONT')
    cu.body, cu.size, cu.extrude, cu.align_x, cu.resolution_u = body, size, extrude, 'CENTER', 3
    for f in (r'C:\Windows\Fonts\GOTHIC.TTF', r'C:\Windows\Fonts\georgia.ttf'):
        if Path(f).exists():
            cu.font = bpy.data.fonts.load(f, check_existing=True)
            break
    ob = bpy.data.objects.new('tmp_text', cu)
    bpy.context.scene.collection.objects.link(ob)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)
    return me


def build_stone_block(mb):
    u0, u1 = stone_range()
    v0, v1 = 0.04, 0.50
    cs = [plan_pt(u0, v0), plan_pt(u1, v0), plan_pt(u1, v1), plan_pt(u0, v1)]
    ztop = min(roof_pt(u, v, False).z for u in np.linspace(u0, u1, 9) for v in np.linspace(v0, v1, 9)) - 0.35
    mb.box8([(p.x, p.y, 0.0) for p in cs], [(p.x, p.y, ztop) for p in cs], 'M_Stone')
    mb.box8([(p.x, p.y, ztop) for p in cs], [(p.x, p.y, ztop + 0.25) for p in cs], 'M_SignMetal')   # metal coping
    f = (cs[1] - cs[0]).normalized()
    out = Vector((f.y, -f.x, 0.0))
    along, zl = 1.9, 3.9
    P = cs[0] + f * along + out * 0.03 + UP * zl
    M = Matrix(((f.x, 0, out.x, P.x), (f.y, 0, out.y, P.y), (0, 1, 0, P.z), (0, 0, 0, 1)))
    me = text_mesh('VENTO', 1.05, 0.045)
    mb.add_mesh(me, M, 'M_SignMetal')
    bpy.data.meshes.remove(me)
    bar = cs[0] + f * along + out * 0.05 + UP * (zl - 0.35)
    mb.obox(bar, f, (3.9, 0.08, 0.07), 'M_SignMetal')
    for a in (along - 2.6, along + 2.6, along + 7.5):
        lamp = cs[0] + f * a + out * 0.12 + UP * 2.9
        mb.obox(lamp, f, (0.30, 0.22, 0.20), 'M_SignMetal')
        mb.obox(lamp - UP * 0.11, f, (0.22, 0.14, 0.02), 'M_GlassInterior')
    return ztop


def build_soffit_lights(mb):
    c = EDGE.cpu
    dw = 0.06 / EDGE.S
    for u in np.arange(c[2] + 0.01, c[6], 0.024):
        vs = list(np.linspace(0.03, 0.62, 12))
        a = [roof_pt(u - dw, v, False) - UP * 0.04 for v in vs]
        b = [roof_pt(u + dw, v, False) - UP * 0.04 for v in vs]
        for k in range(len(vs) - 1):
            mb.poly([a[k + 1], b[k + 1], b[k], a[k]], 'M_GlassInterior')


def build_floor(mb):
    nu, nv = 40, 8
    grid = [[plan_pt(i / nu, 0.92 * j / nv) for j in range(nv + 1)] for i in range(nu + 1)]
    for i in range(nu):
        for j in range(nv):
            q = [grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]]
            mb.poly([(p.x, p.y, 0.06) for p in q], 'M_Stone')
        a, b = grid[i][0], grid[i + 1][0]
        mb.poly([(a.x, a.y, 0.0), (b.x, b.y, 0.0), (b.x, b.y, 0.06), (a.x, a.y, 0.06)], 'M_Stone')


def build_station():
    mb = MB()
    build_roof(mb)
    n_roof = mb.tris()
    build_roof_seams(mb)
    n_seam = mb.tris() - n_roof
    build_columns(mb)
    build_glass_wing(mb)
    build_stone_block(mb)
    build_soffit_lights(mb)
    build_floor(mb)
    log('station tris: roof %d seams %d total %d, edge length %.1f m' % (n_roof, n_seam, mb.tris(), EDGE.S))
    return mb.build('SM_VentoStation')


# ==== props =========================================================================================================
def rounded_rect(w, d, r, z, seg=4):
    pts = []
    for cx, cy, a0 in ((w / 2 - r, -(d / 2 - r), -90), (w / 2 - r, d / 2 - r, 0), (-(w / 2 - r), d / 2 - r, 90), (-(w / 2 - r), -(d / 2 - r), 180)):
        for s in range(seg + 1):
            a = math.radians(a0 + 90 * s / seg)
            pts.append(Vector((cx + r * math.cos(a), cy + r * math.sin(a), z)))
    return pts


CAB_W, CAB_D, CAB_R = 3.0, 2.25, 0.55


def build_cabin():
    mb = MB()
    zs = [0.0, 0.13, 1.03, 2.18, 2.32, 2.5, 2.68, 2.8]
    sc = [0.86, 0.97, 1.0, 1.0, 0.99, 0.96, 0.78, 0.42]
    mats = ['M_RedPaint', 'M_RedPaint', 'M_Glass', 'M_RedPaint', 'M_RedPaint', 'M_Steel', 'M_Steel']
    rings = [rounded_rect(CAB_W * s, CAB_D * s, CAB_R * s, z) for z, s in zip(zs, sc)]
    mb.loft(rings, mats, 'M_RedPaint', 'M_Steel')
    ring = rounded_rect(CAB_W + 0.03, CAB_D + 0.03, CAB_R + 0.015, 1.605)
    n = len(ring)
    for i in (2, 7, 12, 17, 0, 4, 10, 14):   # corner middles and posts on the long sides
        p = ring[i]
        t = ring[(i + 1) % n] - ring[i - 1]
        mb.obox(p, t, (0.075, 0.045, 1.15), 'M_RedPaint')
    mb.obox((0, 0, 0.9), (1, 0, 0), (CAB_W * 0.92, 0.06, 0.06), 'M_RedPaint')
    for s in (-1, 1):   # benches seen through the windows
        mb.obox((0, s * 0.62, 0.45), (1, 0, 0), (1.9, 0.42, 0.10), 'M_RubberMat')
        mb.obox((0, s * 0.85, 0.75), (1, 0, 0), (1.9, 0.08, 0.55), 'M_RubberMat')
    mb.obox((0, 0, 2.84), (1, 0, 0), (0.9, 0.16, 0.1), 'M_Steel')
    hanger = [Vector(p) for p in ((0, 0, 2.8), (0, 0, 3.0), (0, 0.12, 3.35), (0, 0.32, 3.62), (0, 0.32, 3.95))]
    mb.sweep(hanger, [0.13] * 5, [0.13] * 5, 'M_Steel', Vector((1, 0, 0)), round_n=8)
    mb.obox((0, 0.32, 4.08), (1, 0, 0), (0.6, 0.3, 0.3), 'M_Steel')
    y = -CAB_D / 2 - 0.08    # external ski rack on the -Y side
    mb.obox((0.35, y, 0.80), (1, 0, 0), (1.6, 0.16, 0.10), 'M_Steel')
    mb.obox((0.35, y - 0.02, 1.62), (1, 0, 0), (1.6, 0.06, 0.06), 'M_Steel')
    for x in (-0.42, 1.12):
        mb.obox((x, y + 0.02, 1.2), (1, 0, 0), (0.05, 0.05, 0.85), 'M_Steel')
    ski_mats = ['M_Timber', 'M_SignMetal', 'M_Steel', 'M_RedPaint', 'M_Timber', 'M_EmissiveGreen', 'M_SignMetal']
    for k, m in enumerate(ski_mats):
        mb.obox((-0.25 + k * 0.2, y - 0.07, 1.52), (1, 0, 0), (0.085, 0.022, 1.65), m if m != 'M_EmissiveGreen' else 'M_Steel')
    return mb.build('SM_GondolaCabin_Red')


def build_stanchion():
    mb = MB()
    n = 20
    mb.cyl((0, 0, 0), (0, 0, 0.022), 0.165, 0.165, 'M_Steel', n)
    mb.cyl((0, 0, 0.022), (0, 0, 0.055), 0.163, 0.045, 'M_Steel', n)
    mb.cyl((0, 0, 0.055), (0, 0, 0.92), 0.030, 0.030, 'M_Steel', n)
    mb.cyl((0, 0, 0.92), (0, 0, 1.0), 0.040, 0.040, 'M_Steel', n)
    mb.cyl((0, 0, 1.0), (0, 0, 1.015), 0.040, 0.022, 'M_Steel', n)
    return mb.build('SM_QueueStanchion')


def build_belt():
    mb = MB()
    mb.obox((0, 0, 0.025), (1, 0, 0), (2.5, 0.004, 0.05), 'M_RedPaint')
    return mb.build('SM_QueueBelt')


def build_turnstile():
    mb = MB()
    hx, hy = 0.13, 0.48
    base = [(-hx, -hy), (hx, -hy), (hx, hy), (-hx, hy)]
    zt = {-hy: 0.98, hy: 1.06}
    mb.box8([(x, y, 0.0) for x, y in base], [(x, y, zt[y]) for x, y in base], 'M_Steel')
    mb.obox((0, -0.487, 0.80), (1, 0, 0), (0.20, 0.014, 0.30), 'M_SignMetal')
    arrow = [(-0.025, 0.75), (0.025, 0.75), (0.025, 0.84), (0.062, 0.84), (0.0, 0.92), (-0.062, 0.84), (-0.025, 0.84)]
    mb.poly([(x, -0.4955, z) for x, z in arrow], 'M_EmissiveGreen')
    mb.obox((0, -0.49, 0.60), (1, 0, 0), (0.13, 0.02, 0.09), 'M_SignMetal')
    mb.obox((hx + 0.24, 0.05, 0.80), (1, 0, 0), (0.46, 0.012, 0.50), 'M_Glass')
    mb.obox((0, 0, 1.02), (1, 0, 0), (0.18, 0.7, 0.02), 'M_SignMetal')
    return mb.build('SM_Turnstile')


def build_rubber_mat():
    mb = MB()
    cells, size, z = 10, 2.0, 0.015
    step = size / cells
    xs = sorted({round(c * step + o, 4) for c in range(cells) for o in (0.0, 0.04, 0.16)} | {size})
    hole = lambda a, b: abs((b - a) - 0.12) < 1e-6
    for i in range(len(xs) - 1):
        for j in range(len(xs) - 1):
            if hole(xs[i], xs[i + 1]) and hole(xs[j], xs[j + 1]):
                continue
            x0, x1, y0, y1 = xs[i] - 1, xs[i + 1] - 1, xs[j] - 1, xs[j + 1] - 1
            mb.poly([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], 'M_RubberMat')
    c = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    for k in range(4):
        a, b = c[k], c[(k + 1) % 4]
        mb.poly([(a[0], a[1], 0), (b[0], b[1], 0), (b[0], b[1], z), (a[0], a[1], z)], 'M_RubberMat')
    mb.poly([(x, y, 0.0) for x, y in reversed(c)], 'M_RubberMat')
    return mb.build('SM_RubberMat')


def build_fence():
    mb = MB()
    rnd = random.Random(11)
    for x in (-2.0, 2.0):
        mb.cyl((x, 0, 0), (x, 0, 1.2), 0.09, 0.08, 'M_Timber', 8)
        mb.cyl((x, 0, 1.2), (x, 0, 1.28), 0.08, 0.02, 'M_Timber', 8)
    for z in (0.58, 1.0):
        pts = [Vector((x, 0.11 + rnd.uniform(-0.015, 0.015), z + rnd.uniform(-0.02, 0.02) - 0.03 * math.sin(math.pi * (x + 2.15) / 4.3)))
               for x in np.linspace(-2.15, 2.15, 7)]
        mb.sweep(pts, [0.14] * 7, [0.11] * 7, 'M_Timber', UP, round_n=7)
    return mb.build('SM_FenceRail')


BW_C = Vector((4.6, -9.0, 0.0))
BW_STRAIGHT, BW_R, BW_RAIL_Z = 2.0, 2.2, 4.38


def build_bullwheel():
    """Grey steel return rail (stadium loop), bullwheel, drive housing and supports, built in world coordinates."""
    mb = MB()
    pts = []
    for cx, a0 in ((BW_STRAIGHT, -90), (-BW_STRAIGHT, 90)):
        for s in range(13):
            a = math.radians(a0 + 180 * s / 12)
            pts.append(BW_C + Vector((cx + BW_R * math.cos(a), BW_R * math.sin(a), BW_RAIL_Z)))
    mb.sweep(pts, [0.22] * len(pts), [0.34] * len(pts), 'M_Steel', UP, closed=True)
    wc = BW_C + Vector((-BW_STRAIGHT, 0, BW_RAIL_Z + 0.55))
    ring = [wc + Vector((BW_R * 0.95 * math.cos(2 * math.pi * i / 24), BW_R * 0.95 * math.sin(2 * math.pi * i / 24), 0)) for i in range(24)]
    mb.sweep(ring, [0.18] * 24, [0.42] * 24, 'M_Steel', UP, closed=True)
    for i in range(6):
        a = math.pi * i / 3
        d = Vector((math.cos(a), math.sin(a), 0))
        mb.obox(wc + d * BW_R * 0.47, d, (BW_R * 0.9, 0.12, 0.12), 'M_Steel')
    mb.cyl(wc - UP * 0.3, wc + UP * 0.9, 0.35, 0.35, 'M_Steel', 16)
    mb.obox(BW_C + Vector((0.6, 0, BW_RAIL_Z + 1.25)), (1, 0, 0), (7.2, 1.5, 0.9), 'M_Steel')
    for x in (-3.0, 0.0, 3.0):
        for s in (-1, 1):
            mb.obox(BW_C + Vector((x, s * BW_R, BW_RAIL_Z + 0.55)), (1, 0, 0), (0.12, 0.12, 0.8), 'M_Steel')
    for x in (-BW_STRAIGHT - 1.2, BW_STRAIGHT + 1.2):
        top = BW_RAIL_Z + 1.25
        mb.obox(BW_C + Vector((x, BW_R + 0.9, top / 2)), (1, 0, 0), (0.45, 0.45, top), 'M_Steel')
        mb.obox(BW_C + Vector((x, BW_R * 0.45 + 0.45, top)), (1, 0, 0), (0.3, BW_R * 0.9 + 0.9, 0.3), 'M_Steel')
    return mb.build('SM_StationBullwheel')


# ==== export / verify ===============================================================================================
def tri_count(ob):
    ob.data.calc_loop_triangles()
    return len(ob.data.loop_triangles)


def normalise(ob, rot=0.0):
    """Rotate (about Z) and move the mesh so its bbox is XY-centred with min Z = 0; returns the frame matrix."""
    R = Matrix.Rotation(rot, 4, 'Z')
    ob.data.transform(R)
    co = np.array([v.co[:] for v in ob.data.vertices])
    lo, hi = co.min(axis=0), co.max(axis=0)
    T = Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]))
    ob.data.transform(T)
    ob.data.update()
    ob.matrix_world = Matrix.Identity(4)
    return T @ R


def base_name(n):
    return n.split('.')[0]


def export_check(ob, name, lod=False):
    fbx = str(OUT / (name + '.fbx'))
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.export_scene.fbx(filepath=fbx, **FBX_KW)
    tris, dims = tri_count(ob), tuple(ob.dimensions)
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=fbx)
    back = [o for o in bpy.data.objects if o not in before]
    assert len(back) == 1, '%s: expected one object in the FBX, got %d' % (name, len(back))
    bpy.context.view_layer.update()
    corners = np.array([back[0].matrix_world @ Vector(c) for c in back[0].bound_box])
    bdims = corners.max(axis=0) - corners.min(axis=0)
    btris = tri_count(back[0])
    bslots = [base_name(s.material.name) for s in back[0].material_slots if s.material]
    assert max(abs(a - b) for a, b in zip(bdims, dims)) < 0.01, '%s: re-imported dims differ %s vs %s' % (name, bdims, dims)
    assert abs(corners.min(axis=0)[2]) < 0.01, '%s: min Z is not 0' % name
    tol = max(1, tris // 100) if lod else 0   # decimation can leave a few degenerate tris that FBX drops
    assert abs(btris - tris) <= tol, '%s: re-imported tris %d vs %d' % (name, btris, tris)
    tris = btris
    assert bslots == [base_name(s.material.name) for s in ob.material_slots], '%s: slots differ' % name
    assert all(s in ASSET_MATS for s in bslots), '%s: unexpected material slot %s' % (name, bslots)
    me = back[0].data
    bpy.data.objects.remove(back[0])
    bpy.data.meshes.remove(me)
    return tris, dims, bslots


def make_lod1(ob, ratio=0.5):
    lod = ob.copy()
    lod.data = ob.data.copy()
    bpy.context.scene.collection.objects.link(lod)
    mod = lod.modifiers.new('lod', 'DECIMATE')
    mod.ratio = ratio
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(lod.evaluated_get(dg))
    lod.modifiers.clear()
    old = lod.data
    lod.data = me
    bpy.data.meshes.remove(old)
    return lod


TRI_BUDGET = {'SM_VentoStation': 60000, 'SM_GondolaCabin_Red': 5000}


def export_all(assets):
    OUT.mkdir(parents=True, exist_ok=True)
    for name, ob in assets.items():
        tris, dims, slots = export_check(ob, name)
        lod = make_lod1(ob)
        ltris, _, _ = export_check(lod, name + '_LOD1', lod=True)
        bpy.data.objects.remove(lod)
        budget = TRI_BUDGET.get(name)
        flag = '' if budget is None or tris <= budget else ' OVER_BUDGET(%d)' % budget
        print('VENTO_STATION_ASSET %s tris=%d lod1_tris=%d dims_m=(%.2f, %.2f, %.2f) slots=%s%s' % (
            name, tris, ltris, dims[0], dims[1], dims[2], slots, flag), flush=True)
    for m in list(bpy.data.materials):
        if m.users == 0:
            bpy.data.materials.remove(m)


# ==== hero scene ====================================================================================================
def ground_h(x, y):
    left = 0.55 * max(0.0, -x - 15.0) * smooth(-45.0, -15.0, y)
    back = 0.10 * max(0.0, y - 80.0)
    right = 0.30 * max(0.0, x - 40.0) * smooth(-20.0, 20.0, y)
    n = noise.noise(Vector((x / 70.0, y / 70.0, 0.3))) * 3.0
    w = smooth(0.0, 15.0, left + back + right)
    return left + back + right + n * w


def build_ground():
    mb = MB()
    xs, ys = np.linspace(-360, 360, 181), np.linspace(-140, 560, 176)
    idx = [[mb.v((x, y, ground_h(x, y))) for y in ys] for x in xs]
    for i in range(len(xs) - 1):
        for j in range(len(ys) - 1):
            mb.face([idx[i][j], idx[i + 1][j], idx[i + 1][j + 1], idx[i][j + 1]], 'M_Snow', None, True)
    g = mb.build('Ground')
    for name, x0, x1, y0, y1, mat, z in (('Corduroy', -16.0, -1.5, -40.0, -11.0, 'S_Corduroy', 0.012),
                                         ('Plaza', 1.3, 12.0, -36.0, -9.0, 'M_Stone', 0.02),
                                         ('UnderMat', -3.2, 3.2, -33.0, -20.5, 'S_Dark', 0.004)):
        m2 = MB()
        m2.poly([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], mat)
        m2.build(name)
    return g


def tower_h(x, y):
    """Dolomite massif: a snowy apron carrying clusters of sharp ridged spires (ridged noise, narrow in X)."""
    band = smooth(1500.0, 1700.0, y) * smooth(2800.0, 2200.0, y)
    env = 700 * math.exp(-((x + 230) / 600) ** 2) + 430 * math.exp(-((x + 1400) / 450) ** 2) + 360 * math.exp(-((x - 1000) / 550) ** 2) + 80
    apron = 0.36 * env * band
    r = noise.fractal(Vector((x / 200.0, y / 200.0, 1.7)), 0.8, 2.0, 4) * 0.5 + 0.5
    mass = min(max(r * 1.8 - 0.35, 0.0), 1.0)
    sp1 = (1.0 - abs(noise.noise(Vector((x / 48.0, y / 260.0, 3.0))))) ** 4
    sp2 = (1.0 - abs(noise.noise(Vector((x / 21.0, y / 140.0, 5.0))))) ** 3
    h = apron + band * env * 0.64 * mass * (0.30 + 0.45 * sp1 + 0.25 * sp2)
    step = 30.0
    f = h / step - math.floor(h / step)
    h = (math.floor(h / step) + 0.3 * f + 0.7 * smooth(0.6, 1.0, f)) * step
    return h + noise.noise(Vector((x / 10.0, y / 10.0, 9.0))) * 3.0 * band


def build_mountains():
    mb = MB()
    xs, ys = np.linspace(-2600, 2600, 801), np.linspace(1450, 2800, 121)
    idx = [[mb.v((x, y, tower_h(x, y))) for y in ys] for x in xs]
    for i in range(len(xs) - 1):
        for j in range(len(ys) - 1):
            mb.face([idx[i][j], idx[i + 1][j], idx[i + 1][j + 1], idx[i][j + 1]], 'S_Rock')
    return mb.build('Dolomites')


def build_tree_meshes():
    trees = {}
    for name, mat, tiers, rr in (('Spruce', 'S_Spruce', 7, 0.36), ('Larch', 'S_Larch', 6, 0.30)):
        mb = MB()
        mb.cyl((0, 0, 0), (0, 0, 1.0), 0.03, 0.02, 'S_Bark', 6)
        for k in range(tiers):
            z0 = 0.10 + k * 0.85 / tiers
            r = rr * (1 - k / (tiers + 0.6))
            mb.cyl((0, 0, z0), (0, 0, z0 + 0.30), r, 0.012, mat, 9, caps=True, smooth_=False)
        trees[name] = mb.build('Src_' + name).data
    return trees


def larch_variant(mat):
    """Copy of a fir twig material with the needles shifted to autumn larch gold."""
    m = mat.copy()
    m.name = mat.name + '_larch'
    nt = m.node_tree
    for bsdf in [n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED']:
        sock = bsdf.inputs['Base Color']
        if not sock.links:
            continue
        src = sock.links[0].from_socket
        hs = nt.nodes.new('ShaderNodeHueSaturation')
        hs.inputs['Hue'].default_value, hs.inputs['Saturation'].default_value, hs.inputs['Value'].default_value = 0.30, 1.5, 2.2
        nt.links.new(src, hs.inputs['Color'])
        nt.links.new(hs.outputs['Color'], sock)
    return m


def load_fir():
    """Imports the scanned fir_tree_01 glTF once; returns {'Spruce': (collection, height), 'Larch': (...)} or None."""
    path = SCAN / 'Models' / 'fir_tree_01' / 'fir_tree_01_2k.gltf'
    if not (SCAN_READY and path.exists()):
        return None
    before = set(bpy.data.objects)
    try:
        bpy.ops.import_scene.gltf(filepath=str(path))
    except Exception as e:
        log('fir import failed: %s' % e)
        return None
    new = [o for o in bpy.data.objects if o not in before]
    out = {'Spruce': [], 'Larch': []}
    for o in new:
        for c in list(o.users_collection):
            c.objects.unlink(o)
        if o.type != 'MESH':
            continue
        o.parent = None
        o.location.x = o.location.y = 0.0
        zs = [(o.matrix_world @ Vector(c)).z for c in o.bound_box]
        h = max(zs) - min(zs)
        fir = bpy.data.collections.new('FirSrc_' + o.name)
        fir.objects.link(o)
        lo = o.copy()
        larch = bpy.data.collections.new('LarchSrc_' + o.name)
        larch.objects.link(lo)
        for slot in lo.material_slots:
            src = slot.material
            if src and 'twig' in src.name.lower():
                slot.link = 'OBJECT'
                slot.material = larch_variant(src)
        out['Spruce'].append((fir, h))
        out['Larch'].append((larch, h))
        log('fir variant %s height %.1f m, %d polys' % (o.name, h, len(o.data.polygons)))
    return out if out['Spruce'] else None


def tree_instance(trees, kind, loc, h, rot, sx=1.0):
    if isinstance(trees[kind], list):
        coll, h0 = trees[kind][int(abs(rot) * 1000) % len(trees[kind])]
        ob = bpy.data.objects.new('Tree', None)
        ob.instance_type, ob.instance_collection = 'COLLECTION', coll
        s = h / h0
        ob.scale = (s * sx, s * sx, s)
    else:
        ob = bpy.data.objects.new('Tree', trees[kind])
        ob.scale = (h * sx, h * sx, h)
    ob.location, ob.rotation_euler.z = loc, rot
    bpy.context.scene.collection.objects.link(ob)
    return ob


def in_clear_zone(x, y):
    if -18 < x < 34 and -45 < y < 18:
        return True
    return -14 < x < 40 and -10 < y < 35   # under/behind the station


def scatter_trees(trees):
    rnd = random.Random(7)
    count = 0
    for _ in range(4000):
        x, y = rnd.uniform(-160, 130), rnd.uniform(-50, 260)
        if in_clear_zone(x, y):
            continue
        dense = (x < -16) or (y > 40)
        if not dense and rnd.random() < 0.7:
            continue
        kind = 'Larch' if rnd.random() < (0.45 if x < 0 else 0.3) else 'Spruce'
        h = rnd.uniform(9, 19) * (0.85 if kind == 'Larch' else 1.0)
        tree_instance(trees, kind, (x, y, ground_h(x, y) - 0.3), h, rnd.uniform(0, 6.28), rnd.uniform(0.85, 1.1))
        count += 1
        if count >= 900:
            break
    for _ in range(2500):
        x, y = rnd.uniform(-90, 70), rnd.uniform(-30, 140)
        if in_clear_zone(x, y) or rnd.random() < 0.35:
            continue
        kind = 'Larch' if rnd.random() < 0.5 else 'Spruce'
        tree_instance(trees, kind, (x, y, ground_h(x, y) - 0.3), rnd.uniform(10, 20), rnd.uniform(0, 6.28), rnd.uniform(0.85, 1.1))
        count += 1
    for x, y, h, kind in ((-20.0, -16.0, 15, 'Larch'), (-24.0, -6.0, 17, 'Larch'), (-17.0, -22.0, 11, 'Spruce'),
                          (-30.0, 2.0, 18, 'Spruce'), (22.0, 6.0, 15, 'Larch')):
        tree_instance(trees, kind, (x, y, ground_h(x, y)), h, x)
    return count


def gondola_line(cabin_ob, cabin_frame):
    S0, S1 = Vector((-13.0, 21.0, 9.0)), Vector((-190.0, 160.0, 0.0))
    S1.z = ground_h(S1.x, S1.y) + 12.0
    fr = (0.16, 0.38, 0.62, 0.84)
    pts = [S0]
    mb = MB()
    for f in fr:
        p = S0.lerp(S1, f)
        g = ground_h(p.x, p.y)
        top = max(p.z, g + 11.0)
        p.z = top
        pts.append(p)
        mb.obox((p.x, p.y, (g + top) / 2 - 0.5), (S1 - S0), (0.9, 0.9, top - g + 1), 'M_Steel')
        mb.obox((p.x, p.y, top), (S1 - S0).cross(UP), (7.0, 0.5, 0.5), 'M_Steel')
    pts.append(S1)
    side = (S1 - S0).cross(UP).normalized()
    for s in (-1, 1):
        for a, b in zip(pts[:-1], pts[1:]):
            mb.cyl(a + side * 3.2 * s, b + side * 3.2 * s, 0.06, 0.06, 'S_Cable', 5, caps=False)
    mb.build('LineTowers')
    yaw = math.atan2((S1 - S0).y, (S1 - S0).x)
    for s, fs in ((-1, (0.05, 0.11, 0.24, 0.31, 0.47, 0.70)), (1, (0.08, 0.19, 0.36, 0.55, 0.78))):
        for f in fs:
            seg = min(int(f * (len(pts) - 1)), len(pts) - 2)
            t = f * (len(pts) - 1) - seg
            p = pts[seg].lerp(pts[seg + 1], t) + side * 3.2 * s - UP * 4.1
            ob = bpy.data.objects.new('LineCabin', cabin_ob.data)
            ob.matrix_world = Matrix.Translation(p) @ Matrix.Rotation(yaw, 4, 'Z') @ cabin_frame.inverted()
            bpy.context.scene.collection.objects.link(ob)


def mannequin(mb, x, y, jacket, pants, helmet, pack, ski, rot=0.0, s=1.0, skis=True):
    M = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(rot, 4, 'Z') @ Matrix.Scale(s, 4)
    P = lambda *c: M @ Vector(c)
    for sx in (-0.1, 0.1):
        mb.cyl(P(sx, 0, 0.1), P(sx * 1.05, 0, 0.88), 0.085, 0.095, pants, 10)
        mb.obox(P(sx, -0.03, 0.08), M.to_3x3() @ Vector((1, 0, 0)), (0.14 * s, 0.32 * s, 0.16 * s), 'P_Boot')
    rings = []
    for z, rx, ry in ((0.84, 0.17, 0.13), (1.0, 0.205, 0.15), (1.25, 0.215, 0.15), (1.42, 0.19, 0.13), (1.48, 0.09, 0.08)):
        rings.append([P(rx * math.cos(2 * math.pi * i / 14), ry * math.sin(2 * math.pi * i / 14), z) for i in range(14)])
    mb.loft(rings, jacket, jacket, jacket)
    for sx in (-1, 1):
        mb.cyl(P(sx * 0.22, 0, 1.40), P(sx * 0.27, 0.04, 1.08), 0.065, 0.058, jacket, 10)
        mb.cyl(P(sx * 0.27, 0.04, 1.08), P(sx * 0.26, 0.10, 0.88), 0.058, 0.05, jacket, 10)
        mb.ellipsoid(P(sx * 0.26, 0.11, 0.84), 0.05 * s, 0.05 * s, 0.06 * s, 'P_Boot', 8, 6)
    mb.ellipsoid(P(0, 0.03, 1.59), 0.095 * s, 0.10 * s, 0.11 * s, 'P_Skin', 12, 8)
    mb.cyl(P(0, 0, 1.44), P(0, 0.01, 1.56), 0.09, 0.075, jacket, 12)
    mb.ellipsoid(P(0, -0.005, 1.63), 0.13 * s, 0.145 * s, 0.13 * s, helmet, 16, 10, zmin=-0.55)
    mb.cyl(P(0, 0.02, 1.62), P(0, 0.02, 1.66), 0.133 * s, 0.133 * s, 'P_Goggle', 16, caps=False)
    if pack:
        mb.ellipsoid(P(0, -0.21, 1.14), 0.17 * s, 0.10 * s, 0.24 * s, pack, 14, 9)
        mb.ellipsoid(P(0, -0.27, 1.04), 0.12 * s, 0.05 * s, 0.10 * s, pack, 10, 6)
    if skis:
        for dx in (0.0, 0.05):
            mb.obox(P(0.34 + dx, -0.02, 0.98), M.to_3x3() @ Vector((1, 0, 0)), (0.068 * s, 0.025 * s, 1.72 * s), ski)


PEOPLE = [  # x, y, jacket, pants, helmet, pack, ski, rot
    (-1.25, -27.2, 'J_Yellow', 'P_Pants', 'P_HelmetK', 'P_PackGrey', 'P_Ski', 0.05),
    (-0.55, -24.0, 'J_Purple', 'P_PantsLight', 'P_HelmetW', None, 'P_SkiPurple', 0.0),
    (-0.15, -22.4, 'J_Orange', 'P_Pants', 'P_HelmetK', 'P_PackGrey', 'P_SkiPurple', 0.1),
    (0.15, -19.8, 'J_Olive', 'P_Pants', 'P_HelmetK', 'P_PackGrey', 'P_Ski', 0.0),
    (1.45, -20.2, 'J_White', 'P_Pants', 'P_HelmetW', None, 'P_Ski', -0.1),
    (1.75, -22.6, 'J_Blue', 'P_Pants', 'P_HelmetK', 'P_PackGrey', 'P_Ski', -0.05),
    (2.55, -27.0, 'J_Maroon', 'P_PantsLight', 'P_HelmetW', 'P_PackTeal', 'P_SkiW', -0.1),
    (1.6, -16.4, 'J_Red', 'P_Pants', 'P_HelmetK', None, 'P_Ski', 2.6),
]


def place(ob_src, frame, M, name):
    ob = bpy.data.objects.new(name, ob_src.data)
    ob.matrix_world = M @ frame.inverted()
    bpy.context.scene.collection.objects.link(ob)
    return ob


def build_queue(assets, frames):
    rows = (((-2.45, -31.8), (-1.15, -21.9), 7), ((2.45, -31.8), (1.15, -21.9), 7), ((3.4, -29.0), (4.2, -18.0), 5))
    belt_len = 2.5
    for a, b, n in rows:
        a, b = Vector((*a, 0)), Vector((*b, 0))
        posts = [a.lerp(b, k / (n - 1)) for k in range(n)]
        for p in posts:
            place(assets['SM_QueueStanchion'], frames['SM_QueueStanchion'], Matrix.Translation(p), 'Stanchion')
        for p, q in zip(posts[:-1], posts[1:]):
            d = q - p
            M = Matrix.Translation((p + q) / 2 + UP * 0.885) @ Matrix.Rotation(math.atan2(d.y, d.x), 4, 'Z') @ Matrix.Diagonal((d.length / belt_len, 1, 1, 1))
            place(assets['SM_QueueBelt'], frames['SM_QueueBelt'], M, 'Belt')
    for x, sx in ((-0.95, 1), (0.95, -1)):
        place(assets['SM_Turnstile'], frames['SM_Turnstile'], Matrix.Translation((x, -21.2, 0.03)) @ Matrix.Diagonal((sx, 1, 1, 1)), 'Turnstile')
    for y in range(5):
        for x in ((-2.0, 0.0, 2.0) if y < 3 else (0.0,)):
            place(assets['SM_RubberMat'], frames['SM_RubberMat'], Matrix.Translation((x, -31.0 + 2.0 * y, 0.005)), 'Mat')
    a, b = Vector((-10.0, -26.0, 0)), Vector((-3.6, -19.2, 0))
    d = (b - a).normalized()
    for k in range(3):
        c = a + d * (2.0 + 4.0 * k)
        place(assets['SM_FenceRail'], frames['SM_FenceRail'], Matrix.Translation(c) @ Matrix.Rotation(math.atan2(d.y, d.x), 4, 'Z'), 'Fence')
    mb = MB()
    for p in PEOPLE:
        mannequin(mb, p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7])
    mb.build('Skiers')


def setup_world():
    w = bpy.data.worlds.new('VentoWorld')
    bpy.context.scene.world = w
    try:
        w.use_nodes = True
    except Exception:
        pass
    nt = w.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld')
    sky = nt.nodes.new('ShaderNodeTexSky')
    for t in ('MULTIPLE_SCATTERING', 'NISHITA', 'SINGLE_SCATTERING', 'HOSEK_WILKIE', 'PREETHAM'):
        try:
            sky.sky_type = t
            break
        except TypeError:
            continue
    el = math.asin(-SUN_DIR.z)
    for k, v in (('sun_disc', False), ('sun_elevation', el), ('sun_rotation', math.atan2(-SUN_DIR.x, -SUN_DIR.y)),
                 ('altitude', 2000.0), ('air_density', 0.8), ('dust_density', 0.3), ('aerosol_density', 0.3), ('ozone_density', 2.0)):
        if hasattr(sky, k):
            try:
                setattr(sky, k, v)
            except Exception:
                pass
    bg_sky = nt.nodes.new('ShaderNodeBackground'); bg_sky.inputs['Strength'].default_value = 0.20
    nt.links.new(mix_rgb(nt, 1.0, sky.outputs['Color'], (0.45, 0.70, 1.15), 'MULTIPLY'), bg_sky.inputs['Color'])
    hdri = None
    if SCAN_READY:
        for n in HDRI_NAMES:
            p = SCAN / 'HDRI' / f'{n}_4k.hdr'
            if p.exists() and p.stat().st_size > 100000:
                hdri = p
                break
    if hdri is None:
        nt.links.new(bg_sky.outputs[0], out.inputs['Surface'])
        log('world: sky texture %s only' % sky.sky_type)
        return
    env = nt.nodes.new('ShaderNodeTexEnvironment'); env.image = bpy.data.images.load(str(hdri))
    bg_env = nt.nodes.new('ShaderNodeBackground'); bg_env.inputs['Strength'].default_value = 0.75
    nt.links.new(env.outputs['Color'], bg_env.inputs['Color'])
    lp = nt.nodes.new('ShaderNodeLightPath')
    mix = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(lp.outputs['Is Camera Ray'], mix.inputs[0])
    nt.links.new(bg_env.outputs[0], mix.inputs[1]); nt.links.new(bg_sky.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs['Surface'])
    log('world: HDRI %s for light, sky %s for camera rays' % (hdri.name, sky.sky_type))


def setup_render():
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = SAMPLES
    sc.cycles.use_adaptive_sampling, sc.cycles.adaptive_threshold = True, 0.03
    sc.cycles.use_denoising = True
    try:
        sc.cycles.denoiser = 'OPENIMAGEDENOISE'
    except Exception:
        pass
    sc.cycles.max_bounces, sc.cycles.diffuse_bounces, sc.cycles.glossy_bounces = 8, 3, 4
    sc.cycles.transmission_bounces, sc.cycles.transparent_max_bounces = 8, 24
    sc.cycles.sample_clamp_indirect, sc.cycles.blur_glossy, sc.cycles.caustics_reflective = 6.0, 0.8, False
    sc.render.threads_mode, sc.render.threads = 'FIXED', THREADS
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = RES[0], RES[1], 100
    sc.render.image_settings.file_format = 'PNG'
    sc.view_settings.view_transform = 'AgX'
    for look in ('AgX - Punchy', 'Punchy', 'AgX - Medium High Contrast', 'Medium High Contrast'):
        try:
            sc.view_settings.look = look
            break
        except TypeError:
            continue
    sc.view_settings.exposure = 0.3
    cam = bpy.data.objects.new('HeroCam', bpy.data.cameras.new('HeroCam'))
    cam.data.lens, cam.data.sensor_width, cam.data.sensor_fit = CAM_LENS, 36.0, 'HORIZONTAL'
    cam.data.clip_end = 6000.0
    cam.location = CAM_LOC
    cam.rotation_euler = (math.radians(90 + CAM_PITCH_DEG), 0.0, math.radians(CAM_YAW_DEG))
    sc.collection.objects.link(cam)
    sc.camera = cam
    sun = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN'))
    sun.data.energy, sun.data.angle, sun.data.color = 5.8, math.radians(0.6), (1.0, 0.96, 0.90)
    sun.rotation_euler = SUN_DIR.to_track_quat('-Z', 'Y').to_euler()
    sc.collection.objects.link(sun)


# ==== side-by-side ==================================================================================================
FONT = {
    'T': ('11111', '00100', '00100', '00100', '00100', '00100', '00100'),
    'A': ('01110', '10001', '10001', '11111', '10001', '10001', '10001'),
    'R': ('11110', '10001', '10001', '11110', '10100', '10010', '10001'),
    'G': ('01110', '10001', '10000', '10111', '10001', '10001', '01111'),
    'E': ('11111', '10000', '10000', '11110', '10000', '10000', '11111'),
    'C': ('01110', '10001', '10000', '10000', '10000', '10001', '01110'),
    'O': ('01110', '10001', '10001', '10001', '10001', '10001', '01110'),
    'N': ('10001', '11001', '10101', '10011', '10001', '10001', '10001'),
    'P': ('11110', '10001', '10001', '11110', '10000', '10000', '10000'),
    'B': ('11110', '10001', '10001', '11110', '10001', '10001', '11110'),
    'L': ('10000', '10000', '10000', '10000', '10000', '10000', '11111'),
    'D': ('11100', '10010', '10001', '10001', '10001', '10010', '11100'),
    '(': ('00010', '00100', '01000', '01000', '01000', '00100', '00010'),
    ')': ('01000', '00100', '00010', '00010', '00010', '00100', '01000'),
    ' ': ('00000',) * 7,
}


def draw_text(canvas, text, x0, y0, scale):
    """canvas rows are bottom-up (Blender pixel order); x0, y0 are measured from the top-left."""
    H = canvas.shape[0]
    for ci, ch in enumerate(text):
        for r, row in enumerate(FONT.get(ch, FONT[' '])):
            for c, bit in enumerate(row):
                if bit == '1':
                    x = x0 + (ci * 6 + c) * scale
                    y = y0 + r * scale
                    canvas[H - y - scale:H - y, x:x + scale, :3] = 1.0


def image_array(path, height):
    im = bpy.data.images.load(str(path))
    w = round(im.size[0] * height / im.size[1])
    im.scale(w, height)
    a = np.empty(w * height * 4, np.float32)
    im.pixels.foreach_get(a)
    bpy.data.images.remove(im)
    return a.reshape(height, w, 4)


def side_by_side(render_path, out_path):
    H, band, gap = 1080, 64, 16
    A, B = image_array(REF_IMG, H), image_array(render_path, H)
    W = A.shape[1] + gap + B.shape[1]
    canvas = np.zeros((H + band, W, 4), np.float32)
    canvas[..., 3] = 1.0
    canvas[:H, :A.shape[1]] = A
    canvas[:H, A.shape[1] + gap:] = B
    canvas[:H, :, 3] = 1.0
    draw_text(canvas, 'TARGET (CONCEPT ART)', 20, 15, 5)
    draw_text(canvas, 'BLENDER RENDER', A.shape[1] + gap + 20, 15, 5)
    im = bpy.data.images.new('side_by_side', W, H + band, alpha=False)
    im.pixels.foreach_set(canvas.ravel())
    im.filepath_raw, im.file_format = str(out_path), 'PNG'
    im.save()
    log('wrote %s (%dx%d)' % (out_path, W, H + band))


# ==== main ==========================================================================================================
def main():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    log('scan textures ready: %s' % SCAN_READY)
    builders = (('SM_VentoStation', build_station, True), ('SM_GondolaCabin_Red', build_cabin, False),
                ('SM_QueueStanchion', build_stanchion, False), ('SM_QueueBelt', build_belt, False),
                ('SM_Turnstile', build_turnstile, False), ('SM_RubberMat', build_rubber_mat, False),
                ('SM_FenceRail', build_fence, False), ('SM_StationBullwheel', build_bullwheel, False))
    assets, frames = {}, {}
    chord = Vector((EDGE_CPS[-1][0] - EDGE_CPS[0][0], EDGE_CPS[-1][1] - EDGE_CPS[0][1], 0))
    for name, fn, rotate in builders:
        ob = fn()
        frames[name] = normalise(ob, -math.atan2(chord.y, chord.x) if rotate else 0.0)
        assets[name] = ob
    export_all(assets)
    log('assets exported')
    if NO_RENDER:
        return
    assets['SM_VentoStation'].matrix_world = frames['SM_VentoStation'].inverted()
    assets['SM_StationBullwheel'].matrix_world = frames['SM_StationBullwheel'].inverted()
    cab = assets['SM_GondolaCabin_Red']
    cab.matrix_world = Matrix.Translation((BW_C.x, BW_C.y - BW_R - 0.32, BW_RAIL_Z - 4.08)) @ frames['SM_GondolaCabin_Red'].inverted()
    for name in ('SM_QueueStanchion', 'SM_QueueBelt', 'SM_Turnstile', 'SM_RubberMat', 'SM_FenceRail'):
        assets[name].hide_render = True
    build_queue(assets, frames)
    build_ground()
    build_mountains()
    trees = load_fir()
    if trees is None:
        trees = build_tree_meshes()
        for n in ('Src_Spruce', 'Src_Larch'):
            bpy.data.objects[n].hide_render = True
    log('trees placed: %d' % scatter_trees(trees))
    gondola_line(cab, frames['SM_GondolaCabin_Red'])
    setup_world()
    setup_render()
    hero = OUT / 'vento_station_hero.png'
    bpy.context.scene.render.filepath = str(hero)
    log('rendering %dx%d, %d samples, Cycles CPU' % (RES[0], RES[1], SAMPLES))
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    log('VENTO_STATION_RENDER engine=CYCLES_CPU seconds=%.0f file=%s' % (time.time() - t0, hero))
    side_by_side(hero, OUT / 'vento_station_side_by_side.png')


main()
log('done')
