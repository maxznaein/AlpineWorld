"""Blender 5.3: blender -b --factory-startup -P Tools/make_vento_smallbuildings.py -- [names|all] [render] [export] [v0 v1 v2] [close]
Builds the Vento small resort structures. Metres, origin at grade centre, front faces -Y.
Slots: M_Timber M_Stone M_Roof M_Metal M_Glass M_WindowLit M_Snow M_Rubber M_Cloth M_Paint_Red M_Paint_Yellow. UV0 in metres.
LOD1 (decimate 25%) for any mesh over 8k tris. FBX: FBX_SCALE_ALL."""
import bpy, sys, random, collections
from math import sin, cos, tan, radians, degrees, atan2, pi, sqrt
from mathutils import Matrix, Vector, Euler
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'SourceArt/Vento/SmallBuildings'
SLOTS = ['M_Timber', 'M_Stone', 'M_Roof', 'M_Metal', 'M_Glass', 'M_WindowLit', 'M_Snow', 'M_Rubber', 'M_Cloth', 'M_Paint_Red', 'M_Paint_Yellow']
TI, ST, RO, ME, GL, WL, SN, RU, CL, PR, PY = range(11)
FACES = {'+x': (4, 6, 7, 5), '-x': (0, 1, 3, 2), '+y': (2, 3, 7, 6), '-y': (0, 4, 5, 1), '+z': (1, 5, 7, 3), '-z': (0, 2, 6, 4)}
V = Vector

def rotm(rot):
    return Euler([radians(a) for a in rot], 'XYZ').to_matrix().to_4x4()

class Frame:
    def __init__(s, b, m): s.b, s.m = b, m
    def __enter__(s): s.b.stack.append(s.b.xf); s.b.xf = s.b.xf @ s.m
    def __exit__(s, *a): s.b.xf = s.b.stack.pop()

def orient_faces(b, start, centre):
    c = V(centre)
    for fi in range(start, len(b.f)):
        f = b.f[fi]
        pts = [V(b.v[i]) for i in f]
        n = V()
        for i in range(len(pts)):
            a, d = pts[i], pts[(i + 1) % len(pts)]
            n += V(((a.y - d.y) * (a.z + d.z), (a.z - d.z) * (a.x + d.x), (a.x - d.x) * (a.y + d.y)))
        if n.dot(sum(pts, V()) / len(pts) - c) < 0: b.f[fi] = tuple(reversed(f))

class B:
    def __init__(s, seed):
        s.v, s.f, s.m, s.sm = [], [], [], []
        s.xf = Matrix.Identity(4); s.stack = []; s.r = random.Random(seed)

    def frame(s, loc=(0, 0, 0), rot=(0, 0, 0)):
        return Frame(s, Matrix.Translation(tuple(loc) + (0,) * (3 - len(loc))) @ rotm(rot))

    def poly(s, mat, pts, smooth=False, out=None):
        g = [s.xf @ V(p) for p in pts]
        if out is not None:
            n = V()
            for i in range(len(g)):
                a, d = g[i], g[(i + 1) % len(g)]
                n += V(((a.y - d.y) * (a.z + d.z), (a.z - d.z) * (a.x + d.x), (a.x - d.x) * (a.y + d.y)))
            if n.dot(s.xf.to_3x3() @ V(out)) < 0: g.reverse()
        n0 = len(s.v); s.v += [tuple(p) for p in g]
        s.f.append(tuple(range(n0, n0 + len(g)))); s.m.append(mat); s.sm.append(smooth)

    def box(s, mat, c, sz, rot=None, skip=''):
        M = s.xf @ Matrix.Translation(c)
        if rot: M = M @ rotm(rot)
        hx, hy, hz = sz[0] / 2, sz[1] / 2, sz[2] / 2
        n = len(s.v)
        s.v += [tuple(M @ V((hx if i & 4 else -hx, hy if i & 2 else -hy, hz if i & 1 else -hz))) for i in range(8)]
        for k, q in FACES.items():
            if k in skip: continue
            s.f.append(tuple(n + i for i in q)); s.m.append(mat); s.sm.append(False)

    def cyl(s, mat, c, r, h, seg=8, r2=None, rot=None, smooth=False, caps=True, mx=None):
        """z-axis cylinder/cone centred on c. r2 = top radius (0 = cone)."""
        r2 = r if r2 is None else r2
        M = s.xf @ Matrix.Translation(c)
        if mx is not None: M = M @ mx
        if rot: M = M @ rotm(rot)
        n = len(s.v)
        for i in range(seg):
            a = 2 * pi * i / seg
            s.v.append(tuple(M @ V((cos(a) * r, sin(a) * r, -h / 2))))
        cone = r2 < 1e-6
        if cone: s.v.append(tuple(M @ V((0, 0, h / 2))))
        else:
            for i in range(seg):
                a = 2 * pi * i / seg
                s.v.append(tuple(M @ V((cos(a) * r2, sin(a) * r2, h / 2))))
        add = lambda q: (s.f.append(tuple(q)), s.m.append(mat), s.sm.append(smooth))
        for i in range(seg):
            j = (i + 1) % seg
            add((n + i, n + j, n + seg) if cone else (n + i, n + j, n + seg + j, n + seg + i))
        if caps:
            add(tuple(reversed(range(n, n + seg))))
            if not cone: add(tuple(range(n + seg, n + 2 * seg)))

    def rod(s, mat, p0, p1, r, seg=6, r2=None, caps=True, smooth=False):
        p0, p1 = V(p0), V(p1); d = p1 - p0
        if d.length < 1e-5: return
        mx = V((0, 0, 1)).rotation_difference(d.normalized()).to_matrix().to_4x4()
        s.cyl(mat, tuple((p0 + p1) / 2), r, d.length, seg, r2, mx=mx, caps=caps, smooth=smooth)

    def prism(s, mat, outline, y0, y1):
        """outline (x,z) CCW seen from -y, extruded y0..y1 (y0 = front)."""
        k = len(outline)
        s.poly(mat, [(x, y0, z) for x, z in outline], out=(0, -1, 0))
        s.poly(mat, [(x, y1, z) for x, z in reversed(outline)], out=(0, 1, 0))
        for i in range(k):
            a, c = outline[i], outline[(i + 1) % k]
            s.poly(mat, [(a[0], y0, a[1]), (a[0], y1, a[1]), (c[0], y1, c[1]), (c[0], y0, c[1])])

    def blob(s, mat, c, r, seg=7, rings=3, smooth=True):
        rr = s.r
        pts = [(0, 0, -r[2])]
        for j in range(1, rings):
            ph = -pi / 2 + pi * j / rings
            for i in range(seg):
                th = 2 * pi * i / seg + j
                k = 1 + rr.uniform(-.12, .12)
                pts.append((cos(ph) * cos(th) * r[0] * k, cos(ph) * sin(th) * r[1] * k, sin(ph) * r[2] * k))
        pts.append((0, 0, r[2]))
        n = len(s.v); f0 = len(s.f)
        s.v += [tuple(s.xf @ (V(c) + V(p))) for p in pts]
        top = len(pts) - 1
        add = lambda *q: (s.f.append(tuple(n + i for i in q)), s.m.append(mat), s.sm.append(smooth))
        for i in range(seg):
            i2 = (i + 1) % seg
            add(0, 1 + i2, 1 + i)
            for j in range(rings - 2):
                a, b2 = 1 + j * seg, 1 + (j + 1) * seg
                add(a + i, a + i2, b2 + i2, b2 + i)
            l = 1 + (rings - 2) * seg
            add(top, l + i, l + i2)
        orient_faces(s, f0, tuple(s.xf @ V(c)))

    def tris(s): return sum(len(f) - 2 for f in s.f)

# ------------------------------------------------------------------ components
def snow(b, o, u, v, th=.12, amp=.03, res=.25, seed=0, droop=(1, 1, 1, 1), fade=False, pf=.14):
    """lumpy snow blanket over the parallelogram o,u,v (u x v must point up). droop flags = which edges roll down."""
    o, u, v = V(o), V(u), V(v); n = u.cross(v).normalized()
    nu = max(2, min(70, int(u.length / res) + 1)); nv = max(2, min(70, int(v.length / res) + 1))
    rr = random.Random(seed * 131 + len(b.v)); ph1, ph2 = rr.uniform(0, 6.28), rr.uniform(0, 6.28)
    f0 = len(b.f); n0 = len(b.v); G = lambda p: tuple(b.xf @ p)
    for j in range(nv + 1):
        for i in range(nu + 1):
            s_, t_ = i / nu, j / nv
            dist = min(s_ * u.length if droop[0] else 9, (1 - s_) * u.length if droop[1] else 9,
                       t_ * v.length if droop[2] else 9, (1 - t_) * v.length if droop[3] else 9)
            pr = sin(min(1, dist / pf) * pi / 2)
            nz = .5 * sin(s_ * u.length * 6 + ph1) * cos(t_ * v.length * 5 + ph2) + rr.uniform(-.5, .5) * .6
            if fade: nz *= sin(pi * s_)
            h = th * (.2 + .8 * pr) + amp * nz * (.3 + .7 * pr)
            b.v.append(G(o + u * s_ + v * t_ + n * h))
    idx = lambda i, j: n0 + j * (nu + 1) + i
    add = lambda q: (b.f.append(tuple(q)), b.m.append(SN), b.sm.append(True))
    for j in range(nv):
        for i in range(nu): add((idx(i, j), idx(i + 1, j), idx(i + 1, j + 1), idx(i, j + 1)))
    def skirt(pairs, flag):
        if not flag: return
        base = []
        for a in pairs:
            p = V(b.xf.inverted() @ V(b.v[a])); p = p - n * (p - o).dot(n) - n * .03
            # drop straight down onto the base plane (o + plane through o with normal n)
            b.v.append(G(p)); base.append(len(b.v) - 1)
        for k in range(len(pairs) - 1): add((pairs[k], pairs[k + 1], base[k + 1], base[k]))
    skirt([idx(i, 0) for i in range(nu + 1)], droop[2]); skirt([idx(i, nv) for i in range(nu + 1)], droop[3])
    skirt([idx(0, j) for j in range(nv + 1)], droop[0]); skirt([idx(nu, j) for j in range(nv + 1)], droop[1])
    orient_faces(b, f0, tuple(b.xf @ (o + (u + v) / 2 - n * (th * 3 + .08))))

