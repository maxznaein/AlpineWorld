"""Blender 5.3: blender -b --factory-startup -P Tools/make_vento_hotels.py -- [A B C D] [render] [export] [views]
Builds SM_Hotel_A..D (+LOD1 at 25%), metres, origin at grade centre, front faces -Y."""
import bpy, sys, random
from math import sin, cos, tan, radians, pi, atan2
from mathutils import Matrix, Vector, Euler
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'SourceArt/Vento/Hotels'
SLOTS = ['M_Stone', 'M_Timber', 'M_Roof', 'M_Stucco', 'M_Glass', 'M_WindowLit', 'M_Metal', 'M_Snow', 'M_Flora']
ST, TI, RO, SU, GL, WL, ME, SN, FL = range(9)

FACES = {'+x': (4, 6, 7, 5), '-x': (0, 1, 3, 2), '+y': (2, 3, 7, 6), '-y': (0, 4, 5, 1), '+z': (1, 5, 7, 3), '-z': (0, 2, 6, 4)}


class Frame:
    def __init__(s, b, m): s.b, s.m = b, m
    def __enter__(s): s.b.stack.append(s.b.xf); s.b.xf = s.b.xf @ s.m
    def __exit__(s, *a): s.b.xf = s.b.stack.pop()


def rotm(rot):
    return Euler([radians(a) for a in rot], 'XYZ').to_matrix().to_4x4()


def orient_faces(b, start, centre):
    """flip winding of faces[start:] so normals point away from centre (fixes snow skirts / blobs)."""
    c = Vector(centre)
    for fi in range(start, len(b.f)):
        f = b.f[fi]
        pts = [Vector(b.v[i]) for i in f]
        n = Vector()
        for i in range(len(pts)):
            a, d = pts[i], pts[(i + 1) % len(pts)]
            n += Vector(((a.y - d.y) * (a.z + d.z), (a.z - d.z) * (a.x + d.x), (a.x - d.x) * (a.y + d.y)))
        fc = sum(pts, Vector()) / len(pts)
        if n.dot(fc - c) < 0: b.f[fi] = tuple(reversed(f))


class B:
    def __init__(s, seed):
        s.v, s.f, s.m, s.sm = [], [], [], []
        s.xf = Matrix.Identity(4); s.stack = []; s.r = random.Random(seed)

    def frame(s, loc=(0, 0, 0), rot=(0, 0, 0)):
        return Frame(s, Matrix.Translation(loc) @ rotm(rot))

    def poly(s, mat, pts, smooth=False):
        n = len(s.v)
        s.v += [tuple(s.xf @ Vector(p)) for p in pts]
        s.f.append(tuple(range(n, n + len(pts)))); s.m.append(mat); s.sm.append(smooth)

    def box(s, mat, c, sz, rot=None, skip=''):
        M = s.xf @ Matrix.Translation(c)
        if rot: M = M @ rotm(rot)
        hx, hy, hz = sz[0] / 2, sz[1] / 2, sz[2] / 2
        n = len(s.v)
        s.v += [tuple(M @ Vector((hx if i & 4 else -hx, hy if i & 2 else -hy, hz if i & 1 else -hz))) for i in range(8)]
        for k, q in FACES.items():
            if k in skip: continue
            s.f.append(tuple(n + i for i in q)); s.m.append(mat); s.sm.append(False)

    def prism(s, mat, outline, y0, y1, skip_back=False):
        """outline (x,z) CCW seen from -y, extruded y0..y1."""
        k = len(outline)
        s.poly(mat, [(x, y0, z) for x, z in outline])
        if not skip_back: s.poly(mat, [(x, y1, z) for x, z in reversed(outline)])
        for i in range(k):
            a, c = outline[i], outline[(i + 1) % k]
            s.poly(mat, [(a[0], y0, a[1]), (a[0], y1, a[1]), (c[0], y1, c[1]), (c[0], y0, c[1])])

    def blob(s, mat, c, r, squash=1.0, seg=6, rings=3, smooth=True):
        """cheap lumpy sphere (snow puff / foliage)."""
        rr = s.r
        pts = [(0, 0, -r[2] * squash)]
        for j in range(1, rings):
            ph = -pi / 2 + pi * j / rings
            for i in range(seg):
                th = 2 * pi * i / seg + j
                k = 1 + rr.uniform(-.12, .12)
                pts.append((cos(ph) * cos(th) * r[0] * k, cos(ph) * sin(th) * r[1] * k, sin(ph) * r[2] * squash * k))
        pts.append((0, 0, r[2] * squash))
        n = len(s.v); f0 = len(s.f)
        s.v += [tuple(s.xf @ (Vector(c) + Vector(p))) for p in pts]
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
        orient_faces(s, f0, tuple(s.xf @ Vector(c)))

    def tris(s):
        return sum(len(f) - 2 for f in s.f)


# ---------------------------------------------------------------- components
def stone_wall(b, length, z0, z1, coarse=False, dep=(.07, .15), seed=0):
    """Frame: wall plane y=0, outward -y. Core + bevelled (frustum) blocks."""
    r = b.r
    b.box(SU, (0, .06, (z0 + z1) / 2), (length, .12, z1 - z0), skip='-z+z-y')
    ch = (.45, .65) if coarse else (.38, .55)
    cl = (1.3, 2.3) if coarse else (.9, 1.7)
    z = z0
    while z < z1 - .05:
        h = min(r.uniform(*ch), z1 - z)
        x = -length / 2 + r.uniform(0, .4)
        x0 = -length / 2
        while x0 < length / 2 - .02:
            w = r.uniform(*cl); x1 = min(x0 + w, length / 2)
            if length / 2 - x1 < .5: x1 = length / 2
            _block(b, x0 + .02, x1 - .02, z + .02, z + h - .02, r.uniform(*dep), .035)
            x0 = x1
        z += h


def _block(b, x0, x1, z0, z1, d, bv):
    c = [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]
    f = [(x0 + bv, z0 + bv), (x1 - bv, z0 + bv), (x1 - bv, z1 - bv), (x0 + bv, z1 - bv)]
    b.poly(ST, [(x, -d, z) for x, z in f])
    for i in range(4):
        j = (i + 1) % 4
        b.poly(ST, [(f[i][0], -d, f[i][1]), (c[i][0], .02, c[i][1]), (c[j][0], .02, c[j][1]), (f[j][0], -d, f[j][1])])


def clap_wall(b, length, z0, z1, mat=TI, row=.27, tilt=-8):
    b.box(mat, (0, .05, (z0 + z1) / 2), (length, .1, z1 - z0), skip='-z+z-y')
    z = z0 + row / 2
    while z < z1 - row * .3:
        b.box(mat, (0, -.035, z), (length, .035, row * 1.08), rot=(tilt, 0, 0), skip='+x-x-z')
        z += row


def vert_wall(b, length, z0, z1, mat=TI, pitch=.3, batten=True):
    """board-and-batten: boards plus battens in real geometry."""
    b.box(mat, (0, .05, (z0 + z1) / 2), (length, .1, z1 - z0), skip='-z+z-y')
    n = int(length / pitch)
    for i in range(n):
        x = -length / 2 + pitch * (i + .5)
        b.box(mat, (x, -.025, (z0 + z1) / 2), (pitch - .01, .03, z1 - z0), skip='+x-x-z+z+y')
        if batten: b.box(mat, (x + pitch / 2, -.055, (z0 + z1) / 2), (.045, .03, z1 - z0), skip='+x-x-z+z+y')


def slat_wall(b, length, z0, z1, mat=TI, pitch=.16, w=.1):
    b.box(ME, (0, .05, (z0 + z1) / 2), (length, .1, z1 - z0), skip='-z+z-y')
    for i in range(int(length / pitch)):
        b.box(mat, (-length / 2 + pitch * (i + .5), -.05, (z0 + z1) / 2), (w, .08, z1 - z0), skip='-z+z+y')


def window(b, x, z, w, h, fm=TI, shut=None, sill=ST, bars=(1, 2), depth=.14, lit=True, lintel=None, ledge=.22):
    f = .07
    zc = z + h / 2
    if lit: b.box(WL, (x, -.10, zc), (w - 2 * f, .02, h - 2 * f))
    b.box(GL, (x, -.13, zc), (w - 2 * f, .015, h - 2 * f))
    yc = -.13
    b.box(fm, (x, yc, z + h - f / 2), (w, depth, f), skip='+y')
    b.box(fm, (x, yc, z + f / 2), (w, depth, f), skip='+y')
    b.box(fm, (x - w / 2 + f / 2, yc, zc), (f, depth, h - 2 * f), skip='+y')
    b.box(fm, (x + w / 2 - f / 2, yc, zc), (f, depth, h - 2 * f), skip='+y')
    for i in range(1, bars[0] + 1):
        b.box(fm, (x - w / 2 + w * i / (bars[0] + 1), yc, zc), (.035, .06, h - 2 * f), skip='+y-z+z')
    for i in range(1, bars[1] + 1):
        b.box(fm, (x, yc, z + h * i / (bars[1] + 1)), (w - 2 * f, .06, .035), skip='+y+x-x')
    if lit and w > .9:
        cw = (w - 2 * f) * .24
        for sx in (-1, 1): b.box(SU, (x + sx * (w / 2 - f - cw / 2), -.118, zc + .05), (cw, .01, h - 2 * f - .1), skip='+y+x-x+z-z')
        b.box(SU, (x, -.118, z + h - f - .08), (w - 2 * f, .01, .12), skip='+y+x-x+z-z')
        if int(abs(x * 7 + z * 3)) % 3 == 0:
            b.box(WL, (x + (w * .12), -.112, z + .42), (.28, .02, .28), skip='+y')
            b.box(ME, (x + (w * .12), -.116, z + .22), (.04, .01, .22), skip='+y')
    if sill is not None: b.box(SN, (x, -.17 - ledge / 2 + .11, z + .035), (w + .18, ledge - .04, .06), skip='-z+y')
    if sill is not None: b.box(sill, (x, -.17 - ledge / 2 + .11, z - .04), (w + .24, ledge, .08), skip='+y-z')
    if lintel is not None: b.box(lintel, (x, -.12, z + h + .1), (w + .4, .2, .2))
    if shut is not None:
        sw = w / 2 - .01
        for sx in (-1, 1):
            cx = x + sx * (w / 2 + sw / 2 + .03)
            b.box(shut, (cx, -.10, zc), (sw, .04, h), skip='+y')
            for zz in (z + h * .2, z + h * .8):
                b.box(ME, (cx, -.13, zz), (sw, .015, .07), skip='+y+x-x+z-z')


