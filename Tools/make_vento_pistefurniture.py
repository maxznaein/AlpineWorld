"""Blender: ski-piste furniture -> SourceArt/Vento/PisteProps/SM_*.fbx (metres, Z up, one object per FBX).
Usage: blender -b --factory-startup --python make_vento_pistefurniture.py -- build|preview [tag]
build   : generates + exports all FBX, writes PisteProps/stats.json
preview : imports the FBX and renders 3 Cycles previews (960x540) to PisteProps/preview_<tag>_*.png
"""
import bpy, bmesh, math, random, os, sys, json
from mathutils import Vector, Matrix, noise

OUT = r"C:/AlpineWorld/Unreal/SourceArt/Vento/PisteProps"
os.makedirs(OUT, exist_ok=True)

# name: (rgb, roughness, metallic)  canonical slot order = dict order
MATS = {
    "M_Steel": ((0.50, 0.52, 0.55), 0.38, 0.9),
    "M_BluePlastic": ((0.02, 0.10, 0.62), 0.32, 0.0),
    "M_OrangeNet": ((1.0, 0.22, 0.02), 0.6, 0.0),
    "M_Timber": ((0.30, 0.17, 0.08), 0.75, 0.0),
    "M_Stone": ((0.42, 0.40, 0.36), 0.9, 0.0),
    "M_Cloth": ((0.70, 0.02, 0.02), 0.8, 0.0),
    "M_Snow": ((0.80, 0.84, 0.9), 0.55, 0.0),
    "M_Rubber": ((0.02, 0.02, 0.02), 0.9, 0.0),
    "M_Foliage": ((0.03, 0.15, 0.05), 0.8, 0.0),       # extra: shrubs need green
    "M_LanternGlass": ((1.0, 0.8, 0.45), 0.2, 0.0),    # extra: lantern lamp
}
ORDER = list(MATS)


def mat_for(name):
    m = bpy.data.materials.get(name)
    if m:
        return m
    c, r, me = MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*c, 1)
    b.inputs["Roughness"].default_value = r
    b.inputs["Metallic"].default_value = me
    if name == "M_LanternGlass":
        b.inputs["Emission Color"].default_value = (*c, 1)
        b.inputs["Emission Strength"].default_value = 3.0
    return m


