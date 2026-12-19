"""RockV4: Dolomite cliff + snow-on-rock + scree textures, boulder and cliff-slab meshes, previews.

System Python (numpy + opencv + Pillow):
    python Tools/make_vento_rockv4.py textures      # 2048 tileable maps -> SourceArt/Vento/RockV4
    python Tools/make_vento_rockv4.py metrics       # seam / normal / anisotropy vs SnowV3 LimestoneRock
Blender 5.3 (meshes + Cycles previews):
    blender -b --factory-startup --python Tools/make_vento_rockv4.py -- meshes
    blender -b --factory-startup --python Tools/make_vento_rockv4.py -- render

Image convention: row 0 = top = world up on a cliff.  NormalGL: G>0 faces image-up (world up).
Tile sizes: Cliff 8 m, Scree 4 m, SnowOnRock follows the Cliff tile (same UV).
"""
import os, sys, math
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'SourceArt', 'Vento', 'RockV4')
PREV = os.path.join(OUT, 'Previews')
N = 2048
CLIFF_M = 8.0
SCREE_M = 4.0

# ----------------------------------------------------------------- periodic helpers (all tile exactly)
_f = np.fft.fftfreq(N).astype(np.float32)
KX, KY = np.meshgrid(_f, _f)          # cycles/pixel along columns (x) and rows (y)
K2 = KX * KX + KY * KY


def blur(a, sx, sy=None):
    sy = sx if sy is None else sy
    g = np.exp(-2 * math.pi ** 2 * (sx * sx * KX * KX + sy * sy * KY * KY))
    return np.real(np.fft.ifft2(np.fft.fft2(a) * g)).astype(np.float32)


def noise(rng, beta=2.0, lo=1.0, hi=None, ax=1.0, ay=1.0):
    """Tileable spectral noise, std 1. lo/hi in cycles per tile; ax>ay -> features elongated along x (horizontal)."""
    k = np.sqrt((KX * ax) ** 2 + (KY * ay) ** 2) * N
    amp = np.where(k > 0, np.maximum(k, 1e-6) ** (-beta / 2), 0)
    amp *= 1 / (1 + np.exp(np.clip(-(k - lo) * 2, -50, 50)))
    if hi: amp *= np.exp(-(k / hi) ** 2)
    a = np.real(np.fft.ifft2(np.fft.fft2(rng.standard_normal((N, N))) * amp)).astype(np.float32)
    return (a - a.mean()) / (a.std() + 1e-9)


def cells(rng, g, warp=0.0):
    """Periodic jittered-grid Voronoi: F1, F2, id, offset (dy,dx) to nearest point, in cell units.
    warp (cell units) bends the borders so cells are not straight-edged polygons."""
    jit = rng.random((g, g, 2)).astype(np.float32)
    u = (np.arange(N, dtype=np.float32) + .5) * g / N
    uy = u[:, None] + np.zeros((1, N), np.float32); ux = u[None, :] + np.zeros((N, 1), np.float32)
    if warp:
        uy = uy + warp * noise(rng, 2.0, g * .4, hi=g); ux = ux + warp * noise(rng, 2.0, g * .4, hi=g)
    uy %= g; ux %= g
    cy = np.floor(uy).astype(int); cx = np.floor(ux).astype(int)
    f1 = np.full((N, N), 9., np.float32); f2 = f1.copy(); cid = np.zeros((N, N), np.int64)
    oy = np.zeros((N, N), np.float32); ox = oy.copy()
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            jy = (cy + dy) % g; jx = (cx + dx) % g
            py = cy + dy + jit[jy, jx, 0]; px = cx + dx + jit[jy, jx, 1]
            ddy = uy - py; ddx = ux - px
            d = np.sqrt(ddy * ddy + ddx * ddx)
            closer = d < f1
            f2 = np.where(closer, f1, np.minimum(f2, d))
            f1 = np.where(closer, d, f1)
            cid = np.where(closer, jy * g + jx, cid)
            oy = np.where(closer, ddy, oy); ox = np.where(closer, ddx, ox)
    return f1, f2, cid, oy, ox


def sat(a): return np.clip(a, 0, 1)
def ss(e0, e1, a):
    t = sat((a - e0) / (e1 - e0)); return t * t * (3 - 2 * t)


def grad(h, px):
    """Periodic central differences: d/dx (columns), d/drow (rows, downward)."""
    return ((np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * px),
            (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * px))


def normals(h, px, strength=1.0):
    gx, gr = grad(h, px)
    nx, ny = -gx * strength, gr * strength        # GL: +y = image up; h rising downward faces up
    l = np.sqrt(nx * nx + ny * ny + 1)
    return nx / l, ny / l, 1 / l


def ao_from(h, px, scales):
    occ = np.zeros_like(h)
    for s_m, depth in scales:
        occ += sat((blur(h, s_m / px) - h) / depth) / len(scales)
    return 1 - .85 * sat(occ * 1.6)


# ----------------------------------------------------------------- Dolomite cliff
def strata(rng, length, mean, cv):
    t = rng.lognormal(math.log(mean), cv, 200)
    t = t[np.cumsum(t) < length * 1.3]
    t *= length / t.sum()
    return np.concatenate([[0], np.cumsum(t)])[:-1], t


