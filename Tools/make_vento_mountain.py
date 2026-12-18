"""Builds ONE continuous Vento mountainside around the Suncrest piste and exports SM_VentoMountain.fbx.
It replaces SM_SuncrestHeightfield + SM_VentoTerrain (those files and their scripts are left untouched).
Run in an isolated Blender process from a fresh working directory:
  blender -b --factory-startup --python make_vento_mountain.py -- <UE5-Kit> <KitFolder> <OutFolder>
Reads <UE5-Kit>/Suncrest.r16 and Piste.r8 (1009 x 253, 112.5 cm, first vertex UE X -5400 Y -14175,
height_cm = (sample - 32768) * 100 / 128 - 10000), <KitFolder>/strip.json and Suncrest.csv (read only).
Blender convention as in make_suncrest_heightfield.py: metres, Y negated (x*0.01, -y*0.01, z*0.01).
So Blender +Y is the uphill flank (Unreal -Y, skier's left) and Blender -Y is the valley (skier's right).

Height = W * game + (1 - W) * design, where `off` is the distance outside the piste edge:
  off <= 8 m       W = 1: exactly the game heightmap (bilinear), so the mesh agrees with the strip in Unreal
  8 m .. 45 m      C2 weight from 1 to 0; in this zone the game's height is soft-limited (tanh) to +-LIMIT_M around
                   its own value at the nearest point of the 8 m line, so its runaway `walls` term cannot build a wall
  off >= 45 m      W = 0: designed mountain only (beyond the two ends the blend is 8 m .. 20 m)
Design: smooth piste profile + stepped uphill flank to a ridge with three distant spires + valley and a lower
opposite ridge + summit knoll + base fan with flat pads, large/medium noise, stream-power erosion on a 6 m helper
grid (gullies follow the real fall line), rock crags and fine drift that are band-limited to the local cell size.
Mask colour: R = rock, G = tree zone, B = groomed piste (Piste.r8).  UV World10m: 1 unit = 10 m.
Also writes five vento_mountain_preview_*.png files (Blender Workbench renders, NOT Unreal screenshots);
the lighting, haze and the cone trees in them exist in the previews only, never in the FBX."""
import bpy, json, sys, time
from pathlib import Path
import numpy as np
from mathutils import Vector

UE5KIT, KIT, OUT = Path(sys.argv[-3]), Path(sys.argv[-2]), Path(sys.argv[-1])
T0 = time.time()
GRID_COLS, GRID_ROWS, STEP_M = 1009, 253, 1.125
HM_X0, HM_Y0 = -54.0, -141.75                      # heightmap origin in metres (UE X, UE Y)
STRIP_ROWS, STRIP_COLS = 1021, 33
RUN_LEN = 1020.0
X_MIN, X_MAX, Y_HALF = -600.0, 1700.0, 950.0
# The fine zone uses the heightmap's own 1.125 m lattice, so bilinear game height is reproduced exactly there.
FINE_X, FINE_X_RANGE, FINE_Y, FINE_Y_RANGE = 1.125, (-20.25, 1040.625), 1.125, (-43.875, 39.375)
BLEND_IN, BLEND_OUT, END_OUT, LIMIT_M = 8.0, 45.0, 20.0, 1.2
HELP_STEP = 6.0
SUN = np.array([0.68, -0.52, 0.34]) / np.linalg.norm([0.68, -0.52, 0.34])   # preview only
FBX_NAME = 'SM_VentoMountain.fbx'
TAN6 = float(np.tan(np.radians(6.0)))
# name, centre x, centre y (Blender m), size x, size y, z (None = taken from the design), dz/dx, soft margin
PADS = [('summit_station', -40.0, 0.0, 40.0, 30.0, 0.0, 0.0, 22.0),
        ('gondola_top', -40.0, 78.0, 30.0, 24.0, 0.0, 0.0, 22.0),
        ('base_station', 1100.0, 24.0, 120.0, 80.0, -232.0, 0.0, 35.0),
        ('car_park_road', 1290.0, 10.0, 160.0, 50.0, -234.5, 0.0, 35.0),
        ('groomer_shed', 1075.0, -85.0, 50.0, 30.0, -232.5, 0.0, 22.0),
        ('beginner_shelf', 850.0, -150.0, 150.0, 80.0, None, -TAN6, 40.0)]
GONDOLA = ((1085.0, 60.0), (-40.0, 78.0))          # base end, top end (Blender m)
GONDOLA_HALF = 10.0
SPIRES = [(560.0, 85.0, 30.0, 26.0, 0.3), (740.0, 120.0, 38.0, 30.0, -0.2), (900.0, 95.0, 30.0, 24.0, 0.5)]


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def sstep2(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * t * (t * (6 * t - 15) + 10)


def soft_pos(t, k):
    """Smooth max(t, 0)."""
    return 0.5 * (t + np.sqrt(t * t + k * k))


def gauss1(values, sigma):
    n = int(4 * sigma) + 1
    kernel = np.exp(-0.5 * (np.arange(-n, n + 1) / sigma) ** 2)
    return np.convolve(np.pad(values, n, mode='edge'), kernel / kernel.sum(), 'valid')


_TABLES = {}


def perlin(x, y, seed):
    """2D gradient noise, about -1..1, vectorised."""
    if seed not in _TABLES:
        rng = np.random.default_rng(1000 + seed)
        ang = rng.uniform(0, 2 * np.pi, 256)
        _TABLES[seed] = (rng.permutation(256), np.cos(ang), np.sin(ang))
    perm, gx, gy = _TABLES[seed]
    x, y = np.asarray(x, dtype=float), np.asarray(y, dtype=float)
    xi, yi = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64)
    xf, yf = x - xi, y - yi

    def corner(ix, iy, dx, dy):
        h = perm[(perm[ix & 255] + iy) & 255]
        return gx[h] * dx + gy[h] * dy
    u, v = xf * xf * xf * (xf * (xf * 6 - 15) + 10), yf * yf * yf * (yf * (yf * 6 - 15) + 10)
    a = corner(xi, yi, xf, yf) * (1 - u) + corner(xi + 1, yi, xf - 1, yf) * u
    b = corner(xi, yi + 1, xf, yf - 1) * (1 - u) + corner(xi + 1, yi + 1, xf - 1, yf - 1) * u
    return (a * (1 - v) + b * v) * 1.41


def fbm(x, y, octaves, seed, gain=0.5):
    total, amp, norm = 0.0, 1.0, 0.0
    for k in range(octaves):
        total = total + amp * perlin(x * 2 ** k + 17.3 * k, y * 2 ** k - 9.1 * k, seed + k)
        norm += amp
        amp *= gain
    return total / norm