class Builder:
    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()

    def _set(self, verts, mat, smooth):
        faces = {f for v in verts for f in v.link_faces}
        for f in faces:
            f.material_index = ORDER.index(mat)
            f.smooth = smooth
        return faces

    def xform(self, verts, c=(0, 0, 0), s=(1, 1, 1), rot=None):
        rot = rot if rot is not None else Matrix.Identity(3)
        M = Matrix.Translation(Vector(c)) @ rot.to_4x4() @ Matrix.Diagonal((s[0], s[1], s[2], 1.0))
        bmesh.ops.transform(self.bm, matrix=M, verts=verts)

    def box(self, c, size, mat, rz=0.0, rot=None, smooth=False):
        v = bmesh.ops.create_cube(self.bm, size=1.0)["verts"]
        R = rot if rot is not None else Matrix.Rotation(rz, 3, "Z")
        self.xform(v, c, size, R)
        return self._set(v, mat, smooth)

    def cyl(self, p0, p1, r0, r1, seg, mat, smooth=True, cap=True):
        p0, p1 = Vector(p0), Vector(p1)
        d = p1 - p0
        v = bmesh.ops.create_cone(self.bm, cap_ends=cap, cap_tris=False, segments=seg,
                                  radius1=r0, radius2=r1, depth=1.0)["verts"]
        R = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix()
        self.xform(v, (p0 + p1) / 2, (1, 1, d.length), R)
        return self._set(v, mat, smooth)

    def ico(self, c, s, mat, sub=1, rot=None, amp=0.0, freq=1.5, seed=0, smooth=True, sq=1.0, snow=None):
        """sq<1 squares the blob into a chunky block; snow=(threshold, push) paints/raises up-facing faces M_Snow."""
        v = bmesh.ops.create_icosphere(self.bm, subdivisions=sub + 1, radius=1.0)["verts"]
        off = Vector((seed * 3.7, seed * 1.3, seed * 2.9))
        for x in v:
            if sq != 1.0:
                x.co = Vector([math.copysign(abs(k) ** sq, k) for k in x.co])
            x.co *= 1.0 + amp * noise.noise(x.co * freq + off)
        self.xform(v, c, s, rot)
        faces = self._set(v, mat, smooth)
        if snow:
            self.snow_top(faces, v, snow[0], snow[1], seed)
        return faces

    def snow_top(self, faces, verts, thr, push, seed=0):
        self.bm.normal_update()
        sv = set()
        for f in faces:
            t = thr + 0.3 * noise.noise(f.calc_center_median() * 3.0 + Vector((seed, 1, 2)))
            if f.normal.z > t:
                f.material_index = ORDER.index("M_Snow")
                sv.update(f.verts)
        for x in sv:
            x.co += x.normal * push

    def prism(self, pts, a0, a1, mat, axis="y"):
        """closed prism from convex 2D polygon pts (u,w), extruded between a0..a1 along axis."""
        def P(p, a):
            u, w = p
            return {"y": (u, a, w), "x": (a, u, w), "z": (u, w, a)}[axis]
        lo = [self.bm.verts.new(P(p, a0)) for p in pts]
        hi = [self.bm.verts.new(P(p, a1)) for p in pts]
        fs = [self.bm.faces.new(lo), self.bm.faces.new(hi)]
        n = len(pts)
        for i in range(n):
            fs.append(self.bm.faces.new((lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i])))
        bmesh.ops.recalc_face_normals(self.bm, faces=fs)
        for f in fs:
            f.material_index = ORDER.index(mat)
        return fs

    def quad(self, vs, mat, hint, smooth=True):
        f = self.bm.faces.new(vs)
        f.normal_update()
        if f.normal.dot(Vector(hint)) < 0:
            f.normal_flip()
        f.material_index = ORDER.index(mat)
        f.smooth = smooth
        return f

    def finish(self, slots_hint=None):
        bm = self.bm
        # UV0 in metres: box projection from local coords
        uv = bm.loops.layers.uv.verify()
        for f in bm.faces:
            n = f.normal
            ax = max(range(3), key=lambda i: abs(n[i]))
            for l in f.loops:
                p = l.vert.co
                l[uv].uv = {0: (p.y, p.z), 1: (p.x, p.z), 2: (p.x, p.y)}[ax]
        used = sorted({f.material_index for f in bm.faces})
        remap = {g: i for i, g in enumerate(used)}
        for f in bm.faces:
            f.material_index = remap[f.material_index]
        me = bpy.data.meshes.new(self.name)
        bm.to_mesh(me)
        bm.free()
        for g in used:
            me.materials.append(mat_for(ORDER[g]))
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob


def rz(a):
    return Matrix.Rotation(a, 3, "Z")


# ------------------------------------------------------------------ props
def piste_marker():
    b = Builder("SM_PisteMarker_Blue")
    b.cyl((0, 0, 0), (0, 0, 2.2), 0.026, 0.024, 8, "M_BluePlastic")
    b.cyl((0, 0, 2.2), (0, 0, 2.23), 0.026, 0.02, 8, "M_BluePlastic")
    zc = 1.92
    b.cyl((0, -0.03, zc), (0, -0.054, zc), 0.21, 0.21, 40, "M_BluePlastic", smooth=False)  # sign face disc
    b.cyl((0, -0.025, zc), (0, -0.03, zc), 0.215, 0.215, 40, "M_Steel", smooth=False)         # back plate rim
    b.box((0, -0.02, zc), (0.07, 0.04, 0.12), "M_Steel")                                      # clamp
    b.box((0, -0.02, zc - 0.2), (0.05, 0.04, 0.04), "M_Steel")
    # plain white arrow, pointing right-down along the fall line
    y0, y1 = -0.0535, -0.0575
    b.prism([(-0.13, zc - 0.022), (0.03, zc - 0.022), (0.03, zc + 0.022), (-0.13, zc + 0.022)], y0, y1, "M_Snow")
    b.prism([(0.02, zc - 0.085), (0.145, zc), (0.02, zc + 0.085)], y0, y1, "M_Snow")
    ob = b.finish()
    ob.rotation_euler = (0, 0, 0)
    return ob