def drift(b, x0, x1, y0, y1, th=.22, amp=.05, seed=0, res=.3, droop=(1, 1, 1, 1)):
    snow(b, (x0, y0, 0), (x1 - x0, 0, 0), (0, y1 - y0, 0), th, amp, res, seed, droop, pf=.5)

def icicles(b, x0, x1, y, z, n, seed=0, big=.3):
    rr = random.Random(seed)
    for i in range(n):
        x = x0 + (x1 - x0) * (i + rr.uniform(.1, .9)) / n; h = rr.uniform(.08, big); r = rr.uniform(.012, .03)
        b.cyl(GL, (x, y + rr.uniform(-.02, .02), z - h / 2), r, h, 5, r2=0, rot=(180, 0, 0), caps=False)

def stone_wall(b, length, z0, z1, coarse=False, dep=(.04, .09), seed=0, bw=.03):
    """local frame: wall plane y=0, outward -y. ST core + bevelled frustum blocks."""
    r = b.r
    b.box(ST, (0, .08, (z0 + z1) / 2), (length, .16, z1 - z0), skip='-z+z')
    ch = (.3, .45) if coarse else (.24, .36)
    cl = (.7, 1.3) if coarse else (.5, .95)
    z = z0
    while z < z1 - .05:
        h = min(r.uniform(*ch), z1 - z)
        if z1 - z - h < .12: h = z1 - z
        x0 = -length / 2
        while x0 < length / 2 - .02:
            x1 = min(x0 + r.uniform(*cl), length / 2)
            if length / 2 - x1 < .3: x1 = length / 2
            d = r.uniform(*dep)
            xa, xb, za, zb = x0 + .015, x1 - .015, z + .015, z + h - .015
            c = [(xa, za), (xb, za), (xb, zb), (xa, zb)]
            f = [(xa + bw, za + bw), (xb - bw, za + bw), (xb - bw, zb - bw), (xa + bw, zb - bw)]
            b.poly(ST, [(x, -d, zz) for x, zz in f])
            for i in range(4):
                j = (i + 1) % 4
                b.poly(ST, [(f[i][0], -d, f[i][1]), (c[i][0], 0, c[i][1]), (c[j][0], 0, c[j][1]), (f[j][0], -d, f[j][1])])
            x0 = x1
        z += h

def sides(cx, cy, W, D):
    return {'f': ((cx, cy - D / 2, 0), 0, W), 'b': ((cx, cy + D / 2, 0), 180, W), 'r': ((cx + W / 2, cy, 0), 90, D), 'l': ((cx - W / 2, cy, 0), -90, D)}

def planks(b, L, z0, z1, mat=TI, row=.17, dep=.05, core=True):
    """horizontal board siding with real per-board geometry (random butt joints, depth variance)."""
    rr = b.r
    if core: b.box(mat, (0, .06, (z0 + z1) / 2), (L, .12, z1 - z0), skip='-z+z')
    z = z0
    while z < z1 - .02:
        h = min(row, z1 - z)
        if z1 - z - h < .06: h = z1 - z
        x = -L / 2
        while x < L / 2 - .01:
            x1 = min(x + rr.uniform(1.0, 2.2), L / 2)
            if L / 2 - x1 < .4: x1 = L / 2
            d = dep * rr.uniform(.8, 1.15)
            b.box(mat, ((x + x1) / 2, -d / 2, z + h / 2), (x1 - x - .006, d, h - .008), skip='+y')
            x = x1
        z += h

def vboards(b, L, z0, z1, mat=TI, pitch=.17):
    n = max(2, round(L / pitch)); w = L / n
    b.box(mat, (0, .06, (z0 + z1) / 2), (L, .12, z1 - z0), skip='-z+z')
    for i in range(n):
        x = -L / 2 + w * (i + .5); d = .032 * b.r.uniform(.85, 1.15)
        b.box(mat, (x, -d / 2, (z0 + z1) / 2), (w - .008, d, z1 - z0), skip='+y')
        if i: b.box(mat, (x - w / 2, -.04, (z0 + z1) / 2), (.05, .03, z1 - z0), skip='+y')

def walls(b, cx, cy, W, D, z0, z1, fn, which='fbrl', post=.15):
    for k in which:
        loc, rz, L = sides(cx, cy, W, D)[k]
        with b.frame(loc, (0, 0, rz)): fn(b, L, z0, z1, k)
    for sx in (-1, 1):
        for sy in (-1, 1): b.box(TI, (cx + sx * W / 2, cy + sy * D / 2, (z0 + z1) / 2), (post, post, z1 - z0 + .02), skip='-z')

def win(b, x, z, w, h, dp=.05, shut=0, mull=(1, 1), sill=True, mat=WL):
    fw = .06
    b.box(mat, (x, -dp - .01, z), (w, .02, h), skip='+x-x+z-z+y')
    for sz_, zz in ((1, z + h / 2 + fw / 2), (-1, z - h / 2 - fw / 2)): b.box(TI, (x, -dp - .035, zz), (w + 2 * fw, .07, fw))
    for sx in (-1, 1): b.box(TI, (x + sx * (w / 2 + fw / 2), -dp - .035, z), (fw, .07, h))
    if mull[0]: b.box(TI, (x, -dp - .03, z), (.03, .05, h))
    if mull[1]: b.box(TI, (x, -dp - .03, z), (w, .05, .03))
    if sill:
        b.box(TI, (x, -dp - .075, z - h / 2 - fw - .02), (w + .22, .13, .04))
        snow(b, (x - w / 2 - .11, -dp - .14, z - h / 2 - fw), (w + .22, 0, 0), (0, .13, 0), .045, .01, .09, seed=int(x * 10 + z * 7), droop=(1, 1, 1, 0))
    if shut:
        for sx in (-1, 1):
            b.box(TI, (x + sx * (w / 2 + fw + shut / 2), -dp - .03, z), (shut, .035, h + 2 * fw))
            for k in range(3): b.box(TI, (x + sx * (w / 2 + fw + shut / 2), -dp - .05, z + (k - 1) * h * .38), (shut * .9, .015, .03))

def door(b, x, w, h, dp=.05, snowstep=True, arch=False):
    n = max(3, round(w / .14)); bw = w / n
    for i in range(n): b.box(TI, (x - w / 2 + bw * (i + .5), -dp - .025, h / 2), (bw - .008, .04, h), skip='+y')
    for zz in (.22, h - .22): b.box(TI, (x, -dp - .055, zz), (w, .03, .13))
    b.box(TI, (x, -dp - .06, h / 2), (.1, .025, sqrt(w * w + (h - .44) ** 2)), rot=(0, -(90 - degrees(atan2(h - .44, w))), 0))
    for sx in (-1, 1): b.box(TI, (x + sx * (w / 2 + .05), -dp - .04, h / 2 + .03), (.1, .08, h + .06))
    b.box(TI, (x, -dp - .04, h + .08), (w + .3, .09, .12))
    b.box(ME, (x + w / 2 - .12, -dp - .09, h * .5), (.025, .02, .16)); b.rod(ME, (x + w / 2 - .12, -dp - .06, h * .5), (x + w / 2 - .12, -dp - .13, h * .5), .014)
    b.box(TI, (x, -dp - .22, .06), (w + .3, .4, .12))
    if snowstep: snow(b, (x - w / 2 - .15, -dp - .42, .12), (w + .3, 0, 0), (0, .4, 0), .06, .015, .1, seed=int(x * 9), droop=(1, 1, 1, 1))

def gable(b, cx, cy, ze, L, hw, pitch, oh=(.5, .5), ohe=.4, th=.08, rmat=RO, sth=.17, seed=1, ends=True, endmat=TI, ice=True, amp=.045, res=.24):
    """gable roof, ridge along x, walls end at cx+-L/2. Returns ridge z."""
    tn = tan(radians(pitch)); zr = ze + hw * tn; Lr = L + 2 * ohe
    for side in (-1, 1):
        ohs = oh[0] if side < 0 else oh[1]
        run = (hw + ohs) / cos(radians(pitch))
        with b.frame((cx, cy, zr), (-pitch, 0, 0) if side > 0 else (-pitch, 0, 180)):
            b.box(rmat, (0, run / 2 - .02, -th / 2), (Lr, run + .08, th))
            b.box(TI, (0, run, -th * .8), (Lr, .045, th * 2.2))
            for sx in (-1, 1): b.box(TI, (sx * (Lr / 2), run / 2, -th * .4), (.05, run + .06, th * 1.6))
            for k in range(int(Lr / .55) + 1):   # standing-seam / shingle ribs
                b.box(rmat, (-Lr / 2 + .15 + k * .55, run / 2, .012), (.03, run - .06, .025))
            snow(b, (-Lr / 2 + .06, -.14, 0), (Lr - .12, 0, 0), (0, run + .14 - .05, 0), sth, amp, res, seed + side * 3, droop=(1, 1, 0, 1), pf=.16)
        if ice: icicles(b, cx - L / 2, cx + L / 2, cy + side * (hw + ohs), ze - ohs * tn - th, int(L * 2.2), seed + side, .28)
    b.cyl(SN, (cx, cy, zr + .04), .15, Lr - .1, 6, rot=(0, 90, 0), smooth=True)
    if ends:
        for e in (-1, 1):
            with b.frame((cx + e * L / 2, cy, ze)):
                b.poly(endmat, [(0, -hw, 0), (0, hw, 0), (0, 0, hw * tn)], out=(e, 0, 0))
                y = -hw + .1
                while y < hw - .05:
                    hh = (hw - abs(y)) * tn - .03
                    if hh > .05: b.box(endmat, (e * .03, y, hh / 2), (.04, .145, hh), skip='-x' if e < 0 else '+x')
                    y += .16
    return zr

def mono(b, cx, cy, z, L, D, pitch, oh=(.4, .3), ohe=.3, th=.07, sth=.15, seed=1, ice=True):
    """mono-pitch roof rising toward +y. z = eave height at y = cy - D/2."""
    run = (D + oh[0] + oh[1]) / cos(radians(pitch)); Lr = L + 2 * ohe
    with b.frame((cx, cy - D / 2 - oh[0], z - oh[0] * tan(radians(pitch))), (pitch, 0, 0)):
        b.box(RO, (0, run / 2, -th / 2), (Lr, run, th))
        b.box(TI, (0, .0, -th * .8), (Lr, .045, th * 2.2))
        for k in range(int(Lr / .55) + 1): b.box(RO, (-Lr / 2 + .15 + k * .55, run / 2, .012), (.03, run - .06, .025))
        snow(b, (-Lr / 2 + .06, .0, 0), (Lr - .12, 0, 0), (0, run - .03, 0), sth, .04, .22, seed, droop=(1, 1, 1, 1))
    if ice: icicles(b, cx - L / 2, cx + L / 2, cy - D / 2 - oh[0], z - oh[0] * tan(radians(pitch)) - th, int(L * 2), seed, .22)