def arch_outline(x, z0, w, h, n=7):
    r = w / 2; zc = z0 + h - r
    pts = [(x - r, z0), (x + r, z0)]
    for i in range(n + 1):
        a = i * pi / n
        pts.append((x + r * cos(a), zc + r * sin(a)))
    pts.append((x - r, z0))
    return pts[:-1]


def arch_window(b, x, z, w, h, surround=SU, fm=TI, door=False):
    b.prism(surround, arch_outline(x, z - .15, w + .6, h + .15 + .3), -.07, .02, True)
    b.prism(WL, arch_outline(x, z, w, h), -.085, -.07, True)
    b.prism(GL, arch_outline(x, z, w, h), -.10, -.09, True)
    f = .06
    b.box(fm, (x, -.11, z + (h - w / 2) * .55), (w, .05, .05))
    b.box(fm, (x, -.11, z + (h - w / 2) / 2 + (0 if door else 0)), (.04, .05, h - w / 2 + .2))
    b.box(fm, (x - w / 2, -.11, z + (h - w / 2) / 2 + .05), (f, .08, h - w / 2 + .1))
    b.box(fm, (x + w / 2, -.11, z + (h - w / 2) / 2 + .05), (f, .08, h - w / 2 + .1))
    b.box(ST, (x, -.12, z - .05), (w + .5, .3, .1))


def lantern(b, x, z, side=1):
    b.box(ME, (x, -.08, z + .3), (.04, .16, .04))
    b.box(ME, (x, -.2, z + .36), (.2, .04, .04))
    b.box(WL, (x, -.27, z + .08), (.15, .15, .24))
    b.box(ME, (x, -.27, z - .06), (.2, .2, .04))
    b.box(ME, (x, -.27, z + .23), (.22, .22, .05))
    b.box(ME, (x, -.27, z + .3), (.1, .1, .06))
    for sx in (-1, 1):
        for sy in (-1, 1): b.box(ME, (x + sx * .075, -.27 + sy * .075, z + .08), (.02, .02, .25))


def door(b, x, w, h, mat=TI, frame=ST, glazed=True):
    b.box(frame, (x, -.12, h + .12), (w + .8, .3, .24))
    b.box(frame, (x - w / 2 - .22, -.12, h / 2), (.44, .3, h))
    b.box(frame, (x + w / 2 + .22, -.12, h / 2), (.44, .3, h))
    for sx in (-1, 1):
        cx = x + sx * w / 4
        b.box(mat, (cx, -.1, h / 2), (w / 2 - .03, .06, h - .05))
        b.box(mat, (cx, -.14, h * .25), (w / 2 - .25, .03, h * .38), skip='-z+z+y')
        if glazed:
            b.box(WL, (cx, -.14, h * .68), (w / 2 - .35, .02, h * .3))
            b.box(ME, (cx, -.15, h * .68), (.03, .02, h * .3)); b.box(ME, (cx, -.15, h * .68), (w / 2 - .35, .02, .03))
        else:
            b.box(mat, (cx, -.14, h * .7), (w / 2 - .25, .03, h * .3), skip='-z+z+y')
        b.box(ME, (x + sx * .12, -.17, h * .48), (.04, .05, .22))
        for zz in (.3, h - .3): b.box(ME, (cx, -.14, zz), (w / 2 - .05, .02, .1))


def steps(b, x, w, n=4, rise=.17, run=.4, mat=ST, z0=0):
    for i in range(n):
        b.box(mat, (x, -.1 - run * (n - i - .5) - 0, z0 + rise * (n - i) / 2 - .02), (w + .1 * i, run, rise * (n - i)), skip='+y-z')
        b.box(SN, (x, -.1 - run * (n - i - .5), z0 + rise * (n - i) + .015), (w + .1 * i - .06, run - .08, .035), skip='-z+y')


def sign_board(b, x, z, w=3.4, h=.8, hang=True):
    """BLANK board: no text."""
    if hang:
        for sx in (-1, 1): b.box(ME, (x + sx * w * .4, -.25, z + h / 2 + .25), (.03, .03, .5))
        b.box(ME, (x, -.55, z + h + .5), (w + .3, .05, .05))
        for sx in (-1, 1): b.box(ME, (x + sx * w * .4, -.55, z + h + .25), (.03, .03, .5))
    b.box(TI, (x, -.55, z + h / 2), (w, .09, h))
    b.box(ME, (x, -.6, z + h / 2), (w - .1, .02, h - .1))
    b.box(TI, (x, -.62, z + h / 2), (w - .22, .03, h - .22))


def flower_box(b, x, y, z, L):
    b.box(TI, (x, y, z), (L, .26, .22))
    b.box(SN, (x, y, z + .13), (L - .05, .22, .05))
    n = max(2, int(L / .35))
    for i in range(n):
        xx = x - L / 2 + L * (i + .5) / n
        b.blob(FL, (xx, y + b.r.uniform(-.03, .03), z + .25), (.26, .13, .2), 1, 5, 2)
    for i in range(n):
        xx = x - L / 2 + L * (i + .5) / n
        b.blob(FL, (xx + .1, y + b.r.uniform(-.06, .06), z + .4), (.13, .1, .1), 1, 4, 2)


def balcony(b, x0, x1, z, depth=1.6, post=2.4, ends=(1, 1), iron=False, flowers=True, snow=True):
    L = x1 - x0; xc = (x0 + x1) / 2
    rail = ME if iron else TI
    b.box(TI, (xc, -depth / 2, z - .08), (L, depth, .16), skip='+z' if False else '')
    for i in range(int(L / 1.0) + 1):
        b.box(TI, (x0 + i * L / int(L / 1.0), -depth / 2, z - .22), (.12, depth + .22, .14), skip='+z-z')
    b.box(TI, (xc, -depth - .02, z - .27), (L + .2, .16, .2))
    ym = -depth + .07
    pc = max(2, int(L / post) + 1)
    for i in range(pc):
        b.box(rail, (x0 + .07 + (L - .14) * i / (pc - 1), ym, z + .55), (.12, .12, 1.1))
    for i in range(pc):
        bx = x0 + .07 + (L - .14) * i / (pc - 1)
        hh = depth * .8
        b.box(TI if not iron else ME, (bx, -depth / 2 + .05, z - .3 - hh / 2 + .1), (.1, .08, (depth ** 2 + hh ** 2) ** .5), rot=(180 / pi * atan2(depth, hh) * 1.0, 0, 0), skip='+y')
    bw = .03 if iron else .04
    bp = .11 if iron else .18
    for i in range(int((L - .3) / bp)):
        b.box(rail, (x0 + .15 + i * bp, ym, z + .52), (bw, bw, .82), skip='+z-z+y')
    b.box(rail, (xc, ym, z + 1.07), (L, .1, .06)); b.box(rail, (xc, ym, z + .12), (L, .07, .06))
    if snow: b.box(SN, (xc, ym, z + 1.12), (L, .13, .05))
    for sx, on in zip((x0, x1), ends):
        if not on: continue
        sgn = 1 if sx == x0 else -1
        b.box(rail, (sx + sgn * .07, -depth / 2, z + 1.07), (.08, depth, .06)); b.box(rail, (sx + sgn * .07, -depth / 2, z + .12), (.06, depth, .06))
        for i in range(int((depth - .3) / bp)):
            b.box(rail, (sx + sgn * .07, -.2 - i * bp, z + .52), (bw, bw, .82), skip='+z-z+y')
    if flowers:
        k = max(1, int(L / 2.6))
        for i in range(k):
            flower_box(b, x0 + L * (i + .5) / k, ym - .02, z + 1.28, min(1.5, L / k - .5))


def roof_sheet(b, u0, u1, v0, v1, th, seed, cell=1.1, lip=.28, mat=SN, drop=.22, flat=False):
    """snow slab in a frame where roof surface is w=0 (u across, v down slope).
    Rolled eave cornice at v1 end."""
    r = random.Random(seed); f0 = len(b.f)
    nu = max(2, int((u1 - u0) / cell)); nv = max(2, int((v1 - v0) / cell))
    ph = [r.uniform(0, 6) for _ in range(4)]
    def hgt(u, v):
        return max(th * .3, th * (.7 + .55 * sin(u * .45 + ph[0]) * cos(v * .6 + ph[1]) + .3 * sin(u * 1.3 + v * .9 + ph[2]) + .14 * sin(u * 3.1 - v * 2.3 + ph[3]) + r.uniform(-.09, .09)) * (1 + .25 * max(0, 1 - v / 2.0)))
    rows = []
    for j in range(nv + 1):
        v = v0 + (v1 - v0) * j / nv
        row = []
        for i in range(nu + 1):
            u = u0 + (u1 - u0) * i / nu
            row.append((u, v, hgt(u, v) if 0 < i < nu and j > 0 else (hgt(u, v) * .7)))
        rows.append(row)
    # eave lip rows (curl over the edge)
    last = rows[-1]
    rows.append([(u, v + lip * .5, w * 1.0 + .02 + .05 * sin(u * 2.1)) for u, v, w in last])
    rows.append([(u, v + lip * .85, w * .8 - drop * .2) for u, v, w in last])
    rows.append([(u, v + lip * 1.0 + .05 * sin(u * 3.3 + 1), w * .4 - drop * .65) for u, v, w in last])
    rows.append([(u, v + lip * .9, w * .1 - drop * (1.0 + .5 * max(0, sin(u * 1.9)))) for u, v, w in last])
    idx = []
    n0 = len(b.v)
    for row in rows:
        for p in row: b.v.append(tuple(b.xf @ Vector(p)))
    W = nu + 1
    for j in range(len(rows) - 1):
        for i in range(nu):
            a = n0 + j * W + i
            b.f.append((a, a + 1, a + W + 1, a + W)); b.m.append(mat); b.sm.append(True)
    # side skirts to roof plane
    for sg, i in ((0, 0), (1, nu)):
        base = len(b.v)
        for j in range(len(rows)): b.v.append(tuple(b.xf @ Vector((rows[j][i][0], rows[j][i][1], 0.0 if j < nv + 1 else -drop * .8))))
        for j in range(len(rows) - 1):
            a = n0 + j * W + i
            q = (a, a + W, base + j + 1, base + j) if sg == 0 else (a + W, a, base + j, base + j + 1)
            b.f.append(q); b.m.append(mat); b.sm.append(True)
    # ridge-side skirt
    base = len(b.v)
    for i in range(nu + 1): b.v.append(tuple(b.xf @ Vector((rows[0][i][0], rows[0][i][1], 0.0))))
    for i in range(nu):
        b.f.append((n0 + i + 1, n0 + i, base + i, base + i + 1)); b.m.append(mat); b.sm.append(True)
    orient_faces(b, f0, tuple(b.xf @ Vector(((u0 + u1) / 2, (v0 + v1) / 2, -.1))))