def safety_net():
    b = Builder("SM_SafetyNet_Orange_Section")
    for x in (-2.0, 2.0):
        b.cyl((x, 0, 0), (x, 0, 1.2), 0.024, 0.02, 8, "M_Steel")
        b.cyl((x, 0, 1.2), (x, 0, 1.23), 0.024, 0.0, 8, "M_Steel", cap=False)
        b.box((x, 0, 0.55), (0.05, 0.05, 0.03), "M_Rubber")  # grip wrap
    zb, zt = 0.18, 1.10
    t = 0.007
    b.box((0, 0, zt), (4.0, 0.022, 0.022), "M_OrangeNet")   # top rope
    b.box((0, 0, zb), (4.0, 0.022, 0.022), "M_OrangeNet")   # bottom rope
    n = 40
    for i in range(1, n):
        x = -2.0 + 4.0 * i / n
        b.box((x, 0, (zb + zt) / 2), (t, t, zt - zb), "M_OrangeNet")
    for k in range(1, 9):
        z = zb + (zt - zb) * k / 9
        b.box((0, 0, z), (4.0, t, t), "M_OrangeNet")
    return b.finish()


def fence_rail():
    b = Builder("SM_FenceRail_Timber")
    rnd = random.Random(5)
    for x in (-1.35, 1.35):
        b.box((x, 0, 0.55), (0.11, 0.11, 1.1), "M_Timber")
        b.prism([(x - 0.055, 1.1), (x + 0.055, 1.1), (x, 1.16)], -0.055, 0.055, "M_Timber", axis="y")  # gable top
    for z, y in ((0.52, -0.085), (0.86, -0.085)):
        for seg in range(2):  # two split rails overlapping at the post
            x0, x1 = (-1.5, 0.05) if seg == 0 else (-0.05, 1.5)
            b.cyl((x0, y + rnd.uniform(-0.01, 0.01), z), (x1, y, z + rnd.uniform(-0.02, 0.02)),
                  0.042, 0.038, 6, "M_Timber", smooth=False)
    b.cyl((-1.5, 0.085, 0.69), (1.5, 0.085, 0.69), 0.04, 0.04, 6, "M_Timber", smooth=False)
    return b.finish()


def drystone_wall():
    b = Builder("SM_DrystoneWall_Section")
    rnd = random.Random(11)
    b.box((0, 0, 0.30), (2.96, 0.30, 0.50), "M_Stone")
    courses = [0.105, 0.325, 0.54]
    for ci, zc in enumerate(courses):
        for side, y, sub in ((1, 0.15, 1), (-1, -0.15, 0)):
            x = -1.5 + (0.0 if (ci + (side > 0)) % 2 == 0 else rnd.uniform(0.2, 0.35))
            while x < 1.5 - 0.1:
                w = min(rnd.uniform(0.40, 0.68), 1.5 - x)
                if 1.5 - (x + w) < 0.3:
                    w = 1.5 - x
                hz = rnd.uniform(0.095, 0.125)
                b.ico((x + w / 2, y + side * rnd.uniform(0.0, 0.03), zc + rnd.uniform(-0.01, 0.015)),
                      (w / 2 * 1.04, rnd.uniform(0.13, 0.17), hz), "M_Stone", sub=sub,
                      rot=rz(rnd.uniform(-0.08, 0.08)), amp=0.3, freq=1.6, sq=0.5,
                      seed=rnd.random() * 20, smooth=False)
                x += w
    for _ in range(46):  # small wedge/chinking stones on the visible faces
        side = rnd.choice((1, -1))
        b.ico((rnd.uniform(-1.45, 1.45), side * rnd.uniform(0.15, 0.19), rnd.choice((0.0, 0.215, 0.435)) + rnd.uniform(0.05, 0.12)),
              (rnd.uniform(0.05, 0.1), 0.06, rnd.uniform(0.04, 0.07)), "M_Stone", sub=0, rot=rz(rnd.uniform(0, 3)),
              amp=0.3, sq=0.55, seed=rnd.random() * 20, smooth=False)
    x = -1.5
    while x < 1.45:
        w = min(rnd.uniform(0.38, 0.55), 1.5 - x)
        b.ico((x + w / 2, rnd.uniform(-0.03, 0.03), 0.655), (w / 2, rnd.uniform(0.17, 0.2), 0.065), "M_Stone",
              sub=0, amp=0.3, freq=1.1, sq=0.6, seed=rnd.random() * 20, smooth=False)
        x += w
    return b.finish()