def profile(breaks, u_max, norm_at):
    """Height table from piecewise slopes [(start, slope, transition width)], normalised to 1 at norm_at."""
    u = np.linspace(0.0, u_max, 6000)
    slope = np.full_like(u, breaks[0][1])
    for (u0, s, width), (_, prev, _) in zip(breaks[1:], breaks[:-1]):
        slope = slope + (s - prev) * sstep(u0 - width / 2, u0 + width / 2, u)
    h = np.concatenate([[0.0], np.cumsum((slope[1:] + slope[:-1]) * 0.5 * (u[1] - u[0]))])
    return u, h / (np.interp(norm_at, u, h) if norm_at else 1.0)


def graded(first, limit, h0, ratio, h_max):
    """Line positions from `first` to `limit`, steps growing from h0 by `ratio` to h_max, rescaled to end on limit."""
    steps, total, h = [], 0.0, h0
    while total < abs(limit - first) - 0.5 * h:
        h = min(h * ratio, h_max)
        steps.append(h)
        total += h
    steps = np.array(steps) * abs(limit - first) / total
    return first + np.sign(limit - first) * np.cumsum(steps)


def bilinear_grid(grid, gx, gy, x, y):
    """Bilinear sample of grid[i, j] on ascending line positions gx, gy (clamped outside)."""
    fi = np.interp(x, gx, np.arange(len(gx)))
    fj = np.interp(y, gy, np.arange(len(gy)))
    i, j = np.minimum(fi.astype(int), len(gx) - 2), np.minimum(fj.astype(int), len(gy) - 2)
    tx, ty = fi - i, fj - j
    return ((1 - tx) * (1 - ty) * grid[i, j] + tx * (1 - ty) * grid[i + 1, j]
            + (1 - tx) * ty * grid[i, j + 1] + tx * ty * grid[i + 1, j + 1])


def cubic_uniform(grid, x0, y0, step, x, y):
    """Catmull-Rom sample of a uniform grid (C1), clamped at the border."""
    fx, fy = (x - x0) / step, (y - y0) / step
    ix = np.clip(np.floor(fx).astype(int), 1, grid.shape[0] - 3)
    iy = np.clip(np.floor(fy).astype(int), 1, grid.shape[1] - 3)
    tx, ty = np.clip(fx - ix, 0.0, 1.0), np.clip(fy - iy, 0.0, 1.0)

    def weights(t):
        return (-0.5 * t + t * t - 0.5 * t ** 3, 1 - 2.5 * t * t + 1.5 * t ** 3,
                0.5 * t + 2 * t * t - 1.5 * t ** 3, -0.5 * t * t + 0.5 * t ** 3)
    wx, wy = weights(tx), weights(ty)
    out = 0.0
    for a in range(4):
        for b in range(4):
            out = out + wx[a] * wy[b] * grid[ix + a - 1, iy + b - 1]
    return out


# ---- 1. inputs -------------------------------------------------------------------------------------------------
samples = np.fromfile(UE5KIT / 'Suncrest.r16', dtype='<u2').reshape(GRID_ROWS, GRID_COLS).astype(np.int64)
assert samples.min() > 0 and samples.max() < 65535
piste_raw = np.fromfile(UE5KIT / 'Piste.r8', dtype=np.uint8).reshape(GRID_ROWS, GRID_COLS).astype(float)
game_m = ((samples - 32768) * 100.0 / 128.0 - 10000.0).T * 0.01           # [col (X), row (UE Y)] metres
hm_x = HM_X0 + STEP_M * np.arange(GRID_COLS)
hm_uy = HM_Y0 + STEP_M * np.arange(GRID_ROWS)                             # UE Y in metres, ascending
strip = np.array(json.loads((KIT / 'strip.json').read_text()), dtype=float)
assert strip.shape == (STRIP_ROWS, STRIP_COLS, 3)
csv = np.genfromtxt(KIT / 'Suncrest.csv', delimiter=',', skip_header=1, usecols=(1, 2, 3, 4))
assert csv.shape == (STRIP_ROWS, 4) and abs(csv[-1, 0] - RUN_LEN * 100) < 1
run_x = csv[:, 0] * 0.01
run_c, run_z, run_w = -csv[:, 1] * 0.01, csv[:, 2] * 0.01, csv[:, 3] * 0.01   # Blender y of the centre, z, half width


def game_at(x, y):
    """Game heightmap (bilinear) at Blender metres; clamped outside its rectangle."""
    return bilinear_grid(game_m, hm_x, hm_uy, x, -y)


def piste_at(x, y):
    inside = (x >= hm_x[0]) & (x <= hm_x[-1]) & (-y >= hm_uy[0]) & (-y <= hm_uy[-1])
    return np.where(inside, bilinear_grid(piste_raw.T, hm_x, hm_uy, x, -y) / 255.0, 0.0)


def centre(x):
    return np.interp(x, run_x, run_c), np.interp(x, run_x, run_w)


# Edge heights of the game along the run, per side (index 0 = uphill / Blender +Y, 1 = valley), on a 1 m table.
tab_x = np.arange(-54.0, 1080.5, 1.0)
tab_c, tab_w = centre(tab_x)
line8 = [game_at(tab_x, tab_c + tab_w + BLEND_IN), game_at(tab_x, tab_c - tab_w - BLEND_IN)]   # game height on the 8 m line
edge_smooth = [gauss1(e, 18.0) for e in line8]
piste_edge = [game_at(tab_x, tab_c + tab_w), game_at(tab_x, tab_c - tab_w)]
centre_big = gauss1(np.interp(np.arange(-600.0, 1701.0), run_x, run_c), 150.0)   # 1 m table from x = -600

# Along-run profiles on a 5 m table.
prof_x = np.arange(-1300.0, 2401.0, 5.0)
S0, S1 = (run_z[5] - run_z[0]) / 5.0, (run_z[-1] - run_z[-11]) / 10.0
z_ext = np.interp(np.arange(-100.0, 1121.0), run_x, run_z)
z_ext[:100] = run_z[0] + S0 * np.arange(-100.0, 0.0)
z_ext[-100:] = run_z[-1] + S1 * np.arange(1.0, 101.0)
z_inside = gauss1(z_ext, 25.0)[100:-100]                                     # x = 0..1020, 1 m


def soft_ramp(t, length):
    """0 for t <= 0, then a parabola into slope 1 after `length`."""
    t = np.maximum(t, 0.0)
    return np.where(t < length, t * t / (2 * length), t - length / 2)


def piste_profile(x):
    """P(x): smoothed piste height, a flat-topped summit knoll behind the start, a level base fan below the finish."""
    inside = np.interp(x, np.arange(0.0, 1021.0), z_inside)
    p0, p1 = z_inside[0], z_inside[-1]
    up = p0 - S0 * 30.0 * (1 - np.exp(np.minimum(x, 0.0) / 30.0)) - 0.27 * soft_ramp(-75.0 - x, 150.0)
    down = p1 + S1 * 20.0 * (1 - np.exp(-np.maximum(x - RUN_LEN, 0.0) / 20.0)) - 0.03 * soft_ramp(x - 1380.0, 80.0)
    return np.where(x < 0, up, np.where(x > RUN_LEN, down, inside))