def icicles(b, u0, u1, Ls, th, pitch, seed):
    """icicle clusters hanging (world -z) from the eave; call inside the slope frame."""
    r = random.Random(seed)
    d = Vector((0, sin(radians(pitch)), -cos(radians(pitch)))); e = Vector((0, cos(radians(pitch)), sin(radians(pitch))))
    u = u0 + r.uniform(0, 1.5)
    while u < u1:
        for k in range(r.randint(3, 5)):
            uu = u + k * .13; L = r.uniform(.25, .75); rr = .045
            P = Vector((uu, Ls + .05, -th - .2))
            base = [P + rr * (cos(a) * Vector((1, 0, 0)) + sin(a) * e) for a in (0, 2.1, 4.2)]
            tip = P + L * d
            f0 = len(b.f)
            for i in range(3): b.poly(SN, [tuple(base[i]), tuple(base[(i + 1) % 3]), tuple(tip)], True)
            orient_faces(b, f0, tuple(b.xf @ (P + L * .4 * d)))
        u += r.uniform(1.8, 4.5)


def gable_roof(b, cx, cy, z0, ridge_len, hw, pitch, axis='x', oh_e=1.3, oh_g=.8, ends=(True, True), style='seam',
               snow=1.0, th=.13, wallmat=TI, rows=.22, rib=.5, seed=1, snow_from=0.4, gables=True, hip_snow_cut=0.0, rmat=RO):
    H = hw * tan(radians(pitch))
    rz = 0 if axis == 'x' else 90
    with b.frame((cx, cy, z0), (0, 0, rz)):
        Ls = hw / cos(radians(pitch)) + oh_e
        Lx = ridge_len + (oh_g if ends[0] else 0) + (oh_g if ends[1] else 0)
        xc = ((oh_g if ends[1] else 0) - (oh_g if ends[0] else 0)) / 2
        for sgn in (1, -1):
            with b.frame((0, 0, H), (-pitch, 0, 0 if sgn == 1 else 180)):
                xs = xc * sgn
                b.box(rmat, (xs, Ls / 2 - .05, -th / 2), (Lx, Ls + .1, th), skip='+z' if False else '')
                # courses
                if style == 'seam':
                    for i in range(int(Lx / rib) + 1):
                        b.box(rmat, (xs - Lx / 2 + i * Lx / int(Lx / rib), Ls / 2, .02), (.05, Ls, .04), skip='-z')
                elif style == 'rows':
                    k = int(Ls / rows)
                    for i in range(k):
                        b.box(rmat, (xs, rows * (i + .5) + .0, .015 + (i % 2) * .008), (Lx, rows * .98, .03), rot=(-4, 0, 0), skip='-z+x-x')
                elif style == 'corr':
                    for i in range(int(Lx / rib) + 1):
                        b.box(rmat, (xs - Lx / 2 + i * Lx / int(Lx / rib), Ls / 2, .03), (.1, Ls, .06), skip='-z')
                # fascia, rafter tails
                b.box(TI, (xs, Ls - .02, -th - .1), (Lx, .07, .3))
                for i in range(int(Lx / 1.3) + 1):
                    b.box(TI, (xs - Lx / 2 + .2 + i * (Lx - .4) / int(Lx / 1.3), Ls - .32, -th - .16), (.13, .72, .17))
                for ex in (-1, 1):
                    if not ends[0 if ex < 0 else 1]: continue
                    b.box(TI, (xs + ex * (Lx / 2 - .04), Ls / 2, -th - .06), (.1, Ls, .28))
                    b.box(ME, (xs + ex * (Lx / 2 + .005), Ls / 2, .02), (.02, Ls, .08))
                b.box(ME, (xs, Ls - .06, -th * .3), (Lx, .02, .1))
                for i in range(int(Lx / .9)):
                    b.box(TI, (xs - Lx / 2 + .3 + i * .9, Ls - .06, -th - .3), (.12, .05, .12), rot=(0, 45, 0), skip='+y-x+x')
                for i in range(int(Lx / .7)):
                    b.box(rmat, (xs - Lx / 2 + .35 + i * .7, .0, .1), (.66, .38, .12), rot=(0, 0, 0), skip='-z+x-x')
                if snow > 0:
                    u0 = xs - Lx / 2 + (.12 if ends[0] else 0); u1 = xs + Lx / 2 - (.12 if ends[1] else 0)
                    roof_sheet(b, u0, u1, 0.0 + snow_from, Ls - .25, th * 0 + .3 * snow + .1, seed + (0 if sgn == 1 else 7), cell=.8, lip=.45, drop=.3)
                    icicles(b, xs - Lx / 2 + .4, xs + Lx / 2 - .4, Ls, th, pitch, seed + sgn)
                    for i in range(int(Lx / 2.0)):
                        gx = xs - Lx / 2 + .7 + i * (Lx - 1.4) / max(1, int(Lx / 2.0) - 1)
                        b.box(ME, (gx, Ls - 1.3, .12), (.06, .06, .28), skip='-z+y'); b.box(ME, (gx, Ls - 1.3, .24), (.5, .03, .03), skip='-z+y+x-x')
            # ridge cap
        with b.frame((0, 0, H)):
            b.box(rmat, (xc, 0, .03), (Lx + .1, .35, .18), rot=(0, 0, 0))
            if snow > 0: b.blob(SN, (xc, 0, .13), (Lx / 2 - .2, .32, .26), 1, 8, 3)
        if gables:
            for k, ex in enumerate((-1, 1)):
                if not ends[k]: continue
                with b.frame((ex * ridge_len / 2, 0, 0), (0, 0, 90 * ex)):
                    # infill rows (clapboard triangle)
                    b.prism(wallmat, [(-hw, 0), (hw, 0), (0, H)], .02, .25)
                    for t in (.3, .62):
                        for sg in (-1, 1):
                            cxp, czp = sg * hw * (1 - t) * .98, t * H
                            b.prism(TI, [(cxp + .11 * cos(a * pi / 4), czp + .11 * sin(a * pi / 4)) for a in range(8)], -.55, .1)
                    z = .1
                    while z < H - .2:
                        wd = hw * (1 - (z + .1) / H) * 2
                        b.box(wallmat, (0, -.035, z), (wd, .035, .21), rot=(-8, 0, 0), skip='+x-x')
                        z += .2
    return H


def chimney(b, x, y, z0, z1, w=1.5, d=1.5, mat=ST, snow=True, seed=2):
    with b.frame((x, y, z0)):
        zz = 0.0
        r = b.r
        while zz < z1 - z0 - .45:
            h = r.uniform(.28, .4)
            for k in range(2):
                for sgn in (-1, 1):
                    pass
            b.box(mat, (0, 0, zz + h / 2), (w + r.uniform(-.04, .04), d + r.uniform(-.04, .04), h - .02), skip='-z')
            zz += h
        H = z1 - z0
        b.box(ST, (0, 0, H - .3), (w + .35, d + .35, .14)); b.box(ST, (0, 0, H - .18), (w + .55, d + .55, .1))
        b.box(ME, (0, 0, H - .05), (w * .6, d * .6, .1))
        for sx in (-1, 1):
            for sy in (-1, 1): b.box(ST, (sx * w * .27, sy * d * .27, H + .1), (.2, .2, .4))
        b.box(ST, (0, 0, H + .36), (w + .45, d + .45, .1))
        if snow: b.blob(SN, (0, 0, H + .5), (w * .6, d * .6, .22), 1, 8, 3)


def snow_ground(b, x0, x1, y, n, rad=.8, h=.5, seed=3):
    r = random.Random(seed)
    for i in range(n):
        x = x0 + (x1 - x0) * (i + r.random() * .6) / n
        b.blob(SN, (x, y + r.uniform(-.6, .1), 0), (r.uniform(.9, 2.0) * rad, r.uniform(.6, 1.2) * rad, h), 1, 7, 3)


def planter(b, x, y, w=1.1):
    b.box(TI, (x, y, .25), (w, .45, .5), skip='-z')
    b.box(TI, (x, y, .52), (w + .1, .55, .06))
    b.blob(FL, (x, y, .7), (w * .4, .17, .18), 1, 5, 2)
    b.blob(SN, (x, y, .66), (w * .5, .26, .2), 1, 7, 3)


def entrance_snow(b, x, y, sgn=-1, length=9.0, width=2.6, seed=1):
    """shovelled path from a door at (x,y) outward (sgn=-1 is -Y), snow berms either side, trampled footprints."""
    r = random.Random(seed)
    yc = y + sgn * length / 2
    b.box(ST, (x, yc, .012), (width, length, .03), skip='-z')
    n = int(length / 1.1)
    for i in range(n):
        yy = y + sgn * (.6 + i * length / n)
        for sx in (-1, 1):
            b.blob(SN, (x + sx * (width / 2 + .45), yy + r.uniform(-.2, .2), 0), (.55 + r.uniform(0, .25), .75, .42 + r.uniform(0, .15)), 1, 7, 3)
    for i in range(int(length / .7)):
        b.box(ST, (x + (.35 if i % 2 else -.35) + width * .05, y + sgn * (.5 + i * .7), .005), (.13, .32, .02), rot=(0, 0, r.uniform(-8, 8)), skip='-z')
    # trampled trench leaving the path
    for i in range(14):
        b.box(ST, (x + width / 2 + .6 + i * .65, y + sgn * (length - .5 - i * .15), .005), (.14, .33, .02), rot=(0, 0, 80 + r.uniform(-10, 10)), skip='-z')
        b.blob(SN, (x + width / 2 + .6 + i * .65, y + sgn * (length - .1 - i * .15), 0), (.3, .12, .1), 1, 5, 2)