def flag_pole():
    b = Builder("SM_FlagPole_Red")
    b.cyl((0, 0, 0), (0, 0, 6.0), 0.045, 0.022, 10, "M_Steel")
    b.ico((0, 0, 6.03), (0.032, 0.032, 0.032), "M_Steel", sub=1)
    b.cyl((0, 0, 0), (0, 0, 0.15), 0.07, 0.07, 10, "M_Rubber")
    w, h, z0 = 1.2, 0.8, 5.05
    nx, ny = 12, 6
    def wave(x):
        return 0.07 * math.sin(x * 5.0 - 0.3) * (x / w)

    def P(i, j):
        x = 0.03 + w * i / nx
        return (x, wave(x), z0 + h * j / ny)
    vg = [[b.bm.verts.new(P(i, j)) for j in range(ny + 1)] for i in range(nx + 1)]
    for i in range(nx):
        for j in range(ny):
            b.quad((vg[i][j], vg[i + 1][j], vg[i + 1][j + 1], vg[i][j + 1]), "M_Cloth", (0, -1, 0))
    # plain 8-point star front (-Y) and back (+Y)
    cx, cz = 0.62, z0 + h / 2
    pts = []
    for k in range(16):
        r = 0.27 if k % 2 == 0 else 0.105
        a = math.pi * k / 8
        pts.append((cx + r * math.sin(a) * 1.0, cz + r * math.cos(a)))
    for side in (-1, 1):
        c = b.bm.verts.new((cx, wave(cx) + side * 0.008, cz))
        ring = [b.bm.verts.new((px, wave(px) + side * 0.008, pz)) for px, pz in pts]
        for k in range(16):
            b.quad((c, ring[k], ring[(k + 1) % 16]), "M_Snow", (0, side, 0), smooth=False)
    return b.finish()


def shrub(tag, seed, kind):
    """dwarf-pine mound: lumpy dome + radiating branch tufts, snow dusted on the up-facing faces."""
    b = Builder("SM_SnowShrub_" + tag)
    rnd = random.Random(seed)
    dome, ntuft, tuft, pitch, ring = {
        "A": ((0.42, 0.42, 0.36), 6, (0.30, 0.11, 0.10), (20, 45), 0.35),
        "B": ((0.50, 0.46, 0.17), 7, (0.32, 0.10, 0.07), (5, 18), 0.42),
        "C": ((0.27, 0.27, 0.52), 5, (0.26, 0.09, 0.08), (50, 75), 0.2)}[kind]
    zc = dome[2] * 0.85
    b.ico((0, 0, zc), dome, "M_Foliage", sub=2, amp=0.45, freq=4.0, seed=seed, snow=(0.55, 0.015))
    for _ in range(36):  # pine shoots
        u = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(0.05, 1))).normalized()
        p0 = Vector((u.x * dome[0], u.y * dome[1], zc + u.z * dome[2])) * 0.92
        p0.z = max(p0.z, 0.03)
        q = Vector((u.x * dome[0] * 0.8, u.y * dome[1] * 0.8, u.z * dome[2] * 1.2 + 0.4))
        b.cyl(p0, p0 + (u + Vector((0, 0, 0.3))).normalized() * rnd.uniform(0.08, 0.15), 0.028, 0.0, 5, "M_Foliage",
              smooth=False, cap=False)
    for k in range(ntuft):
        a = math.tau * k / ntuft + rnd.uniform(-0.3, 0.3)
        p = math.radians(rnd.uniform(*pitch))
        d = Vector((math.cos(a) * math.cos(p), math.sin(a) * math.cos(p), math.sin(p)))
        R = Matrix.Rotation(a, 3, "Z") @ Matrix.Rotation(-p, 3, "Y")
        s = rnd.uniform(0.85, 1.15)
        base = Vector((math.cos(a) * ring * 0.6, math.sin(a) * ring * 0.6, 0.06))
        ctr = base + d * tuft[0] * s
        ctr.z = max(ctr.z, tuft[2] * 0.9)
        b.ico(ctr, (tuft[0] * s, tuft[1] * s, tuft[2] * s), "M_Foliage", sub=1, rot=R, amp=0.5, freq=5.0,
              seed=rnd.random() * 9, snow=(0.55, 0.012))
        if k < 3:
            b.cyl(base * 0.4, base + d * tuft[0] * 0.8, 0.022, 0.012, 5, "M_Timber", smooth=False)
    return b.finish()