ref = np.interp(prof_x, np.arange(0.0, 1021.0), z_inside)
ref = np.where(prof_x < 0, z_inside[0] - 0.035 * prof_x, np.where(prof_x > RUN_LEN, z_inside[-1] - 0.03 * (prof_x - RUN_LEN), ref))
ref_tab = gauss1(ref, 150.0 / 5.0)                                           # Pr(x): the mountain's own long profile

G_A = profile([(0, .2, 0), (.08, 1.0, .05), (.22, .3, .04), (.34, 1.3, .04), (.50, .35, .04), (.60, 2.8, .03),
               (.72, .5, .03), (.80, 1.5, .04), (1.0, -.9, .10)], 1.7, 1.0)
G_B = profile([(0, .2, 0), (.10, .7, .05), (.17, .25, .04), (.26, 1.5, .04), (.40, .4, .04), (.47, 2.2, .03),
               (.55, .45, .03), (.66, 2.4, .03), (.74, .9, .04), (1.0, -.9, .10)], 1.7, 1.0)
G_C = profile([(0, .2, 0), (.09, .9, .06), (.24, .45, .05), (.36, 1.25, .06), (.52, .7, .05), (.62, 1.55, .05),
               (.78, 1.0, .05), (.88, 1.5, .05), (1.0, -.9, .10)], 1.7, 1.0)      # no cliff band: a snow ramp
G_V = profile([(0, .35, 0), (.30, 1.4, .15), (.80, .1, .25), (1.0, 0.0, .10)], 3.5, 1.0)
G_OPP = profile([(0, 0.0, 0), (30, .42, 60), (230, .15, 50), (290, .40, 50), (410, -.30, 90)], 900.0, None)


def near_fields(x, y):
    """off: distance outside the piste edge (negative inside), also past the two ends; side 0 uphill, 1 valley."""
    xc = np.clip(x, 0.0, RUN_LEN)
    c, w = centre(xc)
    lat = np.abs(y - c) - w
    end = np.maximum(-x, 0.0) + np.maximum(x - RUN_LEN, 0.0)
    off = np.where(lat > 0, np.hypot(np.maximum(lat, 0.0), end), np.maximum(lat, end))
    end_fast = np.where(end > BLEND_IN, BLEND_IN + (end - BLEND_IN) * (BLEND_OUT - BLEND_IN) / (END_OUT - BLEND_IN), end)
    off_blend = np.where(lat > 0, np.hypot(np.maximum(lat, 0.0), end_fast), np.maximum(lat, end_fast))
    return off, off_blend, (y < c).astype(int)


def pad_weight(x, y, pad, grow=0.0):
    _, cx, cy, sx, sy, _, _, margin = pad
    dx, dy = np.abs(x - cx) - sx / 2 - grow, np.abs(y - cy) - sy / 2 - grow
    return (1 - sstep(0.0, margin, dx)) * (1 - sstep(0.0, margin, dy))


def base_design(x, y):
    """Designed mountain without erosion, spires, fine detail and pads. Returns height and helper fields."""
    p = piste_profile(x)
    pr = np.interp(x, prof_x, ref_tab)
    v = y - np.interp(x, np.arange(-600.0, 1701.0), centre_big)
    off, _, side = near_fields(x, y)
    offp = np.maximum(off, 0.0)
    # uphill flank: stepped profile to the ridge
    ridge_dist = 690.0 - 0.1 * np.clip(x, 0.0, RUN_LEN) + 45.0 * perlin(x / 520.0, 0.37, 11)
    ridge_rise = (285.0 + 0.5 * (z_inside[0] - pr)).clip(250.0, 400.0) * (1 + 0.17 * perlin(x / 310.0, 3.7, 12))
    shelf_up = 50.0 + 60.0 * (1 - sstep(0.0, 350.0, x)) + 140.0 * sstep(960.0, 1300.0, x)
    u = soft_pos(v - shelf_up, 30.0) / ridge_dist
    wx, wy = x + 90.0 * perlin(x / 600.0, y / 600.0, 21), y + 90.0 * perlin(x / 600.0 + 5.2, y / 600.0, 22)
    u = u + (0.15 * fbm(wx / 330.0, wy / 420.0, 2, 23) + 0.04 * fbm(wx / 150.0, wy / 150.0, 2, 24)) * sstep(0.08, 0.45, u)
    mix = sstep(-0.2, 0.2, fbm(wx / 520.0, wy / 520.0, 2, 25))
    ramp = sstep(-0.12, 0.18, fbm(wx / 260.0 + 4.0, wy / 520.0, 2, 26))        # couloirs and snow ramps break the cliffs
    g = ((1 - mix) * np.interp(u, *G_A) + mix * np.interp(u, *G_B)) * (1 - ramp) + ramp * np.interp(u, *G_C)
    up = np.maximum(pr + ridge_rise - p, 120.0) * g
    # valley side: shoulder, valley floor, lower opposite ridge
    drop = 12.0 + 118.0 * (1 - sstep(350.0, 1250.0, x))
    amp_dn = soft_pos(p - (pr - drop) - 14.0, 12.0) + 14.0
    shelf_dn = 50.0 + 30.0 * (1 - sstep(0.0, 300.0, x)) + 150.0 * sstep(900.0, 1250.0, x)
    valley_dist = 340.0 + 40.0 * perlin(x / 560.0, 8.1, 13)
    d = soft_pos(-v - shelf_dn, 30.0)
    opp = np.interp(d - 1.2 * valley_dist, *G_OPP) * (1 + 0.3 * fbm(wx / 500.0, wy / 500.0, 2, 27))
    down = -amp_dn * np.interp(d / valley_dist, *G_V) + opp
    # the game's own level on the 8 m line, fading out sideways
    xi = np.clip(x, tab_x[0], tab_x[-1])
    edge = np.where(side == 0, np.interp(xi, tab_x, edge_smooth[0]), np.interp(xi, tab_x, edge_smooth[1]))
    edge_term = (edge - piste_profile(np.clip(x, 0.0, RUN_LEN))) * np.exp(-(np.maximum(off - BLEND_IN, 0.0) / 70.0) ** 2)
    # large and medium forms (domain warped)
    far = sstep(70.0, 420.0, np.abs(v))
    large = 68.0 * fbm(wx / 480.0, wy / 900.0, 3, 31) * far                  # spurs and bowls, longer down the flank
    large = large + 16.0 * (0.6 - np.abs(fbm(wx / 150.0, wy / 150.0, 2, 33))) * sstep(0.80, 0.96, u) * (1 - sstep(1.05, 1.3, u))
    mx, my = x + 35.0 * perlin(x / 170.0, y / 170.0, 41), y + 35.0 * perlin(x / 170.0 + 3.3, y / 170.0 + 1.1, 42)
    medium = fbm(mx / 115.0, my / 115.0, 3, 43) * (0.8 + 4.2 * sstep(25.0, 190.0, offp))
    # craggy outcrops through the forest on the flank beside the upper half of the run and round the summit
    ridged = 1 - np.abs(fbm(mx / 95.0, my / 60.0, 2, 51))
    zone = sstep(80.0, 135.0, v) * (1 - sstep(260.0, 380.0, v)) * (1 - sstep(520.0, 680.0, x))
    zone = np.maximum(zone, sstep(70.0, 130.0, -x) * (1 - sstep(260.0, 400.0, np.abs(v))) * 0.8)
    crag = 13.0 * sstep(0.80, 0.93, ridged) * zone * sstep(-0.2, 0.3, perlin(x / 240.0, y / 240.0, 52))
    return p + up + down + edge_term + large + medium + crag, dict(p=p, v=v, off=off, d=d, valley_dist=valley_dist, u=u)