def cliff_height(rng):
    px = CLIFF_M / N
    ym = (np.arange(N, dtype=np.float32) * px)[:, None] * np.ones((1, N), np.float32)
    xm = (np.arange(N, dtype=np.float32) * px)[None, :] * np.ones((N, 1), np.float32)
    wav = .06 * noise(rng, 2.6, 2, ax=1, ay=4.5, hi=30) + .015 * noise(rng, 2.0, 10, hi=120)
    dip = 0.0                                       # bedding dip handled by mesh/triplanar rotation
    yp = (ym + wav + dip * xm) % CLIFF_M
    tops, thk = strata(rng, CLIFF_M, 1.0, .75)          # massive beds, a few thin ones
    bed = np.clip(np.searchsorted(tops, yp, 'right') - 1, 0, len(tops) - 1)
    dt = yp - tops[bed]; db = thk[bed] - dt          # metres to bed top / bottom
    nb = len(tops)
    recess = rng.uniform(0, .30, nb).astype(np.float32)
    notch = np.where(rng.random(nb) < .45, .006, rng.uniform(.03, .10, nb)).astype(np.float32)   # ~half the bedding planes are tight
    h = -recess[bed] * sat(.65 + .45 * noise(rng, 2.4, 2, ax=1, ay=10, hi=14))   # ledges come and go along x
    # bedding-plane notches: sharp under the upper bed (overhang lip), rounded top edge of the lower bed
    h -= notch[bed] * (np.exp(-dt / .035) * .9 + np.exp(-db / .018) * .5)

    # joints: some cut through several beds, the rest stop at bed boundaries (staggered blocks)
    jx = .03 * noise(rng, 2.2, 3, ax=4, ay=1, hi=60) + .010 * noise(rng, 1.8, 30, hi=150)
    xp = (xm + jx) % CLIFF_M
    through = np.sort(rng.uniform(0, CLIFF_M, rng.integers(5, 9)))   # through-going joints dominate (no brick stagger)
    jd = np.zeros_like(h); seg_lo = np.zeros_like(h); seg_len = np.ones_like(h); seg_id = np.zeros(h.shape, np.int64)
    for b in range(nb):
        m = bed == b
        loc = []
        x = rng.uniform(0, 1.0)
        while x < CLIFF_M:
            if rng.random() < .35: loc.append(x)
            x += rng.lognormal(math.log(2.2), .5)
        js = np.sort(np.concatenate([through[rng.random(len(through)) < .9], loc]))
        if len(js) < 2: js = np.array([0., CLIFF_M / 2])
        xs = xp[m]
        i = np.searchsorted(js, xs, 'right') - 1                       # -1 -> wraps to last joint
        lo = js[i % len(js)] - np.where(i < 0, CLIFF_M, 0)
        hi = np.where(i + 1 < len(js), js[np.minimum(i + 1, len(js) - 1)], js[0] + CLIFF_M)
        jd[m] = np.minimum(xs - lo, hi - xs)
        seg_lo[m] = lo; seg_len[m] = hi - lo
        seg_id[m] = b * 1000 + (i % len(js))
    nblk = int(seg_id.max()) + 1
    bp = rng.normal(0, 1, (nblk, 3)).astype(np.float32)
    u = (xp - seg_lo) / seg_len - .5; v = dt / thk[bed] - .5
    h += .035 * bp[seg_id, 0] * u * np.minimum(seg_len, 2) + .03 * bp[seg_id, 1] * v + .045 * bp[seg_id, 2]
    jdepth = (.012 + .13 * rng.random(nblk) ** 2.5).astype(np.float32)[seg_id]   # mostly hairline
    jw = .022 * (1 + .5 * noise(rng, 2, 8))
    h -= jdepth * sat(1 - jd / np.maximum(jw, .006)) ** 1.6

    # conchoidal fracture facets (two scales): per-cell planes -> blocky facets with crisp steps
    # facets are clipped to their block so bed/joint structure stays dominant; only some borders crack open
    # big cells keep crisp steps (blocky); smaller ones fade out at their borders (undulating facets, no crackle net)
    for g, slope, crack, soft in ((12, .10, .010, 0), (34, .07, .0, .12), (90, .045, .0, .12)):
        f1, f2, cid, oy, ox = cells(rng, g, warp=.05)
        cm = CLIFF_M / g
        pl = rng.normal(0, slope, (g * g, 2)).astype(np.float32)
        fade = ss(0, soft, f2 - f1) if soft else 1
        h += np.clip((pl[cid, 0] * oy + pl[cid, 1] * ox) * cm, -.06, .06) * fade
        if crack:
            open_ = (rng.random(g * g)[cid] < .15)
            h -= crack * open_ * np.exp(-((f2 - f1) * N / g / 2.5) ** 2)
    h = blur(h, 2.2)                                                  # ~9 mm edge rounding
    h += .002 * noise(rng, 1.7, 60) + .0004 * noise(rng, 1.2, 300)
    f1, f2, cid, oy, ox = cells(rng, 220)                            # solution pits
    h -= .004 * sat(1 - f1 / .35) ** 2 * (rng.random(220 * 220)[cid] < .25)
    info = dict(bed=bed, dt=dt, db=db, jd=jd, seg_id=seg_id, px=px, recess=recess, notch=notch, thk=thk)
    return h.astype(np.float32), info


def downstreak(src, length_px, rng, width=1.0):
    """Run a source map downward (rows increasing) with exponential decay; periodic."""
    k = np.zeros((N, 1), np.float32)
    d = np.arange(N, dtype=np.float32)
    k[:, 0] = np.exp(-d / length_px); k /= k.sum()
    kern = np.zeros((N, N), np.float32); kern[:, 0] = k[:, 0]
    out = np.real(np.fft.ifft2(np.fft.fft2(src) * np.fft.fft2(kern))).astype(np.float32)
    return out