def chimney(b, x, y, z0, z1, w=.5, seed=0):
    for k in 'fbrl':
        loc, rz, L = sides(x, y, w, w)[k]
        with b.frame((loc[0], loc[1], 0), (0, 0, rz)): stone_wall(b, L, z0, z1, seed=seed)
    b.box(ST, (x, y, z1 + .04), (w + .14, w + .14, .08)); b.box(ME, (x, y, z1 + .2), (w * .6, w * .6, .3), skip='-z')
    snow(b, (x - w / 2 - .07, y - w / 2 - .07, z1 + .08), (w + .14, 0, 0), (0, w + .14, 0), .09, .02, .1, seed + 1)

def lamp(b, x, z, dp=.05):
    b.box(ME, (x, -dp - .04, z + .13), (.14, .08, .04)); b.box(WL, (x, -dp - .06, z), (.1, .08, .2)); b.box(ME, (x, -dp - .04, z - .12), (.12, .08, .03))
    for sx in (-1, 1): b.box(ME, (x + sx * .055, -dp - .06, z), (.012, .09, .22))

def rope(b, p0, p1, sag, r, mat=CL, n=8):
    p0, p1 = V(p0), V(p1); prev = p0
    for i in range(1, n + 1):
        t = i / n; p = p0 + (p1 - p0) * t - V((0, 0, sag * 4 * t * (1 - t)))
        b.rod(mat, prev, p, r, 5, smooth=True); prev = p

def finish(b, name, mats_fn):
    me = bpy.data.meshes.new(name)
    me.from_pydata(b.v, [], b.f)
    me.validate()
    for pi_, p in enumerate(me.polygons): p.material_index = b.m[pi_]; p.use_smooth = b.sm[pi_]
    me.update()
    uv = me.uv_layers.new(name='UVMap')
    for p in me.polygons:
        n = p.normal
        t = V((1, 0, 0)) if abs(n.x) < .7 else V((0, 1, 0))
        bt = n.cross(t).normalized()
        if bt.z < -.001: bt = -bt
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            uv.data[li].uv = (co.dot(t), co.dot(bt))
    mats_fn(me)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    md = ob.modifiers.new('bv', 'BEVEL'); md.width = .007; md.segments = 1; md.limit_method = 'ANGLE'; md.angle_limit = radians(75)
    bpy.ops.object.modifier_apply(modifier='bv')
    return ob

# ------------------------------------------------------------------ materials (preview look only; UE binds its own M_* graphs)
PAL = {'M_Timber': ((.2, .115, .055), (.43, .25, .12)), 'M_Stone': ((.4, .37, .32), (.66, .62, .55)), 'M_Roof': ((.07, .07, .08), (.15, .14, .15)),
       'M_Metal': ((.28, .29, .31), 0), 'M_Glass': ((.16, .24, .3), 0), 'M_WindowLit': ((1, .5, .17), (1, .72, .35)),
       'M_Rubber': ((.02, .02, .022), 0), 'M_Cloth': ((.82, .8, .74), (.95, .93, .88)), 'M_Paint_Red': ((.55, .03, .02), 0), 'M_Paint_Yellow': ((.9, .62, .02), 0)}

def make_materials():
    mats = []
    for name in SLOTS:
        m = bpy.data.materials.new(name); m.use_nodes = True
        t = m.node_tree; N = t.nodes; Lk = t.links; bs = N['Principled BSDF']
        uvn = N.new('ShaderNodeUVMap'); uvn.uv_map = 'UVMap'
        def mp(scale):
            mn = N.new('ShaderNodeMapping'); mn.inputs['Scale'].default_value = scale
            Lk.new(uvn.outputs[0], mn.inputs[0]); return mn.outputs[0]
        def ramp(fac, a, c):
            cr = N.new('ShaderNodeValToRGB')
            cr.color_ramp.elements[0].color = (*a, 1); cr.color_ramp.elements[1].color = (*c, 1)
            Lk.new(fac, cr.inputs[0]); return cr.outputs[0]
        def noise(scale, detail=6, v=(1, 1, 1)):
            n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 1; n.inputs['Detail'].default_value = detail
            Lk.new(mp((scale * v[0], scale * v[1], scale * v[2])), n.inputs['Vector']); return n.outputs['Fac']
        def bump(fac, dist, strength=1.0):
            bp = N.new('ShaderNodeBump'); bp.inputs['Distance'].default_value = dist; bp.inputs['Strength'].default_value = strength
            Lk.new(fac, bp.inputs['Height']); Lk.new(bp.outputs[0], bs.inputs['Normal'])
        if name == 'M_Snow':
            bs.inputs['Base Color'].default_value = (.8, .85, .92, 1); bs.inputs['Roughness'].default_value = .55
            bs.inputs['Subsurface Weight'].default_value = .25; bs.inputs['Subsurface Radius'].default_value = (.5, .7, 1.0)
            bump(noise(9, 5), .09, 1.0)
        else:
            a, c = PAL[name]
            if name == 'M_Stone':
                vo = N.new('ShaderNodeTexVoronoi'); Lk.new(mp((2.2, 2.2, 2.2)), vo.inputs['Vector'])
                mix = N.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs[0].default_value = .5
                Lk.new(ramp(noise(5), a, c), mix.inputs[6]); bw = N.new('ShaderNodeRGBToBW'); Lk.new(vo.outputs['Color'], bw.inputs[0]); Lk.new(bw.outputs[0], mix.inputs[7])
                Lk.new(mix.outputs[2], bs.inputs['Base Color']); bs.inputs['Roughness'].default_value = .9; bump(noise(14), .03, .8)
            elif name == 'M_Timber':
                g = noise(1, 5, (.9, 16, 1)); Lk.new(ramp(g, a, c), bs.inputs['Base Color']); bs.inputs['Roughness'].default_value = .7; bump(g, .01, .6)
            elif name == 'M_Roof':
                Lk.new(ramp(noise(3, 3), a, c), bs.inputs['Base Color']); bs.inputs['Roughness'].default_value = .5; bs.inputs['Metallic'].default_value = .5
            elif name == 'M_Cloth':
                Lk.new(ramp(noise(40, 3), a, c), bs.inputs['Base Color']); bs.inputs['Roughness'].default_value = .85
            elif name == 'M_Glass':
                bs.inputs['Base Color'].default_value = (*a, 1); bs.inputs['Roughness'].default_value = .02
                bs.inputs['Coat Weight'].default_value = 1.0; bs.inputs['Alpha'].default_value = .45
            elif name == 'M_WindowLit':
                Lk.new(ramp(noise(.7, 2), a, c), bs.inputs['Emission Color']); bs.inputs['Emission Strength'].default_value = 4.0 if DUSK else 1.1
                bs.inputs['Base Color'].default_value = (0, 0, 0, 1)
            elif name == 'M_Metal':
                bs.inputs['Base Color'].default_value = (*a, 1); bs.inputs['Metallic'].default_value = .85; bs.inputs['Roughness'].default_value = .4
            elif name == 'M_Rubber':
                bs.inputs['Base Color'].default_value = (*a, 1); bs.inputs['Roughness'].default_value = .85
            else:  # paints
                bs.inputs['Base Color'].default_value = (*a, 1); bs.inputs['Roughness'].default_value = .5
        mats.append(m)
    return mats

# ------------------------------------------------------------------ builders
def planked(b, L, z0, z1, k): planks(b, L, z0, z1)
def plinth(b, cx, cy, W, D, h, seed=0):
    walls(b, cx, cy, W, D, -.05, h, lambda bb, L, a, c, k: stone_wall(bb, L, a, c, seed=seed + ord(k)), post=.01)

def ticket_hut(b):
    W, D, H = 3.2, 2.4, 2.45
    plinth(b, 0, 0, W, D, .25, 1)
    walls(b, 0, 0, W, D, .25, H, planked)
    zr = gable(b, 0, 0, H, W, D / 2, 24, oh=(.7, .5), ohe=.45, seed=2)
    with b.frame((0, -D / 2)):   # front: two sliding windows, counter, sign
        for x in (-.8, .8):
            win(b, x, 1.62, 1.05, .78, sill=False, mull=(0, 0))
            for zz in (1.62 + .39 + .05, 1.62 - .39 - .05): b.box(ME, (x, -.12, zz), (1.2, .05, .035))
            b.box(GL, (x + (.28 if x < 0 else -.28), -.14, 1.62), (.55, .012, .78), skip='+x-x+z-z+y')   # sliding leaf
            b.box(ME, (x + (.0 if x < 0 else -.0), -.15, 1.62), (.025, .02, .78))
        b.box(TI, (0, -.24, 1.14), (3.1, .42, .06)); b.box(TI, (0, -.43, 1.1), (3.1, .04, .12))
        for x in (-1.3, 0, 1.3): b.box(TI, (x, -.12, .98), (.07, .24, .24), rot=(0, 0, 0)); b.rod(TI, (x, -.1, .86), (x, -.34, 1.1), .025)
        snow(b, (-1.5, -.45, 1.17), (3.0, 0, 0), (0, .42, 0), .06, .02, .12, 7, droop=(1, 1, 1, 0))
        b.box(TI, (0, -.1, 2.02), (2.4, .1, .52)); b.box(PY, (0, -.16, 2.02), (2.24, .03, .38), skip='+y')
        for sx in (-1, 1): b.box(ME, (sx * .9, -.14, 2.3), (.05, .06, .08))
        lamp(b, -1.45, 1.9); lamp(b, 1.45, 1.9)
    with b.frame((W / 2, 0, 0), (0, 0, 90)):   # right: door
        door(b, 0, .85, 1.85); lamp(b, .75, 1.9)
    with b.frame((-W / 2, 0, 0), (0, 0, -90)): win(b, 0, 1.5, .8, .7, shut=.3)
    chimney(b, -1.0, .55, 2.0, 3.55, .42, 3)
    drift(b, -2.2, 2.2, -2.2, -D / 2 + .03, .26, .05, 11, droop=(1, 1, 1, 0)); drift(b, -2.2, -W / 2 + .03, -1.4, 1.5, .24, .05, 12); drift(b, W / 2 - .03, 2.4, -1.4, 1.9, .24, .05, 13)
    b.box(TI, (-1.75, .1, .4), (.4, .8, .8))   # a firewood crate
    for i in range(4): b.cyl(TI, (-1.75 + (i % 2) * .15 - .08, .1 - .2 + i * .13, .88), .05, .38, 7, rot=(0, 90, 0))