def sides(cx, cy, W, D):
    return {'f': ((cx, cy - D / 2, 0), 0, W), 'b': ((cx, cy + D / 2, 0), 180, W), 'l': ((cx - W / 2, cy, 0), -90, D), 'r': ((cx + W / 2, cy, 0), 90, D)}


def eaves_belt(b, length, z, mat=TI, h=.28):
    b.box(mat, (0, -.1, z), (length + .1, .22, h))


def dormer(b, x, yf, zf, w=2.2, wall_h=2.3, depth=2.6, pitch=38, rmat=RO, win=True, fm=TI, shut=None, snow=1.0, side=TI):
    # front face at yf, building goes +y
    with b.frame((x, yf, zf)):
        b.box(side, (0, depth / 2, wall_h / 2), (w, depth, wall_h), skip='-y-z')
        for sx in (-1, 1): b.box(side, (sx * (w / 2 + .05), depth / 2, wall_h / 2), (.1, depth, wall_h), skip='-z')
        if win: window(b, 0, .35, w - .7, wall_h - .6, fm=fm, shut=shut, bars=(1, 1))
        b.box(TI, (0, -.1, wall_h + .02), (w + .3, .2, .12))
        gable_roof(b, 0, depth / 2 - .2, wall_h, depth, w / 2 + .15, pitch, axis='y', oh_e=.4, oh_g=.5, ends=(True, False), snow=snow, rmat=rmat, th=.1, rib=.5, seed=9, wallmat=side)


def finish(b, name, mats_fn):
    me = bpy.data.meshes.new(name)
    me.from_pydata(b.v, [], b.f)
    me.validate()
    for pi_, p in enumerate(me.polygons): p.material_index = b.m[pi_]; p.use_smooth = b.sm[pi_]
    me.update()
    uv = me.uv_layers.new(name='UVMap')
    for p in me.polygons:
        n = p.normal
        t = Vector((1, 0, 0)) if abs(n.x) < .7 else Vector((0, 1, 0))
        bt = n.cross(t).normalized()
        if bt.z < -.001: bt = -bt
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            uv.data[li].uv = (co.dot(t), co.dot(bt))
    mats_fn(me)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


# ---------------------------------------------------------------- materials (preview look; UE uses its own M_* graphs)
def make_materials(pal):
    mats = []
    for name in SLOTS:
        m = bpy.data.materials.new(name); m.use_nodes = True
        t = m.node_tree; N = t.nodes; Lk = t.links
        bs = N['Principled BSDF']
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
        a, c = pal[name]
        if name == 'M_Stone':
            vo = N.new('ShaderNodeTexVoronoi'); vo.inputs['Scale'].default_value = 1
            Lk.new(mp((2.2, 2.2, 2.2)), vo.inputs['Vector'])
            mix = N.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs[0].default_value = .5
            Lk.new(ramp(noise(5), a, c), mix.inputs[6]); bw = N.new('ShaderNodeRGBToBW'); Lk.new(vo.outputs['Color'], bw.inputs[0]); Lk.new(bw.outputs[0], mix.inputs[7])
            col = N.new('ShaderNodeBrightContrast'); col.inputs['Bright'].default_value = -.1; Lk.new(mix.outputs[2], col.inputs['Color'])
            Lk.new(col.outputs[0], bs.inputs['Base Color']); bs.inputs['Roughness'].default_value = .9; bump(noise(14), .03, .8)
        elif name == 'M_Timber':
            g = noise(1, 5, (.9, 16, 1))
            Lk.new(ramp(g, a, c), bs.inputs['Base Color']); bs.inputs['Roughness'].default_value = .7; bump(g, .01, .6)
        elif name == 'M_Roof':
            Lk.new(ramp(noise(3, 3), a, c), bs.inputs['Base Color']); bs.inputs['Roughness'].default_value = .45
            bs.inputs['Metallic'].default_value = pal.get('roof_metal', .5); bump(noise(40, 2), .01, .4)
        elif name == 'M_Stucco':
            Lk.new(ramp(noise(2, 4), a, c), bs.inputs['Base Color']); bs.inputs['Roughness'].default_value = .88; bump(noise(60, 3), .012, .7)
        elif name == 'M_Glass':
            bs.inputs['Base Color'].default_value = (*a, 1); bs.inputs['Roughness'].default_value = .02
            bs.inputs['Metallic'].default_value = .0; bs.inputs['Coat Weight'].default_value = 1.0; bs.inputs['Alpha'].default_value = .4
        elif name == 'M_WindowLit':
            for k in ('Emission Color',): pass
            Lk.new(ramp(noise(.7, 2), a, c), bs.inputs['Emission Color']); bs.inputs['Emission Strength'].default_value = 3.2
            bs.inputs['Base Color'].default_value = (0, 0, 0, 1)
        elif name == 'M_Metal':
            bs.inputs['Base Color'].default_value = (*a, 1); bs.inputs['Metallic'].default_value = .9; bs.inputs['Roughness'].default_value = .38
        elif name == 'M_Snow':
            bs.inputs['Base Color'].default_value = (.8, .85, .92, 1); bs.inputs['Roughness'].default_value = .55
            bs.inputs['Subsurface Weight'].default_value = .25; bs.inputs['Subsurface Radius'].default_value = (.5, .7, 1.0)
            bump(noise(9, 5), .09, 1.0)
        elif name == 'M_Flora':
            vo = N.new('ShaderNodeTexVoronoi'); vo.inputs['Scale'].default_value = 1
            Lk.new(mp((28, 28, 28)), vo.inputs['Vector'])
            fr = N.new('ShaderNodeValToRGB'); fr.color_ramp.interpolation = 'CONSTANT'; fr.color_ramp.elements[0].color = (*a, 1); fr.color_ramp.elements[1].color = (*c, 1); fr.color_ramp.elements[1].position = .78
            Lk.new(vo.outputs['Distance'], fr.inputs[0]); Lk.new(fr.outputs[0], bs.inputs['Base Color']); bs.inputs['Roughness'].default_value = .7
        mats.append(m)
    return mats


PAL_A = {'M_Stone': ((.5, .43, .34), (.74, .68, .58)), 'M_Timber': ((.2, .115, .055), (.43, .25, .12)), 'M_Roof': ((.05, .16, .12), (.09, .24, .18)),
         'M_Stucco': ((.72, .63, .5), (.8, .72, .6)), 'M_Glass': ((.16, .24, .3), 0), 'M_WindowLit': ((1, .5, .17), (1, .72, .35)), 'M_Metal': ((.04, .04, .04), 0),
         'M_Snow': (0, 0), 'M_Flora': ((.05, .16, .05), (.7, .05, .03))}
PAL_B = dict(PAL_A, M_Stone=((.28, .29, .3), (.5, .5, .5)), M_Timber=((.45, .3, .15), (.65, .46, .25)), M_Roof=((.12, .2, .08), (.35, .42, .12)),
             M_Stucco=((.5, .5, .5), (.6, .6, .6)), M_Metal=((.08, .08, .09), 0))
PAL_C = dict(PAL_A, M_Stone=((.6, .55, .47), (.78, .73, .63)), M_Timber=((.1, .25, .18), (.14, .33, .24)), M_Roof=((.09, .1, .13), (.16, .17, .21)),
             M_Stucco=((.86, .7, .43), (.93, .8, .55)), roof_metal=.2)
PAL_D = dict(PAL_A, M_Stone=((.38, .36, .33), (.6, .58, .52)), M_Timber=((.25, .17, .1), (.5, .36, .2)), M_Roof=((.4, .11, .07), (.6, .2, .1)),
             M_Stucco=((.85, .85, .8), (.95, .95, .9)), roof_metal=.7)