def cliff_maps(seed=41):
    rng = np.random.default_rng(seed)
    h, I = cliff_height(rng)
    px = I['px']
    nx, ny, nz = normals(h, px, 1.0)
    ao = ao_from(h, px, ((.02, .008), (.08, .03), (.35, .09)))
    cav = sat((blur(h, .03 / px) - h) / .02)
    lip = sat(-ny * 2.5 - .3)                                     # downward-facing = drip lines
    ledge = sat(ny * 2.2 - .35)                                   # upward-facing

    # ---- colour (sRGB 0..1)
    bedtone = rng.normal(0, 1, len(I['thk'])).astype(np.float32)[I['bed']]
    blk = rng.normal(0, 1, int(I['seg_id'].max()) + 1).astype(np.float32)[I['seg_id']]
    macro = noise(rng, 2.4, 1.5); mid = noise(rng, 2.0, 12); fine = noise(rng, 1.4, 200)
    lum = .72 + .035 * bedtone + .025 * blk + .03 * macro + .02 * mid + .018 * fine
    cream = np.array([1.0, .95, .855], np.float32); grey = np.array([.93, .935, .94], np.float32)
    gmix = sat(.5 + .35 * noise(rng, 2.2, 3) + .2 * bedtone)[..., None]
    col = lum[..., None] * (cream * (1 - gmix) + grey * gmix)
    # fresh fracture scars: brighter warm cream with an orange cast
    fresh = ss(.55, 1.2, noise(rng, 2.3, 4) + .6 * blk)[..., None] * (1 - lip[..., None] * .5)
    col = col * (1 - .45 * fresh) + np.array([.90, .78, .62], np.float32) * .45 * fresh
    # orange-ochre iron staining flowing down from ledges and joints
    src = sat(lip * .8 + (I['jd'] < .03) * .25 + ss(.6, 1.6, noise(rng, 2.0, 6)) * .5)
    src *= ss(.3, 1.4, noise(rng, 2.2, 3, hi=20))
    iron = downstreak(src, .9 / px, rng) * 6
    iron *= ss(-.2, 1.2, noise(rng, 1.8, 6, ax=1, ay=6, hi=50))
    iron = ss(.15, .9, iron)[..., None]
    col = col * (1 - .42 * iron) + np.array([.80, .55, .32], np.float32) * .42 * iron
    # dark water-stain streaks (tintenstriche) from overhang lips
    wsrc = blur(lip, 6) * ss(.4, 1.4, noise(rng, 2.2, 4)) + .1 * (I['jd'] < .02) * ss(.5, 1.5, noise(rng, 2, 6))
    water = downstreak(wsrc, 2.2 / px, rng) * 14
    water *= sat(.45 + .7 * noise(rng, 1.8, 10, ax=1, ay=20, hi=90))
    water = ss(.35, 1.2, water)[..., None]
    col = col * (1 - .5 * water) + np.array([.30, .30, .31], np.float32) * .5 * water
    # lichen specks: dark crustose patches + rare orange Xanthoria, favouring ledges and rough faces
    f1, f2, cid, _, _ = cells(rng, 300)
    keep = rng.random(300 * 300)[cid]
    zone = ss(.0, 1.2, noise(rng, 2.0, 10) + ledge * .8)
    speck = sat(1 - f1 / rng.uniform(.25, .55, 300 * 300)[cid]) ** .6
    dark = (speck * (keep < .30) * zone)[..., None]
    orng = (speck * (keep > .985) * zone)[..., None]
    col = col * (1 - .55 * dark) + np.array([.26, .28, .24], np.float32) * .55 * dark
    col = col * (1 - .8 * orng) + np.array([.86, .58, .16], np.float32) * .8 * orng
    # cavities and joints darker
    col *= (.72 + .28 * ao)[..., None] * (1 - .2 * cav[..., None])
    col = np.clip(col, 0, 1)

    rough = np.clip(.86 + .05 * fine - .10 * water[..., 0] + .05 * dark[..., 0] - .04 * fresh[..., 0], .55, 1)

    # ---- snow lodgement priority (1 = holds snow first)
    upf = sat((ny - .12) / .45)                                  # upward-facing facets/ledges
    crack = sat((blur(h, .06 / px) - h) / .035)                  # joints, bedding notches
    ledgew = sat(1 - I['dt'] / .12) * sat(-np.roll(ny, 0) * 0 + 1)   # just below a bedding plane (ledge top)
    stepup = ss(.05, .25, np.maximum(I['recess'][I['bed']] - I['recess'][np.maximum(I['bed'] - 1, 0)], 0)) * ledgew
    drift = .5 + .5 * noise(rng, 2.2, 4, hi=40)
    pri = sat(.50 * upf + .35 * crack + .45 * stepup + .10 * drift - .55 * lip)
    pri = blur(pri, 3.0)
    # rank-equalise: on a vertical face, threshold (1 - SnowAmount) gives coverage fraction = SnowAmount
    order = np.argsort(pri, axis=None); eq = np.empty(N * N, np.float32); eq[order] = np.linspace(0, 1, N * N, dtype=np.float32)
    pri = eq.reshape(N, N)
    return dict(h=h, n=(nx, ny, nz), ao=ao, col=col, rough=rough, pri=pri,
                up=upf, crack=crack, px=px)


# ----------------------------------------------------------------- scree / talus
def scree_maps(seed=77):
    rng = np.random.default_rng(seed)
    px = SCREE_M / N
    fines = .004 * noise(rng, 1.6, 40) + .002 * noise(rng, 1.2, 400)
    h = fines - .01
    col = np.zeros((N, N, 3), np.float32) + np.array([.52, .50, .46], np.float32) * (.9 + .1 * noise(rng, 2, 8))[..., None]
    stone_mask = np.zeros((N, N), np.float32)
    for g, size_m, occ in ((8, .45, .55), (22, .16, .7), (60, .06, .85), (160, .022, .8)):
        f1, f2, cid, oy, ox = cells(rng, g, warp=.07)
        cellm = SCREE_M / g
        edge = (f2 - f1) * cellm                                    # metres to Voronoi border
        on = rng.random(g * g)[cid] < occ
        hgt = rng.uniform(.25, .6, g * g).astype(np.float32)[cid] * size_m
        # angular stones: two random facet planes per stone, rough surface, irregular rim
        t1 = rng.normal(0, .45, (g * g, 2)).astype(np.float32); t2 = rng.normal(0, .45, (g * g, 2)).astype(np.float32)
        d = np.minimum(t1[cid, 0] * oy + t1[cid, 1] * ox, t2[cid, 0] * oy + t2[cid, 1] * ox) * cellm
        # domed + faceted, each stone at its own depth so the pile is a jumble, not paving
        dome = hgt * sat(edge / (cellm * rng.uniform(.25, .5, g * g).astype(np.float32)[cid])) ** .55
        sink = rng.uniform(-.35, .25, g * g).astype(np.float32)[cid] * size_m
        shape = np.minimum(dome + sink, hgt + sink + d) + .015 * size_m * noise(rng, 1.8, g * 4, hi=g * 40)
        gap = .05 * size_m * rng.uniform(.5, 1.6, g * g).astype(np.float32)[cid]
        stone = np.where(on & (edge > gap), shape, -1)
        top = stone > h
        h = np.where(top, stone, h)
        tone = rng.random((g * g, 3)).astype(np.float32)[cid]
        # pale dolomite grey-cream; rare subtle ochre or darker grey fragments
        base = np.array([.78, .76, .72], np.float32) * (.86 + .18 * tone[..., :1])
        ochre = (tone[..., 1:2] > .88) * np.array([.06, .0, -.07], np.float32)
        darkc = (tone[..., 2:3] > .93) * -.18
        c = base + ochre + darkc + .03 * noise(rng, 1.5, 300)[..., None]
        col = np.where(top[..., None], c, col)
        stone_mask = np.where(top, 1, stone_mask)
    h = blur(h, 1.2) + .0008 * noise(rng, 1.4, 300)
    nx, ny, nz = normals(h, px)
    ao = ao_from(h, px, ((.01, .004), (.05, .02), (.2, .06)))
    col = col * (.97 + .06 * noise(rng, 1.3, 300))[..., None] * (.45 + .55 * ao)[..., None]
    rough = np.clip(.88 + .04 * noise(rng, 1.4, 200) + .06 * (1 - stone_mask), 0, 1)
    return dict(h=h, n=(nx, ny, nz), ao=ao, col=np.clip(col, 0, 1), rough=rough, px=px)