# ---- 2. helper grid: design, stream-power erosion --------------------------------------------------------------
hx = np.arange(X_MIN - HELP_STEP, X_MAX + HELP_STEP * 1.5, HELP_STEP)
hy = np.arange(-Y_HALF - HELP_STEP, Y_HALF + HELP_STEP * 1.5, HELP_STEP)
HX, HY = np.meshgrid(hx, hy, indexing='ij')
help_z0, help_f = base_design(HX, HY)
NEIGH = [(di, dj, HELP_STEP * np.hypot(di, dj)) for di in (-1, 0, 1) for dj in (-1, 0, 1) if di or dj]


def shifted(a, di, dj):
    """a at the neighbour (i + di, j + dj), edge clamped."""
    n, m = a.shape
    return np.pad(a, 1, mode='edge')[1 + di:1 + di + n, 1 + dj:1 + dj + m]


def flow_accumulation(z, power=4.0, iterations=280):
    weights = []
    for di, dj, dist in NEIGH:
        weights.append(np.maximum((z - shifted(z, di, dj)) / dist, 0.0) ** power)
    total = np.sum(weights, axis=0)
    weights = [w / np.maximum(total, 1e-30) for w in weights]
    acc = np.ones_like(z)
    n, m = z.shape
    for _ in range(iterations):
        new = np.ones_like(z)
        for (di, dj, _), w in zip(NEIGH, weights):
            out = w * acc
            new[max(di, 0):n + min(di, 0), max(dj, 0):m + min(dj, 0)] += out[max(-di, 0):n + min(-di, 0), max(-dj, 0):m + min(-dj, 0)]
        acc = new
    return acc


def blur3(a):
    p = np.pad(a, 1, mode='edge')
    rows = (p[:-2] + 2 * p[1:-1] + p[2:]) * 0.25
    return (rows[:, :-2] + 2 * rows[:, 1:-1] + rows[:, 2:]) * 0.25


erode_mask = sstep(40.0, 130.0, help_f['off'])
for pad in PADS:
    erode_mask = erode_mask * (1 - pad_weight(HX, HY, pad, 10.0))
help_z = help_z0.copy()
for _ in range(14):
    gx_, gy_ = np.gradient(help_z, HELP_STEP)
    slope = np.hypot(gx_, gy_)
    incise = 0.11 * flow_accumulation(help_z) ** 0.42 * slope * sstep(0.10, 0.35, slope)
    help_z = help_z - blur3(np.minimum(incise, 2.0)) * erode_mask
    help_z = help_z + 0.25 * (blur3(help_z) - help_z) * erode_mask          # a little talus creep
erosion = help_z - help_z0
gx_, gy_ = np.gradient(help_z, HELP_STEP)
help_rock = sstep(33.0, 50.0, np.degrees(np.arctan(np.hypot(gx_, gy_))))
print('MOUNTAIN_EROSION helper=%dx%d step_m=%.0f delta_m=[%.2f, %.2f] mean=%.2f t=%.0fs' % (
    *help_z.shape, HELP_STEP, erosion.min(), erosion.max(), erosion.mean(), time.time() - T0))

# ---- 3. graded tensor grid -------------------------------------------------------------------------------------
xs = np.concatenate([graded(FINE_X_RANGE[0], X_MIN, FINE_X, 1.05, 8.5)[::-1],
                     np.arange(FINE_X_RANGE[0], FINE_X_RANGE[1] + 0.01, FINE_X),
                     graded(FINE_X_RANGE[1], X_MAX, FINE_X, 1.05, 8.5)])
ys = np.concatenate([graded(FINE_Y_RANGE[0], -Y_HALF, FINE_Y, 1.035, 8.5)[::-1],
                     np.arange(FINE_Y_RANGE[0], FINE_Y_RANGE[1] + 0.01, FINE_Y),
                     graded(FINE_Y_RANGE[1], Y_HALF, FINE_Y, 1.035, 7.0)])      # ascending Blender y
NX, NY = len(xs), len(ys)
X, Y = np.meshgrid(xs, ys, indexing='ij')
dxs, dys = np.diff(xs), np.diff(ys)
aspect = np.maximum(dxs[:, None] / dys[None, :], dys[None, :] / dxs[:, None]).max()
assert dxs.min() > 0 and dys.min() > 0 and aspect < 8.01, 'bad grid (aspect %.2f)' % aspect
cell = np.maximum(np.gradient(xs)[:, None], np.gradient(ys)[None, :])           # local spacing, band limit for noise


def band(wavelength):
    return 1 - sstep(wavelength / 5.0, wavelength / 2.2, cell)


Zd, F = base_design(X, Y)
Zd = Zd + cubic_uniform(erosion, hx[0], hy[0], HELP_STEP, X, Y)
rock_design = np.clip(cubic_uniform(help_rock, hx[0], hy[0], HELP_STEP, X, Y), 0.0, 1.0)
offp = np.maximum(F['off'], 0.0)

# rock crags where the eroded surface is steep; ribs are stretched down the local fall line by the warp
cx_, cy_ = X + 22.0 * perlin(X / 90.0, Y / 90.0, 61), Y + 22.0 * perlin(X / 90.0 + 7.0, Y / 90.0, 62)
crags = (7.0 * (0.5 - np.abs(fbm(cx_ / 60.0, cy_ / 85.0, 2, 63))) * band(60.0)
         + 2.5 * (0.5 - np.abs(fbm(cx_ / 22.0, cy_ / 30.0, 2, 65))) * band(22.0))
Zd = Zd + crags * rock_design * sstep(40.0, 120.0, offp)
# wind drift, under 1 m
drift = (0.22 * perlin((X + 0.6 * Y) / 34.0, (Y - 0.6 * X) / 14.0, 71) * band(20.0)
         + 0.05 * perlin(X / 7.0 + 3.0, Y / 7.0, 72) * band(7.0)) * (0.5 + 0.5 * sstep(10.0, 80.0, offp))
Zd = Zd + drift * (1 - 0.7 * rock_design)