def patrol_hut(b):
    W, D, H = 4.6, 3.4, 2.7
    plinth(b, 0, 0, W, D, .3, 5)
    walls(b, 0, 0, W, D, .3, H, planked)
    gable(b, 0, 0, H, W, D / 2, 22, oh=(1.3, .55), ohe=.5, seed=3, sth=.14)
    for sx in (-1, 1):   # porch posts + deck
        b.box(TI, (sx * (W / 2 - .1), -D / 2 - 1.2, 1.12), (.18, .18, 2.0)); b.box(TI, (sx * (W / 2 - .1), -D / 2 - 1.2, 2.14), (.24, .24, .1))
    b.box(TI, (0, -D / 2 - .7, .1), (W - .1, 1.5, .2), skip='-z')
    for k in range(9): b.box(TI, (0, -D / 2 - 1.4 + k * .17, .205), (W - .12, .155, .022))
    snow(b, (-W / 2 + .1, -D / 2 - 1.6, .22), (W - .2, 0, 0), (0, .35, 0), .06, .02, .12, 4, droop=(0, 0, 1, 0))
    with b.frame((0, -D / 2)):
        door(b, .95, .95, 1.95, snowstep=False); win(b, -1.35, 1.5, 1.15, 1.0, shut=.3)
        lamp(b, 1.85, 1.9)
        b.box(TI, (-.2, -.1, 2.22), (2.1, .1, .5)); b.box(PR, (-.2, -.16, 2.22), (1.94, .03, .36), skip='+y')   # blank red sign (no cross)
        for sx in (-1, 1): b.rod(ME, (-.2 + sx * .8, -.1, 2.47), (-.2 + sx * .8, -.1, 2.6), .012)
        # stretcher rack: wall brackets + rails + rescue sled
        for zz in (.78, 1.22): b.box(TI, (-.65, -.12, zz), (1.0, .05, .05)); [b.box(TI, (x, -.09, zz - .05), (.05, .1, .1)) for x in (-1.05, -.25)]
        # rescue sled (red), lying in rack
        b.box(PR, (-.65, -.24, 1.02), (.62, .12, 1.7)); b.box(PR, (-.65, -.35, 1.02), (.5, .12, 1.65))
        b.box(CL, (-.65, -.43, 1.02), (.44, .02, 1.55)); [b.box(CL, (-.65, -.45, 1.02 + k * .4), (.5, .03, .04)) for k in (-1, 0, 1)]
        for zz in (.2, 1.84): b.rod(ME, (-.95, -.3, zz), (-.35, -.3, zz), .018)
    with b.frame((W / 2, 0, 0), (0, 0, 90)): win(b, 0, 1.5, 1.0, .9, shut=.28)
    with b.frame((-W / 2, 0, 0), (0, 0, -90)): win(b, .6, 1.5, 1.0, .9, shut=.28); win(b, -.9, 1.5, 1.0, .9, shut=.28)
    with b.frame((0, D / 2, 0), (0, 0, 180)): win(b, 0, 1.5, 1.2, .9, shut=.3)
    chimney(b, 1.6, .9, 2.2, 4.0, .5, 8)
    drift(b, -3.3, 3.3, -D / 2 - 2.8, -D / 2 - 1.55, .26, .05, 21); drift(b, -3.3, -W / 2 + .03, -2, 2.4, .26, .05, 22); drift(b, W / 2 - .03, 3.3, -2, 2.4, .26, .05, 23); drift(b, -3.3, 3.3, D / 2 - .03, D / 2 + 1.2, .26, .05, 24)
    for k in range(2): b.box((PY, PR)[k], (2.0 + k * .2, -D / 2 - 1.2, .85), (.07, .02, 1.5), rot=(-8, 0, 12))   # skis leaning

def ski_depot(b):
    W, D, H = 6.0, 3.0, 2.6
    for k in range(18): b.box(TI, (0, -D / 2 - .1 + k * .17 + .09, .06), (W + .3, .155, .1))
    b.box(TI, (0, 0, .0), (W + .2, D + .1, .02))
    px = (-2.8, 0, 2.8)
    for x in px:
        for y in (-D / 2 + .1, D / 2 - .1): b.box(TI, (x, y, H / 2 + .06), (.17, .17, H - .1))
    for y in (-D / 2 + .1, D / 2 - .1): b.box(TI, (0, y, H + .03), (W + .1, .16, .22))
    for x in px: b.box(TI, (x, 0, H + .03), (.15, D, .2))
    for x in (-2.8, 2.8):
        for y in (-1, 1): b.rod(TI, (x, y * (D / 2 - .1), 1.9), (x * .86, y * (D / 2 - .1), H), .045)
    with b.frame((0, D / 2 - .02), (0, 0, 180)): vboards(b, W - .1, .1, H - .1, pitch=.19)   # back wall
    with b.frame((W / 2 - .02, 0, 0), (0, 0, 90)): vboards(b, D - .1, .1, 1.3, pitch=.19)   # low side wall
    gable(b, 0, 0, H + .14, W, D / 2, 20, oh=(.55, .55), ohe=.45, seed=5, ends=True)
    # ski racks on back wall
    for z in (.32, 1.35):
        b.box(TI, (0, D / 2 - .17, z), (W - .3, .09, .09))
        for x in [-W / 2 + .35 + i * .21 for i in range(int((W - .7) / .21) + 1)]: b.box(TI, (x, D / 2 - .17, z + .06), (.03, .1, .06))
    r = b.r; cols = [PR, PY, ME, TI, PR, CL, PY]
    for i in range(int((W - .7) / .13) + 1):
        x = -W / 2 + .35 + i * .13
        b.box(cols[r.randrange(len(cols))], (x, D / 2 - .17 - .02 * (i % 2), .98 + r.uniform(-.05, .02)), (.065, .018, 1.75 - r.uniform(0, .1)), rot=(r.uniform(-1.5, 1.5), 0, r.uniform(-1, 1)))
        b.box(ME, (x, D / 2 - .17, 1.0), (.04, .02, .06))
    for x in (-1.5, 1.5):   # benches + boot tray
        b.box(TI, (x, -D / 2 + .55, .46), (1.7, .34, .07)); [b.box(TI, (x + s * .7, -D / 2 + .55, .22), (.08, .3, .44)) for s in (-1, 1)]
        b.box(TI, (x, -D / 2 + .15, .08), (1.5, .4, .04))
        b.box(RU, (x, -D / 2 + .15, .12), (1.4, .34, .03))
    for x in (-2.0, 0.4, 2.1): b.rod(ME, (x, D / 2 - .3, H - .2), (x, D / 2 - .3, H - .5), .01); b.box(WL, (x, D / 2 - .3, H - .6), (.14, .14, .2)); b.box(ME, (x, D / 2 - .3, H - .47), (.18, .18, .03))
    b.box(TI, (-W / 2 + .08, 0, 1.3), (.06, D - .3, .1))
    b.box(TI, (0, -D / 2 + .1, H - .4), (1.6, .05, .3)); b.box(PY, (0, -D / 2 + .075, H - .4), (1.4, .02, .22), skip='+y')   # blank board
    drift(b, -3.6, 3.6, -D / 2 - 1.3, -D / 2 - .1, .24, .05, 31); drift(b, -3.6, -W / 2 - .12, -1.6, 1.6, .22, .05, 32); drift(b, W / 2 + .12, 3.6, -1.6, 1.6, .22, .05, 33)