def shrub_card(tag, seed, kind):
    b = Builder("SM_SnowShrub_%s_LOD1" % tag)
    h, wd = {"A": (0.75, 0.9), "B": (0.55, 1.3), "C": (1.05, 0.7)}[kind]
    sil = [(-0.5, 0.0), (0.5, 0.0), (0.46, 0.38), (0.25, 0.85), (0.0, 1.0), (-0.25, 0.85), (-0.46, 0.38)]
    for ang in (0, math.pi / 3, 2 * math.pi / 3):
        vs = [b.bm.verts.new((u * wd * math.cos(ang), u * wd * math.sin(ang), 0.02 + w * h)) for u, w in sil]
        f = b.bm.faces.new(vs)
        f.material_index = ORDER.index("M_Foliage")
    return b.finish()


def snow_bank():
    b = Builder("SM_SnowBank_Edge")
    nx, ny = 20, 15
    L, W = 3.0, 1.5
    grid = []
    for i in range(nx + 1):
        row = []
        for j in range(ny + 1):
            x = -L / 2 + L * i / nx
            y = -W / 2 + W * j / ny
            u = j / ny
            prof = math.sin(math.pi * (u ** 0.75)) ** 1.1
            taper = math.sin(math.pi * i / nx) ** 0.6
            lump = 0.75 + 0.5 * (noise.noise(Vector((x * 1.8, y * 2.2, 3.1))) + 0.5)
            z = 0.55 * prof * taper * lump
            x += 0.05 * noise.noise(Vector((y * 2, x * 2, 7.0)))
            row.append(b.bm.verts.new((x, y, z)))
        grid.append(row)
    for i in range(nx):
        for j in range(ny):
            b.quad((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]), "M_Snow", (0, 0, 1))
    return b.finish()


def boulder():
    b = Builder("SM_Boulder_Snow")
    v = bmesh.ops.create_icosphere(b.bm, subdivisions=3, radius=1.0)["verts"]  # 320 tris
    for x in v:
        x.co = Vector([math.copysign(abs(k) ** 0.8, k) for k in x.co])
        x.co *= 1.0 + 0.30 * noise.noise(x.co * 1.4 + Vector((4, 2, 9)))
        x.co.z = max(x.co.z, -0.55)
    b.xform(v, (0, 0, 0), (0.95, 0.75, 0.62))
    mz = min(x.co.z for x in v)
    bmesh.ops.translate(b.bm, vec=(0, 0, -mz), verts=v)
    fs = b._set(v, "M_Stone", True)
    b.snow_top(fs, v, 0.42, 0.04, 3)
    return b.finish()


def ski_rack():
    b = Builder("SM_SkiRack")
    for x in (-1.0, 1.0):
        b.box((x, 0, 0.62), (0.10, 0.10, 1.24), "M_Timber")
        b.box((x, 0.0, 0.04), (0.12, 0.9, 0.08), "M_Timber")
        b.box((x, 0.28, 0.35), (0.07, 0.07, 0.75), "M_Timber", rot=Matrix.Rotation(0.5, 3, "X") @ Matrix.Identity(3))
    b.box((0, 0, 1.0), (2.1, 0.07, 0.09), "M_Timber")      # upper rail
    b.box((0, -0.02, 0.28), (2.1, 0.09, 0.07), "M_Timber")  # lower rail
    b.box((0, -0.065, 0.28), (2.0, 0.03, 0.05), "M_Rubber")  # foam lining
    b.box((0, -0.06, 1.0), (2.0, 0.03, 0.06), "M_Rubber")
    for i in range(12):
        x = -0.9 + 1.8 * i / 11
        b.cyl((x, -0.075, 1.05), (x, -0.075, 1.2), 0.012, 0.012, 6, "M_Steel")
        b.cyl((x, -0.075, 0.30), (x, -0.075, 0.46), 0.012, 0.012, 6, "M_Steel")
    return b.finish()