# three distant spires on the ridge: talus apron, then a flat-topped tower with a lower shoulder block
spire_w = np.zeros_like(Zd)
spire_info = []
for k, (sx_, height, a, b, rot) in enumerate(SPIRES):
    col = int(round((sx_ - hx[0]) / HELP_STEP))
    rows = np.nonzero((hy > 450.0) & (hy < 900.0))[0]
    sy_ = float(hy[rows[np.argmax(help_z[col, rows])]]) - 8.0
    foot = float(cubic_uniform(help_z, hx[0], hy[0], HELP_STEP, np.array([sx_]), np.array([sy_]))[0])
    rx, ry = (X - sx_) * np.cos(rot) + (Y - sy_) * np.sin(rot), -(X - sx_) * np.sin(rot) + (Y - sy_) * np.cos(rot)
    Zd = Zd + 0.24 * height * (1 - sstep(0.5, 2.8, np.hypot(rx / a, ry / b))) ** 2
    for (ox, oy, scale, top) in ((0.0, 0.0, 1.0, 1.0), (1.05, 0.15, 0.62, 0.58), (-0.85, -0.3, 0.5, 0.36)):
        qx, qy = (rx / a - ox) / scale, (ry / b - oy) / scale
        flute = 1 + 0.09 * perlin(np.arctan2(qy, qx) * 2.2, 0.01 * (X + Y), 80 + k) + 0.10 * perlin(rx / 40.0, ry / 40.0, 84 + k)
        dist = (np.abs(qx) ** 3 + np.abs(qy) ** 3) ** (1 / 3.0) * flute
        tower = 1 - sstep(0.74, 1.0, dist)
        top_z = foot + height * top + 2.5 * perlin(rx / 25.0, ry / 25.0, 88 + k) + 0.04 * rx
        Zd = Zd + tower * np.maximum(top_z - Zd, 0.0)
        spire_w = np.maximum(spire_w, 1 - sstep(0.6, 1.25, dist))
    spire_info.append((sx_, sy_, foot, foot + height))

# flat pads
pad_w_all = np.zeros_like(Zd)
pad_report = []
for pad in PADS:
    name, cx, cy, sx, sy, pz, dzdx, _ = pad
    if pz is None:
        pz = float(bilinear_grid(Zd, xs, ys, np.array([cx]), np.array([cy]))[0])
    w = pad_weight(X, Y, pad)
    Zd = Zd + w * (pz + dzdx * (X - cx) - Zd)
    pad_w_all = np.maximum(pad_w_all, pad_weight(X, Y, pad, 8.0))
    pad_report.append((name, cx, cy, sx, sy, pz))

# ---- 4. blend with the game heightmap near the piste -----------------------------------------------------------
off, off_blend, side = near_fields(X, Y)
game_here = game_at(X, Y)
near_x = np.clip(X, -BLEND_IN, RUN_LEN + BLEND_IN)                           # nearest point of the 8 m zone
near_c, near_w = centre(np.clip(near_x, 0.0, RUN_LEN))
game_line = game_at(near_x, np.clip(Y, near_c - near_w - BLEND_IN, near_c + near_w + BLEND_IN))
game_tamed = game_line + LIMIT_M * np.tanh((game_here - game_line) / LIMIT_M)
W = 1 - sstep2(BLEND_IN, BLEND_OUT, off_blend)
in_rect = (X >= hm_x[0]) & (X <= hm_x[-1]) & (-Y >= hm_uy[0]) & (-Y <= hm_uy[-1])
assert not (W[~in_rect] > 0).any(), 'the game heightmap would be used outside its rectangle'
Z = W * game_tamed + (1 - W) * Zd
assert np.abs(Z - game_here)[off_blend <= BLEND_IN].max() < 1e-9

# ---- 5. checks -------------------------------------------------------------------------------------------------
sx_m, sy_m, sz_cm = strip[:, :, 0] * .01, -strip[:, :, 1] * .01, strip[:, :, 2]
diff = bilinear_grid(Z, xs, ys, sx_m, sy_m) * 100.0 - sz_cm               # mountain minus strip, cm
parts = []
for name, c in (('centre', 16), ('edgeYneg', 0), ('edgeYpos', 32)):
    ad = np.abs(diff[:, c])
    parts.append('%s[max=%.2f mean=%.2f p95=%.2f signed_mean=%+.2f max_at_x=%.0f]' % (
        name, ad.max(), ad.mean(), np.percentile(ad, 95), diff[:, c].mean(), strip[int(ad.argmax()), c, 0]))
print('MOUNTAIN_CHECK units=cm diff=mountain-strip rows=%d %s all33cols[max=%.2f mean=%.2f]' % (
    STRIP_ROWS, ' '.join(parts), np.abs(diff).max(), np.abs(diff).mean()))
assert np.abs(diff[:, 16]).max() < 6.0 and np.abs(diff[:, [0, 32]]).max() < 10.0, 'mesh does not agree with the strip'

dz_dx, dz_dy = np.gradient(Z, xs, ys)
slope_deg = np.degrees(np.arctan(np.hypot(dz_dx, dz_dy)))
near = (off > BLEND_IN) & (off < 60.0) & (X > 0) & (X < RUN_LEN)
zone = (off > BLEND_IN) & (off < BLEND_OUT)
bank = [line8[k][54:1075] - piste_edge[k][54:1075] for k in (0, 1)]             # x = 0..1020
print('MOUNTAIN_GAME_BANK game height on the 8 m line minus the piste edge, m: uphill[mean=%.2f min=%.2f max=%.2f] '
      'valley[mean=%.2f min=%.2f max=%.2f] (kept as it is: the first 8 m are the game heightmap)' % (
          bank[0].mean(), bank[0].min(), bank[0].max(), bank[1].mean(), bank[1].min(), bank[1].max()))
in_x = (X > 0) & (X < RUN_LEN)
cross_deg = np.degrees(np.arctan(np.abs(dz_dy)))
print('MOUNTAIN_CROSS_SLOPE near_piste_8_60m across the run (the run itself falls %.1f deg on average): p50=%.1f p90=%.1f p99=%.1f '
      'share_under_20deg=%.3f' % (np.degrees(np.arctan(-run_z[-1] / RUN_LEN)), *np.percentile(cross_deg[near], (50, 90, 99)),
                                  (cross_deg[near] < 20).mean()))
design_cross = np.degrees(np.arctan(np.abs(np.gradient(Zd, ys, axis=1))))
bands = ((8, 15), (15, 30), (30, 45), (45, 60), (60, 100))
print('MOUNTAIN_CROSS_SLOPE_BY_DISTANCE p50/p90 deg final(design alone) ' + ' '.join(
    '%d-%dm=%.1f/%.1f(%.1f/%.1f)' % (a, b, *np.percentile(cross_deg[(off > a) & (off < b) & in_x], (50, 90)),
                                     *np.percentile(design_cross[(off > a) & (off < b) & in_x], (50, 90))) for a, b in bands))