def snow_cannon(b):
    ang = [90 + 120 * i for i in range(3)]
    top = V((0, 0, 2.2))
    for a in ang:
        f = V((cos(radians(a)) * 1.55, sin(radians(a)) * 1.55, 0.04))
        b.rod(ME, top, f, .05, 8)
        b.cyl(ME, (f.x, f.y, .035), .18, .07, 10); b.cyl(RU, (f.x, f.y, .01), .16, .02, 10)
        b.blob(SN, (f.x, f.y, .03), (.32, .32, .1))
    for z, k in ((.8, .5), (1.4, .78)):
        pts = [V((cos(radians(a)) * 1.55 * (1 - z / 2.2 * 1.0 + .0), sin(radians(a)) * 1.55 * (1 - z / 2.2), 0)) for a in ang]
    for z in (.9, 1.5):
        t = (2.2 - z) / 2.2; pts = [V((cos(radians(a)) * 1.55 * t, sin(radians(a)) * 1.55 * t, z)) for a in ang]
        for i in range(3): b.rod(ME, pts[i], pts[(i + 1) % 3], .028, 6)
    b.cyl(ME, (0, 0, 2.6), .11, 4.0, 10)          # mast
    b.cyl(PR, (0, 0, 1.0), .15, .14, 10); b.cyl(ME, (0, 0, 2.2), .17, .22, 10)
    for z in (1.5, 3.2): b.cyl(ME, (0, 0, z), .13, .05, 10)
    # head: yoke, shroud, nozzle ring, fan
    hz = 4.65
    b.box(ME, (0, 0, hz - .3), (.36, .3, .16))
    for sx in (-1, 1): b.box(ME, (sx * .4, 0, hz), (.06, .36, .5))
    ax = (-22, 0, 0)   # tilt: barrel axis points -y and up
    with b.frame((0, 0, hz), (0, 0, 0)):
        mx = Matrix.Rotation(radians(90 + 18), 4, 'X')   # z-axis -> -y/up
        b.cyl(ME, (0, -.05, .0), .42, 1.15, 16, mx=mx)                           # shroud
        b.cyl(PR, (0, -.62, .17), .45, .14, 16, mx=mx)                           # red nozzle ring housing
        b.cyl(ME, (0, .62, -.19), .3, .38, 12, mx=mx)                            # motor
        b.cyl(RU, (0, .5, -.15), .36, .1, 12, mx=mx)                             # intake grille
        for k in range(6):   # fan blades
            a = k * 60
            b.box(ME, (0, -.55, .0), (.34, .02, .1), rot=(-72, 0, 0))
        for k in range(18):   # nozzle ring orifices
            a = radians(k * 20)
            lp = V((cos(a) * .36, -.76, sin(a) * .36))
            lp2 = Matrix.Rotation(radians(18), 4, 'X') @ lp
            b.cyl(PR, tuple(lp2 + V((0, 0, 0))), .035, .08, 6, mx=mx)
        b.cyl(ME, (0, -.7, .22), .17, .2, 10, mx=mx)
        for k in range(6): b.blob(SN, (cos(radians(k * 60)) * .3, -.78 + k % 2 * .02, sin(radians(k * 60)) * .3 + .24), (.07, .05, .06), 5, 2)
    b.blob(SN, (0, .05, hz + .46), (.34, .5, .09), 7, 3)
    # water/air feed hoses
    b.rod(RU, (.14, 0, .2), (.14, 0, 4.1), .035, 6); b.rod(RU, (-.13, .03, .3), (-.13, .05, 4.1), .04, 6)
    for z in (.9, 1.8, 2.7, 3.6): [b.cyl(ME, (x, 0.0 if x > 0 else .04, z), .055, .05, 8) for x in (.14, -.13)]
    hose = [V(p) for p in [(.1, -.12, .22), (.35, -.5, .05), (1.1, -.9, .04), (1.7, -.5, .045), (2.1, .3, .04), (1.5, 1.0, .045), (.6, 1.3, .04), (-.5, 1.4, .045), (-1.5, 1.0, .04), (-2.3, .1, .045), (-2.4, -1.1, .04), (-1.7, -1.9, .045), (-.6, -2.1, .04)]]
    for i in range(len(hose) - 1):
        for k in range(3):
            p0 = hose[i].lerp(hose[i + 1], k / 3); p1 = hose[i].lerp(hose[i + 1], (k + 1) / 3)
            b.rod(RU, p0 + V((0, 0, .07)), p1 + V((0, 0, .07)), .07, 8, smooth=True)
        b.cyl(ME, tuple(hose[i] + V((0, 0, .07))), .085, .1, 8)
    b.blob(SN, (.5, 1.28, .04), (.5, .22, .09)); b.blob(SN, (-1.5, 1.0, .04), (.5, .22, .09)); b.blob(SN, (-2.35, -.5, .04), (.35, .5, .08))
    b.box(ME, (-.55, .55, .38), (.5, .3, .76)); b.box(ME, (-.55, .39, .38), (.44, .02, .68)); b.box(PR, (-.55, .36, .6), (.06, .02, .06)); b.box(RU, (-.55, .39, .12), (.5, .3, .02))
    b.box(ME, (-.55, .55, .79), (.58, .38, .04)); snow(b, (-.86, .35, .81), (.62, 0, 0), (0, .42, 0), .07, .02, .12, 3)
    drift(b, -.9, .9, -.6, .6, .12, .03, 5, .2)

def queue_maze(b):
    rows = (-1.5, -.5, .5, 1.5); xs = [-1.8 + i * 3.6 / 3 for i in range(4)]; zr_ = .96
    pts = {}
    for yi, y in enumerate(rows):
        for xi, x in enumerate(xs):
            pts[(yi, xi)] = (x, y)
            b.cyl(ME, (x, y, .02), .19, .04, 12); b.cyl(RU, (x, y, .006), .2, .012, 12)
            b.cyl(ME, (x, y, .5), .035, .98, 8)
            b.cyl(PR if (xi + yi) % 2 else PY, (x, y, .94), .052, .12, 8); b.cyl(PR if (xi + yi) % 2 else PY, (x, y, 1.03), .058, .06, 8, r2=.02)
            b.cyl(ME, (x, y, .78), .05, .025, 8)
            b.rod(ME, (x, y, zr_ - .03), (x + .05, y, zr_ - .03), .01, 4)
            if (xi * 3 + yi) % 3 != 1: b.blob(SN, (x, y, 1.065), (.07, .07, .035), 6, 2)
            if (xi + yi) % 2 == 0: b.blob(SN, (x, y, .04), (.22, .22, .06), 7, 3)
        for xi in range(3):
            (xa, ya), (xb, yb) = pts[(yi, xi)], pts[(yi, xi + 1)]
            rope(b, (xa + .05, ya, zr_ - .03), (xb + .05, yb, zr_ - .03), .09, .014, CL, 8)
            b.blob(SN, ((xa + xb) / 2, ya, zr_ - .12), (.33, .03, .018), 6, 2)   # snow lining on the rope
    for yi, xi in ((0, 3), (1, 0), (2, 3)):   # serpentine turns
        (xa, ya), (xb, yb) = pts[(yi, xi)], pts[(yi + 1, xi)]
        rope(b, (xa + .05, ya, zr_ - .03), (xb + .05, yb, zr_ - .03), .08, .014, CL, 6)
    drift(b, -2.0, 2.0, -1.7, 1.7, .05, .03, 4, .3)

def trail_board(b):
    W, H = 3.0, 2.0
    for sx in (-1, 1):
        b.box(TI, (sx * (W / 2 + .12), 0, 1.55), (.2, .2, 3.1), skip='-z')
        b.box(ST, (sx * (W / 2 + .12), 0, .22), (.5, .5, .44));
        for k in range(2): b.box(ST, (sx * (W / 2 + .12) + (k - .5) * .1, -.01, .08 + k * .24), (.56 - k * .08, .56 - k * .08, .16))
        b.blob(SN, (sx * (W / 2 + .12), -.05, .46), (.4, .4, .09))
    b.box(TI, (0, .02, 1.5), (W + .04, .1, H + .1))
    b.box(TI, (0, -.04, 1.5), (W + .26, .06, .14))
    for z in (1.5 - H / 2 - .03, 1.5 + H / 2 + .03): b.box(TI, (0, -.07, z), (W + .26, .08, .12))
    for sx in (-1, 1): b.box(TI, (sx * (W / 2 + .07), -.07, 1.5), (.12, .08, H + .1))
    b.box(CL, (0, -.065, 1.5), (W - .1, .012, H - .1), skip='+y')   # blank face
    b.box(GL, (0, -.09, 1.5), (W - .1, .012, H - .1), skip='+y')
    for k in range(3): b.box(TI, (0, -.085, 1.5 - H / 2 + .05 + k * 1.0), (W, .02, .03))
    b.box(TI, (0, -.15, 1.5 + H / 2 + .2), (W - .3, .06, .35)); b.box(PY, (0, -.19, 1.5 + H / 2 + .2), (W - .5, .02, .24), skip='+y')   # blank header
    zr = gable(b, 0, 0, 3.0, W + .3, .22, 32, oh=(.45, .4), ohe=.35, th=.06, seed=2, sth=.13, ends=True, ice=False)
    drift(b, -W / 2 - .8, W / 2 + .8, -.9, -.2, .2, .05, 3); drift(b, -W / 2 - .8, W / 2 + .8, .25, .8, .18, .04, 4)

