"""The buildings of the open villages, near and far (src/homestead.js): a chalet, a shop, a barn and a hotel of logs over plaster,
and a church; with their balconies, shutters, purlins and a winter's snow on the roof. Blender works out how much sky every corner sees.

    uv run --with bpy==5.3.1 --with numpy python art/chalets.py src/chalet-mesh.js [picture.png [model]]

Metres, y up, the front towards +z."""
import base64, math, random, sys
import bpy, numpy as np
from mathutils import Vector, Matrix

# Finishes as in src/homestead.js; paints that begin with a letter are the house's own (src/village.js).
WOOD, STONE, SNOW, METAL, PLASTER = 1, 2, 3, 5, 14
PAINT = ['wall', 'wall-', 'wall+', 'trim', 'trim-', 'stone', 'stone-', '#ded6c6', '#54402f', '#ecf2f8', '#3a3d42', '#7a5f45', '#a78a60']
WALL, WALLD, WALLL, TRIM, TRIMD, ROCK, ROCKD, LIME, BEAM, WHITE, IRON, PLANK, BRASS = range(len(PAINT))
ALWAYS, NEAR, FAR = 0, 1, 2  # drawn at every distance, only close by, only from afar

class Model:
    def __init__(s, seed): s.V, s.F, s.parts, s.panes, s.rng = [], [], [], [], random.Random(seed)
    def part(s, verts, faces, finish, paint, when=ALWAYS, smooth=False):
        n = len(s.V); s.parts.append([len(s.F), len(faces), finish, paint, when, smooth]); s.V += [tuple(map(float, v)) for v in verts]; s.F += [tuple(n + i for i in f) for f in faces]
    def box(s, x, y, z, w, h, d, finish, paint, when=ALWAYS, at=None, tilt=0, back=True):
        """A block about its middle, turned by `tilt` about the way out; `at` puts it on a wall. Without its back where nobody sees that."""
        c, k = math.cos(tilt), math.sin(tilt); v = []
        for e in (-1, 1):
            for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                a, b = i * w / 2, j * h / 2; p = (x + a * c - b * k, y + a * k + b * c, z + e * d / 2); v.append(at(*p) if at else p)
        s.part(v, ([(3, 2, 1, 0)] if back else []) + [(4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], finish, paint, when)
    def log(s, at, u0, u1, y0, y1, out, deep, paint, seg):
        """One squared log of a wall: its face, with the edges taken off, and both ends."""
        e = min(.045, (y1 - y0) * .2); prof = [(y0, out - deep), (y0, out - e), (y0 + e, out), (y1 - e, out), (y1, out - e), (y1, out - deep)]; n = len(prof)
        us = [u0 + (u1 - u0) * i / seg for i in range(seg + 1)]; v = [at(u, y, o) for u in us for y, o in prof]; f = []
        for i in range(seg):
            for j in range(1, n - 2): a = i * n + j; f.append((a, a + n, a + n + 1, a + 1))
        f += [tuple(range(n)), tuple(reversed(range(seg * n, seg * n + n)))]; s.part(v, f, WOOD, paint)
    def window(s, wall, turn, u, y, w, h, shutters=True, bars=1, out=0):
        """In its frame, on wall `at`: a pane (drawn by the game, which knows about lamps and sky), bars, sill, shutters."""
        at = lambda a, b, o: wall(a, b, o + out)
        s.panes.append([*at(u, y, .035), w, h, turn])
        for i in (-1, 1):
            s.box(u + i * (w / 2 + .05), y, .06, .1, h + .2, .12, WOOD, TRIM, at=at, back=False); s.box(u, y + i * (h / 2 + .05), .06, w, .1, .12, WOOD, TRIM, at=at, back=False)
        s.box(u, y, .05, .05, h, .05, WOOD, TRIM, at=at, back=False)
        for i in range(bars): s.box(u, y - h / 2 + h * (i + 1) / (bars + 1), .05, w, .04, .05, WOOD, TRIM, NEAR, at=at, back=False)
        s.box(u, y - h / 2 - .13, .11, w + .34, .07, .24, WOOD, TRIMD, at=at); s.box(u, y - h / 2 - .07, .13, w + .26, .06, .18, SNOW, WHITE, NEAR, at=at, back=False)
        if shutters:
            sw = min(.5, w * .5)
            for i in (-1, 1):
                x = u + i * (w / 2 + .13 + sw / 2); s.box(x, y, .05, sw, h + .12, .06, WOOD, TRIM, at=at, back=False)
                if s.plain: continue
                for j in (-1, 1): s.box(x, y + j * h * .32, .095, sw * .9, .08, .03, WOOD, TRIMD, NEAR, at=at, back=False)
                s.box(x, y, .095, .08, h * .72, .03, WOOD, TRIMD, NEAR, at=at, tilt=i * math.atan(sw * .7 / (h * .64)), back=False)
    def door(s, at, u, w, h, out=0):
        s.box(u, h / 2, .03 + out, w, h, .06, WOOD, BEAM, at=at, back=False)
        s.box(u, h / 2, .07 + out, w, h, .04, WOOD, PLANK, FAR, at=at, back=False)
        for i in range(max(3, round(w / .2))): n = max(3, round(w / .2)); s.box(u - w / 2 + w * (i + .5) / n, h / 2, .07 + out, w / n - .025, h - .05, .04, WOOD, PLANK, NEAR, at=at, back=False)
        for i in (-1, 1): s.box(u + i * (w / 2 + .07), h / 2, .08 + out, .16, h + .1, .16, WOOD, TRIM, at=at, back=False)
        s.box(u, h + .08, .09 + out, w + .44, .18, .2, WOOD, TRIM, at=at, back=False)
        s.box(u, .08, .4 + out, w + .5, .16, .7, STONE, ROCK, at=at); s.box(u + w * .36, 1.02, .12 + out, .05, .2, .06, METAL, BRASS, NEAR, at=at, back=False)
    def balcony(s, at, u0, u1, y, out, deep):
        """Its floor, brackets, a rail and a breast of boards; from afar the breast is one piece."""
        c, w = (u0 + u1) / 2, u1 - u0; s.box(c, y, out + deep / 2, w, .12, deep, WOOD, BEAM, at=at)
        n = max(3, round(w / 2.2))
        for i in range(n): u = u0 + .15 + (w - .3) * i / (n - 1); s.box(u, y - .16, out + deep / 2 - .04, .14, .2, deep - .06, WOOD, BEAM, at=at)
        for e, f in ((.22, .06), (1.0, .1)):
            s.box(c, y + e, out + deep - .05, w, f, .09, WOOD, TRIM, at=at)
            for u in (u0 + .04, u1 - .04): s.box(u, y + e, out + deep / 2, .08, f, deep, WOOD, TRIM, at=at)
        s.box(c, y + 1.09, out + deep - .05, w, .08, .12, SNOW, WHITE, at=at); s.box(c, y + .61, out + deep - .05, w, .72, .03, WOOD, WALLL, FAR, at=at)
        n = round(w / s.boards)
        for i in range(n):
            u = u0 + w * (i + .5) / n; t = s.boards * .72; y0, y1 = y + .16, y + .97; z = out + deep - .02
            # Each board is waisted and has a pointed foot, as they are sawn there.
            v = [(u, y0 - .07), (u + t / 2, y0 + .04), (u + t / 2, y0 + .28), (u + t * .28, y0 + .4), (u + t / 2, y0 + .52), (u + t / 2, y1), (u - t / 2, y1), (u - t / 2, y0 + .52), (u - t * .28, y0 + .4), (u - t / 2, y0 + .28), (u - t / 2, y0 + .04)]
            m = len(v); s.part([at(a, b, z) for a, b in v], [tuple(range(m))], WOOD, (WALLL, WALL, WALLD)[s.rng.randrange(3)], NEAR)
        s.box(c, y + .1, out + deep / 2 - .06, w - .2, .1, deep - .2, SNOW, WHITE, NEAR, at=at, back=False)
    def chimney(s, x, z, foot, top):
        s.box(x, (foot + top) / 2, z, .72, top - foot, .72, STONE, ROCK); s.box(x, top + .05, z, .9, .1, .9, STONE, ROCKD)
        for i in (-1, 1): s.box(x + i * .3, top + .2, z, .12, .2, .7, STONE, ROCKD)
        s.box(x, top + .33, z, .92, .07, .92, STONE, ROCKD); s.box(x, top + .43, z, .84, .13, .84, SNOW, WHITE)
        s.flue = [x, top + .3, z]
    def snow(s, eave, ridge, length, slope, deep, m, n):
        """What has fallen on the roof since November: thick, rounded over the edge and never even."""
        r = s.rng; ph = [r.random() * 7 for _ in range(6)]; v = []; us = [-1 + 2 * i / m for i in range(m + 1)]; ws = [-1 + 2 * j / n for j in range(n + 1)]
        def roll(a): return max(0, 1 - max(0, (abs(a) - .86) / .14) ** 2.4) ** .5
        for u in us:
            for w in ws:
                x, z = u * eave, w * length; t = deep * (.35 + .65 * roll(u) * roll(w)) * (1 + .16 * math.sin(1.3 * z + ph[0]) * math.sin(.9 * x + ph[1]) + .09 * math.sin(2.9 * z + ph[2] + x))
                y = ridge - slope * math.sqrt(x * x + .12); v.append((x * (1 + .012 * math.sin(2.1 * z + ph[3]) * (abs(u) > .9)), y + t, z * (1 + .008 * math.sin(1.7 * x + ph[4]) * (abs(w) > .9))))
        k = n + 1; f = [(i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j) for i in range(m) for j in range(n)]
        # The edge all round, down to the boards.
        rim = [i * k for i in range(m + 1)] + [m * k + j for j in range(1, k)] + [i * k + n for i in range(m - 1, -1, -1)] + [j for j in range(n - 1, 0, -1)]; b = len(v)
        for i in rim: x, y, z = v[i]; v.append((x * .985, ridge - slope * math.sqrt(x * x + .12) - .01, z * .985))
        q = len(rim); f += [(rim[i], rim[(i + 1) % q], b + (i + 1) % q, b + i) for i in range(q)]
        return v, f

def house(kind, X, Z, Y, lift, seed):
    """`X`, `Z`, `Y`, `lift` as the outline in src/village.js: nothing passes X+.65, Z+.60 and Y+lift+1.75."""
    s = Model(seed); hotel, shop, barn = kind == 'hotel', kind == 'shop', kind == 'barn'; s.boards = .4 if hotel else .23; s.plain = hotel
    # The gable looks down the street; a hotel turns its long side to it.
    turned = hotel; G, L = (Z, X) if turned else (X, Z)  # half the width of the gable, half the length of the ridge
    wg, wl = G - (.35 if not turned else .5), L - (.5 if not turned else .35)
    if turned: gable = lambda e: (lambda u, y, o: (e * (wl + o), y, -e * u)); eave = lambda e: (lambda u, y, o: (e * u, y, e * (wg + o))); gt = lambda e: e * math.pi / 2; et = lambda e: 0 if e > 0 else math.pi
    else: gable = lambda e: (lambda u, y, o: (e * u, y, e * (wl + o))); eave = lambda e: (lambda u, y, o: (e * (wg + o), y, -e * u)); gt = lambda e: 0 if e > 0 else math.pi; et = lambda e: e * math.pi / 2
    floor = 2.45 if not barn else 1.5; slope = lift / G; ridge = Y + lift + .1; roof = lambda u: ridge - slope * abs(u)
    front = eave(1) if turned else gable(1); s.front = wg if turned else wl; s.side = wl if turned else wg; ft = 0
    # Plinth and ground floor.
    r = s.rng
    for w, half in ((gable, wg), (eave, wl)):
        for e in (-1, 1):
            at = w(e); m = max(2, round(half / 1.1)); s.part([at(-half + 2 * half * i / m, y, 0) for y in (0, .7, floor - .4, floor) for i in range(m + 1)], [(j * (m + 1) + i, j * (m + 1) + i + 1, (j + 1) * (m + 1) + i + 1, (j + 1) * (m + 1) + i) for j in range(3) for i in range(m)], STONE if barn else PLASTER, ROCK if barn else LIME)
            u = -half - .06
            while u < half + .05:
                n = min(half + .06 - u, (.8 if hotel else .6) + .7 * r.random()); n = n if half + .06 - u - n > .35 else half + .06 - u
                for y, h in ((.17, .34), (.51, .32)) if not barn else ((.2, .4),): s.box(u + n / 2, y, .02, n - .03, h - .02, .1 + .05 * r.random(), STONE, (ROCK, ROCKD)[r.randrange(2)], at=at, back=False)
                u += n
    # Logs above, crossed at the corners; those of the gable are cut to the roof.
    course = .36 if hotel else .27; n = round((Y - .05 - floor) / course); top = floor + n * course; k = 0
    for w, half, gab in ((gable, wg, True), (eave, wl, False)):
        for e in (-1, 1):
            at = w(e); y = floor + (course / 2 if gab else 0)
            if gab: s.log(at, -half - .02, half + .02, floor, y, .06, .3, WALLD, 2)
            if gab: q = roof(half) - .1; s.part([at(-half, q, .045), at(half, q, .045), at(0, ridge - .1, .045)], [(0, 1, 2)], WOOD, WALLD)  # behind their stepped ends
            while y < (ridge - .3 if gab else top - .01):
                y1 = y + course; a = min(half + (.26 if y1 < top + .2 else 0), (ridge - .12 - y1) / slope) if gab else half + .26
                if a < .25: break
                p = (WALL, WALL, WALLD, WALLL)[r.randrange(4)]; s.log(at, -a, a, y, y1 - .004, .06 + .012 * r.random(), .3, p, (6 if a > 6 else 4) if a > 3 else 2); y = y1; k += 1
    s.box(0, floor + .02, 0, 2 * s.side + .22, .16, 2 * s.front + .22, WOOD, BEAM)
    # Roof: boards on purlins and rafters, a shaped barge board at either gable, and the snow.
    ov, ol = G + (.45 if hotel else .5), L + .46; swap = (lambda p: (p[2], p[1], -p[0])) if turned else (lambda p: p)
    def beam(p, q, w, h, finish, paint, when=ALWAYS):
        """A bar whose sides stand upright, between two points of the gable's frame."""
        a, b = Vector(p), Vector(q); d = (b - a).normalized(); side = Vector((0, 1, 0)).cross(d).normalized() * w / 2; up = Vector((0, h / 2, 0))
        s.part([swap(tuple(c + side * i + up * j)) for c in (a, b) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], finish, paint, when)
    for i in (-1, 1):
        beam((0, ridge + .02, 0), (i * ov, roof(ov) + .02, 0), 2 * ol, .1, WOOD, BEAM)
        for e in (-1, 1):
            beam((0, ridge - .02, e * (ol + .02)), (i * (ov + .01), roof(ov) - .02, e * (ol + .02)), .06, .3, WOOD, TRIM); beam((0, ridge + .1, e * (ol + .04)), (i * (ov + .01), roof(ov) + .1, e * (ol + .04)), .1, .07, WOOD, TRIMD, NEAR)
        for u in (.0, .52, .93):
            if u or i > 0: beam((i * u * wg, roof(u * wg) - .2, -ol + .06), (i * u * wg, roof(u * wg) - .2, ol - .06), .2, .24, WOOD, BEAM)
        m = round(2 * ol / (1.6 if hotel else .95))
        for j in range(m): z = -ol + .3 + (2 * ol - .6) * j / (m - 1); beam((i * (wg - .1), roof(wg - .1) - .1, z), (i * (ov - .05), roof(ov - .05) - .1, z), .1, .14, WOOD, BEAM, NEAR)
        beam((i * (ov + .015), roof(ov) + .0, -ol), (i * (ov + .015), roof(ov) + .0, ol), .05, .2, WOOD, BEAM)
    v, f = s.snow(ov + .03, ridge + .07, ol + .05, slope, .46 if not hotel else .52, 14, 12 if not hotel else 18); s.part([swap(p) for p in v], f, SNOW, WHITE, ALWAYS, True)
    # The storeys: windows, doors, balconies.
    if hotel:
        for l, y in enumerate((3.75, 6.35)):
            for i in range(7): s.window(front, ft, (i - 3) * 3.0, y, 1.15, 1.35, True, 1, .075); s.window(eave(-1), math.pi, (i - 3) * 3.0, y, 1.0, 1.2, False, 0, .075)
            for a, b in ((-10.3, -3.9), (-3.4, 3.4), (3.9, 10.3)): s.balcony(front, a, b, y - 1.17, .02, .85)
            for e in (-1, 1):
                for u in (-4.4, 0, 4.4): s.window(gable(e), gt(e), u, y, 1.1, 1.25, True, 1, .075)
        for i in (-3, -2, -1, 1, 2, 3): s.window(front, ft, i * 3.0, 1.5, 1.7, 1.35, False, 1)
        s.door(front, 0, 1.7, 2.1)
        for e in (-1, 1): s.window(gable(e), gt(e), 0, Y + .75, 1.2, 1.0, True, 1, .075); s.window(gable(e), gt(e), -3, 1.5, 1.2, 1.1, False, 1); s.window(gable(e), gt(e), 3, 1.5, 1.2, 1.1, False, 1)
        # A roof over the way in, on two posts.
        for i in (-1, 1): s.box(i * 1.5, 1.2, .8, .2, 2.4, .2, WOOD, BEAM, at=front)
        s.chimney(-5.2, -2.2, Y, Y + lift + .75); s.chimney(6.0, 1.2, Y, Y + lift + .85)
    elif barn:
        s.door(front, 0, 2.7, 2.75, .06)
        for i in (-1, 1): s.window(front, ft, i * 3.7, 2.5, .8, .8, True, 1, .075); s.window(front, ft, i * 1.9, Y + .35, .7, .8, True, 1, .075)
        s.box(0, Y + .5, .1, 1.1, 1.2, .1, WOOD, BEAM, at=front, back=False)
        for e in (-1, 1):
            for u in (-2.7, 0, 2.7): s.window(eave(e), et(e), u, 2.5, .8, .75, False, 1, .075)
        s.window(gable(-1), math.pi, 0, 2.5, 1.0, .9, False, 1, .075); s.chimney(-.42 * X, -.3 * Z, Y, Y + lift + .5)
    else:
        w = 1.15; s.balcony(front, -wg - .05, wg + .05, floor + .1, .02, .85)
        if shop:
            for i in (-1, 1): s.window(front, ft, i * (wg * .56), 1.45, wg * .66, 1.35, False, 0)
        else:
            for i in (-1, 1): s.window(front, ft, i * wg * .56, 1.5, w, 1.15, True, 1)
        s.door(front, 0, 1.15, 2.05)
        for i in (-1, 0, 1): s.window(front, ft, i * wg * .6, 3.65, 1.0 if i else 1.1, 1.3, True, 1, .075)
        s.window(front, ft, 0, Y + .55 + .1 * lift, .9, .85, True, 1, .075)
        for e in (-1, 1):
            for u in (-wl * .5, wl * .5): s.window(eave(e), et(e), u, 1.5, .95, 1.05, True, 1); s.window(eave(e), et(e), u, 3.6, .95, 1.1, True, 1, .075)
        for i in (-1, 1): s.window(gable(-1), math.pi, i * wg * .5, 1.5, .95, 1.0, False, 1); s.window(gable(-1), math.pi, i * wg * .5, 3.6, .95, 1.1, True, 1, .075)
        s.chimney(-.44 * X, -.4 * Z, Y - .4, Y + lift + .7)
    return s

def church(X, Z, Y, lift, seed):
    """A nave of plaster over stone with pointed windows, and a tower with a shingled spire at the front. Up to Y+lift+6.9."""
    s = Model(seed); s.plain = True; r = s.rng; wx, wz = X - .5, Z - 1.3; slope = lift / X; ridge = Y + lift + .1; roof = lambda u: ridge - slope * abs(u)
    tx, tz, half = 0, Z - 1.95, 1.75; s.front, s.side = tz + half, wx; top = Y + 3.4  # the tower stands in the middle of the front
    walls = [(lambda e: (lambda u, y, o: (e * u, y, e * (wz + o))))(e) for e in (-1, 1)] + [(lambda e: (lambda u, y, o: (e * (wx + o), y, -e * u)))(e) for e in (-1, 1)]
    tower = [(lambda c, k: (lambda u, y, o: (tx + c * u + k * (half + o), y, tz - k * u + c * (half + o))))(round(math.cos(a)), round(math.sin(a))) for a in (0, math.pi / 2, math.pi, -math.pi / 2)]
    def wall(at, h, low, high):
        ys = [low, low + .7, high - .4, high]; m = max(2, round(h / 1.2)); s.part([at(-h + 2 * h * i / m, y, 0) for y in ys for i in range(m + 1)], [(j * (m + 1) + i, j * (m + 1) + i + 1, (j + 1) * (m + 1) + i + 1, (j + 1) * (m + 1) + i) for j in range(3) for i in range(m)], PLASTER, LIME)
    def rubble(at, h):
        for y, k in ((.22, .44), (.62, .36)):
            u = -h - .06
            while u < h + .05:
                n = min(h + .06 - u, .6 + .7 * r.random()); n = n if h + .06 - u - n > .35 else h + .06 - u
                s.box(u + n / 2, y, .02, n - .03, k - .02, .1 + .06 * r.random(), STONE, (ROCK, ROCKD)[r.randrange(2)], at=at, back=False); u += n
    def quoins(at, h, high):
        """Dressed stones up both corners, long and short in turn."""
        y, k = .8, 0
        while y < high - .3:
            for i in (-1, 1): w = .62 if (k + (i > 0)) % 2 else .4; s.box(i * (h + .04 - w / 2), y + .2, .02, w, .38, .1, STONE, (ROCK, WALLL, WALL)[r.randrange(3)], at=at, back=False)
            y += .41; k += 1
    def arch(at, turn, u, y, w, h, glass=True):
        """A pointed opening: its surround of stone, and behind it a pane or louvres."""
        n = 5; side = [(w / 2 - w * (1 - math.cos(i / n * math.pi / 3)), h / 2 + w * math.sin(i / n * math.pi / 3)) for i in range(n + 1)]  # an arc about the other jamb
        line = [(w / 2, -h / 2)] + side + [(-a, b) for a, b in side[-2::-1]] + [(-w / 2, -h / 2)]; m = len(line); mid = (0, 0)
        out = [((a * (1 + .36 / w)), b + (.2 if b > h / 2 else 0) * (b - h / 2) / w) for a, b in line]
        v = [at(u + a, y + b, .1) for a, b in line] + [at(u + a, y + b, .1) for a, b in out] + [at(u + a, y + b, -.02) for a, b in out] + [at(u + a, y + b, .02) for a, b in line]
        s.part(v, [f for i in range(m - 1) for f in ((i, i + m, i + m + 1, i + 1), (i + m, i + 2 * m, i + 2 * m + 1, i + m + 1), (i + 3 * m, i, i + 1, i + 3 * m + 1))], STONE, WALLL)
        s.part([at(u + a, y + b, .025) for a, b in line], [tuple(range(m))], WOOD if not glass else METAL, IRON if glass else BEAM)
        s.box(u, y - h / 2 - .08, .12, w + .5, .14, .28, STONE, ROCK, at=at); s.box(u, y - h / 2 + .02, .14, w + .4, .06, .2, SNOW, WHITE, NEAR, at=at, back=False)
        if glass:
            s.panes.append([*at(u, y, .04), w, h, turn]); s.box(u, y + .1, .06, .05, h + .8 * w, .05, METAL, IRON, at=at, back=False)
            for i in range(3): s.box(u, y - h / 2 + h * (i + 1) / 3, .06, w, .04, .05, METAL, IRON, NEAR, at=at, back=False)
        else:
            for i in range(7): s.box(u, y - h / 2 + (h + .1) * (i + .5) / 7, .07, w - .04, .05, .12, WOOD, WALLD, NEAR, at=at, back=False)
    for i, at in enumerate(walls): h = wx if i < 2 else wz; wall(at, h, 0, Y + .06); rubble(at, h); quoins(at, h, Y)
    for i in (0, 1):  # gables
        at = walls[i]; s.part([at(-wx, Y + .06, 0), at(wx, Y + .06, 0), at(wx, roof(wx) - .03, 0), at(0, ridge - .05, 0), at(-wx, roof(wx) - .03, 0)], [(0, 1, 2, 3, 4)], PLASTER, LIME)
    for i in (2, 3):
        t = math.pi / 2 * (1 if i == 3 else -1)
        for j in range(4): arch(walls[i], t, (j - 1.5) * 3.6, 3.05, .95, 2.3)
        for j in range(5): u = (j - 2) * 3.6; s.box(u, 1.75, .28, .7, 3.5, .56, PLASTER, LIME, at=walls[i], back=False); s.box(u, 3.56, .3, .82, .12, .66, STONE, ROCK, at=walls[i]); s.box(u, 3.68, .28, .74, .14, .58, SNOW, WHITE, at=walls[i], back=False)
    arch(walls[0], math.pi, 0, 3.4, 1.3, 2.9)
    # Roof of the nave.
    ov, ol = X + .3, wz + .4; back = -ol
    v, f = s.snow(ov + .03, ridge + .07, ol + .03, slope, .4, 14, 14); s.part(v, f, SNOW, WHITE, ALWAYS, True)
    for i in (-1, 1):
        a, b, c, d = (0, ridge + .06), (i * ov, roof(ov) + .06), (i * ov, roof(ov) - .1), (0, ridge - .1); v = [(p, q, z) for z in (-ol, ol) for p, q in (a, b, c, d)]
        s.part(v, [q[::-i] for q in ((0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 2, 1, 0), (4, 5, 6, 7))], WOOD, BEAM)
    # Tower, belfry and spire.
    for i, at in enumerate(tower):
        t = i * math.pi / 2; wall(at, half, 0, top); quoins(at, half, top)
        if i != 2: rubble(at, half)
        s.box(0, top - 2.75, .05, 2 * half + .3, .16, .2, STONE, ROCK, at=at); arch(at, t, 0, top - 1.55, 1.15, 1.35, False)
        s.box(0, top + .02, .1, 2 * half + .56, .2, .42, STONE, ROCK, at=at)
        for j in range(6): s.box((j - 2.5) * .62, top - .16, .08, .16, .2, .2, STONE, ROCKD, NEAR, at=at, back=False)
        if i in (0, 1, 3):  # the clock
            n = 20; y = Y - .15; s.part([at(.62 * math.cos(2 * math.pi * k / n), y + .62 * math.sin(2 * math.pi * k / n), .07) for k in range(n)], [tuple(range(n))], PLASTER, LIME)
            ring = [at(q * math.cos(2 * math.pi * k / n), y + q * math.sin(2 * math.pi * k / n), o) for q, o in ((.6, .1), (.72, .1), (.72, 0)) for k in range(n)]; s.part(ring, [(a * n + k, (a + 1) * n + k, (a + 1) * n + (k + 1) % n, a * n + (k + 1) % n) for a in (0, 1) for k in range(n)], METAL, BRASS)
            for k in range(12): g = k * math.pi / 6; s.box(.5 * math.sin(g), y + .5 * math.cos(g), .085, .045, .11, .02, METAL, IRON, NEAR, at=at, tilt=-g, back=False)
            for g, q in ((-.9, .34), (.62, .48)): s.box(q / 2 * math.sin(g), y + q / 2 * math.cos(g), .1, .05, q, .02, METAL, IRON, at=at, tilt=-g, back=False)
    arch(tower[0], 0, 0, Y - 2.0, .6, .9)
    # Eight-sided, its foot flared out to the square of the tower.
    def ring(y, q, cut): e = q * cut; return [(tx + a, y, tz + b) for a, b in ((q, -e), (q, e), (e, q), (-e, q), (-q, e), (-q, -e), (-e, -q), (e, -q))]
    tip = Y + lift + 6.0; rings = [(top + .1, half + .34, .98), (top + .62, half * .8, .62)] + [(top + .62 + (tip - top - .62) * i / 9, half * .8 * (1 - i / 9) + .035, .4142 + .2 * (1 - i / 2 if i < 2 else 0)) for i in range(1, 10)]
    for (y0, q0, c0), (y1, q1, c1) in zip(rings, rings[1:]):
        a, b = ring(y0, q0 + .03, c0), ring(y1, q1, c1); s.part(a + b, [(i, i + 8, (i + 1) % 8 + 8, (i + 1) % 8) for i in range(8)], WOOD, (TRIM, TRIMD)[r.randrange(2)])
    # Snow lies on the flared foot and has stuck to the side the weather comes from.
    a, b, c = ring(top + .12, half + .36, .98), ring(top + .3, half + .22, .95), ring(top + .8, half * .74, .6); s.part(a + b + c, [(j * 8 + i, j * 8 + i + 8, j * 8 + (i + 1) % 8 + 8, j * 8 + (i + 1) % 8) for j in (0, 1) for i in range(8)], SNOW, WHITE, ALWAYS, True)
    s.box(tx, tip + .1, tz, .16, .16, .16, METAL, BRASS); s.box(tx, tip + .5, tz, .07, .75, .07, METAL, BRASS); s.box(tx, tip + .6, tz, .44, .07, .07, METAL, BRASS)
    # The way in, under a porch of its own.
    at = tower[0]; s.door(at, 0, 1.5, 2.3)
    s.flue = [0, 0, 0]
    return s

def mesh(s, scene):
    me = bpy.data.meshes.new('h'); me.from_pydata(s.V, [], s.F); me.materials.append(bpy.data.materials.new('m')); o = bpy.data.objects.new('h', me); scene.collection.objects.link(o)
    return o

def bake(s, name, dims):
    bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene; scene.render.engine = 'CYCLES'; scene.cycles.samples = 96; scene.world = bpy.data.worlds.new('w'); scene.world.light_settings.distance = 1.6
    # Left out while the light is worked out: what is only seen from afar.
    keep = [f for a, n, _, _, when, _ in s.parts for f in range(a, a + n) if when != FAR]; every = s.F; at = {f: i for i, f in enumerate(keep)}
    s.F = [every[f] for f in keep]; o = mesh(s, scene); s.F = every; me = o.data; ink = me.color_attributes.new('ao', 'BYTE_COLOR', 'CORNER'); me.color_attributes.active_color = ink
    g = bpy.data.meshes.new('g'); g.from_pydata([(-40, -.02, -40), (40, -.02, -40), (40, -.02, 40), (-40, -.02, 40)], [], [(0, 3, 2, 1)]); scene.collection.objects.link(bpy.data.objects.new('g', g))
    bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    data = me.color_attributes['ao'].data; P, A, sides, parts = [], [], [], []
    for a, n, finish, paint, when, smooth in s.parts:
        for f in range(a, a + n):
            q = [data[me.polygons[at[f]].loop_start + j].color[0] for j in range(len(every[f]))] if f in at else [.6] * len(every[f])
            P += [s.V[i] for i in every[f]]; A += q; sides.append(len(q))
        parts.append([n, finish, paint, when + 4 * smooth])
    P, A = np.array(P), np.array(A); X, Z, Y, lift = dims; tri = lambda skip: sum(sum(sides[f] - 2 for f in range(a, a + n)) for a, n, _, _, when, _ in s.parts if when != skip)
    print(name, 'corners', len(P), 'parts', len(parts), 'from', P.min(0).round(2), 'to', P.max(0).round(2), 'box', X + .65, Y + lift + 1.75, Z + .6, 'triangles near', tri(FAR), 'far', tri(NEAR), 'shade', A.min().round(2), A.mean().round(2))
    pack = lambda a, kind: base64.b64encode(np.round(np.array(a)).astype(kind).tobytes()).decode()
    return f"{name}:{{size:{[X, Z, Y, lift]},front:{s.front:.3f},side:{s.side:.3f},flue:{[round(v, 3) for v in s.flue]},panes:{[[round(v, 3) for v in p] for p in s.panes]},parts:'{pack(np.array([[c & 255, c >> 8, f, p, w] for c, f, p, w in parts]), 'u1')}',sides:'{pack(sides, 'u1')}',position:'{pack(P / .0005, '<i2')}',shade:'{pack(A * 255, 'u1')}'}}", (P, A, sides, parts)

def picture(path, P, A, sides, parts, panes, far=1):
    own = {'wall': '#926a51', 'trim': '#6d7f71', 'stone': '#857e73'}; lin = lambda h, k=1: [k * ((int(h[i:i + 2], 16) / 255 + .055) / 1.055) ** 2.4 for i in (1, 3, 5)]; scene = bpy.context.scene
    for o in list(scene.collection.objects): bpy.data.objects.remove(o)
    keep, ink, n, sides = [], [], 0, iter(sides)
    for c, f, p, w in parts:
        name = PAINT[p]; col = lin(own.get(name.rstrip('+-'), name), {'-': .8, '+': 1.15}.get(name[-1], 1) if name[0] != '#' else 1)
        for _ in range(c):
            m = next(sides)
            if w & 3 != FAR:
                for k in range(1, m - 1):
                    for i in (n, n + k, n + k + 1): keep.append(i); ink.append([v * (.35 + .65 * A[i]) for v in col] + [1])
            n += m
    for x, y, z, w, h, t in panes:
        base = len(P); q = [(x + math.cos(t) * a, y + b, z - math.sin(t) * a) for a, b in ((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2))]; P = np.vstack([P, [q[0], q[1], q[2], q[0], q[2], q[3]]]); keep += range(base, base + 6); ink += [[.05, .07, .1, 1]] * 6
    me = bpy.data.meshes.new('s'); me.from_pydata([tuple(P[i]) for i in keep], [], [(i, i + 1, i + 2) for i in range(0, len(keep), 3)]); c = me.color_attributes.new('c', 'FLOAT_COLOR', 'POINT')
    for i, v in enumerate(ink): c.data[i].color = v
    m = bpy.data.materials.new('p'); m.use_nodes = True; t = m.node_tree; q = t.nodes.new('ShaderNodeVertexColor'); q.layer_name = 'c'; d = t.nodes.new('ShaderNodeBsdfDiffuse'); t.links.new(q.outputs[0], d.inputs[0]); t.links.new(d.outputs[0], next(x for x in t.nodes if x.type == 'OUTPUT_MATERIAL').inputs[0]); me.materials.append(m); scene.collection.objects.link(bpy.data.objects.new('s', me))
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3; sun.rotation_euler = (-.9, .7, 0); scene.collection.objects.link(sun)
    scene.world.use_nodes = True; scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.4, .5, .7, 1); size = abs(P).max()
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scene.collection.objects.link(cam); scene.camera = cam; eye = Vector((1.5 * size, .75 * size, 2.3 * size)) * far; cam.data.lens = 42
    z = (eye - Vector((0, .45 * P[:, 1].max(), 0))).normalized(); x = Vector((0, 1, 0)).cross(z).normalized(); cam.matrix_world = Matrix.Translation(eye) @ Matrix((x, z.cross(x), z)).transposed().to_4x4()
    scene.render.resolution_x, scene.render.resolution_y = 1100, 760; scene.cycles.samples = 24; scene.view_settings.view_transform = 'Standard'; scene.render.filepath = path; bpy.ops.render.render(write_still=True)

# Each is the size of the house it stands for in src/village.js; others of its kind are stretched a little from it.
MODELS = {'chalet': (4.9, 4.4, 4.7, 1.7), 'shop': (6.2, 4.7, 4.8, 1.75), 'barn': (6.7, 4.9, 3.8, 2.6), 'hotel': (11.3, 7.9, 8.45, 2.4), 'church': (5.8, 9.3, 5.9, 3.0)}
if __name__ == '__main__':
    out = []
    for i, (name, dims) in enumerate(MODELS.items()):
        if len(sys.argv) > 3 and sys.argv[3] != name: continue
        s = church(*dims, 7 + i) if name == 'church' else house(name, *dims, 7 + i); text, got = bake(s, name, dims); out.append(text)
        if len(sys.argv) > 2: picture(sys.argv[2].replace('.png', f'-{name}.png'), *got, s.panes)
    if len(sys.argv) < 4: open(sys.argv[1], 'w').write('// Buildings of the open villages, made by art/chalets.py. Do not edit by hand.\n' + f"export const CHALETS={{step:.0005,paint:{PAINT},{','.join(out)}}}\n")