# ----------------------------------------------------------------- IO / metrics / previews
def save(name, arr, bits16=False):
    from PIL import Image
    os.makedirs(OUT, exist_ok=True)
    p = os.path.join(OUT, name + '.png')
    if bits16:
        Image.fromarray((np.clip(arr, 0, 1) * 65535 + .5).astype(np.uint16)).save(p)
    elif arr.ndim == 2:
        Image.fromarray((np.clip(arr, 0, 1) * 255 + .5).astype(np.uint8), 'L').save(p)
    else:
        Image.fromarray((np.clip(arr, 0, 1) * 255 + .5).astype(np.uint8), 'RGB').save(p)
    return p


def write_set(prefix, m):
    nx, ny, nz = m['n']
    save(prefix + '_BaseColor', m['col'])
    save(prefix + '_NormalGL', np.stack([nx * .5 + .5, ny * .5 + .5, nz * .5 + .5], -1))
    save(prefix + '_Roughness', m['rough'])
    save(prefix + '_AO', m['ao'])
    h = m['h']; lo, hi = np.percentile(h, .1), np.percentile(h, 99.9)
    save(prefix + '_Height', (h - lo) / (hi - lo), bits16=True)
    with open(os.path.join(OUT, prefix + '_Height_range_m.txt'), 'w') as f: f.write(f'{hi - lo:.4f}\n')
    print(prefix, 'height range m', round(float(hi - lo), 3))


def shade(m, sun=(-.55, .55, .63), snow_amount=None):
    """Lambert + sky ambient preview of a vertical face (image up = world up), low sun from upper left."""
    nx, ny, nz = m['n']
    L = np.array(sun, np.float32); L /= np.linalg.norm(L)
    col = m['col'] ** 2.2
    if snow_amount is not None:
        s = ss(0, .12, m['pri'] - (1 - snow_amount))
        nx, ny, nz = nx * (1 - .7 * s), ny * (1 - .7 * s) + .7 * s * .6, nz
        l = np.sqrt(nx * nx + ny * ny + nz * nz); nx, ny, nz = nx / l, ny / l, nz / l
        col = col * (1 - s[..., None]) + .82 * s[..., None]
    d = sat(nx * L[0] + ny * L[1] + nz * L[2])
    lit = col * (np.array([1.0, .93, .82], np.float32) * 2.4 * d[..., None] + np.array([.35, .42, .55], np.float32) * .55 * (m['ao'] * (.6 + .4 * (ny * .5 + .5)))[..., None])
    return np.clip(lit / (1 + lit), 0, 1) ** (1 / 2.2) * 1.25


def save_prev(name, img, size=1024):
    from PIL import Image
    os.makedirs(PREV, exist_ok=True)
    im = Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8))
    if size: im = im.resize((size, size), Image.LANCZOS)
    im.save(os.path.join(PREV, name + '.jpg'), quality=90)


def load(path, gray=False):
    from PIL import Image
    im = Image.open(path)
    a = np.asarray(im.convert('L' if gray else 'RGB'), np.float32)
    return a / (65535. if a.max() > 255 else 255.)


def metrics(prefix):
    nrm = load(prefix + '_NormalGL.png') * 2 - 1
    col = load(prefix + '_BaseColor.png')
    lum = col.mean(-1)
    out = {}
    def seam(a):
        inner = np.abs(np.diff(a, axis=1)).mean() + np.abs(np.diff(a, axis=0)).mean()
        edge = np.abs(a[:, 0] - a[:, -1]).mean() + np.abs(a[0] - a[-1]).mean()
        return edge / inner
    out['seam_color'] = seam(lum); out['seam_normal'] = seam(nrm[..., 0] + nrm[..., 1])
    ln = np.linalg.norm(nrm, axis=-1); out['normal_len_mean'] = ln.mean(); out['normal_len_p1'] = np.percentile(ln, 1)
    gx, gy = nrm[..., 0], nrm[..., 1]                              # slopes = gradient field
    Jxx, Jyy, Jxy = (gx * gx).mean(), (gy * gy).mean(), (gx * gy).mean()
    tr = Jxx + Jyy; det = Jxx * Jyy - Jxy * Jxy
    l1 = tr / 2 + math.sqrt(max(tr * tr / 4 - det, 0)); l2 = tr - l1
    out['anisotropy'] = (l1 - l2) / (l1 + l2)
    # local coherence (structure tensor smoothed at ~16 px) -> flutes/streaks score high
    def bl(a): return blur(a, 16)
    jxx, jyy, jxy = bl(gx * gx), bl(gy * gy), bl(gx * gy)
    coh = np.sqrt((jxx - jyy) ** 2 + 4 * jxy * jxy) / (jxx + jyy + 1e-6)
    out['local_coherence'] = coh.mean()
    # periodicity: strongest normalised autocorrelation peak outside r=48 px (luminance and normal-x)
    def acpeak(a):
        a = a - a.mean(); F = np.fft.fft2(a); ac = np.real(np.fft.ifft2(F * np.conj(F))); ac /= ac[0, 0]
        r = np.sqrt((KX * N) ** 2 + (KY * N) ** 2)
        return ac[r > 48].max()
    out['autocorr_peak_lum'] = acpeak(lum); out['autocorr_peak_nx'] = acpeak(gx)
    return out