def ice_hut_bar(b):
    W, D, H = 6.4, 4.8, 3.0
    plinth(b, 0, 0, W, D, .5, 9)
    walls(b, 0, 0, W, D, .5, H, planked)
    zr = gable(b, 0, 0, H, W, D / 2, 30, oh=(1.3, .6), ohe=.55, seed=4)
    TZ = .38; ty0 = -D / 2 - 3.0   # terrace deck
    b.box(ST, (0, (ty0 - D / 2) / 2 + .0, .12), (W + 1.0, 3.0, .24), skip='+y')
    for k in range(18): b.box(TI, (0, ty0 + k * .167 + .08, TZ - .02), (W + .96, .155, .03))
    for sx in (-1, 1):
        for y in (ty0 + .08, -D / 2 - 1.6): b.box(TI, (sx * (W / 2 + .42), y, .9), (.1, .1, 1.0))
        for z in (.88, .6): b.box(TI, (sx * (W / 2 + .42), (ty0 + -D / 2) / 2, z), (.06, 3.0, .06))
    for z in (.88, .6):
        for x0, x1 in ((-W / 2 - .45, -.9), (.9, W / 2 + .45)): b.box(TI, ((x0 + x1) / 2, ty0 + .08, z), (x1 - x0, .06, .06))
    for x in (-3.0, -1.9, 1.9, 3.0): b.box(TI, (x, ty0 + .08, .9), (.1, .1, 1.0))
    for sx in (-1, 1): b.box(TI, (sx * (W / 2 - .1), -D / 2 - 1.5, (TZ + H - .1) / 2), (.2, .2, H - TZ - .1), skip='-z'); b.box(TI, (sx * (W / 2 - .1), -D / 2 - 1.5, H - .1), (.26, .26, .14))
    for i in range(3): b.box(TI, (0, ty0 + .08 - .27 * (i + 1) + .0, TZ - .14 * (i + 1) + .06), (1.8, .26, .06))   # steps
    snow(b, (-W / 2 - .5, ty0 - .8, .25), (W + 1.0, 0, 0), (0, .9, 0), .2, .04, .3, 5)
    snow(b, (-.9, ty0 - 1.0, .02), (1.8, 0, 0), (0, 1.0, 0), .05, .02, .2, 6)
    snow(b, (-W / 2 - .5, ty0 + .12, TZ), (1.4, 0, 0), (0, 2.6, 0), .06, .02, .12, 7, droop=(1, 0, 1, 1)); snow(b, (W / 2 - .9 + .5, ty0 + .12, TZ), (1.4, 0, 0), (0, 2.6, 0), .06, .02, .12, 8, droop=(0, 1, 1, 1))
    with b.frame((0, -D / 2)):
        win(b, -2.2, 1.8, 1.3, 1.1, dp=.05, shut=.35); win(b, 2.2, 1.8, 1.3, 1.1, shut=.35)
        win(b, 0, 1.75, 2.0, .85, sill=False, mull=(1, 0))       # serving hatch
        b.box(TI, (0, -.4, 1.3), (2.4, .7, .07)); b.box(TI, (0, -.72, 1.2), (2.4, .06, .16))
        snow(b, (-1.2, -.76, 1.34), (2.4, 0, 0), (0, .75, 0), .06, .015, .12, 3)
        b.box(TI, (0, -.55, 2.5), (2.5, .035, .7), rot=(-68, 0, 0))   # propped hatch flap
        for sx in (-1, 1): b.rod(TI, (sx * 1.1, -.2, 2.2), (sx * 1.1, -.78, 2.35), .02)
        b.box(TI, (0, -.12, 2.62), (3.3, .1, .5)); b.box(PY, (0, -.18, 2.62), (3.1, .03, .36), skip='+y')    # blank bar sign
        lamp(b, -1.25, 1.75); lamp(b, 1.25, 1.75)
    with b.frame((W / 2, 0, 0), (0, 0, 90)): door(b, -.6, .95, 2.0); win(b, 1.2, 1.8, 1.0, 1.0, shut=.3)
    with b.frame((-W / 2, 0, 0), (0, 0, -90)): win(b, -.6, 1.8, 1.2, 1.0, shut=.3); win(b, 1.2, 1.8, 1.2, 1.0, shut=.3)
    chimney(b, -2.2, 1.2, 2.5, 4.5, .6, 10)
    # parasols, tables, stools
    for i, (x, y) in enumerate(((-2.3, ty0 + 1.4), (0.2, ty0 + 1.0), (2.4, ty0 + 1.5))):
        b.rod(ME, (x, y, TZ), (x, y, TZ + 2.4), .028, 6)
        b.cyl(CL, (x, y, TZ + 2.4 + .13), 1.05, .26, 8, r2=.05, caps=False); b.cyl(CL, (x, y, TZ + 2.3), 1.05, .015, 8)
        for k in range(8): b.rod(ME, (x, y, TZ + 2.28), (x + cos(k * pi / 4) * 1.02, y + sin(k * pi / 4) * 1.02, TZ + 2.3), .006, 4)
        b.blob(SN, (x, y, TZ + 2.55), (.55, .55, .09), 8, 3)
        b.cyl(ME, (x, y, TZ + .38), .045, .72, 8); b.cyl(TI, (x, y, TZ + .76), .5, .04, 12)
        b.cyl(ME, (x, y, TZ + .02), .22, .03, 10); b.blob(SN, (x, y, TZ + .79), (.4, .4, .03), 8, 2)
        for k in range(3):
            a = k * 2.1 + i; sx_, sy_ = x + cos(a) * .85, y + sin(a) * .85
            b.cyl(TI, (sx_, sy_, TZ + .23), .17, .05, 8); [b.rod(TI, (sx_ + cos(q) * .12, sy_ + sin(q) * .12, TZ + .02), (sx_ + cos(q) * .1, sy_ + sin(q) * .1, TZ + .2), .018, 5) for q in (0, 2.1, 4.2)]
    # string lights along terrace eave
    xs = [-W / 2 - .4 + i * (W + .8) / 12 for i in range(13)]; ey = -D / 2 - 1.5; ez = 2.55
    for i in range(12): b.rod(ME, (xs[i], ey, ez - .1 * sin(pi * 0)), (xs[i + 1], ey, ez), .004, 3)
    for i, x in enumerate(xs): b.box(WL, (x, ey, ez - .12 - .04 * (i % 2)), (.06, .06, .08))
    drift(b, -4.4, 4.4, D / 2 - .03, D / 2 + 1.4, .28, .05, 14); drift(b, -4.4, -W / 2 + .03, -D / 2 - .1, D / 2 + .5, .26, .05, 15); drift(b, W / 2 - .03, 4.4, -D / 2 - 1, D / 2 + .5, .26, .05, 16)
    b.box(PR, (-W / 2 + .6, ty0 + .1, TZ + .4), (.04, .06, .06))

def toilet_cabin(b):
    W, D, H = 2.2, 2.2, 2.3
    for sx in (-1, 1):
        for sy in (-1, 1): b.box(ST, (sx * (W / 2 - .15), sy * (D / 2 - .15), .09), (.38, .38, .18))
    b.box(TI, (0, 0, .2), (W, D, .06))
    walls(b, 0, 0, W, D, .15, H, lambda bb, L, a, c, k: vboards(bb, L, a, c, pitch=.16))
    mono(b, 0, 0, H, W, D, 11, oh=(.5, .3), ohe=.3, seed=6)
    with b.frame((0, -D / 2)):
        door(b, 0, .8, 1.85, dp=.03, snowstep=True)
        b.box(RU, (0, -.07, 1.62), (.3, .01, .06)); b.box(RU, (0, -.07, 1.68), (.2, .01, .04))   # vent slots
        b.cyl(PY, (0, -.085, 2.05), .14, .015, 12, mx=Matrix.Rotation(radians(90), 4, 'X'))      # blank round plaque
    with b.frame((W / 2, 0, 0), (0, 0, 90)): win(b, 0, 1.85, .5, .35, dp=.03, shut=0, mull=(0, 0), mat=GL)
    with b.frame((-W / 2, 0, 0), (0, 0, -90)): win(b, 0, 1.85, .5, .35, dp=.03, shut=0, mull=(0, 0), mat=GL)
    drift(b, -1.7, 1.7, -D / 2 - .9, -D / 2 + .03, .22, .05, 5, droop=(1, 1, 1, 0)); drift(b, -1.7, -W / 2 + .03, -1.1, 1.3, .2, .04, 6); drift(b, W / 2 - .03, 1.7, -1.1, 1.3, .2, .04, 7)
    b.rod(ME, (.7, D / 2 - .1, H - .1), (.7, D / 2 - .1, H + .5), .04, 8); b.cyl(ME, (.7, D / 2 - .1, H + .55), .08, .05, 8)

def firewood(b):
    W, D, H = 2.4, .9, 1.55
    r = b.r
    for sx in (-1, 1):
        b.box(TI, (sx * (W / 2 + .06), 0, H / 2), (.12, .12, H), skip='-z')
        b.box(TI, (sx * (W / 2 + .06), 0, .03), (.2, D + .1, .06))
    for y in (-.3, .3): b.box(TI, (0, y, .1), (W + .1, .1, .09))
    rows = 9
    for ri in range(rows):
        z = .2 + ri * .155; n = 14 - (ri % 2)
        for i in range(n):
            x = -W / 2 + .1 + (i + (.5 if ri % 2 else 0)) * (W - .2) / 14
            rad = r.uniform(.062, .082); ln = D - r.uniform(0, .12)
            b.cyl(TI, (x + r.uniform(-.01, .01), r.uniform(-.015, .015) + (ln - D) / 2 * -1, z + r.uniform(-.01, .01)), rad, ln, 8, rot=(90, 0, 0))
    for k in range(8): b.box(TI, (0, -.18 + k * .1 - .2, H + .08 + (.0)), (W + .4, .095, .04), rot=(-6, 0, 0))
    b.box(TI, (0, .4, H + .02), (W + .4, .06, .1))
    snow(b, (-W / 2 - .2, -.5, H + .12), (W + .4, 0, 0), (0, 1.05, 0), .1, .03, .12, 3)
    for i in range(14): b.cyl(TI, (r.uniform(-1.2, 1.2), r.uniform(-.7, -.4), .015), r.uniform(.03, .05), .03, 5)
    b.box(TI, (1.5, -.3, .26), (.4, .08, .5), rot=(0, 0, 15))
    drift(b, -W / 2 - .5, W / 2 + .5, -1.2, -.5, .12, .04, 4)

def water_trough(b):
    L = 2.4
    outer = [(.42 * cos(pi + a * pi / 12), .48 + .42 * sin(pi + a * pi / 12)) for a in range(13)]
    inner = [(.3 * cos(2 * pi - a * pi / 12), .48 + .3 * sin(2 * pi - a * pi / 12)) for a in range(13)]
    section = [(-.42, .78)] + outer + [(.42, .78), (.3, .78)] + inner + [(-.3, .78)]
    plug = [(-.3, .78)] + list(reversed(inner)) + [(.3, .78)]
    with b.frame((0, 0, 0), (0, 0, 90)):                                          # hollowed log + solid end plugs
        b.prism(TI, section, -L / 2, L / 2); b.prism(TI, plug, -L / 2 + .02, -L / 2 + .2); b.prism(TI, plug, L / 2 - .2, L / 2 - .02)
    for sx in (-1, 1):
        b.box(ST, (sx * (L / 2 - .38), 0, .2), (.55, .6, .4)); b.box(ST, (sx * (L / 2 - .38), 0, .42), (.66, .72, .06))
    for x in (-.85, .85):   # iron bands
        b.box(ME, (x, 0, .07), (.05, .82, .03))
        for sy in (-1, 1): b.box(ME, (x, sy * .43, .45), (.05, .03, .5))
    b.box(GL, (0, 0, .66), (L - .35, .46, .015))                       # frozen water
    for k in range(5): b.blob(SN, (-.9 + k * .45, (k % 2 - .5) * .15, .68), (.18, .13, .03), 6, 2)
    for y in (-.42, .3): snow(b, (-L / 2 + .2, y, .78), (L - .4, 0, 0), (0, .12, 0), .05, .015, .1, 2 + int(y * 5), droop=(1, 1, 1, 1))
    b.box(TI, (-L / 2 - .12, 0, .75), (.16, .16, 1.5), skip='-z')       # spout post, pipe, frozen jet
    b.rod(ME, (-L / 2 - .12, 0, 1.25), (-L / 2 + .45, 0, 1.25), .035, 8); b.rod(ME, (-L / 2 + .45, 0, 1.25), (-L / 2 + .5, 0, 1.15), .035, 8)
    b.cyl(GL, (-L / 2 + .5, 0, .93), .016, .45, 5, r2=.006); b.cyl(GL, (-L / 2 + .5, 0, 1.1), .05, .06, 6, r2=.025)
    b.blob(SN, (-L / 2 - .12, 0, 1.54), (.15, .15, .05), 6, 2)
    for i in range(6): b.cyl(GL, (-L / 2 + .25 + i * .4, (.43 if i % 2 else -.43), .76 - .07 * (i % 3)), .02, .16 + .08 * (i % 3), 5, r2=0, rot=(180, 0, 0), caps=False)
    drift(b, -L / 2 - .7, L / 2 + .7, -.8, .8, .14, .04, 5, .22)


