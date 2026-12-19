"""Vento chairlift kit (metres, Z up). Run:
  blender -b --factory-startup --python make_vento_lift.py -- [norender]
Writes SM_LiftTower_A/B, SM_LiftChair_Red, SM_LiftChair_Riders, SM_LiftCable, SM_LiftTerminal (.fbx, one object each,
FBX_SCALE_ALL, UV0 = box projection in metres) plus preview PNGs to SourceArt/Vento/Lift.
Origins: towers/terminal = ground centre; chairs = cable attachment point (grip centre), hang down -Z, face +Y;
cable = segment centre along Y. Line direction is +Y, cross-arm along X."""
import bpy, bmesh, sys, math, time, json
from pathlib import Path
from mathutils import Vector, Matrix, Euler

OUT = Path(r'C:\AlpineWorld\Unreal\SourceArt\Vento\Lift')
NO_RENDER = 'norender' in sys.argv
T0 = time.time()
V = Vector
MATS = {  # name: (base colour, metallic, roughness)
    'M_Steel': ((0.38, 0.40, 0.42), 0.45, 0.5), 'M_PaddingOrange': ((0.75, 0.16, 0.005), 0.0, 0.75),
    'M_RedSeat': ((0.32, 0.01, 0.01), 0.0, 0.7), 'M_Rubber': ((0.025, 0.025, 0.025), 0.0, 0.8),
    'M_Concrete': ((0.5, 0.5, 0.48), 0.0, 0.92), 'M_Cable': ((0.09, 0.09, 0.095), 0.7, 0.45),
    'M_Glass': ((0.8, 0.9, 1.0), 0.0, 0.05), 'M_FrameBlack': ((0.02, 0.02, 0.022), 0.5, 0.45),
    'M_SkiOrange': ((0.9, 0.28, 0.02), 0.0, 0.7), 'M_SkiBlue': ((0.05, 0.2, 0.8), 0.0, 0.7),
    'M_SkiBlack': ((0.03, 0.03, 0.035), 0.0, 0.7), 'M_Skin': ((0.65, 0.42, 0.32), 0.0, 0.6),
    'M_HelmetWhite': ((0.85, 0.85, 0.88), 0.0, 0.4)}
mat_cache = {}


def get_mat(n):
    if n not in mat_cache:
        c, m, r = MATS[n]
        mt = bpy.data.materials.new(n)
        mt.use_nodes = True
        b = mt.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = (*c, 1)
        b.inputs['Metallic'].default_value = m
        b.inputs['Roughness'].default_value = r
        if n == 'M_Glass':
            b.inputs['Transmission Weight'].default_value = 0.9
        mat_cache[n] = mt
    return mat_cache[n]