def main_textures():
    c = cliff_maps()
    write_set('DolomiteCliff', c)
    save('SnowOnRock_Mask', c['pri'])
    save('SnowOnRock_Channels', np.stack([c['pri'], c['up'], c['crack']], -1))
    s = scree_maps()
    write_set('ScreeTalus', s)
    for nm, m in (('cliff', c), ('scree', s)):
        save_prev(nm + '_basecolor', m['col'])
        save_prev(nm + '_shaded_lowsun', shade(m, sun=(-.7, .25, .67)))
    save_prev('cliff_snow_30', shade(c, sun=(-.7, .25, .67), snow_amount=.30))
    save_prev('cliff_snow_55', shade(c, sun=(-.7, .25, .67), snow_amount=.55))
    save_prev('cliff_2x2_shaded', np.tile(shade(c, sun=(-.7, .25, .67), snow_amount=.3)[::2, ::2], (2, 2, 1)), 1024)
    print('VENTO_ROCKV4_TEXTURES_OK')


def main_metrics():
    rows = []
    for name, prefix in (('V3 LimestoneRock', os.path.join(ROOT, 'SourceArt/Vento/SnowV3/LimestoneRock')),
                         ('V4 DolomiteCliff', os.path.join(OUT, 'DolomiteCliff')),
                         ('V4 ScreeTalus', os.path.join(OUT, 'ScreeTalus'))):
        m = metrics(prefix); rows.append((name, m))
        print(name, ' '.join(f'{k}={v:.4f}' for k, v in m.items()))
    return rows


# ----------------------------------------------------------------- Blender part
def in_blender():
    try:
        import bpy  # noqa
        return True
    except ImportError:
        return False


BOULDERS = [  # name, seed, longest side (m), LOD0 triangle target
    ('A', 11, 1.2, 9000), ('B', 23, 1.6, 12000), ('C', 37, 2.0, 14000),
    ('D', 41, 2.4, 16000), ('E', 53, 2.8, 18000), ('F', 67, 3.0, 19500)]
SLABS = [('A', 101, 7.5), ('B', 202, 9.0), ('C', 303, 6.5), ('D', 404, 10.0)]   # name, seed, height m
SLAB_W = 8.0
SLAB_TRIS = 20000


def bl_reset():
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)


def bl_hull_block(rng, dims, cuts):
    """Convex fractured block: a box trimmed by random planes (big fracture faces), bottom kept flat-ish."""
    import bmesh
    from mathutils import Vector
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=dims, verts=bm.verts)
    for _ in range(cuts):
        n = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(.25, .6))).normalized()
        reach = abs(n.x) * dims.x / 2 + abs(n.y) * dims.y / 2 + abs(n.z) * dims.z / 2
        co = n * reach * rng.uniform(.55, .85)
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=n, clear_outer=True)
    pts = [v.co.copy() for v in bm.verts]
    bm.free()
    bm = bmesh.new()
    for p in pts: bm.verts.new(p)
    res = bmesh.ops.convex_hull(bm, input=bm.verts[:])
    bmesh.ops.delete(bm, geom=res['geom_interior'] + res['geom_unused'], context='VERTS')
    return bm


def bl_obj(name, bm):
    import bpy
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.scene.objects: o.select_set(o is ob)
    return ob


def bl_apply(ob, kind, **kw):
    import bpy
    bpy.context.view_layer.objects.active = ob
    m = ob.modifiers.new('m', kind)
    for k, v in kw.items(): setattr(m, k, v)
    bpy.ops.object.modifier_apply(modifier=m.name)


def tris(ob): return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def bl_finish(ob, sharp_deg=38, recentre=True):
    """Triangulate, smooth with sharp edges by angle, metre box UVs, origin at base centre, M_Rock slot."""
    import bpy, bmesh
    me = ob.data
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    mn = [min(v.co[i] for v in bm.verts) for i in range(3)]; mx = [max(v.co[i] for v in bm.verts) for i in range(3)]
    shift = (-(mn[0] + mx[0]) / 2, -(mn[1] + mx[1]) / 2, -mn[2]) if recentre else (0, 0, 0)   # LOD1 keeps LOD0 pivot
    for v in bm.verts: v.co.x += shift[0]; v.co.y += shift[1]; v.co.z += shift[2]
    bm.normal_update()
    lim = math.radians(sharp_deg)
    for f in bm.faces: f.smooth = True
    for e in bm.edges: e.smooth = not (len(e.link_faces) == 2 and e.calc_face_angle(0) > lim)
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:            # dominant-axis planar projection, 1 UV = 1 m
        n = f.normal; a = max(range(3), key=lambda i: abs(n[i]))
        for l in f.loops:
            c = l.vert.co
            l[uv].uv = ((c.y, c.z) if a == 0 else (c.x, c.z) if a == 1 else (c.x, c.y))
    bm.to_mesh(me); bm.free()
    me.materials.clear(); me.materials.append(bpy.data.materials.get('M_Rock') or bpy.data.materials.new('M_Rock'))
    return ob