print('MOUNTAIN_SLOPE max_deg=%.1f near_piste_8_60m[p50=%.1f p90=%.1f p99=%.1f max=%.1f share_under_20deg=%.3f] '
      'blend_zone_max_deg=%.1f grid=%dx%d dx_m=[%.2f, %.2f] dy_m=[%.2f, %.2f] max_aspect=%.2f' % (
          slope_deg.max(), *np.percentile(slope_deg[near], (50, 90, 99)), slope_deg[near].max(),
          (slope_deg[near] < 20).mean(), slope_deg[zone].max(), NX, NY, dxs.min(), dxs.max(), dys.min(), dys.max(), aspect))
for (sx_, sy_, foot, top) in spire_info:
    c0, w0 = centre(np.clip(sx_, 0, RUN_LEN))
    print('MOUNTAIN_SPIRE ue_cm=(%.0f, %.0f) foot_z_cm=%.0f top_z_cm=%.0f distance_from_piste_m=%.0f above_piste_m=%.0f' % (
        sx_ * 100, -sy_ * 100, foot * 100, top * 100, sy_ - c0, top - np.interp(sx_, run_x, run_z)))
ridge_j = ys > 450
ridge_above = Z[:, ridge_j].max(axis=1) - piste_profile(xs)
in_run = (xs >= 0) & (xs <= RUN_LEN)
valley_below = piste_profile(xs) - Z[:, ys < -150].min(axis=1)
print('MOUNTAIN_FORMS ridge_above_piste_m=[%.0f, %.0f] valley_below_piste_m=[%.0f, %.0f] (over x=0..1020) z_m=[%.1f, %.1f]' % (
    ridge_above[in_run].min(), ridge_above[in_run].max(), valley_below[in_run].min(), valley_below[in_run].max(), Z.min(), Z.max()))

# ---- 6. masks --------------------------------------------------------------------------------------------------
n1 = fbm(X / 70.0, Y / 70.0, 2, 91)
n2 = fbm((X + 0.3 * Y) / 45.0, Y / 120.0, 2, 93)
rock = sstep(36.0, 50.0, slope_deg + 7.0 * n1 + 9.0 * spire_w)
rock = rock * (1 - 0.6 * sstep(0.05, 0.45, n2) * (1 - sstep(50.0, 64.0, slope_deg)))   # snow kept on ledges and ramps
rock = rock * (1 - sstep(0.0, 1.0, pad_w_all)) * (1 - W)
groomed = piste_at(X, Y)
h_above = Z - F['p']
margin = 6.0 + 16.0 * sstep(820.0, 1000.0, X)
ga, gb = np.array(GONDOLA[0]), np.array(GONDOLA[1])
t_line = np.clip(((X - ga[0]) * (gb[0] - ga[0]) + (Y - ga[1]) * (gb[1] - ga[1])) / ((gb - ga) ** 2).sum(), 0.0, 1.0)
gondola_dist = np.hypot(X - (ga[0] + t_line * (gb[0] - ga[0])), Y - (ga[1] + t_line * (gb[1] - ga[1])))
clearing = fbm((X + 40.0 * n1) / 150.0, (Y + 40.0 * n2) / 150.0, 3, 95)
meadow = (1 - sstep(25.0, 60.0, np.abs(F['d'] - 1.1 * F['valley_dist']))) * sstep(-0.3, 0.1, perlin(X / 130.0, Y / 130.0, 96))
base_open = sstep(985.0, 1050.0, X) * (1 - sstep(1400.0, 1480.0, X)) * (1 - sstep(120.0, 200.0, np.abs(Y - 10.0)))
trees = ((1 - rock) * (1 - sstep(35.0, 43.0, slope_deg)) * sstep(margin, margin + 5.0, off)
         * (1 - sstep(150.0, 265.0, h_above + 40.0 * n1)) * (1 - sstep(0.30, 0.42, clearing))
         * (1 - 0.9 * meadow) * (1 - base_open) * (1 - sstep(0.0, 0.6, pad_w_all + 0.3 * n1))
         * sstep(GONDOLA_HALF, GONDOLA_HALF + 4.0, gondola_dist) * (1 - 0.8 * spire_w))
for name, cx, cy, sx, sy, pz in pad_report:
    inside = (np.abs(X - cx) <= sx / 2) & (np.abs(Y - cy) <= sy / 2)
    zc = float(bilinear_grid(Z, xs, ys, np.array([cx]), np.array([cy]))[0])
    print('MOUNTAIN_PAD %s centre_ue_cm=(%.0f, %.0f, %.0f) size_cm=(%.0f x %.0f) max_slope_deg=%.2f mean_slope_deg=%.2f '
          'z_range_cm=[%.0f, %.0f] max_tree=%.2f max_rock=%.2f' % (
              name, cx * 100, -cy * 100, zc * 100, sx * 100, sy * 100, slope_deg[inside].max(), slope_deg[inside].mean(),
              Z[inside].min() * 100, Z[inside].max() * 100, trees[inside].max(), rock[inside].max()))
gz = bilinear_grid(Z, xs, ys, np.array([ga[0], gb[0]]), np.array([ga[1], gb[1]]))
gs = np.linspace(0.0, 1.0, 226)
g_x, g_y = ga[0] + gs * (gb[0] - ga[0]), ga[1] + gs * (gb[1] - ga[1])
g_c, g_w = centre(np.clip(g_x, 0.0, RUN_LEN))
print('MOUNTAIN_GONDOLA base_ue_cm=(%.0f, %.0f, %.0f) top_ue_cm=(%.0f, %.0f, %.0f) corridor_width_cm=%.0f length_m=%.0f '
      'from_piste_centre_m=[%.0f, %.0f] from_piste_edge_m=[%.0f, %.0f] max_tree_on_line=%.2f' % (
          ga[0] * 100, -ga[1] * 100, gz[0] * 100, gb[0] * 100, -gb[1] * 100, gz[1] * 100, GONDOLA_HALF * 200,
          np.hypot(*(gb - ga)), (g_y - g_c).min(), (g_y - g_c).max(), (g_y - g_c - g_w).min(), (g_y - g_c - g_w).max(),
          bilinear_grid(trees, xs, ys, g_x, g_y).max()))
print('MOUNTAIN_MASK share_of_area rock=%.3f trees=%.3f piste=%.4f open_snow=%.3f' % (
    rock.mean(), trees.mean(), groomed.mean(), 1 - rock.mean() - trees.mean() - groomed.mean()))


# ---- 7. mesh ---------------------------------------------------------------------------------------------------
def build_mesh(name, verts, faces):
    mesh = bpy.data.meshes.new(name)
    corners = faces.shape[1]
    mesh.vertices.add(len(verts))
    mesh.loops.add(faces.size)
    mesh.polygons.add(len(faces))
    mesh.vertices.foreach_set('co', np.ascontiguousarray(verts, dtype=np.float32).reshape(-1))
    mesh.loops.foreach_set('vertex_index', np.ascontiguousarray(faces, dtype=np.int32).reshape(-1))
    mesh.polygons.foreach_set('loop_start', np.arange(0, faces.size, corners, dtype=np.int32))
    mesh.polygons.foreach_set('loop_total', np.full(len(faces), corners, dtype=np.int32))
    mesh.update(calc_edges=True)
    assert not mesh.validate(), '%s was not a valid mesh' % name
    return mesh