def bench():
    b = Builder("SM_Bench_Timber")
    L = 1.7
    for y in (-0.15, 0.0, 0.15):
        b.box((0, y, 0.44), (L, 0.12, 0.04), "M_Timber")
    for z in (0.68, 0.84):
        b.box((0, 0.27, z), (L, 0.04, 0.12), "M_Timber", rot=Matrix.Rotation(-0.18, 3, "X"))
    for x in (-0.72, 0.72):
        b.box((x, -0.18, 0.21), (0.06, 0.06, 0.42), "M_Timber")
        b.box((x, 0.22, 0.46), (0.06, 0.06, 0.92), "M_Timber", rot=Matrix.Rotation(-0.1, 3, "X"))
        b.box((x, 0.02, 0.38), (0.05, 0.46, 0.05), "M_Timber")
        b.box((x, 0.05, 0.62), (0.05, 0.50, 0.04), "M_Timber")
        for y, z in ((-0.18, 0.40), (0.23, 0.40)):
            b.cyl((x - 0.03, y, z), (x - 0.045, y, z), 0.016, 0.016, 8, "M_Steel")
    return b.finish()


def lantern_post():
    b = Builder("SM_Lantern_Post")
    b.cyl((0, 0, 0), (0, 0, 0.03), 0.13, 0.13, 12, "M_Steel")
    b.cyl((0, 0, 0.03), (0, 0, 0.5), 0.05, 0.04, 10, "M_Steel")
    b.cyl((0, 0, 0.5), (0, 0, 2.3), 0.035, 0.03, 10, "M_Steel")
    b.cyl((0, 0, 2.3), (0, 0, 2.33), 0.06, 0.06, 10, "M_Steel")
    zb, zt = 2.33, 2.65
    b.box((0, 0, (zb + zt) / 2), (0.15, 0.15, zt - zb - 0.02), "M_LanternGlass")
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box((sx * 0.085, sy * 0.085, (zb + zt) / 2), (0.02, 0.02, zt - zb), "M_Steel")
    b.cyl((0, 0, zt), (0, 0, zt + 0.14), 0.15, 0.015, 4, "M_Steel", smooth=False,
          cap=True)
    b.ico((0, 0, zt + 0.145), (0.025, 0.025, 0.025), "M_Steel", sub=1)
    return b.finish()


BUILDERS = [piste_marker, safety_net, fence_rail, drystone_wall, flag_pole, snow_bank, boulder,
            ski_rack, bench, lantern_post,
            lambda: shrub("A", 3, "A"), lambda: shrub("B", 8, "B"), lambda: shrub("C", 21, "C"),
            lambda: shrub_card("A", 3, "A"), lambda: shrub_card("B", 8, "B"), lambda: shrub_card("C", 21, "C")]