def bl_export(ob, path):
    import bpy
    for o in bpy.context.scene.objects: o.select_set(o is ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.export_scene.fbx(filepath=path, use_selection=True, apply_scale_options='FBX_SCALE_ALL',
                             global_scale=1.0, mesh_smooth_type='FACE', use_mesh_modifiers=True, add_leaf_bones=False)


def boulder(name, seed, size, target):
    import random
    from mathutils import Vector, noise
    rng = random.Random(seed)
    dims = Vector((size, size * rng.uniform(.6, .85), size * rng.uniform(.45, .7)))
    bm = bl_hull_block(rng, dims, rng.randint(6, 9))
    edges = [(e.verts[0].co.copy(), e.verts[1].co.copy()) for e in bm.edges if e.calc_face_angle(0) > .35]
    ob = bl_obj('SM_VentoBoulderV4_' + name, bm)
    bl_apply(ob, 'REMESH', mode='SHARP', octree_depth=8, sharpness=1.0, use_remove_disconnected=True)
    bl_apply(ob, 'SUBDIVISION', levels=1, subdivision_type='SIMPLE') if len(ob.data.polygons) < 60000 else None
    # displacement: bedding lines, conchoidal facets with some open cracks, chipped edges, grain
    bedn = Vector((rng.gauss(0, .25), rng.gauss(0, .25), 1)).normalized()
    beds, z = [], -size
    while z < size:
        t = rng.uniform(.12, .45); beds.append((z, t, rng.uniform(0, .03), rng.uniform(.006, .02))); z += t
    chips = []
    for _ in range(int(10 + 8 * size)):
        a, b = rng.choice(edges); r = size * rng.uniform(.04, .11)
        chips.append((a.lerp(b, rng.random()), r))
    off = Vector((seed * 3.1, seed * 1.7, seed * .9))
    me = ob.data
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me); bm.normal_update()
    for v in bm.verts:
        p = v.co; d = 0.0
        s = p.dot(bedn)
        for z0, t, rec, dep in beds:
            if z0 <= s < z0 + t:
                d -= rec
                e = min(s - z0, z0 + t - s)
                d -= dep * math.exp(-(e / .018) ** 2)
                break
        for freq, slope, crack in ((2.2 / size, .10, .012), (6.0 / size, .06, .004)):
            ds, pts = noise.voronoi(p * freq + off, distance_metric='DISTANCE')
            c = pts[0]
            g = Vector((cellrand(c, 1), cellrand(c, 2), cellrand(c, 3)))      # per-cell facet tilt
            q = (p * freq + off - c) / freq
            d += max(-.05, min(.05, g.dot(q) * slope * 2))
            if crack and cellrand(c, 4) > .3:                                  # ~20% of borders open
                d -= crack * math.exp(-((ds[1] - ds[0]) / freq / 2 / .012) ** 2)
        for cc, r in chips:
            q = (p - cc).length
            if q < r: d -= .55 * r * (1 - (q / r) ** 2)
        d += .006 * noise.fractal(p * 7 + off, .55, 2.0, 4) + .0015 * noise.noise(p * 40 + off)
        v.co = p + v.normal * d
    bm.to_mesh(me); bm.free()
    bl_apply(ob, 'DECIMATE', decimate_type='COLLAPSE', ratio=min(1, target / max(tris(ob), 1)))
    return bl_finish(ob)


def cellrand(c, k):
    """Deterministic value in [-.5, .5) for a Voronoi feature point."""
    return math.sin(c.x * (12.9898 + k) + c.y * (78.233 - k) + c.z * (37.719 + 2 * k)) * 43758.5453 % 1 - .5


def slab(name, seed, H):
    import random, bmesh
    from mathutils import Vector, noise
    rng = random.Random(seed)
    nx, nz = 200, int(H / SLAB_W * 200)
    # beds: thickness 0.3-1.6 m, each with an outward offset (positive = towards viewer, -Y); upper beds may overhang
    beds, z = [], -1.0                     # start below 0 so wavy bedding never falls outside the list
    while z < H + 2:
        t = rng.uniform(.3, 1.6); beds.append((z, t, rng.uniform(0, 1.0), rng.uniform(.04, .14))); z += t
    joints = sorted(rng.uniform(-SLAB_W / 2, SLAB_W / 2) for _ in range(rng.randint(5, 9)))
    jbed = {i: sorted(rng.uniform(-SLAB_W / 2, SLAB_W / 2) for _ in range(rng.randint(0, 2))) for i in range(len(beds))}
    dip = math.tan(math.radians(rng.uniform(-7, 7)))
    blk = {}
    off = Vector((seed * .37, seed * .11, 0))
    bm = bmesh.new()
    grid = []
    for j in range(nz + 1):
        row = []
        zz = H * j / nz
        for i in range(nx + 1):
            x = SLAB_W * (i / nx - .5)
            zw = zz + .12 * noise.noise(Vector((x * .25, 0, 0)) + off) + x * dip   # wavy, dipping bedding
            k = next((b for b, (z0, t, _, _) in enumerate(beds) if z0 <= zw < z0 + t), len(beds) - 1)
            z0, t, outw, notch = beds[k]
            y = -outw * (.55 + .45 * noise.noise(Vector((x * .35, k * 3.1, 0)) + off))   # ledge width varies along x
            e_top, e_bot = z0 + t - zw, zw - z0
            y += notch * math.exp(-e_bot / .06) + notch * .6 * math.exp(-e_top / .04)      # recessed bedding planes
            js = joints + jbed[k]
            jd = min(abs(x + .04 * noise.noise(Vector((0, zz * 2, 0)) + off) - q) for q in js)
            seg = sum(1 for q in js if q < x)
            key = (k, seg)
            if key not in blk: blk[key] = (rng.gauss(0, .10), rng.gauss(0, .08), rng.gauss(0, .2))
            a, b, c = blk[key]
            y += a * x * .3 + b * (zw - z0 - t / 2) + c
            y += .22 * max(0, 1 - jd / .05) ** 1.5                                              # joint groove
            for fq, sl, cl in ((.7, .8, .35), (1.8, .35, .10)):      # big oblique fracture planes + smaller facets
                ds, pts = noise.voronoi(Vector((x, zz, 0)) * fq + off, distance_metric='DISTANCE')
                cc = pts[0]
                y -= max(-cl, min(cl, (cellrand(cc, 1) * (x * fq + off.x - cc.x) + cellrand(cc, 2) * (zz * fq + off.y - cc.y)) * sl / fq))
            y -= .012 * noise.fractal(Vector((x, zz, 0)) * 3 + off, .6, 2.0, 5)
            # embed edges into the mountain: sides and top bend back by ~1.2 m, top leans back 8 deg
            y -= .45 * noise.fractal(Vector((x * .18, zz * .18, 0)) + off * 2, .5, 2.0, 3)   # whole-face bulges
            # jagged crest: above top(x) the sheet folds back into the mountain instead of ending in a flat line
            top = H - 2.2 * (.5 + .5 * noise.fractal(Vector((x * .22, 0, 1.7)) + off, .55, 2.0, 4))
            zo = zz if zz <= top else top + (zz - top) * .35
            back = max(0, zz - top) * 1.6
            w = max(0, min(1, (SLAB_W / 2 - abs(x)) / .9, (top - zz) / .9 + 1))
            w = w * w * (3 - 2 * w)
            y = y * w + (1 - w) * 1.2 + back + zo * math.tan(math.radians(8))
            row.append(bm.verts.new((x, y, zo)))
        grid.append(row)
    for j in range(nz):
        for i in range(nx):
            bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
    ob = bl_obj('SM_VentoCliffSlabV4_' + name, bm)
    bl_apply(ob, 'DECIMATE', decimate_type='COLLAPSE', ratio=min(1, SLAB_TRIS / max(tris(ob), 1)))
    return bl_finish(ob, 45)