def set_colours(mesh, name, per_vertex_rgb):
    loop_vert = np.empty(len(mesh.loops), dtype=np.int32)
    mesh.loops.foreach_get('vertex_index', loop_vert)
    rgba = np.concatenate([np.clip(per_vertex_rgb, 0.0, 1.0), np.ones((len(per_vertex_rgb), 1))], axis=1)
    attr = mesh.color_attributes.get(name) or mesh.color_attributes.new(name=name, type='BYTE_COLOR', domain='CORNER')
    attr.data.foreach_set('color', rgba[loop_vert].reshape(-1))
    return loop_vert


for o in list(bpy.data.objects):          # factory startup adds a cube, a light and a camera
    bpy.data.objects.remove(o)


def flat(a):
    """Vertex order of the existing scripts: one line per X, running from Blender +Y to -Y."""
    return a[:, ::-1].reshape(-1)


verts = np.stack([flat(X), flat(Y), flat(Z)], axis=1)
first = (np.arange(NX - 1)[:, None] * NY + np.arange(NY - 1)[None, :]).reshape(-1)
faces = np.stack([first, first + 1, first + NY + 1, first + NY], axis=1)        # normals up
mesh = build_mesh('Vento_Mountain', verts, faces)
mesh.polygons.foreach_get('normal', (normals := np.empty(len(mesh.polygons) * 3)))
normal_z = normals.reshape(-1, 3)[:, 2]
assert normal_z.min() > 0, 'a face points down'
assert len(mesh.vertices) == NX * NY and len(mesh.polygons) == (NX - 1) * (NY - 1) and len(mesh.edges) == NX * (NY - 1) + NY * (NX - 1)
obj = bpy.data.objects.new('Vento_Mountain', mesh)
bpy.context.scene.collection.objects.link(obj)
bpy.context.scene.unit_settings.system = 'METRIC'
mesh.polygons.foreach_set('use_smooth', np.ones(len(mesh.polygons), dtype=bool))
mask = np.stack([flat(rock), flat(trees), flat(groomed)], axis=1)
loop_vert = set_colours(mesh, 'Mask', mask)
uv = mesh.uv_layers.new(name='World10m')
uv.data.foreach_set('uv', (verts[loop_vert, :2] / 10).reshape(-1))
print('MOUNTAIN_MESH single_grid=%dx%d quads=%d verts=%d triangles=%d min_face_normal_z=%.4f steepest_face_deg=%.1f' % (
    NX, NY, len(mesh.polygons), len(mesh.vertices), 2 * len(mesh.polygons), normal_z.min(),
    np.degrees(np.arccos(normal_z.min()))))

# ---- 8. FBX export and re-import -------------------------------------------------------------------------------
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action='DESELECT')
obj.select_set(True)
bpy.context.view_layer.objects.active = obj
fbx = str(OUT / FBX_NAME)
bpy.ops.export_scene.fbx(filepath=fbx, use_selection=True, global_scale=1, apply_unit_scale=True,
                         apply_scale_options='FBX_SCALE_UNITS', axis_forward='-Y', axis_up='Z',
                         bake_anim=False, add_leaf_bones=False, mesh_smooth_type='FACE', colors_type='LINEAR')
dims = obj.dimensions
lo, hi = verts.min(axis=0), verts.max(axis=0)
before = set(bpy.data.objects)
bpy.ops.import_scene.fbx(filepath=fbx)
back = [o for o in bpy.data.objects if o not in before]
assert len(back) == 1, 'expected one object in the FBX, got %d' % len(back)
bpy.context.view_layer.update()
corners = np.array([back[0].matrix_world @ Vector(c) for c in back[0].bound_box])
back_lo, back_hi = corners.min(axis=0), corners.max(axis=0)
back_polys, back_dims = len(back[0].data.polygons), tuple(back[0].dimensions)
back_layers = [a.name for a in back[0].data.color_attributes], [u.name for u in back[0].data.uv_layers]
assert max(abs(a - b) for a, b in zip(back_dims, dims)) < .01, 're-imported dimensions differ'
assert np.abs(back_lo - lo).max() < .01 and np.abs(back_hi - hi).max() < .01, 're-imported position differs'
assert back_polys == len(mesh.polygons)
print('MOUNTAIN_FBX %s quads=%d verts=%d dims_m=(%.2f, %.2f, %.2f) x=[%.2f, %.2f] y=[%.2f, %.2f] z=[%.2f, %.2f] '
      'reimport[polys=%d dims_m=(%.2f, %.2f, %.2f) colours=%s uvs=%s] max_slope_deg=%.1f t=%.0fs' % (
          fbx, len(mesh.polygons), len(mesh.vertices), dims.x, dims.y, dims.z, lo[0], hi[0], lo[1], hi[1], lo[2], hi[2],
          back_polys, *back_dims, *back_layers, slope_deg.max(), time.time() - T0))
back_mesh = back[0].data
bpy.data.objects.remove(back[0])
bpy.data.meshes.remove(back_mesh)

# ---- 9. Blender previews (NOT Unreal screenshots): baked low warm sun, soft terrain shadows, haze, cone trees --
SNOW, ROCK, TREE, PISTE = np.array([.95, .96, .98]), np.array([.72, .62, .50]), np.array([.02, .05, .025]), np.array([.66, .82, 1.0])
AMBIENT, SUNLIGHT, SKY = np.array([.20, .26, .42]), np.array([1.5, 1.1, .65]), np.array([.42, .60, .86])


def tone(c):
    return 1 - np.exp(-1.8 * c)

norm_len = np.sqrt(dz_dx ** 2 + dz_dy ** 2 + 1)
n_dot_l = np.maximum((-dz_dx * SUN[0] - dz_dy * SUN[1] + SUN[2]) / norm_len, 0.0)
horiz = np.hypot(SUN[0], SUN[1])
occlusion = np.zeros_like(Z)
for t in np.geomspace(4.0, 1400.0, 44):                                     # march toward the sun
    ground = bilinear_grid(Z, xs, ys, X + t * SUN[0] / horiz, Y + t * SUN[1] / horiz)
    occlusion = np.maximum(occlusion, (ground - (Z + t * SUN[2] / horiz)) / (0.05 * t + 1.0))
shadow = 1 - np.clip(occlusion, 0.0, 1.0)
sun_amount = n_dot_l * shadow
sky_amount = 0.75 + 0.25 / norm_len
tree_ground = 0.85 * trees
albedo = (SNOW[None, None, :] * (1 - groomed[..., None]) + PISTE[None, None, :] * groomed[..., None])
albedo = albedo * (1 - rock[..., None]) + ROCK[None, None, :] * rock[..., None]
albedo = albedo * (1 - tree_ground[..., None]) + TREE[None, None, :] * tree_ground[..., None]
lit = tone(albedo * (AMBIENT[None, None, :] * sky_amount[..., None] + SUNLIGHT[None, None, :] * sun_amount[..., None]))
lit_flat = lit[:, ::-1].reshape(-1, 3)