def alpine_fountain(b):
    n = 8; R = 1.18; sl = 2 * R * tan(pi / n)
    for k in range(n):
        a = 360 * k / n + 22.5
        c = V((cos(radians(a)) * R, sin(radians(a)) * R, 0))
        with b.frame(tuple(c), (0, 0, a + 90)):       # local -y -> radial outward
            stone_wall(b, sl + .04, 0, .62, coarse=True, seed=k)
            b.box(ST, (0, .0, .66), (sl + .14, .46, .07))
            snow(b, (-sl / 2 - .04, -.26, .695), (sl + .08, 0, 0), (0, .5, 0), .07, .02, .1, 20 + k, droop=(1, 1, 1, 1))
    b.cyl(ST, (0, 0, .03), R + .15, .06, 16)
    b.cyl(GL, (0, 0, .55), R - .22, .02, 16)
    for k in range(7): b.blob(SN, (cos(k * 2.3) * (.5 + .1 * k % 3), sin(k * 2.3) * (.4 + .06 * k), .57), (.28, .22, .03), 6, 2)
    # pedestal tiers
    b.cyl(ST, (0, 0, .35), .5, .28, 12); b.cyl(ST, (0, 0, .62), .38, .26, 12); b.cyl(ST, (0, 0, 1.0), .2, .5, 10); b.cyl(ST, (0, 0, 1.3), .33, .1, 12)
    b.cyl(ST, (0, 0, 1.4), .42, .12, 12, r2=.5); b.cyl(GL, (0, 0, 1.46), .4, .02, 12)
    b.blob(SN, (0, 0, 1.5), (.38, .38, .07), 8, 3)
    b.cyl(ST, (0, 0, 1.75), .09, .6, 8); b.cyl(ST, (0, 0, 2.1), .15, .08, 8, r2=.1); b.cyl(ME, (0, 0, 2.28), .035, .3, 6)
    b.blob(SN, (0, 0, 2.17), (.19, .19, .05), 6, 2)
    for k in range(4):
        a = k * pi / 2
        b.rod(ME, (cos(a) * .1, sin(a) * .1, 1.0), (cos(a) * .42, sin(a) * .42, .94), .026, 6)
        b.cyl(GL, (cos(a) * .44, sin(a) * .44, .78), .03, .34, 6, r2=.012); b.cyl(GL, (cos(a) * .44, sin(a) * .44, .96), .05, .05, 6, r2=.03)
    for k in range(12):
        a = k * pi / 6; rr = .4 + (k % 3) * .02
        b.cyl(GL, (cos(a) * rr, sin(a) * rr, 1.28 - .06 * (k % 2)), .02, .12 + .1 * (k % 3), 5, r2=0, rot=(180, 0, 0), caps=False)
    drift(b, -2.0, 2.0, -2.0, 2.0, .12, .04, 7, .3, droop=(1, 1, 1, 1))

def arch_pts(x, z, w, rise, n=10):
    return [(x - w / 2 + w * i / n, z + sin(pi * i / n) * rise) for i in range(n + 1)]


def voussoirs(b, x, z, w, rise, y, n=9, size=.2):
    for k in range(n):
        th = pi * (k + .5) / n
        b.box(ST, (x - cos(th) * (w / 2 + size / 2), y, z + sin(th) * (rise + size / 2)), (size, .16, size + .02), rot=(0, degrees(th) - 90, 0))


def pyramid(b, hx, hy, z0, za, seed=0):
    """hipped spire with snow on each face; apex at z=za."""
    for k in range(4):
        w, r = (hx, hy) if k % 2 == 0 else (hy, hx)
        with b.frame((0, 0, 0), (0, 0, k * 90)):
            b.poly(RO, [(-w, -r, z0), (w, -r, z0), (0, 0, za)], out=(0, -(za - z0), r))
            b.box(TI, (0, -r - .02, z0 - .02), (2 * w + .08, .08, .14))
            sl = V((0, r, za - z0)); L = sl.length; sl /= L
            o = V((-w * .375, -r, z0)) + sl * .12
            snow(b, tuple(o), (w * .75, 0, 0), tuple(sl * L * .55), .1, .025, .12, seed + k, droop=(1, 1, 1, 0))
    b.blob(SN, (0, 0, za - .2), (.2, .2, .2), 6, 3)


def chapel(b):
    W, D, H = 3.8, 5.2, 3.2; cx, cy = 0, 1.2
    walls(b, cx, cy, W, D, -.1, H, lambda bb, L, a, c, k: stone_wall(bb, L, a, c, coarse=True, dep=(.05, .1), seed=ord(k)), post=.01)
    for sx in (-1, 1):
        for sy in (-1, 1): b.box(ST, (cx + sx * (W / 2 + .02), cy + sy * (D / 2 + .02), H / 2), (.34, .34, H), skip='-z')
    with b.frame((cx, cy, 0), (0, 0, 90)):     # ridge runs along y, front gable faces -y
        zr = gable(b, 0, 0, H, D, W / 2, 38, oh=(.35, .35), ohe=.4, th=.09, sth=.2, seed=6, ends=False, ice=True)
    tn = tan(radians(38))
    for e in (-1, 1):                           # stone gable ends
        with b.frame((cx, cy + e * D / 2, 0), (0, 0, 0 if e < 0 else 180)):
            for k in range(7):
                z0 = H + k * .21; hw = (zr - z0) / tn
                if hw < .15: break
                b.box(ST, (0, .08, z0 + .105), (hw * 2 - .05, .16, .21), skip='-z+z')
                x = -hw + .06
                while x < hw - .25:
                    w_ = min(b.r.uniform(.35, .75), hw - .1 - x); d = b.r.uniform(.04, .09)
                    if w_ > .1: b.box(ST, (x + w_ / 2, -d / 2, z0 + .105), (w_ - .03, d, .19), skip='+y')
                    x += w_
    # entrance tower: stone base + timber shaft + open belfry + spire, in front of the nave
    TY = cy - D / 2 - .7; TW = 2.0; TD = 1.5; t0 = 2.9
    walls(b, 0, TY, TW, TD, -.1, t0, lambda bb, L, a, c, k: stone_wall(bb, L, a, c, coarse=True, seed=ord(k) + 3), which='frl', post=.01)
    for sx in (-1, 1): b.box(ST, (sx * (TW / 2 + .02), TY - TD / 2 - .02, t0 / 2), (.34, .34, t0), skip='-z')
    with b.frame((0, TY - TD / 2)):
        dw, dh, rise = 1.1, 1.9, .5
        b.box(TI, (0, -.03, dh / 2), (dw, .06, dh), skip='+y'); b.poly(TI, [(x, -.06, z) for x, z in arch_pts(0, dh, dw, rise)], out=(0, -1, 0))
        voussoirs(b, 0, dh, dw, rise, -.09)
        for sx in (-1, 1): b.box(ST, (sx * (dw / 2 + .1), -.09, dh / 2), (.2, .16, dh))
        for k in range(4): b.box(TI, (0, -.07, .25 + k * .5), (dw, .03, .08))
        b.rod(ME, (.35, -.07, 1.0), (.35, -.15, 1.0), .015); b.box(ME, (.35, -.08, 1.0), (.03, .02, .22))
        for k in range(3): b.box(ST, (0, -.3 - k * .3, .15 - k * .05), (1.6 + k * .2, .3, .3 - k * .1))
        snow(b, (-.8, -1.15, .02), (1.6, 0, 0), (0, 1.0, 0), .08, .03, .15, 61)
    with b.frame((0, TY, 0)):
        b.box(TI, (0, 0, t0 + .06), (TW + .24, TD + .24, .12))
        for sx in (-1, 1):
            for sy in (-1, 1): b.box(TI, (sx * (TW / 2 - .1), sy * (TD / 2 - .1), (t0 + 5.1) / 2 + .1), (.2, .2, 5.1 - t0), skip='-z')
        for k in 'fbrl':
            loc, rz, L = sides(0, 0, TW - .1, TD - .1)[k]
            with b.frame((loc[0], loc[1], 0), (0, 0, rz)): vboards(b, L, t0 + .1, 4.9, pitch=.17)
        with b.frame((0, -(TD - .1) / 2)): win(b, 0, 4.0, .35, .75, dp=.035, mull=(0, 1))
        b.box(TI, (0, 0, 4.98), (TW + .3, TD + .3, .16))
        for sx in (-1, 1):
            for sy in (-1, 1): b.box(TI, (sx * (TW / 2 - .1), sy * (TD / 2 - .1), 5.65), (.18, .18, 1.2))
        for z in (5.2, 6.1):
            for sy in (-1, 1): b.box(TI, (0, sy * (TD / 2 - .1), z), (TW - .2, .12, .13))
            for sx in (-1, 1): b.box(TI, (sx * (TW / 2 - .1), 0, z), (.12, TD - .2, .13))
        for sx in (-1, 1): b.rod(TI, (sx * (TW / 2 - .1), -(TD / 2 - .1), 5.25), (sx * (TW / 2 - .55), -(TD / 2 - .1), 6.05), .04, 5)
        b.box(TI, (0, 0, 6.0), (TW - .3, .16, .16))
        b.cyl(ME, (0, 0, 5.6), .36, .5, 12, r2=.2); b.cyl(ME, (0, 0, 5.34), .39, .06, 12); b.cyl(ME, (0, 0, 5.82), .1, .2, 8); b.cyl(ME, (0, 0, 5.28), .035, .35, 6)
        pyramid(b, TW / 2 + .15, TD / 2 + .15, 6.22, 7.85, 61)
        b.rod(ME, (0, 0, 7.8), (0, 0, 8.5), .025, 6); b.rod(ME, (-.18, 0, 8.25), (.18, 0, 8.25), .02, 5); b.cyl(ME, (0, 0, 7.85), .08, .05, 6)
    for sx in (-1, 1):                           # lit arched nave windows
        with b.frame((cx + sx * W / 2, cy, 0), (0, 0, 90 * sx)):
            for x in (-1.1, 1.1):
                ww, wz, rise = .55, 1.6, .28
                b.box(WL, (x, -.1, wz - .1), (ww, .02, 1.0), skip='+x-x+z-z+y'); b.poly(WL, [(px, -.1, pz) for px, pz in arch_pts(x, wz + .4, ww, rise)], out=(0, -1, 0))
                b.box(TI, (x, -.115, wz - .1), (.03, .02, 1.0)); b.box(TI, (x, -.115, wz + .1), (ww, .02, .03))
                for s2 in (-1, 1): b.box(ST, (x + s2 * (ww / 2 + .1), -.1, wz - .1), (.2, .15, 1.0))
                voussoirs(b, x, wz + .4, ww, rise, -.1, 7, .2)
                b.box(ST, (x, -.14, wz - .64), (ww + .4, .24, .08))
                snow(b, (x - ww / 2 - .2, -.26, wz - .6), (ww + .4, 0, 0), (0, .24, 0), .05, .015, .08, int(x * 7), droop=(1, 1, 1, 0))
    with b.frame((cx, cy + D / 2, 0), (0, 0, 180)): b.cyl(WL, (0, -.1, 3.9), .26, .02, 12, mx=Matrix.Rotation(radians(90), 4, 'X'))
    drift(b, -2.9, 2.9, cy + D / 2 - .03, cy + D / 2 + 1.1, .3, .06, 17); drift(b, -2.9, -W / 2 + .03, TY - .2, cy + D / 2 + .5, .28, .06, 18); drift(b, W / 2 - .03, 2.9, TY - .2, cy + D / 2 + .5, .28, .06, 19)
    drift(b, -2.0, 2.0, TY - TD / 2 - 1.6, TY - TD / 2 - 1.1, .2, .05, 20)