def main_meshes():
    import bpy
    os.makedirs(OUT, exist_ok=True)
    rows = []
    for name, seed, size, target in BOULDERS:
        bl_reset()
        ob = boulder(name, seed, size, target)
        bl_export(ob, os.path.join(OUT, ob.name + '.fbx'))
        t0 = tris(ob); d0 = tuple(round(v, 2) for v in ob.dimensions)
        bl_apply(ob, 'DECIMATE', decimate_type='COLLAPSE', ratio=.25)
        bl_finish(ob, recentre=False)                      # fresh metre UVs + sharp edges after the collapse
        ob.name = ob.name + '_LOD1'
        bl_export(ob, os.path.join(OUT, ob.name + '.fbx'))
        rows.append((ob.name[:-5], t0, tris(ob), d0))
    for name, seed, H in SLABS:
        bl_reset()
        ob = slab(name, seed, H)
        bl_export(ob, os.path.join(OUT, ob.name + '.fbx'))
        rows.append((ob.name, tris(ob), 0, tuple(round(v, 2) for v in ob.dimensions)))
    for r in rows: print('MESH', *r)
    print('VENTO_ROCKV4_MESHES_OK')


def main_verify():
    """Re-import every FBX: triangles, size, base at z=0, centred origin, UV metres (UV area / projected area), slot."""
    import bpy, glob
    bad = 0
    for path in sorted(glob.glob(os.path.join(OUT, '*.fbx'))):
        bl_reset()
        bpy.ops.import_scene.fbx(filepath=path)
        ob = [o for o in bpy.data.objects if o.type == 'MESH'][0]
        me = ob.data; uvl = me.uv_layers[0].data
        ratio = []
        for p in me.polygons:
            uv = [uvl[i].uv for i in p.loop_indices]
            a = abs(sum(uv[i].x * uv[(i + 1) % len(uv)].y - uv[(i + 1) % len(uv)].x * uv[i].y for i in range(len(uv)))) / 2
            proj = p.area * max(abs(c) for c in p.normal)
            if proj > 1e-8: ratio.append(a / proj)
        ws = [ob.matrix_world @ v.co for v in me.vertices]
        mn = [min(v[i] for v in ws) for i in range(3)]; mx = [max(v[i] for v in ws) for i in range(3)]
        r = sorted(ratio)[len(ratio) // 2]
        lod1 = path.endswith('_LOD1.fbx')                  # LOD1 shares the LOD0 pivot, so its own bbox may sit a few cm off
        tol = .05 if lod1 else .005
        ok = abs(mn[2]) < tol and abs(mn[0] + mx[0]) < tol * 2 and abs(r - 1) < .01 and me.materials[0].name.startswith('M_Rock')
        bad += not ok
        print('VERIFY', os.path.basename(path), 'tris', tris(ob), 'size', tuple(round(mx[i] - mn[i], 2) for i in range(3)),
              'minZ', round(mn[2], 4), 'uv_per_m_median', round(r, 4), 'slot', me.materials[0].name, 'OK' if ok else 'FAIL')
    print('VENTO_ROCKV4_VERIFY', 'OK' if not bad else f'{bad} FAIL')


def main_blender(args):
    {'meshes': main_meshes, 'verify': main_verify, 'render': lambda: main_render(args[1:])}[args[0] if args else 'meshes']()


SNOW_AMOUNT = .30


def bl_img(nodes, name, colour=False):
    import bpy
    t = nodes.new('ShaderNodeTexImage')
    t.image = bpy.data.images.load(os.path.join(OUT, name + '.png'), check_existing=True)
    t.image.colorspace_settings.name = 'sRGB' if colour else 'Non-Color'
    return t


def bl_rock_material(name, prefix, tile_m, height_m, snow=True, coord='UV'):
    """Preview of the Unreal recipe: BaseColor/Roughness/AO + Height bump, snow via SnowOnRock_Mask + world normal Z:
    S = sat(8*(Mask + A - 1) + 2*sat(3*(Nz - .55)) + 4*min(Nz, 0))"""
    import bpy
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nd = nt.nodes; L = nt.links
    nd.clear()
    out = nd.new('ShaderNodeOutputMaterial')
    tc = nd.new('ShaderNodeTexCoord'); mp = nd.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1 / tile_m,) * 3
    if coord == 'World':   # world-space box projection = the Unreal triplanar recipe
        L.new(nd.new('ShaderNodeNewGeometry').outputs['Position'], mp.inputs['Vector'])
    else:
        L.new(tc.outputs[coord], mp.inputs['Vector'])
    tex = {}
    for role, col in (('BaseColor', True), ('Roughness', False), ('AO', False), ('Height', False)):
        tex[role] = bl_img(nd, prefix + '_' + role, col); L.new(mp.outputs['Vector'], tex[role].inputs['Vector'])
        if coord == 'World': tex[role].projection = 'BOX'; tex[role].projection_blend = .25
    rock = nd.new('ShaderNodeBsdfPrincipled')
    mul = nd.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs['Factor'].default_value = .5
    L.new(tex['BaseColor'].outputs['Color'], mul.inputs['A']); L.new(tex['AO'].outputs['Color'], mul.inputs['B'])
    L.new(mul.outputs['Result'], rock.inputs['Base Color'])
    L.new(tex['Roughness'].outputs['Color'], rock.inputs['Roughness'])
    bump = nd.new('ShaderNodeBump'); bump.inputs['Distance'].default_value = height_m
    L.new(tex['Height'].outputs['Color'], bump.inputs['Height']); L.new(bump.outputs['Normal'], rock.inputs['Normal'])
    if not snow:
        L.new(rock.outputs['BSDF'], out.inputs['Surface']); return m
    msk = bl_img(nd, 'SnowOnRock_Mask'); L.new(mp.outputs['Vector'], msk.inputs['Vector'])
    if coord == 'World': msk.projection = 'BOX'; msk.projection_blend = .25
    geo = nd.new('ShaderNodeNewGeometry'); sep = nd.new('ShaderNodeSeparateXYZ'); L.new(geo.outputs['Normal'], sep.inputs['Vector'])

    def math_(op, a, b=None, clamp=False):
        n = nd.new('ShaderNodeMath'); n.operation = op; n.use_clamp = clamp
        for i, v in enumerate((a, b)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: L.new(v, n.inputs[i])
        return n.outputs[0]
    t1 = math_('MULTIPLY', math_('ADD', msk.outputs['Color'], SNOW_AMOUNT - 1), 8)
    if snow == 'ground':   # preview only: drifted snow patches that fill the gaps between stones
        nz = nd.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = .08; nz.inputs['Detail'].default_value = 6
        L.new(tc.outputs['Object'], nz.inputs['Vector'])
        t1 = math_('ADD', math_('MULTIPLY', math_('SUBTRACT', nz.outputs['Fac'], .56), 9),
                   math_('MULTIPLY', math_('SUBTRACT', .5, tex['Height'].outputs['Color']), 4))
    t2 = math_('MULTIPLY', math_('MULTIPLY', math_('SUBTRACT', sep.outputs['Z'], .55), 3, True), 2)
    t3 = math_('MULTIPLY', math_('MINIMUM', sep.outputs['Z'], 0), 4)
    s = math_('ADD', math_('ADD', t1, t2), t3, True)
    sn = nd.new('ShaderNodeBsdfPrincipled')
    sn.inputs['Base Color'].default_value = (.86, .89, .93, 1); sn.inputs['Roughness'].default_value = .5
    sn.inputs['Subsurface Weight'].default_value = .15
    sb = nd.new('ShaderNodeBump'); sb.inputs['Distance'].default_value = height_m * .25
    L.new(tex['Height'].outputs['Color'], sb.inputs['Height']); L.new(sb.outputs['Normal'], sn.inputs['Normal'])
    mix = nd.new('ShaderNodeMixShader'); L.new(s, mix.inputs['Fac'])
    L.new(rock.outputs['BSDF'], mix.inputs[1]); L.new(sn.outputs['BSDF'], mix.inputs[2])
    L.new(mix.outputs['Shader'], out.inputs['Surface'])
    return m


def bl_import(path, loc, rot_z=0.0, mat=None):
    import bpy
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=path)
    ob = [o for o in bpy.data.objects if o not in before and o.type == 'MESH'][0]
    ob.location = loc; ob.rotation_euler = (0, 0, math.radians(rot_z))
    if mat: ob.data.materials.clear(); ob.data.materials.append(mat)
    return ob