class B:
    """bmesh primitive builder; every primitive is its own shell tagged with a material slot."""
    def __init__(self):
        self.bm = bmesh.new()
        self.slots = []

    def _fin(self, verts, mat, bevel=0.0, seg=1):
        if mat not in self.slots:
            self.slots.append(mat)
        idx = self.slots.index(mat)
        faces = {f for v in verts for f in v.link_faces}
        for f in faces:
            f.material_index = idx
        if bevel:
            edges = list({e for v in verts for e in v.link_edges if e.calc_face_angle(0) > 0.8})
            bmesh.ops.bevel(self.bm, geom=edges, offset=bevel, segments=seg, affect='EDGES', clamp_overlap=True)

    def box(self, c, size, mat, bevel=0.0, seg=1, rot=None):
        m = Matrix.Translation(c) @ (Euler(rot).to_matrix().to_4x4() if rot else Matrix.Identity(4)) @ \
            Matrix.Diagonal((*size, 1))
        r = bmesh.ops.create_cube(self.bm, size=1.0, matrix=m)
        self._fin(r['verts'], mat, bevel, seg)

    def beam(self, p0, p1, w, h, mat, bevel=0.0):
        p0, p1 = V(p0), V(p1)
        d = p1 - p0
        q = d.to_track_quat('Z', 'Y')
        m = Matrix.Translation((p0 + p1) / 2) @ q.to_matrix().to_4x4() @ Matrix.Diagonal((w, h, d.length, 1))
        r = bmesh.ops.create_cube(self.bm, size=1.0, matrix=m)
        self._fin(r['verts'], mat, bevel)

    def cyl(self, p0, p1, r0, mat, r1=None, seg=8, caps=True, bevel=0.0):
        p0, p1 = V(p0), V(p1)
        d = p1 - p0
        q = d.to_track_quat('Z', 'Y')
        m = Matrix.Translation((p0 + p1) / 2) @ q.to_matrix().to_4x4() @ Matrix.Diagonal((1, 1, d.length, 1))
        r = bmesh.ops.create_cone(self.bm, cap_ends=caps, cap_tris=False, segments=seg, radius1=r0,
                                  radius2=r0 if r1 is None else r1, depth=1.0, matrix=m)
        self._fin(r['verts'], mat, bevel)

    def sph(self, c, radii, mat, seg=(10, 6), rot=None):
        m = Matrix.Translation(c) @ (Euler(rot).to_matrix().to_4x4() if rot else Matrix.Identity(4)) @ \
            Matrix.Diagonal((*radii, 1))
        r = bmesh.ops.create_uvsphere(self.bm, u_segments=seg[0], v_segments=seg[1], radius=1.0, matrix=m)
        self._fin(r['verts'], mat)

    def limb(self, p0, p1, r0, r1, mat, seg=8):
        self.cyl(p0, p1, r0, mat, r1, seg)
        self.sph(p0, (r0,) * 3, mat, (seg, 5))
        self.sph(p1, (r1,) * 3, mat, (seg, 5))

    def finish(self, name, smooth_deg=35):
        bm = self.bm
        uv = bm.loops.layers.uv.new('UVMap')
        for f in bm.faces:
            n = f.normal
            ax = max(range(3), key=lambda k: abs(n[k]))
            for l in f.loops:
                p = l.vert.co
                l[uv].uv = ((p.x, p.y), (p.y, p.z), (p.x, p.z))[2 - ax] if ax != 2 else (p.x, p.y)
                if ax == 0:
                    l[uv].uv = (p.y, p.z)
                elif ax == 1:
                    l[uv].uv = (p.x, p.z)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        for s in self.slots:
            me.materials.append(get_mat(s))
        for p in me.polygons:
            p.use_smooth = True
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        bpy.context.view_layer.objects.active = ob
        ob.select_set(True)
        bpy.ops.object.shade_auto_smooth(angle=math.radians(smooth_deg))
        ob.select_set(False)
        return ob