strip_pts = np.stack([sx_m, sy_m, sz_cm * .01 + 0.03], axis=2).reshape(-1, 3)   # lifted 3 cm in the preview only
quad0 = (np.arange(STRIP_ROWS - 1)[:, None] * STRIP_COLS + np.arange(STRIP_COLS - 1)[None, :]).reshape(-1)
strip_mesh = build_mesh('Strip_Preview', strip_pts, np.stack([quad0, quad0 + 1, quad0 + STRIP_COLS + 1, quad0 + STRIP_COLS], axis=1))
strip_sun = bilinear_grid(sun_amount, xs, ys, strip_pts[:, 0], strip_pts[:, 1])
strip_lit = tone(PISTE[None, :] * (AMBIENT[None, :] + SUNLIGHT[None, :] * strip_sun[:, None]))
bpy.context.scene.collection.objects.link(bpy.data.objects.new('Strip_Preview', strip_mesh))

rng = np.random.default_rng(7)
TREE_GRID = 7.0
tx, ty = np.meshgrid(np.arange(X_MIN + 4, X_MAX - 4, TREE_GRID), np.arange(-Y_HALF + 4, Y_HALF - 4, TREE_GRID), indexing='ij')
tx, ty = (tx + rng.uniform(-3, 3, tx.shape)).reshape(-1), (ty + rng.uniform(-3, 3, ty.shape)).reshape(-1)
keep = rng.uniform(0.15, 1.0, tx.shape) < bilinear_grid(trees, xs, ys, tx, ty)
tx, ty = tx[keep], ty[keep]
tz = bilinear_grid(Z, xs, ys, tx, ty)
t_h, t_r = rng.uniform(8.0, 14.0, tx.shape), rng.uniform(2.0, 2.9, tx.shape)
t_sun = bilinear_grid(shadow, xs, ys, tx, ty)
SIDES = 7
ring = np.arange(SIDES) * 2 * np.pi / SIDES
tree_verts = np.empty((len(tx), SIDES + 1, 3))
tree_verts[:, :SIDES, 0] = tx[:, None] + t_r[:, None] * np.cos(ring)[None, :]
tree_verts[:, :SIDES, 1] = ty[:, None] + t_r[:, None] * np.sin(ring)[None, :]
tree_verts[:, :SIDES, 2] = (tz - 0.6)[:, None]
tree_verts[:, SIDES] = np.stack([tx, ty, tz + t_h], axis=1)
side_light = np.maximum(np.cos(ring) * SUN[0] + np.sin(ring) * SUN[1] + 0.25 * SUN[2], 0.0)
tint = rng.uniform(0.8, 1.25, (len(tx), 1, 1))
tree_lit = np.empty((len(tx), SIDES + 1, 3))
tree_lit[:, :SIDES] = tone(TREE * tint * (AMBIENT * 0.8 + SUNLIGHT * (side_light[None, :, None] * t_sun[:, None, None])))
tree_lit[:, SIDES] = tone((0.12 * SNOW + 0.88 * TREE) * tint[:, 0] * (AMBIENT + SUNLIGHT * 0.5 * t_sun[:, None]))
base_i = (np.arange(len(tx)) * (SIDES + 1))[:, None]
tree_faces = np.stack([base_i + np.arange(SIDES)[None, :], base_i + (np.arange(SIDES)[None, :] + 1) % SIDES,
                       np.broadcast_to(base_i + SIDES, (len(tx), SIDES))], axis=2).reshape(-1, 3)
tree_mesh = build_mesh('Trees_Preview', tree_verts.reshape(-1, 3), tree_faces)
bpy.context.scene.collection.objects.link(bpy.data.objects.new('Trees_Preview', tree_mesh))
print('MOUNTAIN_PREVIEW_TREES cones=%d (preview only, not in the FBX) t=%.0fs' % (len(tx), time.time() - T0))

scene = bpy.context.scene
cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam'))
cam.data.clip_start, cam.data.clip_end = 0.5, 12000
scene.collection.objects.link(cam)
scene.camera = cam
if scene.world:
    scene.world.color = tuple(SKY)
scene.view_settings.view_transform = 'Standard'
scene.render.engine = 'BLENDER_WORKBENCH'
scene.display.shading.light = 'FLAT'
scene.display.shading.color_type = 'VERTEX'
scene.display.shading.show_shadows = False
scene.display.shading.show_cavity = False
scene.display.render_aa = '8'
scene.render.resolution_x, scene.render.resolution_y = 1920, 1080


def hazed(points, colours, eye, length):
    f = np.exp(-np.linalg.norm(points - np.array(eye)[None, :], axis=1) / length)[:, None]
    return colours * f + SKY[None, :] * (1 - f)


def render(name, lens, location, target, haze_m):
    set_colours(mesh, 'Mask', hazed(verts, lit_flat, location, haze_m))     # preview colours; the FBX is already written
    set_colours(strip_mesh, 'Mask', hazed(strip_pts, strip_lit, location, haze_m))
    set_colours(tree_mesh, 'Mask', hazed(tree_verts.reshape(-1, 3), tree_lit.reshape(-1, 3), location, haze_m))
    cam.data.lens = lens
    cam.location = location
    cam.rotation_euler = (Vector(target) - Vector(location)).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = str(OUT / name)
    bpy.ops.render.render(write_still=True)
    print('MOUNTAIN_PREVIEW %s lens=%d cam=(%.0f, %.0f, %.0f) target=(%.0f, %.0f, %.0f)' % (scene.render.filepath, lens, *location, *target))


def on_piste(x, up=1.7):
    return (x, float(np.interp(x, run_x, run_c)), float(np.interp(x, run_x, run_z)) + up)


mid_spire = spire_info[1]
render('vento_mountain_preview_overview.png', 27, (-500.0, -1500.0, 900.0), (560.0, 20.0, -120.0), 40000.0)
render('vento_mountain_preview_start.png', 16, on_piste(0.0), (160.0, 8.0, -9.0), 14000.0)
render('vento_mountain_preview_mid.png', 18, on_piste(500.0), on_piste(640.0, 4.0), 14000.0)
render('vento_mountain_preview_spires.png', 24, on_piste(420.0), (mid_spire[0], mid_spire[1], mid_spire[2] - 60.0), 14000.0)
finish_eye = (1118.0, 14.0, float(bilinear_grid(Z, xs, ys, np.array([1118.0]), np.array([14.0]))[0]) + 1.7)
render('vento_mountain_preview_finish.png', 20, finish_eye, on_piste(820.0, 25.0), 14000.0)
print('MOUNTAIN_DONE t=%.0fs' % (time.time() - T0))