def bl_scene(sun_dir, sun_elev_note=''):
    import bpy
    from mathutils import Vector
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 64; sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 960, 540
    w = bpy.data.worlds.new('W'); sc.world = w; w.use_nodes = True
    bg = w.node_tree.nodes['Background']; bg.inputs['Color'].default_value = (.32, .48, .85, 1); bg.inputs['Strength'].default_value = .45
    sd = bpy.data.lights.new('Sun', 'SUN'); sd.energy = 7.0; sd.angle = math.radians(.6); sd.color = (1, .9, .78)
    so = bpy.data.objects.new('Sun', sd); sc.collection.objects.link(so)
    d = Vector(sun_dir).normalized()
    so.rotation_euler = (-d).to_track_quat('Z', 'Y').to_euler()
    return sc


def bl_ground(mat, size=80):
    import bpy, bmesh
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=size / 2)
    ob = bl_obj('Ground', bm); ob.data.materials.append(mat)
    return ob


def bl_camera(loc, target, lens=35):
    import bpy
    from mathutils import Vector
    cd = bpy.data.cameras.new('Cam'); cd.lens = lens; cd.clip_end = 2000
    co = bpy.data.objects.new('Cam', cd); bpy.context.scene.collection.objects.link(co)
    co.location = loc
    co.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.camera = co


def main_render(views):
    import bpy
    os.makedirs(PREV, exist_ok=True)
    views = views or ['cliff', 'boulders', 'ledges']
    sun = (.72, .62, -.22)            # travel direction: from front-left, ~13 deg elevation
    for view in views:
        bl_reset(); bl_scene(sun)
        rng_m = {k: float(open(os.path.join(OUT, k + '_Height_range_m.txt')).read()) for k in ('DolomiteCliff', 'ScreeTalus')}
        rock = bl_rock_material('Rock', 'DolomiteCliff', CLIFF_M, rng_m['DolomiteCliff'], coord='World' if view != 'boulders' else 'UV')
        scree = bl_rock_material('Scree', 'ScreeTalus', SCREE_M, rng_m['ScreeTalus'], snow='ground', coord='Object')
        g = bl_ground(scree)
        if view in ('cliff', 'ledges'):
            for i, (nm, x, y, rz) in enumerate((('A', -12, 1.5, 6), ('B', -4.3, 0, -4), ('D', 3.6, .8, 3), ('C', 11.4, 2.2, -7))):
                bl_import(os.path.join(OUT, f'SM_VentoCliffSlabV4_{nm}.fbx'), (x, y, -.3), rz, rock)
        if view in ('cliff', 'boulders'):
            spots = ((-7, -6, 20), (-2.5, -9, 75), (2, -5.5, 140), (6.5, -10, 210), (10, -6.5, 300), (-11, -10, 35)) if view == 'cliff' else \
                    ((-7.5, 0, 20), (-4.5, 0, 75), (-1, 0, 140), (2.6, 0, 210), (6.4, 0, 300), (10.6, 0, 35))
            for (nm, *_), (x, y, rz) in zip(BOULDERS, spots):
                ob = bl_import(os.path.join(OUT, f'SM_VentoBoulderV4_{nm}.fbx'), (x, y, -.08), rz, rock)
                print('IMPORTED', ob.name, tuple(round(v, 2) for v in ob.dimensions), len(ob.data.polygons))
        cam = dict(cliff=((-4, -30, 2.2), (0, 0, 4.2), 35), boulders=((1.5, -9.5, 2.4), (1.5, 0, .7), 32),
                   ledges=((-2.5, -9, 3.5), (-2, 0, 4.2), 40))[view]
        bl_camera(*cam)
        bpy.context.scene.render.filepath = os.path.join(PREV, f'render_{view}.png')
        bpy.ops.render.render(write_still=True)
        print('RENDERED', view)
    print('VENTO_ROCKV4_RENDER_OK')


if __name__ == '__main__':
    if in_blender():
        main_blender(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
    else:
        cmd = sys.argv[1] if len(sys.argv) > 1 else 'textures'
        {'textures': main_textures, 'metrics': main_metrics}[cmd]()