def tris(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


# ---------------------------------------------------------------------------------------------- tower
def make_tower(name, z_t, arm_w, wheel_x):
    """z_t = top of cross-arm top chord / catwalk deck. Cable (top of sheaves) ends up at z_t + 0.90."""
    b = B()
    S, P, F = 'M_Steel', 'M_PaddingOrange', 'M_FrameBlack'
    b.box((0, 0, 0.14), (2.0, 2.0, 0.28), 'M_Concrete', 0.03)                     # footing
    b.box((0, 0, 1.5), (0.98, 0.98, 3.0), P, 0.12, 3)                              # padded base
    b.box((0, 0, 3.04), (1.06, 1.06, 0.08), S, 0.02)                               # padding cap plate
    b.box((0, 0, 0.06), (1.1, 1.1, 0.12), S, 0.02)                                 # base ring
    z_m = z_t - 0.7                                                                 # mast top / arm bottom
    b.cyl((0, 0, 3.0), (0, 0, z_m), 0.4, S, 0.3, seg=14)                           # tapered mast tube
    n_fl = int((z_m - 3.0) // 3.2)
    for i in range(1, n_fl + 1):                                                    # bolted flange splices
        z = 3.0 + i * (z_m - 3.0) / (n_fl + 1)
        b.cyl((0, 0, z - 0.03), (0, 0, z + 0.03), 0.5 - 0.07 * (z - 3) / (z_m - 3), S, seg=14)
    b.cyl((0.34, 0.1, 0.4), (0.34, 0.1, z_m - 0.3), 0.022, F, seg=6)                # cable conduit
    b.box((0.3, -0.3, 3.9), (0.28, 0.14, 0.4), S, 0.015)                            # junction box
    # cross-arm truss: 4 chords, zigzag diagonals in front/back planes
    yy, z_b = 0.55, z_t - 0.7
    hw = arm_w / 2
    for y in (-yy, yy):
        for z in (z_b, z_t):
            b.beam((-hw, y, z), (hw, y, z), 0.09, 0.09, S)
        n = int(arm_w / 0.7)
        xs = [-hw + i * arm_w / n for i in range(n + 1)]
        for i in range(n):
            a, c = (xs[i], z_b if i % 2 == 0 else z_t), (xs[i + 1], z_t if i % 2 == 0 else z_b)
            b.beam((a[0], y, a[1]), (c[0], y, c[1]), 0.05, 0.05, S)
        for x in xs[::2]:
            b.beam((x, y, z_b), (x, y, z_t), 0.05, 0.05, S)
    for x in [-hw, -hw / 2, 0, hw / 2, hw]:                                         # cross ties
        b.beam((x, -yy, z_b), (x, yy, z_b), 0.06, 0.06, S)
        b.beam((x, -yy, z_t), (x, yy, z_t), 0.06, 0.06, S)
    b.box((0, 0, z_b - 0.04), (1.2, 1.3, 0.1), S, 0.02)                              # mast head plate
    b.cyl((0, 0, z_m), (0, 0, z_b), 0.3, S, seg=14)
    # catwalk deck + handrail over centre
    cw = 2.3
    b.box((0, 0, z_t + 0.03), (cw * 2, 1.4, 0.05), S, 0.01)
    rh = 1.07
    for y in (-0.68, 0.68):
        b.beam((-cw, y, z_t + rh), (cw, y, z_t + rh), 0.05, 0.05, S)
        b.beam((-cw, y, z_t + rh * 0.5), (cw, y, z_t + rh * 0.5), 0.04, 0.04, S)
        b.box((0, y, z_t + 0.1), (cw * 2, 0.02, 0.15), S)
        for x in [-cw + i * cw / 2 for i in range(5)]:
            b.beam((x, y, z_t + 0.05), (x, y, z_t + rh), 0.045, 0.045, S)
    for x in (-cw, cw):
        b.beam((x, -0.68, z_t + rh), (x, 0.68, z_t + rh), 0.05, 0.05, S)
        b.beam((x, -0.68, z_t + rh * 0.5), (x, 0.68, z_t + rh * 0.5), 0.04, 0.04, S)
    # ladder on the -Y face, with stand-off brackets
    lad_y, z0 = -0.62, 3.2
    for x in (-0.2, 0.2):
        b.beam((x, lad_y, z0), (x, lad_y, z_b - 0.05), 0.045, 0.03, S)
    for i in range(int((z_b - z0) / 0.3)):
        b.cyl((-0.2, lad_y, z0 + 0.15 + i * 0.3), (0.2, lad_y, z0 + 0.15 + i * 0.3), 0.013, S, seg=5)
    for z in [z0 + 0.4 + k * 2.4 for k in range(int((z_b - z0) / 2.4))]:
        for x in (-0.2, 0.2):
            b.beam((x, lad_y, z), (x * 0.4, -0.32, z), 0.04, 0.04, S)
    for k in range(int((z_b - z0 - 1) // 1.2)):                                       # safety cage hoops
        z = z0 + 1.4 + k * 1.2
        for a in range(6):
            a0, a1 = math.pi * (0.1 + a * 0.16), math.pi * (0.1 + (a + 1) * 0.16)
            b.beam((0.36 * math.cos(a0), lad_y - 0.3 * math.sin(a0) - 0.02, z),
                   (0.36 * math.cos(a1), lad_y - 0.3 * math.sin(a1) - 0.02, z), 0.03, 0.03, S)
    # sheave assemblies: 2 x 6 wheels on balancer beams
    for sx in (-wheel_x, wheel_x):
        b.box((sx, 0, z_t + 0.35), (0.16, 3.2, 0.1), S, 0.02)
        b.box((sx, 0, z_t + 0.15), (0.18, 0.3, 0.3), S, 0.02)
        for sd in (-1, 1):
            b.box((sx + sd * 0.085, 0, z_t + 0.46), (0.02, 3.1, 0.14), S, 0.005)
        b.cyl((sx - 0.1, 0, z_t + 0.64), (sx + 0.1, 0, z_t + 0.64), 0.012, S, seg=5)
        for i in range(6):
            y = -1.375 + i * 0.55
            b.cyl((sx - 0.05, y, z_t + 0.64), (sx + 0.05, y, z_t + 0.64), 0.26, 'M_Rubber', seg=24)
            b.cyl((sx - 0.075, y, z_t + 0.64), (sx + 0.075, y, z_t + 0.64), 0.19, S, seg=16)
            b.cyl((sx - 0.095, y, z_t + 0.64), (sx + 0.095, y, z_t + 0.64), 0.025, S, seg=8)
            b.cyl((sx - 0.1, y, z_t + 0.64), (sx + 0.1, y, z_t + 0.64), 0.012, S, seg=5)
    # lamp on the handrail end
    b.cyl((cw, 0.68, z_t + rh), (cw, 0.68, z_t + rh + 0.3), 0.02, S, seg=6)
    b.box((cw, 0.74, z_t + rh + 0.3), (0.22, 0.14, 0.1), S, 0.015)
    b.box((cw, 0.815, z_t + rh + 0.3), (0.17, 0.012, 0.06), 'M_Glass')
    return b.finish(name)


# ---------------------------------------------------------------------------------------------- chair
def add_chair(b, riders):
    S, F, R, P = 'M_Steel', 'M_FrameBlack', 'M_RedSeat', 'M_Rubber'
    seat_t = -1.55
    b.box((0, 0, -0.04), (0.16, 0.34, 0.2), S, 0.02)                                 # grip body
    for sy in (-1, 1):
        b.box((0, sy * 0.12, 0.05), (0.2, 0.1, 0.12), S, 0.02)                       # clamp jaws
    b.cyl((0, -0.12, 0.0), (0, 0.12, 0.0), 0.03, P, seg=8)
    b.cyl((-0.05, 0, -0.13), (0.05, 0, -0.13), 0.04, S, seg=8)                         # swivel pin
    b.cyl((0, -0.28, -0.14), (0, -0.28, -0.96), 0.028, F, seg=8)                       # hanger arm
    b.beam((0, -0.05, -0.12), (0, -0.28, -0.3), 0.05, 0.05, F)                         # offset link from grip
    b.beam((-1.28, -0.30, -0.98), (1.28, -0.30, -0.98), 0.05, 0.05, F)                 # backrest top rail
    for x in (-1.25, 1.25, -0.62, 0.62, 0):
        b.cyl((x, -0.30, -0.98), (x, -0.30, seat_t - 0.1), 0.02, F, seg=6)
    for i in range(4):                                                                 # red pads
        x = -0.9 + 0.6 * i
        b.box((x, 0.02, seat_t - 0.045), (0.56, 0.58, 0.09), R, 0.03, 2)
        b.box((x, -0.33, seat_t + 0.22), (0.56, 0.08, 0.36), R, 0.03, 2)
    for y in (-0.28, 0.0, 0.3):
        b.beam((-1.3, y, seat_t - 0.11), (1.3, y, seat_t - 0.11), 0.045, 0.045, F)
    for x in (-1.3, 1.3):
        b.beam((x, -0.3, seat_t - 0.11), (x, 0.32, seat_t - 0.11), 0.045, 0.045, F)
        b.cyl((x, -0.3, -1.0), (x, 0.34, -1.28), 0.022, F, seg=6)                       # armrest
        b.cyl((x, 0.34, -1.28), (x, 0.34, seat_t - 0.11), 0.022, F, seg=6)
        b.box((x, 0.12, -1.18), (0.06, 0.4, 0.05), P, 0.01)
    fy, fz = 0.44, seat_t - 0.62                                                       # footrest
    for x in (-1.1, 1.1):
        b.cyl((x, 0.3, seat_t - 0.11), (x, fy, fz), 0.02, F, seg=6)
    b.box((0, fy, fz), (2.3, 0.2, 0.03), P, 0.008)
    b.beam((-1.1, fy, fz + 0.02), (1.1, fy, fz + 0.02), 0.03, 0.03, F)
    # raised safety bar leaning back past the backrest
    p0, p1 = V((0, -0.34, -1.05)), V((0, -0.62, -0.5))
    for x in (-1.22, 1.22):
        b.cyl(p0 + V((x, 0, 0)), p1 + V((x, 0, 0)), 0.02, F, seg=6)
    b.cyl(p1 + V((-1.22, 0, 0)), p1 + V((1.22, 0, 0)), 0.024, F, seg=8)
    b.cyl(p1 + V((-1.0, 0, 0)), p1 + V((1.0, 0, 0)), 0.04, P, seg=8)
    b.cyl(V((-1.22, -0.34, -1.05)), V((1.22, -0.34, -1.05)), 0.015, F, seg=5)
    if riders:
        add_riders(b, seat_t)


def add_riders(b, S0):
    kits = [(-0.6, 'M_SkiOrange', 'M_SkiBlack', 'M_SkiOrange'), (0.0, 'M_SkiBlue', 'M_SkiBlack', 'M_SkiBlue'),
            (0.6, 'M_SkiBlack', 'M_SkiBlue', 'M_HelmetWhite')]
    K = 'M_SkiBlack'
    for x0, jk, pn, hm in kits:
        g = S0
        b.sph((x0, -0.07, g + 0.13), (0.21, 0.16, 0.13), pn)                             # pelvis
        b.sph((x0, -0.14, g + 0.46), (0.22, 0.15, 0.3), jk, (10, 8), rot=(math.radians(-6), 0, 0))
        b.sph((x0, -0.15, g + 0.66), (0.265, 0.13, 0.1), jk)                              # shoulders
        b.cyl((x0, -0.12, g + 0.74), (x0, -0.1, g + 0.8), 0.05, 'M_Skin', seg=6)
        b.sph((x0, -0.09, g + 0.89), (0.095, 0.105, 0.115), 'M_Skin')                      # head
        b.sph((x0, -0.1, g + 0.925), (0.12, 0.13, 0.12), hm, (12, 8))                      # helmet
        b.box((x0, 0.005, g + 0.9), (0.17, 0.05, 0.06), K, 0.012, rot=(0, 0, 0))            # goggles
        for sd in (-1, 1):
            xo = x0 + sd * 0.1
            b.limb((xo, 0.0, g + 0.13), (xo, 0.4, g + 0.17), 0.092, 0.075, pn)            # thigh
            b.limb((xo, 0.42, g + 0.15), (xo, 0.46, g - 0.38), 0.07, 0.058, pn)           # shin
            b.limb((xo, 0.46, g - 0.4), (xo, 0.56, g - 0.47), 0.06, 0.055, K)             # boot
            b.box((xo, 0.52, g - 0.55), (0.09, 0.34, 0.02), K, 0.005)                      # ski bindings
            b.box((xo, 0.74, g - 0.57), (0.1, 1.6, 0.012), 'M_Rubber', 0.003, rot=(math.radians(-2), 0, 0))
            xs = x0 + sd * 0.27
            b.limb((xs, -0.14, g + 0.62), (xs + sd * 0.03, -0.05, g + 0.33), 0.058, 0.05, jk)   # upper arm
            b.limb((xs + sd * 0.03, -0.05, g + 0.33), (x0 + sd * 0.18, 0.22, g + 0.24), 0.05, 0.043, jk)
            b.sph((x0 + sd * 0.18, 0.27, g + 0.23), (0.05, 0.06, 0.045), K)                # glove


def make_chair(name, riders):
    b = B()
    add_chair(b, riders)
    return b.finish(name)


# ---------------------------------------------------------------------------------------------- cable
def make_cable():
    r, n, L, seg = 0.02, 32, 10.0, 24
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new('UVMap')
    rings = []
    for j in range(seg + 1):
        y = -L / 2 + L * j / seg
        tw = y * 2.2                                                                     # strand twist
        rings.append([bm.verts.new(((r * (1 + 0.07 * math.cos(6 * (2 * math.pi * i / n) + tw)))
                                    * math.cos(2 * math.pi * i / n),
                                    y, r * (1 + 0.07 * math.cos(6 * (2 * math.pi * i / n) + tw))
                                    * math.sin(2 * math.pi * i / n))) for i in range(n)])
    per = 2 * math.pi * r
    for j in range(seg):
        for i in range(n):
            i2 = (i + 1) % n
            f = bm.faces.new((rings[j][i], rings[j][i2], rings[j + 1][i2], rings[j + 1][i]))
            f.material_index = 0
            for l in f.loops:
                k = {rings[j][i]: i, rings[j][i2]: i + 1, rings[j + 1][i2]: i + 1, rings[j + 1][i]: i}[l.vert]
                l[uvl].uv = (per * k / n, l.vert.co.y)
    for rg, flip in ((rings[0], True), (rings[-1], False)):
        f = bm.faces.new(rg[::-1] if flip else rg)
        for l in f.loops:
            l[uvl].uv = (l.vert.co.x, l.vert.co.z)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('SM_LiftCable')
    bm.to_mesh(me)
    bm.free()
    me.materials.append(get_mat('M_Cable'))
    for p in me.polygons:
        p.use_smooth = True
    ob = bpy.data.objects.new('SM_LiftCable', me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


# ---------------------------------------------------------------------------------------------- terminal
def make_terminal():
    b = B()
    S, P, C, F = 'M_Steel', 'M_PaddingOrange', 'M_Concrete', 'M_FrameBlack'
    b.box((0, 0, 0.15), (7.4, 12.0, 0.3), C, 0.04)                                     # slab
    cy, R = -3.2, 2.5                                                                   # bullwheel centre y, radius
    b.cyl((0, cy, 0.3), (0, cy, 1.0), 2.9, C, seg=28, bevel=0.0)                        # concrete drum pit rim
    b.cyl((0, cy, 1.0), (0, cy, 1.12), 0.9, S, seg=16)                                  # hub pedestal
    b.cyl((0, cy, 1.12), (0, cy, 1.22), R, S, seg=36)                                   # wheel plate
    b.cyl((0, cy, 1.22), (0, cy, 1.42), R, 'M_Rubber', seg=36)                          # rim liner
    b.cyl((0, cy, 1.42), (0, cy, 1.5), R * 0.97, S, seg=36)
    b.cyl((0, cy, 1.5), (0, cy, 2.6), 0.28, S, seg=12)                                  # main shaft
    for k in range(8):                                                                  # spokes
        a = k * math.pi / 4
        b.beam((0.3 * math.cos(a), cy + 0.3 * math.sin(a), 1.3),
               (R * 0.95 * math.cos(a), cy + R * 0.95 * math.sin(a), 1.3), 0.14, 0.14, S)
    # line cable wrapped round the back half of the wheel and out along +Y on both sides
    zc = 1.47
    pts = [(R * math.cos(a), cy + R * math.sin(a)) for a in [math.pi + math.pi * i / 24 for i in range(25)]]
    pts = [(R * math.cos(a), cy + R * math.sin(a)) for a in [math.pi * i / 24 for i in range(25)]]
    pts = [(-p[0], cy - (p[1] - cy)) for p in pts]
    for p0, p1 in zip(pts[:-1], pts[1:]):
        b.cyl((p0[0], p0[1], zc), (p1[0], p1[1], zc), 0.02, 'M_Cable', seg=6)
    for x in (-R, R):
        b.cyl((x, cy, zc), (x, 5.95, zc), 0.02, 'M_Cable', seg=8)
    # housing: columns, roof, low skirts, back wall
    zr = 3.7
    for x in (-3.2, 3.2):
        for y in (-5.7, -0.7):
            b.box((x, y, zr / 2), (0.24, 0.24, zr), S, 0.02)
    b.box((0, -3.2, zr + 0.1), (7.1, 5.6, 0.2), S, 0.03)
    for y in (-5.7, -0.7):
        b.beam((-3.2, y, zr - 0.15), (3.2, y, zr - 0.15), 0.16, 0.25, S)
    for x in (-3.2, 3.2):
        b.beam((x, -5.7, zr - 0.15), (x, -0.7, zr - 0.15), 0.16, 0.25, S)
    b.box((0, -5.7, 0.9), (6.4, 0.1, 1.2), S, 0.02)                                     # back skirt
    for x in (-3.2, 3.2):
        b.box((x, -3.2, 0.9), (0.1, 5.0, 1.2), S, 0.02)
    b.box((0, -5.64, 2.5), (5.8, 0.05, 1.5), 'M_Glass')
    b.box((0, -3.2, zr + 0.24), (1.2, 1.0, 0.18), S, 0.02)                              # drive unit cap
    # orange padded barriers + steel posts on both sides of the loading area
    for sx in (-1, 1):
        x = sx * 3.45
        for i in range(4):
            y = 0.3 + i * 1.4
            b.box((x, y + 0.7, 0.62), (0.3, 1.25, 0.95), P, 0.07, 2)
            b.box((x, y + 0.7, 0.14), (0.4, 1.3, 0.14), C, 0.02)
        for i in range(5):
            y = 0.3 + i * 1.4
            b.box((x, y, 0.65), (0.18, 0.18, 1.15), S, 0.02)
    b.box((0, 2.6, 0.32), (4.4, 6.0, 0.04), 'M_Rubber', 0.01)                           # loading mat
    for i in range(10):
        b.box((0, 0.1 + i * 0.6, 0.345), (4.2, 0.05, 0.01), S)                           # slip-resist strips
    # operator hut
    b.box((-4.9, 4.6, 1.2), (1.6, 1.6, 2.1), S, 0.04)
    b.box((-4.07, 4.6, 1.5), (0.03, 1.1, 0.8), 'M_Glass')
    b.box((-4.9, 4.6, 2.3), (1.9, 1.9, 0.14), S, 0.03)
    # chair-stop handrail + gate arm
    b.cyl((-1.9, 2.0, 1.0), (1.9, 2.0, 1.0), 0.03, S, seg=6)
    return b.finish('SM_LiftTerminal')


# ---------------------------------------------------------------------------------------------- export / render
def export(ob, scale_check=True):
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    fbx = str(OUT / (ob.name + '.fbx'))
    bpy.ops.export_scene.fbx(filepath=fbx, use_selection=True, global_scale=1, apply_unit_scale=True,
                             apply_scale_options='FBX_SCALE_ALL', axis_forward='-Y', axis_up='Z',
                             bake_anim=False, add_leaf_bones=False, mesh_smooth_type='EDGE',
                             object_types={'MESH'})
    ob.select_set(False)
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=fbx)
    back = [o for o in bpy.data.objects if o not in before]
    assert len(back) == 1, (ob.name, len(back))
    d = back[0].dimensions
    info = dict(name=ob.name, tris=tris(ob), dims=[round(v, 2) for v in ob.dimensions],
                reimport_dims=[round(v, 2) for v in d], kb=round(Path(fbx).stat().st_size / 1024),
                slots=[m.name for m in ob.data.materials], objs_in_fbx=len(back))
    bpy.data.objects.remove(back[0])
    return info


def setup_render(res=(960, 540)):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 48
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = 16
    sc.view_settings.view_transform = 'Filmic' if 'Filmic' in \
        bpy.types.ColorManagedViewSettings.bl_rna.properties['view_transform'].enum_items else 'AgX'
    w = bpy.data.worlds.new('W')
    sc.world = w
    w.use_nodes = True
    nt = w.node_tree
    sky = nt.nodes.new('ShaderNodeTexSky')
    sky.sky_type = 'MULTIPLE_SCATTERING'
    sky.sun_elevation = math.radians(38)
    sky.sun_rotation = math.radians(200)
    sky.air_density = 1.0
    sky.sun_size = math.radians(1.2)
    nt.nodes['Background'].inputs['Strength'].default_value = 0.12
    sc.view_settings.look = 'None'
    sc.view_settings.exposure = -0.8
    nt.links.new(sky.outputs['Color'], nt.nodes['Background'].inputs['Color'])
    mt = bpy.data.materials.new('Snow')
    mt.use_nodes = True
    mt.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.55, 0.6, 0.68, 1)
    mt.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.6
    bpy.ops.mesh.primitive_plane_add(size=1200, location=(0, 0, -0.02))
    bpy.context.object.data.materials.append(mt)
    cam = bpy.data.cameras.new('C')
    co = bpy.data.objects.new('C', cam)
    sc.collection.objects.link(co)
    sc.camera = co
    return co


def shoot(co, loc, target, lens, name):
    co.location = loc
    co.data.lens = lens
    co.rotation_euler = (V(target) - V(loc)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.render.filepath = str(OUT / name)
    bpy.ops.render.render(write_still=True)
    print('rendered', name, '%.0fs' % (time.time() - T0), flush=True)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    assets = {
        'A': make_tower('SM_LiftTower_A', 12.9, 9.0, 3.5),
        'B': make_tower('SM_LiftTower_B', 7.9, 9.0, 3.5),
        'C': make_chair('SM_LiftChair_Red', False),
        'R': make_chair('SM_LiftChair_Riders', True),
        'L': make_cable(),
        'T': make_terminal(),
    }
    report = [export(o) for o in assets.values()]
    print(json.dumps(report, indent=1))
    (OUT / 'lift_report.json').write_text(json.dumps(report, indent=1))
    if NO_RENDER:
        return
    co = setup_render()
    sun = bpy.data.lights.new('Sun', 'SUN')
    sun.energy, sun.angle = 3.0, math.radians(1.5)
    so = bpy.data.objects.new('Sun', sun)
    bpy.context.scene.collection.objects.link(so)
    so.rotation_euler = (math.radians(55), 0, math.radians(-35))
    # lay the assets out
    pos = {'A': (0, 0, 0), 'B': (60, 0, 0), 'C': (120, 0, 0), 'R': (140, 0, 0), 'L': (160, 0, 0), 'T': (200, 0, 0)}
    for k, o in assets.items():
        o.location = pos[k]
    assets['C'].location.z = assets['R'].location.z = 3
    assets['L'].location.z = 3
    # hero line of towers + cables + chairs
    zc = 12.9 + 0.90
    heroes = []
    for i in range(1, 5):
        d = bpy.data.objects.new('hA%d' % i, assets['A'].data)
        d.location = (-300, 45 * i, 0)
        bpy.context.scene.collection.objects.link(d)
    for i in range(0, 4):
        pass
    for sx in (-3.5, 3.5):
        for j in range(0, 18):
            d = bpy.data.objects.new('hL', assets['L'].data)
            d.location = (-300 + sx, 5 + 10 * j, zc)
            bpy.context.scene.collection.objects.link(d)
    for j in range(0, 12):
        base = assets['R'] if j % 3 != 1 else assets['C']
        d = bpy.data.objects.new('hC', base.data)
        d.location = (-300 + 3.5, 12 + 14 * j, zc)
        bpy.context.scene.collection.objects.link(d)
    hero0 = bpy.data.objects.new('hA0', assets['A'].data)
    hero0.location = (-300, 0, 0)
    bpy.context.scene.collection.objects.link(hero0)
    shoot(co, (-300 - 22, -26, 3.0), (-300 + 2, 40, 10.5), 30, 'preview_hero.png')
    shoot(co, (-14, -16, 1.8), (0, 0, 8.5), 32, 'preview_tower_A.png')
    shoot(co, (-300 - 8, -9, 11.2), (-300 + 1, 0, 12.3), 45, 'preview_tower_A_arm.png')
    shoot(co, (60 - 12, -14, 1.6), (60, 0, 5.5), 32, 'preview_tower_B.png')
    shoot(co, (120 - 3.5, -6.5, 1.7), (120, 0, 1.2), 40, 'preview_chair.png')
    shoot(co, (140 - 3.5, -6.0, 1.8), (140, 0, 1.2), 40, 'preview_riders.png')
    shoot(co, (140 - 5, 4.0, 1.9), (140, 0, 1.1), 40, 'preview_riders_back.png')
    shoot(co, (200 - 13, -16, 5.5), (200, 0, 1.8), 30, 'preview_terminal.png')


main()