# ---------------------------------------------------------------- Hotel A: timber-and-stone grand hotel
def hotel_a(b):
    Zs, Zt = 3.2, 10.4
    def fw(cx, cy, W, D, faces, posts=True):
        for k in faces:
            loc, rz, L = sides(cx, cy, W, D)[k]
            with b.frame(loc, (0, 0, rz)):
                stone_wall(b, L, -.4, Zs, coarse=(k == 'b'), seed=ord(k))
                clap_wall(b, L, Zs, Zt, TI)
                b.box(TI, (0, -.12, Zs), (L + .3, .3, .3)); b.box(TI, (0, -.1, 6.8), (L + .1, .2, .22))
    # main block + wings
    fw(0, 0, 38, 16, 'fb'); fw(-26, -3, 14, 22, 'fbl'); fw(26, -3, 14, 22, 'fbr')
    for cx in (-26, 26):
        for sx in (-1, 1):
            for yy in (-14, 8):
                b.box(TI, (cx + sx * 7, yy, (Zs + Zt) / 2), (.5, .5, Zt - Zs), skip='-z')
                for qi in range(10):
                    qw = 1.2 if qi % 2 else .85
                    b.box(ST, (cx + sx * 7 + (sx * (qw - .9) / 2 if qi % 2 else 0), yy, .2 + qi * .38), (qw, 1.0 if not qi % 2 else 1.25, .36), skip='-z')
    # entrance block
    fw(0, -10, 12, 4, 'f')
    for sx, rzz in ((-1, 90), (1, -90)):
        with b.frame((sx * 6, -10, 0), (0, 0, rzz + 180)):
            stone_wall(b, 4, -.4, Zs); clap_wall(b, 4, Zs, Zt)
    for sx, rzz in ((-1, -90), (1, 90)):
        with b.frame((sx * 19, -11, 0), (0, 0, rzz + 180)):
            stone_wall(b, 6, -.4, Zs, coarse=True); clap_wall(b, 6, Zs, Zt)
    for sx in (-1, 1): b.box(ST, (sx * 6, -12, 1.9), (1., 1., 4.2)); b.box(TI, (sx * 6, -12, 7), (.5, .5, 7.4))
    # windows & details by face
    def rowwin(loc, rz, xs, zs, w=1.5, h=1.85, **kw):
        with b.frame(loc, (0, 0, rz)):
            for z in zs:
                for x in xs: window(b, x, z, w, h, **kw)
    def tr(xs): return xs
    # main front (y=-8): ground stone windows, 2 upper rows
    L = [-16.5, -13, -9.5, 9.5, 13, 16.5]
    rowwin((0, -8, 0), 0, L, [.95], 1.6, 1.7, shut=TI)
    rowwin((0, -8, 0), 0, L, [4.1, 7.7], 1.5, 1.9, shut=TI, sill=TI, bars=(1, 2))
    with b.frame((0, -8, 0)):
        for sx in (-1, 1):
            balcony(b, sx * 7.0 if sx > 0 else -18.9, 18.9 if sx > 0 else -7.0, 3.45, 1.8)
            balcony(b, sx * 7.0 if sx > 0 else -18.9, 18.9 if sx > 0 else -7.0, 7.05, 1.8)
    # entrance front (y=-12)
    with b.frame((0, -12, 0)):
        door(b, 0, 2.6, 3.0, glazed=True); steps(b, 0, 4.4, 4)
        for sx in (-1, 1): lantern(b, sx * 2.6, 2.4)
        sign_board(b, 0, 3.6, 3.6, .8)
        for sx in (-1, 1): window(b, sx * 3.5, .95, 1.4, 1.7, shut=TI)
        for x in (-3.5, 0, 3.5): window(b, x, 4.2, 1.5, 2.0, shut=TI)
        balcony(b, -4.8, 4.8, 3.45, 1.7)
        for x in (-3, 3): window(b, x, 7.7, 1.5, 2.0, shut=TI, sill=TI)
        window(b, 0, 7.7, 1.4, 2.0, shut=TI, sill=TI)
        balcony(b, -4.8, 4.8, 7.05, 1.4)
    # wings front y=-14 and sides
    for cx in (-26, 26):
        rowwin((cx, -14, 0), 0, [-3.7, 0, 3.7], [.95], 1.6, 1.7, shut=TI)
        rowwin((cx, -14, 0), 0, [-3.5, 0, 3.5], [4.1, 7.7], 1.6, 1.9, shut=TI, sill=TI)
        with b.frame((cx, -14, 0)):
            balcony(b, -6.2, 6.2, 3.45, 1.8); balcony(b, -6.2, 6.2, 7.05, 1.8)
            lantern(b, 0, 2.5)
        # side
        loc, rz, Ls = sides(cx, -3, 14, 22)['r' if cx > 0 else 'l']
        ys = [-8, -4.7, -1.4, 1.9, 5.2]
        rowwin(loc, rz, ys, [.95], 1.5, 1.7, shut=TI); rowwin(loc, rz, ys, [4.1, 7.7], 1.5, 1.9, shut=TI, sill=TI)
        with b.frame(loc, (0, 0, rz)): balcony(b, -4.5, 7, 7.05, 1.5)
    # back y=8
    xs = [x for x in range(-30, 31, 5) if abs(x) not in (20,)]
    rowwin((0, 8, 0), 180, xs, [.95], 1.5, 1.7, shut=TI); rowwin((0, 8, 0), 180, xs, [4.1, 7.7], 1.4, 1.9, shut=TI, sill=TI)
    with b.frame((0, 8, 0), (0, 0, 180)):
        balcony(b, -13, -4, 3.45, 1.5, flowers=False); balcony(b, 4, 13, 7.05, 1.5, flowers=False)
        door(b, 0, 2.2, 2.7, glazed=True); steps(b, 0, 3.4, 3); lantern(b, -2.1, 2.3); lantern(b, 2.1, 2.3)
    # roofs
    gable_roof(b, 0, 0, Zt, 38, 8, 38, 'x', oh_e=1.7, oh_g=.3, style='rows', rows=.2, seed=11, ends=(True, True), gables=True)
    gable_roof(b, 0, -10, Zt, 8, 6, 40, 'y', oh_e=1.2, oh_g=.9, style='rows', rows=.2, seed=21, ends=(True, False))
    H = gable_roof(b, -26, -3, Zt, 22, 7, 38, 'y', oh_e=1.4, oh_g=1.0, style='rows', rows=.2, seed=31)
    gable_roof(b, 26, -3, Zt, 22, 7, 38, 'y', oh_e=1.4, oh_g=1.0, style='rows', rows=.2, seed=41)
    # gable windows (wing fronts) and entrance gable
    for cx in (-26, 26):
        with b.frame((cx, -14.05, Zt)): window(b, 0, .8, 1.4, 1.6, shut=TI); lantern(b, 0, .2)
    with b.frame((0, -12.05, Zt)):
        window(b, 0, .9, 1.4, 1.7, shut=TI)
    # dormers on main roof front
    for x in (-14, -9.5, 9.5, 14): dormer(b, x, -5.1, 12.3, shut=TI, snow=1.0)
    # chimneys
    for x, y in ((-12, 2.4), (12, 2.4), (0, 2.8)): chimney(b, x, y, 13.4, 20.2)
    chimney(b, -26, 2, 12.8, 19.3, 1.4, 1.4)
    # snow on ground
    snow_ground(b, -34, 34, -15.5, 28, 1.0, .55)
    snow_ground(b, -34, 34, 9.3, 20, 1.0, .5, seed=5)
    # lamp posts + planter flanking the steps
    for sx in (-1, 1):
        b.box(ME, (sx * 4.6, -13.9, 1.5), (.1, .1, 3)); b.box(WL, (sx * 4.6, -13.9, 3.2), (.3, .3, .4)); b.box(ME, (sx * 4.6, -13.9, 3.5), (.4, .4, .08))
    # eave-side verandah on the side of main roof is the roof overhang itself
    # valley drifts where wing roofs meet the main roof
    for sx in (-1, 1):
        for i in range(8):
            t = i / 7
            b.blob(SN, (sx * (19 + 7 * t), -8 + 7 * t, Zt + 5.47 * t + .15), (1.3, 1.3, .55), 1, 7, 3)
    entrance_snow(b, 0, -13.8, -1, 9, 3.8, 1)
    for sx in (-1, 1): planter(b, sx * 2.9, -12.5)
    entrance_snow(b, 0, 9.4, 1, 7, 3.0, 2)
    for sx in (-1, 1): planter(b, sx * 2.3, 8.6)
    return 'A'


def flat_roof(b, x0, x1, y0, y1, z, seed, snow=.45, sedum=True, th=.4):
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    b.box(ME, (cx, cy, z - .15), (x1 - x0 + 1.0, y1 - y0 + 1.0, .3))
    b.box(TI, (cx, cy, z - .35), (x1 - x0 + 1.0, y1 - y0 + 1.0, .2), skip='+z')
    b.box(RO, (cx, cy, z + .05), (x1 - x0, y1 - y0, .1))
    r = random.Random(seed)
    with b.frame((x0, y0, z + .1)):
        W, Dd = x1 - x0, y1 - y0
        k = int(W / 4.5)
        for i in range(k):
            ux0 = W * i / k + .3; ux1 = W * (i + 1) / k - .1 - r.uniform(0, 1.2)
            with b.frame((0, 0, 0)):
                roof_sheet(b, ux0, ux1, .5, Dd - .5, snow, seed + i, cell=1.2, lip=0, drop=0)
    for sx in (-1, 1): b.box(ME, ((x0 + x1) / 2, (y0 if sx < 0 else y1) + sx * .5, z + .2), (x1 - x0 + 1, .08, .4))
    b.box(ME, (x0 - .5, cy, z + .2), (.08, y1 - y0 + 1, .4)); b.box(ME, (x1 + .5, cy, z + .2), (.08, y1 - y0 + 1, .4))