def snow_fence(b):
    L = 4.0
    for x in (-1.93, 0, 1.93): b.box(TI, (x, 0, .8), (.12, .14, 1.7), skip='-z')
    for z in (.35, .78, 1.2): b.box(TI, (0, .09, z), (L, .045, .1))
    n = 29; pw = L / n
    for i in range(n):
        x = -L / 2 + pw * (i + .5); h = 1.15 + (.0 if i % 2 else .03)
        b.box(TI, (x, -.03, .3 + h / 2 + (.02 if i % 3 == 0 else 0)), (pw - .045, .028, h), skip='+y')
    for x in (-1.93, 0, 1.93):
        for z in (.35, 1.2): b.cyl(ME, (x, -.07, z), .016, .03, 6, mx=Matrix.Rotation(radians(90), 4, 'X'))
        b.blob(SN, (x, 0, 1.68), (.12, .12, .05), 5, 2)
    snow(b, (-L / 2, .09, 1.0), (L, 0, 0), (0, 1.9, -1.0), .22, .07, .22, 5, droop=(0, 0, 0, 1), fade=True, pf=.3)
    snow(b, (-L / 2, -.5, .0), (L, 0, 0), (0, .45, 0), .15, .04, .22, 6, droop=(0, 0, 1, 0), fade=True)

def beacon_sign(b):
    b.cyl(ME, (0, 0, 1.3), .045, 2.6, 10); b.cyl(ME, (0, 0, 2.62), .06, .03, 10)
    for k in range(9):
        a = k * 2 * pi / 9 + .3
        b.box(ST, (cos(a) * .3, sin(a) * .3, .12), (.3, .24, .22), rot=(b.r.uniform(-10, 10), b.r.uniform(-10, 10), k * 40))
    for k in range(5):
        a = k * 2 * pi / 5 + .7
        b.box(ST, (cos(a) * .12, sin(a) * .12, .3), (.22, .18, .16), rot=(b.r.uniform(-6, 6), b.r.uniform(-6, 6), k * 70))
    b.blob(SN, (0, 0, .05), (.62, .62, .12), 8, 3)
    s = .98; hgt = s * .866
    cz = 2.0
    tri = lambda sc, dz=0: [(-s / 2 * sc, cz - hgt * .38 * sc + dz), (s / 2 * sc, cz - hgt * .38 * sc + dz), (0, cz + hgt * .62 * sc + dz)]
    b.prism(PY, tri(1), -.07, -.055)
    b.prism(RU, tri(.93), -.075, -.065)
    b.prism(PY, tri(.8), -.08, -.07)
    for sx in (-1, 1):
        for z, w, h in ((2.28, .1, .06), (2.0, .1, .06)): pass
    for z in (1.78, 2.3): b.box(ME, (0, -.03, z), (.16, .05, .05)); b.box(ME, (0, -.0, z), (.1, .08, .05))
    b.box(PY, (0, -.06, 1.44), (.78, .016, .36)); b.box(RU, (0, -.067, 1.44), (.72, .012, .3)); b.box(PY, (0, -.07, 1.44), (.66, .012, .24))
    for z in (1.58, 1.3): b.box(ME, (0, -.03, z), (.1, .05, .05))
    b.blob(SN, (0, -.03, 2.64), (.07, .07, .04), 5, 2)
    b.blob(SN, (0, -.065, 1.635), (.34, .035, .03), 6, 2)

BUILDERS = {'SM_TicketHut': ticket_hut, 'SM_PatrolHut': patrol_hut, 'SM_SkiDepot': ski_depot, 'SM_SnowCannon': snow_cannon,
            'SM_ChairliftQueueMaze': queue_maze, 'SM_TrailMapBoard': trail_board, 'SM_IceHutBar': ice_hut_bar, 'SM_ToiletCabin': toilet_cabin,
            'SM_FirewoodStack': firewood, 'SM_TimberWaterTrough': water_trough, 'SM_AlpineFountain': alpine_fountain,
            'SM_BellTowerChapel': chapel, 'SM_SnowFence_Wood': snow_fence, 'SM_AvalancheBeacon_Sign': beacon_sign}

# ------------------------------------------------------------------ scene / render / export
def render(scene, ob, mats, path, view=0, res=(960, 540), samples=40, dist_mul=2.55, tgt_z=None, lens=38):
    bb = [ob.matrix_world @ V(c) for c in ob.bound_box]
    ctr = sum(bb, V()) / 8; r = (V((max(v.x for v in bb), max(v.y for v in bb), max(v.z for v in bb))) - V((min(v.x for v in bb), min(v.y for v in bb), min(v.z for v in bb)))).length / 2
    for n in ('Ground', 'Cam', 'Sun'):
        if n in bpy.data.objects: bpy.data.objects.remove(bpy.data.objects[n])
    me = bpy.data.meshes.new('Ground'); g = bpy.data.objects.new('Ground', me); scene.collection.objects.link(g)
    me.from_pydata([(-300, -300, -.02), (300, -300, -.02), (300, 300, -.02), (-300, 300, -.02)], [], [(0, 1, 2, 3)]); me.materials.append(mats[SN])
    views = [(-.62, -1.0, .22), (.8, -.9, .2), (-.95, .8, .4), (.05, -1.0, .12), (.9, .5, .45)]
    H = max(v.z for v in bb); d = V(views[view % len(views)]).normalized() * max(r * dist_mul, H * 3.1, 4)
    cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam')); scene.collection.objects.link(cam)
    tgt = V((ctr.x, ctr.y, ctr.z if tgt_z is None else tgt_z)); cam.location = tgt + d; cam.data.lens = lens; cam.data.clip_end = 1500
    cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler(); scene.camera = cam
    sun = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN')); scene.collection.objects.link(sun)
    sun.rotation_euler = V((.42, 1.0, -.5)).to_track_quat('-Z', 'Y').to_euler()
    sun.data.energy = .25 if DUSK else 2.8; sun.data.angle = .02; sun.data.color = (.55, .65, 1) if DUSK else (1, .84, .68)
    w = bpy.data.worlds.new('W'); w.use_nodes = True; scene.world = w
    nt = w.node_tree; bgn = nt.nodes['Background']
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); cr = nt.nodes.new('ShaderNodeValToRGB')
    nt.links.new(tc.outputs['Generated'], sep.inputs[0]); nt.links.new(sep.outputs['Z'], cr.inputs[0]); nt.links.new(cr.outputs[0], bgn.inputs[0])
    cr.color_ramp.elements[0].position = .49; cr.color_ramp.elements[0].color = (.82, .88, .96, 1)
    cr.color_ramp.elements[1].position = .66; cr.color_ramp.elements[1].color = (.22, .42, .78, 1)
    bgn.inputs[1].default_value = .05 if DUSK else .32
    scene.render.engine = 'CYCLES'; scene.cycles.device = 'CPU'; scene.cycles.samples = samples; scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = res; scene.render.resolution_percentage = 100
    try: scene.view_settings.view_transform = 'AgX'
    except Exception: pass
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)

def export(ob, name):
    for o in bpy.context.scene.objects: o.select_set(False)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.export_scene.fbx(filepath=str(OUT / (name + '.fbx')), use_selection=True, global_scale=1.0, apply_scale_options='FBX_SCALE_ALL',
                             axis_forward='-Y', axis_up='Z', mesh_smooth_type='FACE', add_leaf_bones=False, bake_anim=False)
    ob.select_set(False)

def tricount(ob):
    me = ob.data; me.calc_loop_triangles(); return len(me.loop_triangles)

DUSK = 'dusk' in sys.argv


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    keys = [k for k in BUILDERS if k in argv or k[3:] in argv] or list(BUILDERS)
    do_export = 'export' in argv
    views = [int(a[1:]) for a in argv if a[0] == 'v' and a[1:].isdigit()]
    tag = next((a[3:] for a in argv if a.startswith('tag')), '')
    OUT.mkdir(parents=True, exist_ok=True); (OUT / 'previews').mkdir(exist_ok=True)
    for k in keys:
        bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene
        b = B(sum(map(ord, k)))
        BUILDERS[k](b)
        mats = make_materials()
        ob = finish(b, k, lambda me: [me.materials.append(m) for m in mats])
        d = ob.dimensions; t0 = tricount(ob)
        bbm = [V(c) for c in ob.bound_box]
        print(f'RESULT {k} tris={t0} dims={d.x:.2f}x{d.y:.2f}x{d.z:.2f} minz={min(v.z for v in bbm):.3f}', flush=True)
        for v in views:
            render(scene, ob, mats, OUT / 'previews' / f'{k[3:]}_v{v}{tag}.png', v)
        if do_export:
            export(ob, k)
            if t0 > 8000:
                lod = ob.copy(); lod.data = ob.data.copy(); lod.name = k + '_LOD1'; scene.collection.objects.link(lod)
                bpy.context.view_layer.objects.active = lod
                md = lod.modifiers.new('d', 'DECIMATE'); md.ratio = .25
                bpy.ops.object.modifier_apply(modifier='d')
                print(f'RESULT {k}_LOD1 tris={tricount(lod)}', flush=True); export(lod, k + '_LOD1')

main()