def tris(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    stats = {}
    for fn in BUILDERS:
        ob = fn()
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        path = os.path.join(OUT, ob.name + ".fbx")
        bpy.ops.export_scene.fbx(filepath=path, use_selection=True, apply_scale_options="FBX_SCALE_ALL",
                                 global_scale=1.0, mesh_smooth_type="FACE", add_leaf_bones=False)
        d = ob.dimensions
        stats[ob.name] = {"tris": tris(ob), "dims_m": [round(d.x, 3), round(d.y, 3), round(d.z, 3)],
                          "bytes": os.path.getsize(path),
                          "slots": [m.name for m in ob.data.materials]}
        print("EXPORT", ob.name, stats[ob.name])
    json.dump(stats, open(os.path.join(OUT, "stats.json"), "w"), indent=1)


# ------------------------------------------------------------------ preview
def preview_mat(name):
    """procedural look for the preview only (UE gets its own textured materials)."""
    m = bpy.data.materials.new(name + "_pv")
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    c, r, me = MATS[name]
    b.inputs["Base Color"].default_value = (*c, 1)
    b.inputs["Roughness"].default_value = r
    b.inputs["Metallic"].default_value = me
    if name == "M_LanternGlass":
        b.inputs["Emission Color"].default_value = (*c, 1)
        b.inputs["Emission Strength"].default_value = 3.0
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    nz = nt.nodes.new("ShaderNodeTexNoise")
    nt.links.new(tc.outputs["Object"], mp.inputs[0])
    nt.links.new(mp.outputs[0], nz.inputs["Vector"])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    nt.links.new(nz.outputs["Fac"], ramp.inputs[0])
    if name == "M_Stone":
        mp.inputs["Scale"].default_value = (6, 6, 6)
        nz.inputs["Detail"].default_value = 8
        ramp.color_ramp.elements[0].color = (0.16, 0.16, 0.17, 1)
        ramp.color_ramp.elements[1].color = (0.50, 0.50, 0.50, 1)
        nt.links.new(ramp.outputs[0], b.inputs["Base Color"])
    elif name == "M_Timber":
        mp.inputs["Scale"].default_value = (2, 40, 40)
        ramp.color_ramp.elements[0].color = (0.16, 0.08, 0.035, 1)
        ramp.color_ramp.elements[1].color = (0.40, 0.25, 0.12, 1)
        nt.links.new(ramp.outputs[0], b.inputs["Base Color"])
    elif name == "M_Foliage":
        mp.inputs["Scale"].default_value = (14, 14, 14)
        ramp.color_ramp.elements[0].color = (0.008, 0.04, 0.02, 1)
        ramp.color_ramp.elements[1].color = (0.04, 0.15, 0.05, 1)
        nt.links.new(ramp.outputs[0], b.inputs["Base Color"])
    elif name == "M_Snow":
        mp.inputs["Scale"].default_value = (18, 18, 18)
        bm = nt.nodes.new("ShaderNodeBump")
        bm.inputs["Strength"].default_value = 0.15
        nt.links.new(nz.outputs["Fac"], bm.inputs["Height"])
        nt.links.new(bm.outputs[0], b.inputs["Normal"])
        b.inputs["Subsurface Weight"].default_value = 0.2
        b.inputs["Subsurface Radius"].default_value = (0.6, 0.8, 1.0)
    return m


def snow_ground():
    bpy.ops.mesh.primitive_plane_add(size=300)
    g = bpy.context.object
    m = bpy.data.materials.new("ground")
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (0.5, 0.54, 0.6, 1)
    b.inputs["Roughness"].default_value = 0.6
    w = nt.nodes.new("ShaderNodeTexWave")
    w.inputs["Scale"].default_value = 9
    w.inputs["Distortion"].default_value = 2
    w.wave_type = "BANDS"
    w.bands_direction = "X"
    nz = nt.nodes.new("ShaderNodeTexNoise")
    nz.inputs["Scale"].default_value = 3
    mix = nt.nodes.new("ShaderNodeMath")
    mix.operation = "MULTIPLY_ADD"
    nt.links.new(w.outputs["Fac"], mix.inputs[0])
    mix.inputs[1].default_value = 0.6
    nt.links.new(nz.outputs["Fac"], mix.inputs[2])
    bm = nt.nodes.new("ShaderNodeBump")
    bm.inputs["Strength"].default_value = 0.25
    bm.inputs["Distance"].default_value = 0.02
    nt.links.new(mix.outputs[0], bm.inputs["Height"])
    nt.links.new(bm.outputs[0], b.inputs["Normal"])
    g.data.materials.append(m)
    return g


def scene_setup(sun_rot=(0.85, 0.0, 0.6)):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 48
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 960, 540
    sc.render.film_transparent = False
    sc.view_settings.view_transform = "Standard"; sc.view_settings.exposure = -1.6
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    nt = w.node_tree
    sky = nt.nodes.new("ShaderNodeTexSky")
    sky.sky_type = "MULTIPLE_SCATTERING"
    sky.sun_elevation = math.radians(32)
    sky.sun_rotation = math.radians(200)
    sky.sun_size = math.radians(1.0)
    sky.air_density = 1.2; sky.sun_intensity = 0.6
    nt.links.new(sky.outputs[0], nt.nodes["Background"].inputs[0])
    nt.nodes["Background"].inputs[1].default_value = 0.22
    snow_ground()


def load(name, loc=(0, 0, 0), rz_=0.0, scale=1.0):
    bpy.ops.import_scene.fbx(filepath=os.path.join(OUT, name + ".fbx"))
    ob = bpy.context.selected_objects[0]
    for s in ob.material_slots:
        base = s.material.name.split(".")[0]
        if base in MATS:
            s.material = preview_mat(base) if base + "_pv" not in bpy.data.materials else bpy.data.materials[base + "_pv"]
    ob.location = loc
    ob.rotation_euler = (0, 0, rz_)
    ob.scale = (scale,) * 3
    return ob


def cam(loc, target, lens=35):
    c = bpy.data.cameras.new("c")
    c.lens = lens
    o = bpy.data.objects.new("cam", c)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = o


def render(path):
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def preview(tag):
    # --- 1 staged piste edge
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene_setup()
    rnd = random.Random(2)
    for i in range(4):
        load("SM_DrystoneWall_Section", (-6.0, 4 + i * 2.95, 0), math.pi / 2)
    for i in range(3):
        load("SM_FenceRail_Timber", (-7.2, 6 + i * 3.0, 0.0), math.pi / 2)
    for y in (7, 20, 36):
        load("SM_PisteMarker_Blue", (-3.0, y, 0), math.pi / 2)
    for i in range(4):
        load("SM_SafetyNet_Orange_Section", (-3.6, 22 + i * 4.0, 0.1), math.pi / 2)
    load("SM_FlagPole_Red", (-9.0, 12, 0))
    for i, (t, x, y) in enumerate([("A", -5.0, 3.5), ("B", -4.8, 10.0), ("C", -6.2, 16.5), ("A", -4.9, 19),
                                   ("B", -5.2, 27), ("C", -5.0, 31)]):
        load("SM_SnowShrub_" + t, (x, y, 0), rnd.uniform(0, 6.28), rnd.uniform(0.9, 1.3))
    for i in range(6):
        load("SM_SnowBank_Edge", (-2.0, 3 + i * 2.9, 0), math.pi / 2 + (0.1 if i % 2 else -0.1))
    load("SM_Boulder_Snow", (-5.5, 24, 0), 1.0, 1.2)
    load("SM_Bench_Timber", (-4.2, 14.5, 0), math.pi / 2)
    load("SM_Lantern_Post", (-3.4, 12, 0))
    cam((1.2, -3.0, 1.55), (-4.0, 22, 1.5), 28)
    render(os.path.join(OUT, "preview_%s_1_piste_edge.png" % tag))
    # --- 2 lineup: structures
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene_setup()
    x = -5.2
    for nm, w in [("SM_PisteMarker_Blue", 0.9), ("SM_Lantern_Post", 0.9), ("SM_Bench_Timber", 2.0),
                  ("SM_SkiRack", 2.4), ("SM_FenceRail_Timber", 3.4)]:
        load(nm, (x, 0, 0), 0.0)
        x += w + 0.6
    load("SM_SafetyNet_Orange_Section", (0, 4.5, 0.0), 0.0)
    load("SM_DrystoneWall_Section", (-3.2, 4.5, 0.0), 0.0) if False else None
    load("SM_DrystoneWall_Section", (4.5, 4.5, 0.0), 0.0)
    load("SM_FlagPole_Red", (-6.0, 4.5, 0.0))
    cam((0.0, -15.0, 2.8), (0.0, 2.0, 2.2), 30)
    render(os.path.join(OUT, "preview_%s_2_structures.png" % tag))
    # --- 3 lineup: natural
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene_setup()
    for i, t in enumerate("ABC"):
        load("SM_SnowShrub_" + t, (-3.2 + i * 1.7, 0, 0))
        load("SM_SnowShrub_%s_LOD1" % t, (-3.2 + i * 1.7, 2.0, 0))
    load("SM_SnowBank_Edge", (2.8, 0.2, 0), 0.0)
    load("SM_Boulder_Snow", (5.5, 0.5, 0), 0.5)
    cam((1.2, -11.0, 2.0), (1.2, 1.0, 0.5), 35)
    render(os.path.join(OUT, "preview_%s_3_natural.png" % tag))


def closeup(tag):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene_setup()
    load("SM_PisteMarker_Blue", (0, 0, 0), 0.3)
    load("SM_FlagPole_Red", (-2.5, 3, 0), 0.0)
    load("SM_SafetyNet_Orange_Section", (3.0, 1.0, 0), 0.3)
    cam((0.5, -6.0, 1.9), (0.3, 0, 1.9), 40)
    render(os.path.join(OUT, "preview_%s_4_marker.png" % tag))


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else ["build"]
    if args[0] == "build":
        build()
    elif args[0] == "closeup":
        closeup(args[1])
    else:
        preview(args[1] if len(args) > 1 else "v1")