def hotel_b(b):
    # stone fireplace wing (left), glass ground floor, cantilevered larch upper volume, flat snow/green roofs
    Z1, Z2 = 3.6, 7.4
    # ground core (dark, behind glass)
    b.box(ME, (4, 2.0, 1.8), (46, 10, 3.6), skip='-z')
    # stone wing
    with b.frame((-25, -8, 0)): stone_wall(b, 8, -.4, 8.2, seed=3)
    with b.frame((-29, 0, 0), (0, 0, -90)): stone_wall(b, 16, -.4, 8.2, coarse=True, seed=4)
    with b.frame((-25, 8, 0), (0, 0, 180)): stone_wall(b, 8, -.4, 8.2, coarse=True, seed=5)
    with b.frame((-21, 0, 0), (0, 0, 90)): stone_wall(b, 16, -.4, 8.2, coarse=True, seed=6)
    b.box(ST, (-25, 0, 8.2), (9, 17, .1))
    flat_roof(b, -29, -21, -8, 8, 8.3, 50, snow=.5)
    # glass curtain wall ground floor, front y=-7
    with b.frame((4, -7, 0)):
        n = 21
        for i in range(n + 1):
            b.box(ME, (-23 + 46 * i / n, -.12, 1.8), (.12, .26, 3.6), skip='-z')
        for z in (.1, 3.5): b.box(ME, (0, -.12, z), (46, .26, .2))
        b.box(ME, (0, -.12, 2.5), (46, .22, .06))
        b.box(GL, (0, -.1, 1.9), (46, .03, 3.3))
        b.box(WL, (0, 1.6, 1.9), (46, .04, 3.2)); b.box(SU, (0, 2.0, 3.45), (46, 3.5, .1), skip='-y')
        for i in range(12): b.box(WL, (-21 + i * 4, .6, 3.3), (.9, .9, .06), skip='+z')
        for i in range(11): b.box(SU, (-20 + i * 4 + b.r.uniform(-.8, .8), .9, 1.5), (.9, .12, 2.9), skip='+y-z')
        for i in range(8):
            xx = -21 + i * 6 + b.r.uniform(-.8, .8); b.box(WL, (xx, 1.2, .8), (.9, .5, .5)); b.box(TI, (xx, 1.2, .35), (1.4, .8, .7), skip='-z')
        # entrance
        b.box(TI, (-1, -2.2, 3.35), (9, 4.8, .22)); b.box(ME, (-1, -4.62, 3.35), (9.1, .06, .3))
        for sx in (-1, 1): b.box(ME, (-1 + sx * 4.2, -4.2, 1.7), (.16, .16, 3.4))
        sign_board(b, -1, 3.7, 3.6, .9, hang=False)
        steps(b, -1, 5, 3, run=.45, z0=0)
        for sx in (-1, 1): lantern(b, -1 + sx * 2.6, 2.6)
    # cantilevered upper volume (x -20..29, y -11..7), vertical larch slats
    for (loc, rz, L, zc) in (((4.5, -11, 0), 0, 49, 0), ((4.5, 7, 0), 180, 49, 0)):
        with b.frame(loc, (0, 0, rz)):
            slat_wall(b, L, Z1, Z2)
    for sx, loc in ((1, (29, -2, 0)), (-1, (-20, -2, 0))):
        with b.frame(loc, (0, 0, 90 * sx)): slat_wall(b, 18, Z1, Z2)
    b.box(ME, (4.5, -2, Z1 - .15), (49.2, 18.2, .3)); b.box(ME, (4.5, -2, Z2 + .1), (49.4, 18.4, .2))
    b.box(TI, (4.5, -2, Z1 - .4), (49, 18, .2), skip='+z')
    # windows (deep box windows) on upper volume front/back
    with b.frame((4.5, -11, 0)):
        for x in (-20, -14, -8, -2, 4, 10, 16, 21):
            window(b, x, 4.6, 3.6, 2.4, fm=ME, sill=None, bars=(1, 0), depth=.3, ledge=0)
            b.box(TI, (x, -.28, 7.0), (4.0, .5, .12)); b.box(TI, (x, -.28, 4.4), (4.0, .5, .12))
        lantern(b, 11.5, 4.2)
    with b.frame((4.5, 7, 0), (0, 0, 180)):
        for x in (-20, -13, -6, 1, 8, 15, 21): window(b, x, 4.6, 2.4, 2.4, fm=ME, sill=None, bars=(1, 0), depth=.3, ledge=0)
    for sx, loc in ((1, (29, -2, 0)), (-1, (-20, -2, 0))):
        with b.frame(loc, (0, 0, 90 * sx)):
            for x in (-6, -1.5, 3, 7): window(b, x, 4.6, 2.2, 2.4, fm=ME, sill=None, bars=(1, 0), depth=.3, ledge=0)
    # east end glass balcony
    with b.frame((29, -2, 0), (0, 0, 90)):
        b.box(TI, (0, -1.1, 3.4), (10, 2.2, .2)); b.box(GL, (0, -2.1, 4.1), (10, .04, 1.1)); b.box(ME, (0, -2.1, 4.7), (10, .08, .06))
        for i in range(5): b.box(ME, (-4.5 + i * 2.25, -2.1, 4.1), (.06, .06, 1.2))
        b.box(SN, (0, -2.05, 4.75), (10, .12, .05))
    flat_roof(b, -20, 29, -11, 7, Z2 + .2, 60, snow=.5)
    # plant enclosure + flues
    b.box(ME, (14, 2, Z2 + 1.3), (6, 3, 2)); b.box(SN, (14, 2, Z2 + 2.4), (6.2, 3.2, .2))
    for x in (-25, -23.5):
        b.box(ME, (x, 0, 8.3 + 1.5), (.5, .5, 3)); b.box(ME, (x, 0, 8.3 + 3.1), (.8, .8, .15))
    # terrace deck with glass balustrade, loungers and snow
    with b.frame((-6, -15, 0)):
        for i in range(int(22 / .3)):
            b.box(TI, (-11 + .3 * (i + .5), 0, .22), (.28, 16, .08), skip='-z+x-x')
        b.box(TI, (0, 0, .1), (22, 16, .2), skip='+z')
        b.box(GL, (0, -8, .95), (22, .04, 1.0)); b.box(ME, (0, -8, 1.5), (22, .08, .06)); b.box(SN, (0, -8, 1.55), (22, .12, .04))
        for sx in (-1, 1): b.box(GL, (sx * 11, -4, .95), (.04, 8, 1.0))
        for i in range(0, 23, 2): b.box(ME, (-11 + i, -8, .95), (.06, .06, 1.1))
        for i in range(5):
            x = -8 + i * 4; b.box(TI, (x, -2, .55), (1.4, .8, .12)); b.box(TI, (x, -1.5, .75), (1.4, .1, .5), rot=(-25, 0, 0))
            b.box(SN, (x, -2, .64), (1.3, .7, .06))
        for x in (-4, 5):
            b.box(ME, (x, -5, .4), (1.4, 1.4, .5)); b.box(SN, (x, -5, .66), (1.3, 1.3, .06))
        with b.frame((0, -7.95, 0)): steps(b, 6, 6, 3, rise=.1, run=.4)
        for x in (-9, 2): planter(b, x, -2.5 if False else -6.9)
    entrance_snow(b, 0, -23.6, -1, 8, 3.0, 3)
    snow_ground(b, -31, 31, -17, 24, 1.0, .5, seed=8)
    snow_ground(b, -31, 31, 11.5, 20, 1.0, .5, seed=9)
    # wall lights on stone wing, blank sign post
    for sx in (-1, 1): b.box(ME, (-14.5, -17 + sx * 1.9, 1.2), (.1, .1, 2.4))
    b.box(TI, (-14.5, -17, 2.0), (3.6, .1, .8))


def hotel_c(b):
    # Belle Epoque stucco hotel, mansard slate roof, iron balconies, painted shutters, corner bell tower
    W, D = 44, 15
    Z0, Z1, Z2, Z3, Zt = 0, 4.4, 8.2, 12.0, 15.8
    for k in 'fbl':
        pass
    walls = sides(0, 0, W, D)
    for k, (loc, rz, L) in walls.items():
        with b.frame(loc, (0, 0, rz)):
            b.box(SU, (0, .1, (-.4 + Zt) / 2), (L, .2, Zt + .4), skip='-y-z')
            # rustication grooves on ground floor
            z = .3
            while z < Z1 - .1:
                b.box(SU, (0, -.03, z + .25), (L, .06, .5), skip='+x-x+y-z+z' if False else '+x-x+y'); z += .5
            b.box(SU, (0, -.12, Z1), (L + .2, .3, .3)); b.box(SU, (0, -.08, Z2 + .4), (L + .1, .18, .22)); b.box(SU, (0, -.08, Z3 + .4), (L + .1, .18, .22))
            # cornice with dentils
            b.box(SU, (0, -.4, Zt - .1), (L + .6, .9, .3), skip='-z' if False else '')
            for i in range(int(L / .35)): b.box(SU, (-L / 2 + .2 + i * .35, -.2, Zt - .4), (.16, .3, .22), skip='-z+x-x')
        # corner quoins
    for sx in (-1, 1):
        for sy in (-1, 1):
            for i in range(int(Zt / .6)):
                b.box(SU, (sx * (W / 2 - .05), sy * (D / 2 - .05), .3 + i * .6), (.9 + (i % 2) * .5, .9 + ((i + 1) % 2) * .5, .54), skip='-z')
    # windows
    def rows(loc, rz, xs, floors, w=1.4):
        with b.frame(loc, (0, 0, rz)):
            for z, h, k in floors:
                for i, x in enumerate(xs):
                    if k == 'arch': arch_window(b, x, z, w, h, door=False)
                    else:
                        window(b, x, z, w, h, fm=SU, shut=TI, sill=SU, bars=(1, 2), lintel=SU if (i % 2) else None)
                        if k == 'ped': 
                            b.prism(SU, [(x - w / 2 - .3, z + h + .2), (x + w / 2 + .3, z + h + .2), (x, z + h + .75)], -.3, .0)
    fxs = [-19.5, -15.5, -11.5, -7.5, 7.5, 11.5, 15.5, 19.5]
    rows((0, -D / 2, 0), 0, fxs, [(.7, 3.0, 'arch'), (4.9, 2.3, 'ped'), (8.7, 2.3, 'win')], 1.5)
    rows((0, -D / 2, 0), 0, [-3.6, 3.6], [(4.9, 2.3, 'ped'), (8.7, 2.3, 'win')], 1.5)
    rows((0, D / 2, 0), 180, [-19, -14, -9, -4, 1, 6, 11, 16, 20], [(.8, 2.4, 'win'), (4.9, 2.3, 'win'), (8.7, 2.3, 'win')], 1.4)
    for loc, rz in (((W / 2, 0, 0), 90), ((-W / 2, 0, 0), -90)):
        rows(loc, rz, [-4.5, 0, 4.5], [(.8, 2.4, 'win'), (4.9, 2.3, 'win'), (8.7, 2.3, 'win')], 1.4)
        rows(loc, rz, [-4.5, 0, 4.5], [(12.6, 2.4, 'win')], 1.4)
    rows((0, -D / 2, 0), 0, fxs + [-3.6, 3.6], [(12.6, 2.3, 'win')], 1.4)
    # iron balconies, continuous on floor 2 and per-window on floor 3
    with b.frame((0, -D / 2, 0)):
        balcony(b, -21.5, -5.5, 4.75, 1.2, iron=True, flowers=True, ends=(1, 1), snow=True)
        balcony(b, 5.5, 21.5, 4.75, 1.2, iron=True, flowers=True, ends=(1, 1))
        for x in fxs + [-3.6, 3.6]: balcony(b, x - 1, x + 1, 8.55, .7, iron=True, flowers=True, ends=(0, 0))
        # central entrance portico
        door(b, 0, 2.6, 3.3, frame=SU, glazed=True)
        b.box(SU, (0, -1.6, 3.9), (8, 3.6, .3), skip='')
        for sx in (-1, 1):
            for yy in (-3.2,): b.box(SU, (sx * 3.7, yy, 1.9), (.7, .7, 3.7))
        balcony(b, -3.9, 3.9, 4.05, 3.3, iron=True, flowers=False, ends=(1, 1))
        steps(b, 0, 6, 4, run=.45); sign_board(b, 0, 3.3, 3.0, .7, hang=False)
        for sx in (-1, 1): lantern(b, sx * 2.4, 2.5)
    entrance_snow(b, 0, -9.6, -1, 9, 3.4, 4)
    for sx in (-1, 1): planter(b, sx * 3.0, -8.2)
    snow_ground(b, -24, 24, -9.5, 22, 1.0, .5, seed=4)
    snow_ground(b, -24, 24, 9.5, 18, 1.0, .5, seed=14)
    # mansard roof: steep lower band + flat top pyramid
    zl = Zt; ins = 2.2; hl = 3.3; ht = 1.2
    def frustum(mat, hx0, hy0, hx1, hy1, za, zb, th=.14):
        def side(p0, p1, q1, q0, flip=False):
            b.poly(mat, [p0, p1, q1, q0])
        a = [(-hx0, -hy0, za), (hx0, -hy0, za), (hx0, hy0, za), (-hx0, hy0, za)]
        c = [(-hx1, -hy1, zb), (hx1, -hy1, zb), (hx1, hy1, zb), (-hx1, hy1, zb)]
        for i in range(4):
            j = (i + 1) % 4
            b.poly(mat, [a[i], a[j], c[j], c[i]])
        b.poly(mat, [c[3], c[2], c[1], c[0]]) if False else None
        return a, c
    frustum(RO, W / 2 + .5, D / 2 + .5, W / 2 - ins, D / 2 - ins, zl, zl + hl)
    frustum(RO, W / 2 - ins, D / 2 - ins, W / 2 - ins - 6, D / 2 - ins - 3, zl + hl, zl + hl + ht)
    b.box(RO, (0, 0, zl + hl + ht), (W - 2 * ins - 12, D - 2 * ins - 6, .1))
    # slate courses on the lower mansard (front/back/ends)
    phi = 180 / pi * atan2(hl, ins + .5)
    for k, (loc, rz, L) in walls.items():
        with b.frame((loc[0], loc[1], zl), (0, 0, rz)):
            n = int(hl / .3)
            for i in range(n):
                t = (i + .5) / n
                b.box(RO, (0, -.5 + (ins + .5) * t, hl * t + .03), (L + 1 - t * (2 * ins + 1) - .3, .06, .2), rot=(phi, 0, 0), skip='+x-x-z')
    # snow sheets on the top plateau and a rolled lip at the mansard break
    with b.frame((-(W / 2 - ins - 6.4), -(D / 2 - ins - 3.2), zl + hl + ht + .05)):
        roof_sheet(b, 0, W - 2 * ins - 12.8, 0, D - 2 * ins - 6.4, .55, 70, cell=1.5, lip=0, drop=0)
    with b.frame((0, -(D / 2 - ins), zl + hl), (0, 0, 0)):
        b.blob(SN, (0, 0, .2), ((W / 2 - ins) * .98, .5, .3), 1, 24, 3)
    # dormers on mansard (front + back + ends)
    for x in fxs + [-3.6, 3.6]:
        b.box(SU, (x, -D / 2 - .6, zl + 1.05), (1.7, 1.2, 2.1), skip='-y')
        with b.frame((x, -D / 2 - 1.2, zl + .05)):
            window(b, 0, .25, 1.0, 1.4, fm=SU, shut=None, sill=SU, bars=(0, 1), lintel=None)
            b.prism(SU, [(-1.1, 1.9), (1.1, 1.9), (0, 2.8)], -.2, .0, True)
    for x in (-18, -9, 0, 9, 18):
        b.box(SU, (x, D / 2 + .6, zl + 1.05), (1.7, 1.2, 2.1), skip='+y')
        with b.frame((x, D / 2 + 1.2, zl + .05), (0, 0, 180)):
            window(b, 0, .25, 1.0, 1.4, fm=SU, shut=None, sill=SU, bars=(0, 1))
            b.prism(SU, [(-1.1, 1.9), (1.1, 1.9), (0, 2.8)], -.2, .0, True)
    for x, y in ((-14, 3), (-5, 3), (7, 3), (16, 3)): chimney(b, x, y, zl + hl + 0, zl + hl + 3.2, 1.3, 1.0, mat=SU)
    # corner bell tower (left-front)
    tx, ty, tw = -W / 2 - 1.5, -D / 2 - 1.0, 6.4
    TH = 25
    with b.frame((tx, ty, 0)):
        b.box(SU, (0, 0, TH / 2), (tw, tw, TH + .4), skip='-z')
        for sx in (-1, 1):
            for sy in (-1, 1):
                for i in range(int(TH / .6)): b.box(SU, (sx * tw / 2, sy * tw / 2, .3 + i * .6), (.8 + (i % 2) * .4, .8 + ((i + 1) % 2) * .4, .54), skip='-z')
        for k, (rz, off) in enumerate(((0, (0, -tw / 2)), (90, (tw / 2, 0)), (180, (0, tw / 2)), (270, (-tw / 2, 0)))):
            with b.frame((off[0], off[1], 0), (0, 0, rz)):
                for z in (3.2, 9.0, 14.8): b.box(SU, (0, -.1, z), (tw + .2, .25, .3))
                arch_window(b, 0, .7, 1.6, 2.8)
                for z in (5, 10.5): window(b, 0, z, 1.2, 1.9, fm=SU, shut=TI, sill=SU)
                arch_window(b, 0, 18.4, 1.7, 3.8, surround=SU)  # belfry opening
                b.box(GL, (0, -.14, 20.6), (1.4, .02, 2.2))
                with b.frame((0, -.2, 22.8)):
                    b.prism(ME, [(1.0 * cos(a * pi / 12), 1.0 * sin(a * pi / 12)) for a in range(24)], -.15, .0, True)
                    b.prism(SU, [(.8 * cos(a * pi / 12), .8 * sin(a * pi / 12)) for a in range(24)], -.18, -.12, True)
        b.box(SU, (0, 0, 24.7), (tw + 1.0, tw + 1.0, .5))
        for sx in (-1, 1):
            for sy in (-1, 1): b.box(SU, (sx * (tw / 2 + .4), sy * (tw / 2 + .4), 25.2), (.5, .5, .7))
        # spire
        base = [(-tw / 2 - .5, -tw / 2 - .5, 25.0), (tw / 2 + .5, -tw / 2 - .5, 25.0), (tw / 2 + .5, tw / 2 + .5, 25.0), (-tw / 2 - .5, tw / 2 + .5, 25.0)]
        ap = (0, 0, 34.0)
        for i in range(4):
            j = (i + 1) % 4; b.poly(RO, [base[i], base[j], ap])
            for t in (.15, .3):
                pass
        b.blob(SN, (0, 0, 25.3), (tw / 2 + .3, tw / 2 + .3, .35), 1, 8, 3)
        b.box(ME, (0, 0, 35.0), (.12, .12, 2.0)); b.box(ME, (0, 0, 35.6), (.7, .1, .1)); b.box(ME, (0, 0, 35.9), (.1, .1, .6))
        # bell
        b.blob(ME, (0, 0, 21.0), (.6, .6, .9), 1, 8, 3)
    # tower windows / door on tower already; planter pots omitted


def hotel_d(b):
    # long low mountain restaurant: stone plinth, board-and-batten, red-oxide corrugated roof, sun terrace
    W, D = 68, 13
    Zp, Zw = 1.2, 3.6
    for k, (loc, rz, L) in sides(0, 0, W, D).items():
        with b.frame(loc, (0, 0, rz)):
            stone_wall(b, L, -.4, Zp, coarse=(k in 'blr'), seed=ord(k))
            vert_wall(b, L, Zp, Zw, TI, pitch=.34)
            b.box(TI, (0, -.1, Zp + .05), (L + .1, .2, .14))
    # central glazed lounge (raised clerestory) x -13..13 height to 6
    b.box(TI, (0, -D / 2 - .0, 4.8), (26, .3, .3))
    with b.frame((0, -D / 2, 0)):
        n = 12
        for i in range(n + 1): b.box(ME, (-12 + 24 * i / n, -.1, 2.4), (.1, .2, 2.4), skip='-z')
        b.box(GL, (0, -.08, 2.4), (24, .03, 2.2)); b.box(WL, (0, .1, 2.4), (24, .04, 2.1))
        for i in range(4): b.box(ME, (-10 + i * 6.5, .3, 2.4), (.3, .1, 2.0))
        b.box(ME, (0, -.1, 3.55), (24, .2, .1)); b.box(ME, (0, -.1, 1.3), (24, .2, .1))
        door(b, 0, 2.2, 2.6, glazed=True, frame=TI)
        sign_board(b, 0, 3.7, 4.0, .85, hang=False)
        for x in (-20, -15.5, 15.5, 20): window(b, x, 1.9, 2.0, 1.4, bars=(2, 1), shut=None, sill=TI)
        for x in (-28, -24, 24, 28): window(b, x, 1.9, 1.6, 1.4, bars=(1, 1), shut=None, sill=TI)
    with b.frame((0, D / 2, 0), (0, 0, 180)):
        for x in range(-30, 31, 5):
            if abs(x) > 3: window(b, x, 1.9, 1.7, 1.3, bars=(1, 1), sill=TI)
        door(b, 0, 1.8, 2.4, glazed=False, frame=TI); lantern(b, -2, 2.4); lantern(b, 2, 2.4)
    for sx, rz in ((1, 90), (-1, -90)):
        with b.frame((sx * W / 2, 0, 0), (0, 0, rz)):
            for x in (-3, 3): window(b, x, 1.9, 1.5, 1.3, bars=(1, 1), sill=TI)
            lantern(b, 0, 2.4)
    # roofs: main low gable + central raised glazed gable
    gable_roof(b, 0, 0, Zw, W, D / 2, 20, 'x', oh_e=2.2, oh_g=1.0, style='corr', rib=.38, seed=5, wallmat=TI, snow=1.2)
    for x in (-27, -19, 19, 27): dormer(b, x, -4.7, 3.9, w=2.6, wall_h=1.9, depth=2.8, pitch=30, rmat=RO, snow=1.0)
    # central clerestory gable
    b.box(TI, (0, 0, Zw + 1.4), (22, 5.6, 2.8), skip='-z')
    with b.frame((0, -2.8, Zw)):
        b.box(ME, (0, -.1, 1.4), (20, .1, 2.4)); b.box(GL, (0, -.12, 1.4), (20, .03, 2.3)); b.box(WL, (0, .0, 1.4), (20, .03, 2.2))
        for i in range(11): b.box(ME, (-10 + i * 2, -.14, 1.4), (.08, .1, 2.4))
    gable_roof(b, 0, 0, Zw + 2.8, 22, 3.2, 22, 'x', oh_e=1.0, oh_g=.9, style='corr', rib=.38, seed=6, snow=1.0)
    # verandah posts along front deck
    with b.frame((0, -D / 2, 0)):
        for i in range(int(W / 3.4) + 1):
            x = -W / 2 + 1 + i * (W - 2) / int(W / 3.4)
            b.box(TI, (x, -3.6, 1.9), (.22, .22, 3.8))
            b.box(TI, (x, -3.6, 3.4), (.14, 2.0, .16), rot=(0, 0, 0))
        b.box(TI, (0, -3.6, 3.75), (W + 1, .24, .28))
        # deck
        for i in range(int(7 / .22)): b.box(TI, (0, -.1 - .22 * (i + .5), .48), (W + 1.5, .2, .1), skip='-z+y-y' if False else '-z')
        b.box(TI, (0, -3.8, .24), (W + 1.5, 7.6, .48), skip='+z')
        for i in range(int((W + 1.5) / .12)):
            pass
        # railing
        for i in range(int(W / 1.6) + 1):
            b.box(TI, (-W / 2 + .5 + i * 1.6, -7.5, 1.0), (.1, .1, 1.0))
        b.box(TI, (0, -7.5, 1.45), (W + 1, .1, .08)); b.box(TI, (0, -7.5, .95), (W + 1, .06, .06)); b.box(TI, (0, -7.5, .7), (W + 1, .06, .06))
        b.box(SN, (0, -7.5, 1.5), (W + 1, .13, .05))
        steps(b, 0, 5, 5, rise=.1, run=.5, z0=0)
        with b.frame((0, -7.6, 0)): steps(b, 0, 5, 4, rise=.12, run=.5, z0=0)
        # tables, benches, parasols
        for i, x in enumerate((-30, -22, -14, 14, 22, 30)):
            yy = -5.2
            b.box(TI, (x, yy, 1.15), (1.8, 0.9, .07)); b.box(ME, (x, yy, .8), (.1, .1, .7))
            for sy in (-1, 1): b.box(TI, (x, yy + sy * .85, .85), (1.8, .32, .06)); b.box(TI, (x, yy + sy * .85, .55), (1.7, .06, .5))
            b.box(ME, (x, yy, 2.3), (.05, .05, 2.6))
            b.blob(SU, (x, yy, 2.9), (1.2, 1.2, .5), 1, 8, 2)
            b.blob(SN, (x, yy, 3.2), (.9, .9, .15), 1, 8, 2)
        # snow on deck + ski rack
        for i in range(9): b.blob(SN, (-30 + i * 7.5 + b.r.uniform(-1, 1), -6.8 + b.r.uniform(-.3, .3), .5), (1.4, .8, .15), 1, 7, 2)
        b.box(TI, (-14, -.4, 1.1), (3.2, .3, .06)); b.box(TI, (-14, -.4, .3), (3.2, .3, .06))
        for i in range(10): b.box(ME, (-15.4 + i * .3, -.45, .9), (.1, .03, 1.7), rot=(0, 7, 0))
    # stone chimney east + steel flue west, lean-to woodshed at the rear
    chimney(b, 30, 0, 6.0, 12.6, 2.0, 1.8)
    b.box(ME, (-30, 2.0, 7.6), (.45, .45, 3.8)); b.box(ME, (-30, 2.0, 9.7), (.8, .8, .12))
    b.box(TI, (-24, 8.2, 1.2), (10, 3.5, 2.4), skip='-z')
    gable_roof(b, -24, 8.2, 2.4, 10, 1.9, 14, 'x', oh_e=.6, oh_g=.5, style='corr', rib=.4, seed=7, snow=.9, gables=False, ends=(False, False))
    entrance_snow(b, 0, -17.0, -1, 8, 3.2, 5)
    entrance_snow(b, 0, 7.2, 1, 6, 2.4, 6)
    for sx in (-1, 1): planter(b, sx * 1.9, 6.9)
    snow_ground(b, -36, 36, -12.5, 30, 1.0, .5, seed=7)
    snow_ground(b, -36, 36, 8.0, 24, 1.0, .5, seed=17)
    for i in range(8):
        x = 6 + i * .35; yy = -12.8
        b.box(TI, (x, yy, .9), (.07, .015, 1.7), rot=(0, 0, 0)); 


BUILDERS = {}
def _reg(k, fn, pal, seed): BUILDERS[k] = (fn, pal, seed)
_reg('A', hotel_a, PAL_A, 1)
_reg('B', hotel_b, PAL_B, 2)
_reg('C', hotel_c, PAL_C, 3)
_reg('D', hotel_d, PAL_D, 4)


# ---------------------------------------------------------------- scene / render / export
def setup_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene


def render(scene, ob, mats, path, view=0, res=(960, 540), samples=48, cam_at=None, look_at=None, lens=38):
    from mathutils import Vector
    bb = [ob.matrix_world @ Vector(c) for c in ob.bound_box]
    ctr = sum(bb, Vector()) / 8; size = max(max(v.x for v in bb) - min(v.x for v in bb), (max(v.z for v in bb)) * 1.9, 20)
    for n in ('Ground', 'Cam', 'Sun'):
        if n in bpy.data.objects: bpy.data.objects.remove(bpy.data.objects[n])
    me = bpy.data.meshes.new('Ground'); g = bpy.data.objects.new('Ground', me); scene.collection.objects.link(g)
    me.from_pydata([(-400, -400, -.02), (400, -400, -.02), (400, 400, -.02), (-400, 400, -.02)], [], [(0, 1, 2, 3)])
    me.materials.append(mats[SN])
    views = [(-.62, -1.0, .36), (.75, -.85, .3), (.1, -1.0, .1), (-.9, .75, .3)]
    d = Vector(views[view]).normalized() * size * 1.3
    cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam')); scene.collection.objects.link(cam)
    cam.location = ctr + d + Vector((0, 0, 0)); cam.data.lens = 38; cam.data.clip_end = 1500
    tgt = ctr + Vector((0, 0, -ctr.z * .15))
    if cam_at is not None: cam.location = Vector(cam_at); tgt = Vector(look_at); cam.data.lens = lens
    cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler(); scene.camera = cam
    sun = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN')); scene.collection.objects.link(sun)
    sun.rotation_euler = Vector((.42, 1.0, -.5)).to_track_quat('-Z', 'Y').to_euler()
    sun.data.energy = 2.8; sun.data.angle = .02; sun.data.color = (1, .84, .68)
    w = bpy.data.worlds.new('W'); w.use_nodes = True; scene.world = w
    nt = w.node_tree; bgn = nt.nodes['Background']
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); cr = nt.nodes.new('ShaderNodeValToRGB')
    nt.links.new(tc.outputs['Generated'], sep.inputs[0]); nt.links.new(sep.outputs['Z'], cr.inputs[0]); nt.links.new(cr.outputs[0], bgn.inputs[0])
    cr.color_ramp.elements[0].position = .49; cr.color_ramp.elements[0].color = (.82, .88, .96, 1)
    cr.color_ramp.elements[1].position = .66; cr.color_ramp.elements[1].color = (.22, .42, .78, 1)
    bgn.inputs[1].default_value = .32
    scene.render.engine = 'CYCLES'; scene.cycles.device = 'CPU'; scene.cycles.samples = samples; scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = res; scene.render.resolution_percentage = 100
    scene.render.threads_mode = 'AUTO'
    try: scene.view_settings.view_transform = 'AgX'
    except Exception: pass
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def export(ob, name):
    for o in bpy.context.scene.objects: o.select_set(False)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.export_scene.fbx(filepath=str(OUT / (name + '.fbx')), use_selection=True, global_scale=1, apply_unit_scale=True,
                             apply_scale_options='FBX_SCALE_UNITS', axis_forward='-Y', axis_up='Z', mesh_smooth_type='FACE', bake_anim=False)
    ob.select_set(False)


def tricount(ob):
    me = ob.data; me.calc_loop_triangles(); return len(me.loop_triangles)


CLOSE = {'A1': ('A', (-50, -34, 6), (-28, -14, 6.5), 40), 'A2': ('A', (9, -23, 4.5), (0, -12.5, 4.0), 38),
         'B1': ('B', (-16, -33, 4.5), (-6, -15, 2.5), 38), 'C1': ('C', (-13, -24, 7), (-9, -8, 8), 38),
         'D1': ('D', (-8, -27, 3.2), (4, -12, 2.4), 36), 'A3': ('A', (24, -26, 14), (22, -8, 12.5), 45)}
LINE_X = {'A': -112, 'B': -36, 'C': 34, 'D': 112}


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    keys = [a for a in argv if a in BUILDERS] or list(BUILDERS)
    do_render = 'render' in argv; do_export = 'export' in argv
    views = [int(a[1:]) for a in argv if a[0] == 'v' and a[1:].isdigit()] or [0]
    OUT.mkdir(parents=True, exist_ok=True); (OUT / 'previews').mkdir(exist_ok=True)
    if 'lineup' in argv:
        scene = setup_scene(); obs = []; allm = None
        for k in 'ABCD':
            fn, pal, seed = BUILDERS[k]; b = B(seed); fn(b); mats = make_materials(pal)
            allm = allm or mats
            ob = finish(b, f'SM_Hotel_{k}', lambda me, mats=mats: [me.materials.append(m) for m in mats])
            ob.location = (LINE_X[k], 0, 0); obs.append(ob)
        bpy.context.view_layer.update()
        render(scene, obs[0], allm, OUT / 'previews' / 'lineup.png', cam_at=(0, -330, 42), look_at=(0, 0, 8), lens=32, res=(1280, 540), samples=40)
        return
    for k in keys:
        fn, pal, seed = BUILDERS[k]
        scene = setup_scene()
        b = B(seed)
        fn(b)
        mats = make_materials(pal)
        def addm(me):
            for m in mats: me.materials.append(m)
        ob = finish(b, f'SM_Hotel_{k}', addm)
        bb = [Vector(c) for c in ob.bound_box]
        fx = max(v.x for v in bb) - min(v.x for v in bb); fy = max(v.y for v in bb) - min(v.y for v in bb); fz = max(v.z for v in bb)
        t0 = tricount(ob)
        import collections; c=collections.Counter()
        for f_,m_ in zip(b.f,b.m): c[SLOTS[m_]]+=len(f_)-2
        print(dict(c))
        print(f'HOTEL_{k} tris={t0} footprint={fx:.1f}x{fy:.1f} height={fz:.1f}', flush=True)
        for ck, (bk, ca, la, ln) in CLOSE.items():
            if bk == k and ('close' in argv or ck in argv): render(scene, ob, mats, OUT / 'previews' / f'close_{ck.lower()}.png', cam_at=ca, look_at=la, lens=ln)
        if do_render:
            for v in views: render(scene, ob, mats, OUT / 'previews' / f'hotel_{k.lower()}_v{v}.png', v)
        if do_export:
            export(ob, f'SM_Hotel_{k}')
            lod = ob.copy(); lod.data = ob.data.copy(); lod.name = f'SM_Hotel_{k}_LOD1'; scene.collection.objects.link(lod)
            md = lod.modifiers.new('d', 'DECIMATE'); md.ratio = .25
            bpy.context.view_layer.objects.active = lod
            bpy.ops.object.modifier_apply(modifier='d')
            t1 = tricount(lod); print(f'HOTEL_{k}_LOD1 tris={t1}', flush=True)
            export(lod, f'SM_Hotel_{k}_LOD1')


main()
