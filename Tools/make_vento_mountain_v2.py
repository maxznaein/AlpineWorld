"""v2 of make_vento_mountain.py: ONE continuous Vento mountainside around the Suncrest piste -> SM_VentoMountain_v2.fbx,
plus a separate low-res far backdrop ring -> SM_VentoBackdrop.fbx. v1 (make_vento_mountain.py / SM_VentoMountain.fbx) is untouched.
Run in an isolated Blender process from a fresh working directory:
  blender -b --factory-startup --python make_vento_mountain_v2.py -- <UE5-Kit> <KitFolder> <OutFolder>
Reads <UE5-Kit>/Suncrest.r16 and Piste.r8 (1009 x 253, 112.5 cm, first vertex UE X -5400 Y -14175,
height_cm = (sample - 32768) * 100 / 128 - 10000), <KitFolder>/strip.json and Suncrest.csv (read only).
Blender convention as in make_suncrest_heightfield.py: metres, Y negated (x*0.01, -y*0.01, z*0.01).
So Blender +Y is the uphill flank (Unreal -Y, skier's left) and Blender -Y is the valley (skier's right).

Changes from v1:
  * Piste shoulders: the game heightmap is used exactly only for the first 1.5 m outside the strip edge (no step at the
    edge); from 1.5 m to 12 m it blends (C2) into a natural shoulder at the piste-edge level, so the game's 0-8 m berm /
    sunken cut is gone. The piste surface itself is unchanged (MOUNTAIN_CHECK).
  * Cliff bands are a set of separate buttresses with ledges above and below, gullies and snow ramps between, varying
    height, and vertical jointing; the ridge crest is serrated with notches.
  * The three spire sites are clusters of jagged pinnacles on a fluted plinth instead of flat-topped buttes.
  * Finer y spacing (4.4 m) over the cliff / crest / spire belt, paid for by coarser spacing elsewhere.
  * Organic forest edges: feathered pad and corridor edges, glades elongated down the fall line, ragged treeline.
  * SM_VentoBackdrop: a ring from the main mesh edge to 9 km with layered ridges and Dolomite massifs (<150k tris).
  * Previews rendered with Cycles (CPU): scanned CC0 textures from <OutFolder>/Scanned (triplanar rock by the R mask,
    snow elsewhere, groomed corduroy on the piste), the scanned HDRI sky rotated to line up with a low warm sun, cast
    shadows and distance haze. Without the scans it falls back to the per-vertex preview colours and a gradient sky.
Pads and gondola numbers are kept as in v1 (beginner_shelf height pinned to the v1 value -200.11 m).
Height = W * game + (1 - W) * design, W = 1 for off <= 1.5 m, C2 to 0 at 12 m (8 m .. 12 m beyond the run ends is the
same 1.5 .. 12 m law). Mask colour: R = rock, G = tree zone, B = groomed piste (Piste.r8).  UV World10m: 1 unit = 10 m.
The previews (vento_mountain_v2_preview_*.png) are Blender renders, NOT Unreal screenshots; the lighting, haze, corduroy
and the cone trees in them exist in the previews only, never in the FBX files.
Environment (previews only): VENTO_PREVIEW_ENGINE=CYCLES|EEVEE|WORKBENCH, VENTO_PREVIEW_SAMPLES, VENTO_PREVIEW_THREADS,
VENTO_PREVIEW_PERCENT, VENTO_PREVIEW_EXPOSURE, VENTO_PREVIEW_ONLY=start,mid,.."""
import bpy, json, os, sys, time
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
BLEND_IN, BLEND_OUT, END_OUT, LIMIT_M = 1.5, 12.0, 12.0, 0.5
HELP_STEP = 6.0
SUN = np.array([0.52, 0.80, 0.30]) / np.linalg.norm([0.52, 0.80, 0.30])   # preview only (towards the sun): low, ahead-left looking downhill
FBX_NAME, BACKDROP_NAME = 'SM_VentoMountain_v2.fbx', 'SM_VentoBackdrop.fbx'
PREVIEW = 'vento_mountain_v2_preview_%s.png'
TAN6 = float(np.tan(np.radians(6.0)))
BEGINNER_Z_V1 = -200.11                            # v1 printed centre z of beginner_shelf; pinned so placement stays valid
# name, centre x, centre y (Blender m), size x, size y, z, dz/dx, soft margin
PADS = [('summit_station', -40.0, 0.0, 40.0, 30.0, 0.0, 0.0, 22.0),
        ('gondola_top', -40.0, 78.0, 30.0, 24.0, 0.0, 0.0, 22.0),
        ('base_station', 1100.0, 24.0, 120.0, 80.0, -232.0, 0.0, 35.0),
        ('car_park_road', 1290.0, 10.0, 160.0, 50.0, -234.5, 0.0, 35.0),
        ('groomer_shed', 1075.0, -85.0, 50.0, 30.0, -232.5, 0.0, 22.0),
        ('beginner_shelf', 850.0, -150.0, 150.0, 80.0, BEGINNER_Z_V1, -TAN6, 40.0)]
GONDOLA = ((1085.0, 60.0), (-40.0, 78.0))          # base end, top end (Blender m)
GONDOLA_HALF = 10.0
# spire cluster sites: x, main height, plinth half sizes a, b, rotation, number of pinnacles
SPIRES = [(560.0, 85.0, 34.0, 26.0, 0.3, 7), (740.0, 120.0, 44.0, 30.0, -0.2, 9), (900.0, 95.0, 34.0, 24.0, 0.5, 7)]
# cliff bands: u position, relative height, face width (u), ledge span (u)
BANDS = [(0.40, 0.09, 0.022, 0.09), (0.58, 0.15, 0.028, 0.12), (0.76, 0.12, 0.024, 0.10), (0.90, 0.06, 0.018, 0.05)]
BD_CENTRE, BD_R, BD_ANG, BD_RAD = (550.0, 0.0), 9000.0, 900, 80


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


def graded(first, limit, h0, ratio, target):
    """Line positions from `first` to `limit`; the step follows target(|position|) but changes by at most `ratio`
    per step; rescaled to end exactly on limit."""
    pos, h, out = first, h0, []
    sgn = np.sign(limit - first)
    while abs(limit - pos) > 0.5 * h:
        h = min(max(target(abs(pos + sgn * h)), h / ratio), h * ratio)
        pos += sgn * h
        out.append(pos)
    out = np.array(out)
    return first + (out - first) * (limit - first) / (out[-1] - first)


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
line_in = [game_at(tab_x, tab_c + tab_w + BLEND_IN), game_at(tab_x, tab_c - tab_w - BLEND_IN)]  # game on the 1.5 m line
line8 = [game_at(tab_x, tab_c + tab_w + 8.0), game_at(tab_x, tab_c - tab_w - 8.0)]               # v1's 8 m line (report)
edge_smooth = [gauss1(e, 12.0) for e in line_in]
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

# smooth flank profile; the cliffs are added per band as separate buttresses (see flank_bands)
G_S = profile([(0, .2, 0), (.08, .8, .06), (.30, .75, .10), (.50, 1.05, .10), (.70, 1.25, .10), (.88, 1.2, .08),
               (1.0, -.9, .10)], 1.7, 1.0)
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


def pad_sdf(x, y, pad, radius=4.0):
    """Signed distance to the pad rectangle with rounded corners (negative inside)."""
    _, cx, cy, sx, sy = pad[:5]
    qx, qy = np.abs(x - cx) - sx / 2 + radius, np.abs(y - cy) - sy / 2 + radius
    return np.hypot(np.maximum(qx, 0.0), np.maximum(qy, 0.0)) + np.minimum(np.maximum(qx, qy), 0.0) - radius


def flank_bands(x, wx, u, fine):
    """Cliff bands as separate buttresses: a step (cliff) minus a linear ramp of the same rise, so each buttress has a
    ledge below and a bench above, and between buttresses the smooth profile remains (gullies / snow ramps).
    Returns the change of g and a cliff-face mask."""
    dg, face = 0.0, 0.0
    for k, (u0, amp, width, span) in enumerate(BANDS):
        uk = u0 + 0.035 * perlin(wx / 260.0, k * 3.1, 101 + k)
        if fine:     # vertical jointing: the face line moves in and out every 5-20 m along the band (columns, cracks)
            jm = 0.3 + 0.7 * sstep(-0.3, 0.4, perlin(wx / 210.0, k + 7.0, 191 + k))   # jointed and massive sections
            uk = uk + jm * (0.012 * (0.5 - np.abs(perlin(x / 13.0, k * 1.3, 171 + k))) + 0.005 * perlin(x / 4.6, k + 0.5, 181 + k))
        buttress = sstep(-0.08, 0.22, fbm(wx / 95.0 + k * 13.7, u * 1.5 + k * 5.0, 2, 121 + k))
        gully = sstep(0.62, 0.9, 1 - np.abs(perlin(wx / 40.0 + k * 2.3, 0.5 * k + u * 2.0, 131 + k)))
        b = buttress * (1 - 0.9 * gully)
        a = amp * (0.5 + 1.0 * sstep(-0.5, 0.5, perlin(wx / 170.0, k + 0.3, 141 + k)))
        step = sstep2(uk - width / 2, uk + width / 2, u)
        lin = np.clip((u - (uk - span)) / (2 * span), 0.0, 1.0)
        dg = dg + b * a * (step - lin)
        face = np.maximum(face, b * 4 * step * (1 - step))
    return dg, face


def crest_serration(wx, x, u, scale, fine):
    """Serrated ridge crest: sharp little peaks and notches along x near u = 1."""
    crest = sstep(0.86, 0.97, u) * (1 - sstep(1.06, 1.22, u))
    tw = wx + 28.0 * perlin(wx / 75.0, 3.3, 165)                                        # irregular tooth spacing
    s = (34.0 * (1 - np.abs(perlin(tw / 48.0, 0.3, 161))) ** 3 - 8.0) * (0.2 + 0.8 * sstep(-0.4, 0.6, perlin(wx / 95.0, 0.9, 164)))
    s = s - 26.0 * sstep(0.80, 0.97, 1 - np.abs(perlin(wx / 130.0, 2.2, 163)))           # deep notches (cols)
    if fine:
        s = s + (13.0 * (1 - np.abs(perlin((x + 9.0 * perlin(x / 30.0, 4.1, 166)) / 16.0, 1.7, 162))) ** 4 - 3.0) \
            * (0.3 + 0.7 * sstep(-0.3, 0.5, perlin(x / 60.0, 2.9, 167)))
    return crest * s * scale


def base_design(x, y, fine=True):
    """Designed mountain without erosion, spires, fine detail and pads. Returns height and helper fields."""
    p = piste_profile(x)
    pr = np.interp(x, prof_x, ref_tab)
    v = y - np.interp(x, np.arange(-600.0, 1701.0), centre_big)
    off, _, side = near_fields(x, y)
    offp = np.maximum(off, 0.0)
    # uphill flank: smooth profile + buttressed cliff bands to a serrated ridge
    ridge_dist = 690.0 - 0.1 * np.clip(x, 0.0, RUN_LEN) + 45.0 * perlin(x / 520.0, 0.37, 11)
    ridge_rise = (285.0 + 0.5 * (z_inside[0] - pr)).clip(250.0, 400.0) * (1 + 0.17 * perlin(x / 310.0, 3.7, 12))
    shelf_up = 50.0 + 60.0 * (1 - sstep(0.0, 350.0, x)) + 140.0 * sstep(960.0, 1300.0, x)
    u = soft_pos(v - shelf_up, 30.0) / ridge_dist
    wx, wy = x + 90.0 * perlin(x / 600.0, y / 600.0, 21), y + 90.0 * perlin(x / 600.0 + 5.2, y / 600.0, 22)
    u = u + (0.12 * fbm(wx / 330.0, wy / 420.0, 2, 23) + 0.03 * fbm(wx / 150.0, wy / 150.0, 2, 24)) * sstep(0.08, 0.45, u)
    dg, face = flank_bands(x, wx, u, fine)
    g = np.interp(u, *G_S) + dg
    amp_up = np.maximum(pr + ridge_rise - p, 120.0)
    up = amp_up * g + crest_serration(wx, x, u, amp_up / 320.0, fine)
    # valley side: shoulder, valley floor, lower opposite ridge
    drop = 12.0 + 118.0 * (1 - sstep(350.0, 1250.0, x))
    amp_dn = soft_pos(p - (pr - drop) - 14.0, 12.0) + 14.0
    shelf_dn = 50.0 + 30.0 * (1 - sstep(0.0, 300.0, x)) + 150.0 * sstep(900.0, 1250.0, x)
    valley_dist = 340.0 + 40.0 * perlin(x / 560.0, 8.1, 13)
    d = soft_pos(-v - shelf_dn, 30.0)
    opp = np.interp(d - 1.2 * valley_dist, *G_OPP) * (1 + 0.3 * fbm(wx / 500.0, wy / 500.0, 2, 27))
    down = -amp_dn * np.interp(d / valley_dist, *G_V) + opp
    # the piste-edge level (game on the 1.5 m line, smoothed along the run), fading out sideways: a natural shoulder
    xi = np.clip(x, tab_x[0], tab_x[-1])
    edge = np.where(side == 0, np.interp(xi, tab_x, edge_smooth[0]), np.interp(xi, tab_x, edge_smooth[1]))
    edge_term = (edge - piste_profile(np.clip(x, 0.0, RUN_LEN))) * np.exp(-(np.maximum(off - BLEND_IN, 0.0) / 70.0) ** 2)
    # gentle shoulder: a little rise on the uphill side and a little fall on the valley side, beyond the blend
    shoulder = np.where(side == 0, 0.06, -0.04) * soft_pos(off - 6.0, 6.0) * (1 - sstep(40.0, 90.0, offp))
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
    z = p + up + down + edge_term + shoulder + large + medium + crag
    return z, dict(p=p, v=v, off=off, d=d, valley_dist=valley_dist, u=u, face=face)


# ---- 2. helper grid: design, stream-power erosion --------------------------------------------------------------
hx = np.arange(X_MIN - HELP_STEP, X_MAX + HELP_STEP * 1.5, HELP_STEP)
hy = np.arange(-Y_HALF - HELP_STEP, Y_HALF + HELP_STEP * 1.5, HELP_STEP)
HX, HY = np.meshgrid(hx, hy, indexing='ij')
help_z0, help_f = base_design(HX, HY, fine=False)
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
xs = np.concatenate([graded(FINE_X_RANGE[0], X_MIN, FINE_X, 1.05, lambda a: 8.5)[::-1],
                     np.arange(FINE_X_RANGE[0], FINE_X_RANGE[1] + 0.01, FINE_X),
                     graded(FINE_X_RANGE[1], X_MAX, FINE_X, 1.05, lambda a: 8.5)])
ys = np.concatenate([graded(FINE_Y_RANGE[0], -Y_HALF, FINE_Y, 1.05, lambda a: 9.0)[::-1],
                     np.arange(FINE_Y_RANGE[0], FINE_Y_RANGE[1] + 0.01, FINE_Y),
                     graded(FINE_Y_RANGE[1], Y_HALF, FINE_Y, 1.05,
                            lambda a: 4.4 if 330.0 <= a <= 790.0 else (8.5 if a > 840.0 else 7.0))])   # ascending y
NX, NY = len(xs), len(ys)
X, Y = np.meshgrid(xs, ys, indexing='ij')
dxs, dys = np.diff(xs), np.diff(ys)
aspect = np.maximum(dxs[:, None] / dys[None, :], dys[None, :] / dxs[:, None]).max()
assert dxs.min() > 0 and dys.min() > 0 and aspect < 8.01, 'bad grid (aspect %.2f)' % aspect
assert 2 * (NX - 1) * (NY - 1) < 905000, 'main mesh over the triangle budget'
cell = np.maximum(np.gradient(xs)[:, None], np.gradient(ys)[None, :])           # local spacing, band limit for noise


def band(wavelength):
    return 1 - sstep(wavelength / 5.0, wavelength / 2.2, cell)


Zd, F = base_design(X, Y)
Zd = Zd + cubic_uniform(erosion, hx[0], hy[0], HELP_STEP, X, Y)
rock_design = np.clip(cubic_uniform(help_rock, hx[0], hy[0], HELP_STEP, X, Y), 0.0, 1.0)
rock_design = np.maximum(rock_design, sstep(0.25, 0.6, F['face']))
offp = np.maximum(F['off'], 0.0)

# rock crags where the eroded surface is steep; ribs are stretched down the local fall line by the warp
cx_, cy_ = X + 22.0 * perlin(X / 90.0, Y / 90.0, 61), Y + 22.0 * perlin(X / 90.0 + 7.0, Y / 90.0, 62)
crags = (7.0 * (0.5 - np.abs(fbm(cx_ / 60.0, cy_ / 85.0, 2, 63))) * band(60.0)
         + 2.5 * (0.5 - np.abs(fbm(cx_ / 22.0, cy_ / 30.0, 2, 65))) * band(22.0))
# vertical fluting on faces: varies along x only (x spacing is 1.125 m over the run), constant down the face
flutes = ((3.0 * (0.5 - np.abs(perlin(X / 7.0, Y / 400.0, 66))) + 1.2 * perlin(X / 2.6, Y / 300.0, 67)) * band(6.0)
          * (0.3 + 0.7 * sstep(-0.3, 0.4, perlin(X / 230.0, Y / 300.0, 68))))
Zd = Zd + (crags + flutes * F['face']) * rock_design * sstep(40.0, 120.0, offp)
# wind drift, under 1 m
drift = (0.22 * perlin((X + 0.6 * Y) / 34.0, (Y - 0.6 * X) / 14.0, 71) * band(20.0)
         + 0.05 * perlin(X / 7.0 + 3.0, Y / 7.0, 72) * band(7.0)) * (0.5 + 0.5 * sstep(10.0, 80.0, offp))
Zd = Zd + drift * (1 - 0.7 * rock_design)

# spire clusters on the ridge: talus apron, a fluted plinth, then several pinnacles of different heights with
# vertical fluting, pointed or broken tops and notches
spire_w = np.zeros_like(Zd)
spire_info = []
for k, (sx_, height, a, b, rot, count) in enumerate(SPIRES):
    rng_s = np.random.default_rng(300 + k)
    col = int(round((sx_ - hx[0]) / HELP_STEP))
    rows = np.nonzero((hy > 450.0) & (hy < 900.0))[0]
    sy_ = float(hy[rows[np.argmax(help_z[col, rows])]]) - 8.0
    foot = float(cubic_uniform(help_z, hx[0], hy[0], HELP_STEP, np.array([sx_]), np.array([sy_]))[0])
    rx, ry = (X - sx_) * np.cos(rot) + (Y - sy_) * np.sin(rot), -(X - sx_) * np.sin(rot) + (Y - sy_) * np.cos(rot)
    near_site = np.hypot(rx / a, ry / b) < 4.0
    Zd = Zd + 0.22 * height * (1 - sstep(0.5, 3.0, np.hypot(rx / a, ry / b))) ** 2          # talus apron
    ang = np.arctan2(ry / b, rx / a)
    pd = np.hypot(rx / a, ry / b) * (1 + 0.16 * perlin(ang * 2.5, 0.3 + k, 190 + k) + 0.10 * perlin(rx / 9.0, 0.2, 191 + k))
    plinth_z = foot + 0.30 * height + 6.0 * perlin(rx / 30.0, ry / 30.0, 192 + k)
    Zd = Zd + (1 - sstep(0.85, 1.0, pd)) * np.maximum(plinth_z - Zd, 0.0)
    spire_w = np.maximum(spire_w, 1 - sstep(0.7, 1.3, pd))
    top_all = foot
    for j in range(count):
        if j == 0:
            ox, oy, h, r = 0.0, 0.0, height, 0.42 * a
        else:
            t = rng_s.uniform(0, 2 * np.pi)
            rad = np.sqrt(rng_s.uniform(0.15, 1.0))
            ox, oy = 1.05 * a * rad * np.cos(t), 0.85 * b * rad * np.sin(t)
            h, r = height * rng_s.uniform(0.38, 0.92), a * rng_s.uniform(0.17, 0.36)
        r_y = r * rng_s.uniform(0.8, 1.35)
        tip, notch_amp = rng_s.uniform(0.25, 0.75), rng_s.uniform(0.08, 0.25)
        qx, qy = (rx - ox) / r, (ry - oy) / r_y
        if not (np.abs(qx[near_site]) < 1.6).any():
            continue
        qa = np.arctan2(qy, qx)
        flute = 1 + 0.15 * perlin(qa * 2.4 + 3.0 * j, 0.7 + k, 200 + j) + 0.08 * perlin(qa * 6.0 + j, 1.9, 220 + j)
        dist = (np.abs(qx) ** 2.6 + np.abs(qy) ** 2.6) ** (1 / 2.6) * flute
        tower = 1 - sstep(0.8, 1.0, dist)
        notch = sstep(0.7, 0.95, 1 - np.abs(perlin(qx * 1.4 + 2.7 * j, qy * 0.7 + k, 240 + j)))
        top_z = foot + h * (1 - tip * np.clip(dist, 0.0, 1.0) ** 1.4) - h * notch_amp * notch + 2.0 * perlin(qx * 3.0, qy * 3.0, 260 + j)
        Zd = Zd + tower * np.maximum(top_z - Zd, 0.0)
        spire_w = np.maximum(spire_w, 1 - sstep(0.7, 1.25, dist))
        top_all = max(top_all, foot + h)
    spire_info.append((sx_, sy_, foot, top_all, count))

# flat pads (all heights fixed, as printed by v1)
pad_w_all = np.zeros_like(Zd)
pad_d = np.full_like(Zd, 1e9)
pad_report = []
for pad in PADS:
    name, cx, cy, sx, sy, pz, dzdx, _ = pad
    w = pad_weight(X, Y, pad)
    Zd = Zd + w * (pz + dzdx * (X - cx) - Zd)
    pad_w_all = np.maximum(pad_w_all, pad_weight(X, Y, pad, 8.0))
    pad_d = np.minimum(pad_d, pad_sdf(X, Y, pad))
    pad_report.append((name, cx, cy, sx, sy, pz))

# ---- 4. blend with the game heightmap near the piste -----------------------------------------------------------
off, off_blend, side = near_fields(X, Y)
game_here = game_at(X, Y)
near_x = np.clip(X, -BLEND_IN, RUN_LEN + BLEND_IN)                           # nearest point of the 1.5 m zone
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
near = (off > 8.0) & (off < 60.0) & (X > 0) & (X < RUN_LEN)
zone = (off > BLEND_IN) & (off < BLEND_OUT)
bank = [line8[k][54:1075] - piste_edge[k][54:1075] for k in (0, 1)]             # x = 0..1020
print('MOUNTAIN_GAME_BANK game height on the 8 m line minus the piste edge, m: uphill[mean=%.2f min=%.2f max=%.2f] '
      'valley[mean=%.2f min=%.2f max=%.2f] (v2 uses the game only to 1.5 m, then blends to a shoulder by 12 m)' % (
          bank[0].mean(), bank[0].min(), bank[0].max(), bank[1].mean(), bank[1].min(), bank[1].max()))
sh = []
for dist in (1.5, 4.0, 8.0, 12.0, 20.0):
    for k, sgn in ((0, 1.0), (1, -1.0)):
        zl = bilinear_grid(Z, xs, ys, tab_x[54:1075], tab_c[54:1075] + sgn * (tab_w[54:1075] + dist)) - piste_edge[k][54:1075]
        sh.append('%s%.1fm[mean=%+.2f max=%+.2f min=%+.2f]' % ('up' if k == 0 else 'val', dist, zl.mean(), zl.max(), zl.min()))
print('MOUNTAIN_SHOULDER final height minus the piste edge, m, x=0..1020: ' + ' '.join(sh))
in_x = (X > 0) & (X < RUN_LEN)
cross_deg = np.degrees(np.arctan(np.abs(dz_dy)))
print('MOUNTAIN_CROSS_SLOPE near_piste_8_60m across the run (the run itself falls %.1f deg on average): p50=%.1f p90=%.1f p99=%.1f '
      'share_under_20deg=%.3f' % (np.degrees(np.arctan(-run_z[-1] / RUN_LEN)), *np.percentile(cross_deg[near], (50, 90, 99)),
                                  (cross_deg[near] < 20).mean()))
design_cross = np.degrees(np.arctan(np.abs(np.gradient(Zd, ys, axis=1))))
bands = ((1.5, 4), (4, 8), (8, 12), (12, 30), (30, 60), (60, 100))
print('MOUNTAIN_CROSS_SLOPE_BY_DISTANCE p50/p90 deg final(design alone) ' + ' '.join(
    '%g-%gm=%.1f/%.1f(%.1f/%.1f)' % (a, b, *np.percentile(cross_deg[(off > a) & (off < b) & in_x], (50, 90)),
                                     *np.percentile(design_cross[(off > a) & (off < b) & in_x], (50, 90))) for a, b in bands))
print('MOUNTAIN_SLOPE max_deg=%.1f near_piste_8_60m[p50=%.1f p90=%.1f p99=%.1f max=%.1f share_under_20deg=%.3f] '
      'blend_zone_max_deg=%.1f grid=%dx%d dx_m=[%.2f, %.2f] dy_m=[%.2f, %.2f] max_aspect=%.2f' % (
          slope_deg.max(), *np.percentile(slope_deg[near], (50, 90, 99)), slope_deg[near].max(),
          (slope_deg[near] < 20).mean(), slope_deg[zone].max(), NX, NY, dxs.min(), dxs.max(), dys.min(), dys.max(), aspect))
for (sx_, sy_, foot, top, count) in spire_info:
    c0, w0 = centre(np.clip(sx_, 0, RUN_LEN))
    print('MOUNTAIN_SPIRE cluster ue_cm=(%.0f, %.0f) pinnacles=%d foot_z_cm=%.0f highest_top_z_cm=%.0f distance_from_piste_m=%.0f '
          'above_piste_m=%.0f' % (sx_ * 100, -sy_ * 100, count, foot * 100, top * 100, sy_ - c0, top - np.interp(sx_, run_x, run_z)))
ridge_j = ys > 450
ridge_above = Z[:, ridge_j].max(axis=1) - piste_profile(xs)
in_run = (xs >= 0) & (xs <= RUN_LEN)
valley_below = piste_profile(xs) - Z[:, ys < -150].min(axis=1)
print('MOUNTAIN_FORMS ridge_above_piste_m=[%.0f, %.0f] valley_below_piste_m=[%.0f, %.0f] (over x=0..1020) z_m=[%.1f, %.1f]' % (
    ridge_above[in_run].min(), ridge_above[in_run].max(), valley_below[in_run].min(), valley_below[in_run].max(), Z.min(), Z.max()))
cliff_rows = (ys > 300) & (ys < 800)
face_run = (F['face'][:, cliff_rows] > 0.5).any(axis=1)[in_run]
print('MOUNTAIN_CLIFFS share_of_run_x_with_a_cliff_face_in_y300_800=%.2f face_cells=%d' % (face_run.mean(), int((F['face'] > 0.5).sum())))

# ---- 6. masks --------------------------------------------------------------------------------------------------
n1 = fbm(X / 70.0, Y / 70.0, 2, 91)
n2 = fbm((X + 0.3 * Y) / 45.0, Y / 120.0, 2, 93)
rock = sstep(33.0, 45.0, slope_deg + 7.0 * n1 + 9.0 * spire_w + 6.0 * F['face'])
rock = rock * (1 - 0.6 * sstep(0.05, 0.45, n2) * (1 - sstep(50.0, 64.0, slope_deg)))   # snow kept on ledges and ramps
rock = rock * (1 - sstep(0.0, 1.0, pad_w_all)) * (1 - W)
groomed = piste_at(X, Y)
h_above = Z - F['p']
ga, gb = np.array(GONDOLA[0]), np.array(GONDOLA[1])
t_line = np.clip(((X - ga[0]) * (gb[0] - ga[0]) + (Y - ga[1]) * (gb[1] - ga[1])) / ((gb - ga) ** 2).sum(), 0.0, 1.0)
gondola_dist = np.hypot(X - (ga[0] + t_line * (gb[0] - ga[0])), Y - (ga[1] + t_line * (gb[1] - ga[1])))
edge_noise = 11.0 * fbm(X / 45.0, Y / 45.0, 2, 97) + 4.0 * perlin(X / 11.0, Y / 11.0, 98)
# piste: trees from ~4 m outside the edge, feathered; wider near the base
margin = 4.0 + 16.0 * sstep(820.0, 1000.0, X)
tree_piste = sstep(margin - 2.0, margin + 6.0, off + 3.0 * perlin(X / 13.0, Y / 13.0, 100)) * (off > 1.0)
# pads: rounded clearings with an irregular, feathered tree line 2..20 m outside the pad
pad_edge = np.maximum(8.0 + edge_noise, 2.0)
tree_pad = sstep(pad_edge - 3.0, pad_edge + 7.0, pad_d) * sstep(0.0, 3.0, pad_d)
# gondola corridor: clear to GONDOLA_HALF, ragged beyond
tree_gondola = sstep(GONDOLA_HALF, GONDOLA_HALF + 7.0, gondola_dist - 3.0 * np.abs(perlin(X / 17.0, Y / 17.0, 101)))
# glades elongated down the fall line (~y on the flanks), edges broken by fine noise
glade = fbm((X + 30.0 * n1) / 75.0, (Y + 30.0 * n2) / 240.0, 3, 95) + 0.10 * perlin(X / 16.0, Y / 16.0, 99)
glade = sstep(0.30, 0.42, glade)
meadow = (1 - sstep(25.0, 60.0, np.abs(F['d'] - 1.1 * F['valley_dist']))) * sstep(-0.3, 0.1, perlin(X / 130.0, Y / 130.0, 96))
bx, by = X + 25.0 * n1, Y + 25.0 * n2
base_open = sstep(985.0, 1050.0, bx) * (1 - sstep(1400.0, 1480.0, bx)) * (1 - sstep(120.0, 200.0, np.abs(by - 10.0)))
treeline = 1 - sstep(150.0, 265.0, h_above + 40.0 * n1 + 25.0 * perlin(X / 25.0, Y / 25.0, 102))
trees = ((1 - rock) * (1 - sstep(35.0, 43.0, slope_deg)) * tree_piste * treeline * (1 - glade)
         * (1 - 0.9 * meadow) * (1 - base_open) * tree_pad * tree_gondola * (1 - 0.8 * spire_w))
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
mesh = build_mesh('Vento_Mountain_v2', verts, faces)
mesh.polygons.foreach_get('normal', (normals := np.empty(len(mesh.polygons) * 3)))
normal_z = normals.reshape(-1, 3)[:, 2]
assert normal_z.min() > 0, 'a face points down'
assert len(mesh.vertices) == NX * NY and len(mesh.polygons) == (NX - 1) * (NY - 1) and len(mesh.edges) == NX * (NY - 1) + NY * (NX - 1)
obj = bpy.data.objects.new('Vento_Mountain_v2', mesh)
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


# ---- 7b. far backdrop ring -------------------------------------------------------------------------------------
def make_backdrop_features():
    """Varied far massifs, one per ring segment, each with its own seed, kind, size and rock warmth: tower clusters,
    tabletop massifs with strata, single horns and long serrated ridges. No two share height, width or tooth spacing."""
    rng_b = np.random.default_rng(2026)
    kinds = ['towers', 'table', 'horn', 'ridge', 'towers', 'table', 'horn', 'ridge', 'towers', 'ridge', 'table', 'horn', 'towers', 'ridge']
    rng_b.shuffle(kinds)
    n = len(kinds)
    heights = rng_b.permutation(np.linspace(650.0, 1650.0, n))     # all different
    feats = []
    for i, kind in enumerate(kinds):
        a0 = (i + rng_b.uniform(-0.3, 0.3)) * 2 * np.pi / n
        R = rng_b.uniform(3200.0, 7200.0)
        if abs(np.angle(np.exp(1j * a0))) < 0.35:                      # straight down the valley: keep it back and lower
            R, heights[i] = max(R, 5200.0), min(heights[i], 1100.0)
        W = {'horn': rng_b.uniform(600, 1100), 'table': rng_b.uniform(500, 1100),
             'ridge': rng_b.uniform(1400, 2600), 'towers': rng_b.uniform(500, 900)}[kind]
        feats.append(dict(kind=kind, a0=a0, R=R, H=float(heights[i]), W=W, D=rng_b.uniform(350, 800),
                          tooth=rng_b.uniform(60, 260), faces=int(rng_b.integers(3, 5)), rot=rng_b.uniform(0, np.pi),
                          seed=600 + 17 * i, warm=rng_b.uniform(0.0, 1.0)))
    return feats


BD_FEATURES = make_backdrop_features()


def backdrop_terrain(bx_, by_, r, th):
    """Layered ridges 2-8 km out and Dolomite massifs, height in Blender m."""
    level = -300.0 + 130.0 * (1 - np.cos(th)) - 0.03 * np.maximum(r - 1500.0, 0.0) * np.maximum(np.cos(th), 0.0)
    z = np.zeros_like(r)
    for k, (R, H, Wd) in enumerate(((2300.0, 300.0, 750.0), (3400.0, 520.0, 950.0), (5000.0, 820.0, 1300.0), (7300.0, 1200.0, 1800.0))):
        Rk = R * (1 + 0.10 * perlin(th * 2.0, 0.5 + k, 401 + k))
        Hk = H * (0.55 + 0.9 * sstep(-0.5, 0.6, fbm(th * 3.0, 1.5 + k, 2, 411 + k)))
        t = np.abs(r - Rk) / Wd
        shape = np.clip(1 - t, 0.0, 1.0) ** 1.15
        peaks = 0.72 + 0.5 * (1 - np.abs(fbm(th * Rk / 420.0, 0.2 + k, 3, 421 + k))) ** 2
        z = np.maximum(z, Hk * shape * peaks)
    z = z * (0.78 + 0.6 * (0.45 - np.abs(fbm(bx_ / 650.0, by_ / 650.0, 4, 431))))     # ridged spurs and gullies, scaled by height
    z = z + 50.0 * (0.5 - np.abs(fbm(bx_ / 260.0, by_ / 260.0, 3, 432))) * sstep(0.0, 150.0, z)
    massif = np.zeros_like(r)
    warmth = np.zeros_like(r)
    for f in BD_FEATURES:
        dth = np.angle(np.exp(1j * (th - f['a0'])))
        along, across = dth * f['R'], r - f['R']                     # metres along the ring / outwards
        rng_f = f['seed']
        if f['kind'] == 'horn':          # single pyramidal horn with 3-4 faces
            q = np.full_like(r, -np.inf)
            for k in range(f['faces']):
                a = f['rot'] + 2 * np.pi * k / f['faces']
                q = np.maximum(q, along * np.cos(a) + across * np.sin(a))
            shape = f['H'] * np.clip(1 - q / f['W'], 0.0, 1.0) ** 1.25
            shape = shape * (1 + 0.08 * perlin(along / 90.0, across / 90.0, rng_f))
        elif f['kind'] == 'table':       # tabletop massif: sheer walls, a ledge, flat top with strata
            env = 1 - (along / f['W']) ** 2 - (across / f['D']) ** 2 + 0.22 * fbm(along / 400.0, across / 400.0, 2, rng_f)
            shape = f['H'] * (0.62 * sstep(0.0, 0.22, env) + 0.30 * sstep(0.32, 0.45, env)
                              + 0.08 * sstep(0.6, 0.75, env + 0.3 * perlin(along / 150.0, 0.5, rng_f + 1)))
        elif f['kind'] == 'ridge':       # long serrated ridge along the ring
            t = np.abs(across) / f['D']
            env = np.clip(1 - (along / f['W']) ** 2, 0.0, 1.0) * np.clip(1 - t, 0.0, 1.0) ** 1.2
            tw = along + 0.5 * f['tooth'] * perlin(along / (2.5 * f['tooth']), 0.3, rng_f)
            teeth = (1 - np.abs(perlin(tw / f['tooth'], 1.1, rng_f + 1))) ** 3
            shape = f['H'] * env * (0.68 + 0.32 * teeth * (0.4 + 0.6 * sstep(-0.4, 0.5, perlin(along / 700.0, 2.0, rng_f + 2))))
        else:                            # 'towers': cluster of spires on a plinth, towers of different heights
            env = 1 - (along / f['W']) ** 2 - (across / f['D']) ** 2 + 0.25 * fbm(along / 500.0, across / 500.0, 2, rng_f)
            tw = along + 140.0 * perlin(along / 500.0, 0.7, rng_f + 1)
            n_big = 1 - np.abs(perlin(tw / f['tooth'], across / 300.0, rng_f + 2))
            n_small = 1 - np.abs(perlin(tw / (0.38 * f['tooth']), across / 160.0, rng_f + 3))
            h_var = 0.35 + 0.9 * sstep(-0.5, 0.6, perlin(tw / (1.9 * f['tooth']), 1.3, rng_f + 4))
            shape = f['H'] * (0.45 * (0.6 * sstep(0.0, 0.5, env) + 0.4 * sstep(0.35, 0.55, env))
                              + 0.45 * h_var * sstep(0.36, 0.5, n_big) * sstep(0.15, 0.45, env) * (0.8 + 0.2 * n_small)
                              + 0.12 * h_var * sstep(0.6, 0.72, n_small) * sstep(0.3, 0.6, env) * sstep(0.2, 0.6, n_big))
        warmth = np.where(shape > massif, f['warm'], warmth)
        massif = np.maximum(massif, shape)
    backdrop_terrain.warmth = warmth
    return level + np.maximum(z, massif), level, massif


BCX, BCY = BD_CENTRE
th1 = np.linspace(0.0, 2 * np.pi, BD_ANG, endpoint=False)
dx1, dy1 = np.cos(th1), np.sin(th1)
with np.errstate(divide='ignore'):
    tx_ = np.where(dx1 > 1e-9, (X_MAX - BCX) / dx1, np.where(dx1 < -1e-9, (X_MIN - BCX) / dx1, np.inf))
    ty_ = np.where(dy1 > 1e-9, (Y_HALF - BCY) / dy1, np.where(dy1 < -1e-9, (-Y_HALF - BCY) / dy1, np.inf))
r_edge = np.minimum(tx_, ty_)
t_rows = np.concatenate([[0.0], np.linspace(0.0, 1.0, BD_RAD - 1) ** 1.35])
BR = r_edge[:, None] * (BD_R / r_edge[:, None]) ** t_rows[None, :]
BR[:, 0] = r_edge - 30.0                                                     # tucked under the main mesh edge
BTH = np.broadcast_to(th1[:, None], BR.shape)
BX, BY = BCX + BR * np.cos(BTH), BCY + BR * np.sin(BTH)
BX[:, 1], BY[:, 1] = np.clip(BX[:, 1], X_MIN, X_MAX), np.clip(BY[:, 1], -Y_HALF, Y_HALF)
z_edge = bilinear_grid(Z, xs, ys, np.clip(BX[:, :2], X_MIN, X_MAX), np.clip(BY[:, :2], -Y_HALF, Y_HALF))
z_edge = z_edge - np.array([4.0, 0.3])[None, :]
z_edge_s = np.convolve(np.pad(z_edge[:, 1], 6, mode='wrap'), np.ones(13) / 13.0, 'valid')
BZ, b_level, b_massif = backdrop_terrain(BX, BY, BR, BTH)
blend_b = sstep2(0.0, 900.0, BR - r_edge[:, None])
BZ = (1 - blend_b) * z_edge_s[:, None] + blend_b * BZ
BZ[:, :2] = z_edge
b_dr = np.gradient(BZ, axis=1) / np.maximum(np.gradient(BR, axis=1), 1e-3)
b_dt = (np.roll(BZ, -1, axis=0) - np.roll(BZ, 1, axis=0)) / (2 * BR * (2 * np.pi / BD_ANG))
b_slope = np.degrees(np.arctan(np.hypot(b_dr, b_dt)))
bn = fbm(BX / 300.0, BY / 300.0, 2, 481)
b_rock = sstep(28.0, 40.0, b_slope + 8.0 * bn) * (1 - 0.5 * sstep(0.1, 0.5, fbm(BX / 150.0, BY / 150.0, 2, 482)) * (1 - sstep(48, 60, b_slope)))
b_rock = np.maximum(b_rock, sstep(0.3, 0.6, b_massif / 1000.0) * sstep(22.0, 35.0, b_slope))
strata = sstep(0.55, 0.9, np.sin(2 * np.pi * BZ / 55.0 + 2.0 * bn))                 # horizontal snow ledges on the walls
b_rock = b_rock * (1 - 0.7 * strata * (1 - sstep(50.0, 70.0, b_slope)))
down_x = -b_dr * np.cos(BTH) + b_dt * np.sin(BTH)                                   # downslope direction (world)
down_y = -b_dr * np.sin(BTH) - b_dt * np.cos(BTH)
shade = down_y / np.maximum(np.hypot(down_x, down_y), 1e-6)                          # faces looking +y hold more snow
b_rock = b_rock * (1 - 0.35 * sstep(0.2, 0.8, shade) * (1 - sstep(55.0, 70.0, b_slope)))
b_warm = backdrop_terrain.warmth
b_trees = (1 - sstep(-80.0, 60.0, BZ - b_level - 220.0 + 120.0 * bn)) * (1 - sstep(38.0, 48.0, b_slope)) * (1 - b_rock)
edge_pts = (np.clip(BX[:, :2], X_MIN, X_MAX), np.clip(BY[:, :2], -Y_HALF, Y_HALF))   # inner rows copy the main mesh masks
b_trees[:, :2] = np.clip(bilinear_grid(trees, xs, ys, *edge_pts), 0.0, 1.0)
b_rock[:, :2] = np.clip(bilinear_grid(rock, xs, ys, *edge_pts), 0.0, 1.0)
bverts = np.stack([BX.reshape(-1), BY.reshape(-1), BZ.reshape(-1)], axis=1)
bi = np.arange(BD_ANG)[:, None] * BD_RAD + np.arange(BD_RAD - 1)[None, :]
bi2 = ((np.arange(BD_ANG)[:, None] + 1) % BD_ANG) * BD_RAD + np.arange(BD_RAD - 1)[None, :]
bfaces = np.stack([bi.reshape(-1), bi.reshape(-1) + 1, bi2.reshape(-1) + 1, bi2.reshape(-1)], axis=1)
bmesh = build_mesh('Vento_Backdrop', bverts, bfaces)
bmesh.polygons.foreach_get('normal', (bnormals := np.empty(len(bmesh.polygons) * 3)))
assert bnormals.reshape(-1, 3)[:, 2].min() > 0, 'a backdrop face points down'
assert 2 * len(bmesh.polygons) < 150000, 'backdrop over its triangle budget'
bobj = bpy.data.objects.new('Vento_Backdrop', bmesh)
bpy.context.scene.collection.objects.link(bobj)
bmesh.polygons.foreach_set('use_smooth', np.ones(len(bmesh.polygons), dtype=bool))
b_loop_vert = set_colours(bmesh, 'Mask', np.stack([b_rock.reshape(-1), b_trees.reshape(-1), np.zeros(b_rock.size)], axis=1))
buv = bmesh.uv_layers.new(name='World10m')
buv.data.foreach_set('uv', (bverts[b_loop_vert, :2] / 10).reshape(-1))


# ---- 8. FBX export and re-import -------------------------------------------------------------------------------
def export_and_check(o, filename, verts_):
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    path = str(OUT / filename)
    bpy.ops.export_scene.fbx(filepath=path, use_selection=True, global_scale=1, apply_unit_scale=True,
                             apply_scale_options='FBX_SCALE_UNITS', axis_forward='-Y', axis_up='Z',
                             bake_anim=False, add_leaf_bones=False, mesh_smooth_type='FACE', colors_type='LINEAR')
    dims = o.dimensions.copy()
    lo, hi = verts_.min(axis=0), verts_.max(axis=0)
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=path)
    back = [b for b in bpy.data.objects if b not in before]
    assert len(back) == 1, 'expected one object in the FBX, got %d' % len(back)
    bpy.context.view_layer.update()
    corners = np.array([back[0].matrix_world @ Vector(c) for c in back[0].bound_box])
    back_lo, back_hi = corners.min(axis=0), corners.max(axis=0)
    back_polys, back_dims = len(back[0].data.polygons), tuple(back[0].dimensions)
    back_layers = [a.name for a in back[0].data.color_attributes], [u.name for u in back[0].data.uv_layers]
    assert max(abs(a - b) for a, b in zip(back_dims, dims)) < .01, 're-imported dimensions differ'
    assert np.abs(back_lo - lo).max() < .01 and np.abs(back_hi - hi).max() < .01, 're-imported position differs'
    assert back_polys == len(o.data.polygons)
    back_mesh = back[0].data
    bpy.data.objects.remove(back[0])
    bpy.data.meshes.remove(back_mesh)
    return path, dims, lo, hi, back_polys, back_dims, back_layers


OUT.mkdir(parents=True, exist_ok=True)
fbx, dims, lo, hi, back_polys, back_dims, back_layers = export_and_check(obj, FBX_NAME, verts)
print('MOUNTAIN_FBX %s quads=%d verts=%d dims_m=(%.2f, %.2f, %.2f) x=[%.2f, %.2f] y=[%.2f, %.2f] z=[%.2f, %.2f] '
      'reimport[polys=%d dims_m=(%.2f, %.2f, %.2f) colours=%s uvs=%s] max_slope_deg=%.1f t=%.0fs' % (
          fbx, len(mesh.polygons), len(mesh.vertices), dims.x, dims.y, dims.z, lo[0], hi[0], lo[1], hi[1], lo[2], hi[2],
          back_polys, *back_dims, *back_layers, slope_deg.max(), time.time() - T0))
bfbx, bdims, blo, bhi, bback_polys, bback_dims, bback_layers = export_and_check(bobj, BACKDROP_NAME, bverts)
print('MOUNTAIN_BACKDROP %s quads=%d triangles=%d verts=%d ring_m=[edge of main mesh (%.0f..%.0f from UE (%.0f, %.0f) cm), %.0f] '
      'dims_m=(%.0f, %.0f, %.0f) z=[%.1f, %.1f] max_slope_deg=%.1f share[rock=%.3f trees=%.3f] '
      'reimport[polys=%d colours=%s uvs=%s] (inner row tucked 30 m under the main mesh edge, 4 m low; edge row 0.3 m low)' % (
          bfbx, len(bmesh.polygons), 2 * len(bmesh.polygons), len(bmesh.vertices), r_edge.min(), r_edge.max(), BCX * 100, -BCY * 100,
          BD_R, bdims.x, bdims.y, bdims.z, blo[2], bhi[2], b_slope.max(), b_rock.mean(), b_trees.mean(), bback_polys, *bback_layers))
print('MOUNTAIN_TRIANGLES main=%d backdrop=%d' % (2 * len(mesh.polygons), 2 * len(bmesh.polygons)))

# ---- 9. Blender previews (NOT Unreal screenshots): low warm sun with cast shadows, sky, haze, cone trees ---------
SNOW, PISTE = np.array([.90, .92, .96]), np.array([.84, .89, .97])
ROCK, ROCK_DARK = np.array([.46, .41, .34]), np.array([.17, .155, .14])   # linear (sRGB ~ pale cream-grey / dark joints)
FOREST_FLOOR = np.array([.07, .09, .07])
SPRUCE, LARCH = np.array([.035, .075, .04]), np.array([.19, .10, .022])
HAZE = np.array([.70, .77, .88])


def rock_colour(x, y, z, slope):
    """Pale cream-grey Dolomite with darker vertical joints and darker overhang-steep faces (preview only)."""
    joints = 0.5 + 0.5 * np.abs(perlin(x / 3.0, z / 40.0, 501)) + 0.15 * perlin(x / 11.0, y / 11.0, 502)
    strata = 0.06 * perlin(z / 6.0, x / 300.0, 503)
    t = np.clip(joints * 0.75 + strata + 0.25 * sstep(55.0, 80.0, slope), 0.0, 1.0)
    return ROCK[None, :] * (1 - t[:, None]) + ROCK_DARK[None, :] * t[:, None]


def terrain_albedo(x, y, z, slope, rock_, trees_, groomed_):
    snow = SNOW[None, :] * (1 - groomed_[:, None]) + PISTE[None, :] * groomed_[:, None]
    alb = snow * (1 - rock_[:, None]) + rock_colour(x, y, z, slope) * rock_[:, None]
    floor = 0.8 * trees_
    return alb * (1 - floor[:, None]) + FOREST_FLOOR[None, :] * floor[:, None]


main_albedo = terrain_albedo(verts[:, 0], verts[:, 1], verts[:, 2], flat(slope_deg), flat(rock), flat(trees), flat(groomed))
b_mottle = 0.55 + 0.45 * sstep(-0.3, 0.3, perlin(bverts[:, 0] / 90.0, bverts[:, 1] / 90.0, 521))
b_albedo = terrain_albedo(bverts[:, 0], bverts[:, 1], bverts[:, 2], b_slope.reshape(-1), b_rock.reshape(-1),
                          1.1 * b_trees.reshape(-1) * b_mottle, np.zeros(len(bverts)))
set_colours(mesh, 'Albedo', main_albedo)                 # preview only; both FBX files are already written
set_colours(bmesh, 'Albedo', b_albedo)
set_colours(bmesh, 'Warmth', np.repeat(b_warm.reshape(-1, 1), 3, axis=1))          # preview only: rock warmth per massif
set_colours(mesh, 'Warmth', np.repeat(sstep(-0.5, 0.5, perlin(verts[:, 0] / 700.0, verts[:, 1] / 700.0, 531))[:, None], 3, axis=1))

strip_pts = np.stack([sx_m, sy_m, sz_cm * .01 + 0.03], axis=2).reshape(-1, 3)   # lifted 3 cm in the preview only
quad0 = (np.arange(STRIP_ROWS - 1)[:, None] * STRIP_COLS + np.arange(STRIP_COLS - 1)[None, :]).reshape(-1)
strip_mesh = build_mesh('Strip_Preview', strip_pts, np.stack([quad0, quad0 + 1, quad0 + STRIP_COLS + 1, quad0 + STRIP_COLS], axis=1))
strip_mesh.polygons.foreach_get('normal', (snormals := np.empty(len(strip_mesh.polygons) * 3)))
if snormals.reshape(-1, 3)[:, 2].mean() < 0:
    strip_mesh.flip_normals()
set_colours(strip_mesh, 'Albedo', np.broadcast_to(PISTE, strip_pts.shape))
strip_obj = bpy.data.objects.new('Strip_Preview', strip_mesh)
bpy.context.scene.collection.objects.link(strip_obj)

rng = np.random.default_rng(7)
TREE_GRID = 6.5
tx, ty = np.meshgrid(np.arange(X_MIN + 4, X_MAX - 4, TREE_GRID), np.arange(-Y_HALF + 4, Y_HALF - 4, TREE_GRID), indexing='ij')
tx, ty = (tx + rng.uniform(-3, 3, tx.shape)).reshape(-1), (ty + rng.uniform(-3, 3, ty.shape)).reshape(-1)
keep = rng.uniform(0.12, 1.0, tx.shape) < bilinear_grid(trees, xs, ys, tx, ty)
tx, ty = tx[keep], ty[keep]
tz = bilinear_grid(Z, xs, ys, tx, ty)
t_hab = tz - piste_profile(tx)
larch = (rng.uniform(0, 1, tx.shape) < 0.32 * (1 - sstep(60.0, 160.0, t_hab + 60.0 * perlin(tx / 200.0, ty / 200.0, 511)))
         * sstep(-0.3, 0.2, perlin(tx / 120.0, ty / 120.0, 512)))
t_h = np.where(larch, rng.uniform(10.0, 16.0, tx.shape), rng.uniform(9.0, 17.0, tx.shape))
t_r = np.where(larch, rng.uniform(2.2, 3.2, tx.shape), rng.uniform(1.8, 2.7, tx.shape))
TARGET_EYE_X = 860.0                                    # the target-matched camera (see the render list)
target_eye = np.array([TARGET_EYE_X, float(np.interp(TARGET_EYE_X, run_x, run_c))])
HERO_COUNT = 30
hero_blend = os.environ.get('VENTO_HERO_BLEND', '')
hero = np.zeros(len(tx), dtype=bool)
if hero_blend and Path(hero_blend).is_file():          # nearest spruces to the target camera become scanned firs
    ahead = (tx > TARGET_EYE_X - 15.0) & ~larch
    d_eye = np.where(ahead, np.hypot(tx - target_eye[0], ty - target_eye[1]), np.inf)
    hero[np.argsort(d_eye)[:HERO_COUNT]] = True
    hero &= np.isfinite(d_eye)


def card_trees(name, sel, card):
    """Alpha-tested tree cards: three crossed vertical quads per tree, random rotation, size and tint."""
    n = int(sel.sum())
    x0, y0, z0, h = tx[sel], ty[sel], tz[sel] - 0.3, t_h[sel] / 0.95
    w = h * 0.5
    rot = rng.uniform(0, np.pi, n)
    verts_, uvs_ = [], []
    for k in range(3):
        a = rot + k * np.pi / 3
        dx, dy = 0.5 * w * np.cos(a), 0.5 * w * np.sin(a)
        quad = np.stack([np.stack([x0 - dx, y0 - dy, z0], 1), np.stack([x0 + dx, y0 + dy, z0], 1),
                         np.stack([x0 + dx, y0 + dy, z0 + h], 1), np.stack([x0 - dx, y0 - dy, z0 + h], 1)], 1)
        verts_.append(quad)
    v = np.stack(verts_, 1).reshape(-1, 3)                     # tree, plane, corner
    f = np.arange(len(v)).reshape(-1, 4)
    m = build_mesh(name, v, f)
    uv_ = np.tile(np.array([[0, 0], [1, 0], [1, 1], [0, 1]], dtype=float), (n * 3, 1))
    m.uv_layers.new(name='UVMap').data.foreach_set('uv', uv_.reshape(-1))
    tint_ = np.repeat(rng.uniform(0.7, 1.15, n), 12)[:, None] * np.array([[1.0, 1.0, 1.0]])
    tint_ = tint_ * np.repeat(rng.uniform(0.9, 1.1, (n, 3)), 12, axis=0)
    set_colours(m, 'Tint', np.clip(tint_ * 0.8, 0, 1))
    base_col = LARCH if card == 'Larch' else SPRUCE
    set_colours(m, 'Albedo', np.broadcast_to(base_col, (len(v), 3)))
    o = bpy.data.objects.new(name, m)
    bpy.context.scene.collection.objects.link(o)
    return o, m


tree_obj, tree_mesh = card_trees('Trees_Conifer_Cards', ~larch & ~hero, 'Conifer')
larch_obj, larch_mesh = card_trees('Trees_Larch_Cards', larch & ~hero, 'Larch')
hero_objs = []
if hero.any():
    with bpy.data.libraries.load(hero_blend, link=False) as (src, dst):
        dst.objects = [n for n in src.objects if n.startswith('fir_tree_01_c')]
    fir = dst.objects[0]
    fir_h = fir.dimensions.z if fir.dimensions.z > 0 else 14.43
    for i in np.nonzero(hero)[0]:
        o = bpy.data.objects.new('Fir_%d' % i, fir.data)          # shared mesh: Cycles instances it
        sc = t_h[i] * 1.15 / 14.43
        o.scale = (sc, sc, sc)
        o.rotation_euler = (0.0, 0.0, rng.uniform(0, 2 * np.pi))
        o.location = (tx[i], ty[i], tz[i] - 0.2)
        bpy.context.scene.collection.objects.link(o)
        hero_objs.append(o)
print('MOUNTAIN_PREVIEW_TREES cards[conifer=%d larch=%d] scanned_firs=%d (preview only, not in the FBX) t=%.0fs' % (
    int((~larch & ~hero).sum()), int((larch & ~hero).sum()), len(hero_objs), time.time() - T0))

scene = bpy.context.scene
cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam'))
cam.data.clip_start, cam.data.clip_end = 0.5, 25000
scene.collection.objects.link(cam)
scene.camera = cam
scene.render.resolution_x, scene.render.resolution_y = 1920, 1080
engines = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items]
PREVIEW_ENGINE = os.environ.get('VENTO_PREVIEW_ENGINE', 'CYCLES').upper()        # CYCLES (default), EEVEE or WORKBENCH
SCANNED = OUT / 'Scanned'
haze_nodes, haze_colour_nodes = [], []


def scan_path(name, kind):
    """A scanned CC0 texture (read only), or None when it is not on disk."""
    for k in ((kind, 'col') if kind == 'diff' else (kind,)):
        path = SCANNED / 'Textures' / name / ('%s_%s_4k.jpg' % (name, k))
        if path.is_file():
            return path
    return None


def first_scan(names, kind):
    for name in names:
        path = scan_path(name, kind)
        if path:
            return path
    return None


def box_texture(nt, coords, path, tile_m, non_colour=False):
    """Triplanar (box-projected) image texture, one tile every tile_m metres."""
    img = bpy.data.images.load(str(path), check_existing=True)
    if non_colour:
        img.colorspace_settings.name = 'Non-Color'
    mapping = nt.nodes.new('ShaderNodeMapping')
    mapping.inputs['Scale'].default_value = (1.0 / tile_m,) * 3
    nt.links.new(coords, mapping.inputs['Vector'])
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image, tex.projection, tex.projection_blend = img, 'BOX', 0.3
    nt.links.new(mapping.outputs['Vector'], tex.inputs['Vector'])
    return tex


def mix_rgb(nt, fac, a, b):
    node = nt.nodes.new('ShaderNodeMix')
    node.data_type = 'RGBA'
    if isinstance(fac, float):
        node.inputs['Factor'].default_value = fac
    else:
        nt.links.new(fac, node.inputs['Factor'])
    for socket, value in ((node.inputs[6], a), (node.inputs[7], b)):
        if isinstance(value, tuple):
            socket.default_value = value
        else:
            nt.links.new(value, socket)
    return node.outputs[2]


def map_range(nt, value, a, b, c=0.0, d=1.0):
    node = nt.nodes.new('ShaderNodeMapRange')
    node.inputs['From Min'].default_value, node.inputs['From Max'].default_value = a, b
    node.inputs['To Min'].default_value, node.inputs['To Max'].default_value = c, d
    nt.links.new(value, node.inputs['Value'])
    return node.outputs[0]


def corduroy_factor(nt, coords):
    """Groomed corduroy: ridges ~0.42 m apart running along the run (Blender x)."""
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(coords, sep.inputs[0])
    m1 = nt.nodes.new('ShaderNodeMath'); m1.operation = 'MULTIPLY'; m1.inputs[1].default_value = 2 * np.pi / 0.42
    nt.links.new(sep.outputs['Y'], m1.inputs[0])
    s1 = nt.nodes.new('ShaderNodeMath'); s1.operation = 'SINE'
    nt.links.new(m1.outputs[0], s1.inputs[0])
    crisp = nt.nodes.new('ShaderNodeMath'); crisp.operation = 'POWER'; crisp.inputs[1].default_value = 3.0
    nt.links.new(map_range(nt, s1.outputs[0], -1.0, 1.0, 0.0, 1.0), crisp.inputs[0])   # sharp ridges, wide grooves
    corduroy_factor.height = crisp.outputs[0]
    return map_range(nt, crisp.outputs[0], 0.0, 1.0, 0.86, 1.0)


def scale_colour(nt, colour, factor):
    node = nt.nodes.new('ShaderNodeVectorMath'); node.operation = 'SCALE'
    nt.links.new(colour, node.inputs[0]); nt.links.new(factor, node.inputs['Scale'])
    return node.outputs[0]


def make_material(name, kind='terrain', far=False, card='Conifer'):
    """kind: terrain (Mask-driven scanned layers, or the Albedo attribute without scans), piste, trees."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    tc = nt.nodes.new('ShaderNodeTexCoord')
    coords = tc.outputs['Object']
    attr = nt.nodes.new('ShaderNodeAttribute')
    attr.attribute_name = 'Albedo'
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    if 'Specular IOR Level' in bsdf.inputs:
        bsdf.inputs['Specular IOR Level'].default_value = 0.3
    colour, rough = attr.outputs['Color'], None
    snow_d = first_scan(('snow_field_aerial', 'snow_02') if far else ('snow_02', 'snow_field_aerial'), 'diff')
    rock_names = ('marble_cliff_03', 'rock_face_03')
    rock_d = first_scan(rock_names, 'diff')
    if kind == 'terrain' and snow_d and rock_d:
        mask = nt.nodes.new('ShaderNodeAttribute'); mask.attribute_name = 'Mask'
        sep = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(mask.outputs['Color'], sep.inputs['Color'])
        snow_tile, rock_tile = (40.0, 90.0) if far else (5.0, 14.0)
        snow = mix_rgb(nt, 0.55,
                       box_texture(nt, coords, snow_d, snow_tile).outputs['Color'], (0.86, 0.88, 0.92, 1.0))
        rock_tex = box_texture(nt, coords, rock_d, rock_tile)
        hsv = nt.nodes.new('ShaderNodeHueSaturation')          # pale grey-cream Dolomite rather than warm marble
        hsv.inputs['Saturation'].default_value, hsv.inputs['Value'].default_value = 0.4, 1.08
        nt.links.new(rock_tex.outputs['Color'], hsv.inputs['Color'])
        warm = nt.nodes.new('ShaderNodeAttribute'); warm.attribute_name = 'Warmth'
        pink = nt.nodes.new('ShaderNodeVectorMath'); pink.operation = 'MULTIPLY'
        pink.inputs[1].default_value = (1.12, 0.96, 0.88)                          # pinkish-warm limestone
        nt.links.new(hsv.outputs['Color'], pink.inputs[0])
        grey = nt.nodes.new('ShaderNodeVectorMath'); grey.operation = 'MULTIPLY'
        grey.inputs[1].default_value = (0.92, 0.95, 1.0)                           # cool grey limestone
        nt.links.new(hsv.outputs['Color'], grey.inputs[0])
        rock = mix_rgb(nt, warm.outputs['Fac'], grey.outputs[0], pink.outputs[0])
        rock_r = map_range(nt, sep.outputs['Red'], 0.25, 0.65)
        colour = mix_rgb(nt, rock_r, snow, rock)
        if not far:
            piste = scale_colour(nt, snow, corduroy_factor(nt, coords))
            colour = mix_rgb(nt, map_range(nt, sep.outputs['Blue'], 0.2, 0.8), colour, piste)
        floor = map_range(nt, sep.outputs['Green'], 0.0, 1.0, 0.0, 0.85)
        if far:       # forest seen from kilometres away: dark crowns speckled with snow, not a flat dark sheet
            speck = nt.nodes.new('ShaderNodeTexNoise'); speck.inputs['Scale'].default_value = 1.0 / 25.0
            speck.inputs['Detail'].default_value = 4.0
            nt.links.new(coords, speck.inputs['Vector'])
            mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'
            nt.links.new(floor, mul.inputs[0])
            nt.links.new(map_range(nt, speck.outputs['Fac'], 0.4, 0.6, 0.7, 1.0), mul.inputs[1])
            floor = mul.outputs[0]
        colour = mix_rgb(nt, floor, colour, (0.025, 0.04, 0.025, 1.0))
        rock_rough_p = first_scan(rock_names, 'rough')
        rough = rock_r
        if rock_rough_p:
            rr = box_texture(nt, coords, rock_rough_p, rock_tile, True).outputs['Color']
            rough = mix_rgb(nt, rock_r, (0.6, 0.6, 0.6, 1.0), rr)
        else:
            rough = map_range(nt, rock_r, 0.0, 1.0, 0.6, 0.85)
        disp_p = first_scan(rock_names, 'disp')
        if disp_p and not far:
            disp = box_texture(nt, coords, disp_p, rock_tile, True).outputs['Color']
            bump = nt.nodes.new('ShaderNodeBump')
            bump.inputs['Distance'].default_value = 0.6
            nt.links.new(rock_r, bump.inputs['Strength'])
            nt.links.new(disp, bump.inputs['Height'])
            nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    elif kind == 'piste' and snow_d:
        snow = mix_rgb(nt, 0.65, box_texture(nt, coords, snow_d, 5.0).outputs['Color'], (0.86, 0.88, 0.92, 1.0))
        colour = scale_colour(nt, snow, corduroy_factor(nt, coords))
        bump = nt.nodes.new('ShaderNodeBump')                  # corduroy ridges catch the low sun
        bump.inputs['Distance'].default_value = 0.025
        bump.inputs['Strength'].default_value = 1.0
        nt.links.new(corduroy_factor.height, bump.inputs['Height'])
        nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    elif kind == 'card':
        tex_dir = OUT / 'Textures'
        uvn = nt.nodes.new('ShaderNodeUVMap'); uvn.uv_map = 'UVMap'
        col_img = nt.nodes.new('ShaderNodeTexImage')
        col_img.image = bpy.data.images.load(str(tex_dir / ('T_%sCard_BaseColor.png' % card)), check_existing=True)
        op_img = nt.nodes.new('ShaderNodeTexImage')
        op_img.image = bpy.data.images.load(str(tex_dir / ('T_%sCard_Opacity.png' % card)), check_existing=True)
        op_img.image.colorspace_settings.name = 'Non-Color'
        for t_ in (col_img, op_img):
            nt.links.new(uvn.outputs['UV'], t_.inputs['Vector'])
        tint = nt.nodes.new('ShaderNodeAttribute'); tint.attribute_name = 'Tint'
        mul = nt.nodes.new('ShaderNodeVectorMath'); mul.operation = 'MULTIPLY'
        nt.links.new(col_img.outputs['Color'], mul.inputs[0]); nt.links.new(tint.outputs['Color'], mul.inputs[1])
        colour = mul.outputs[0]
        thr = map_range(nt, op_img.outputs['Color'], 0.45, 0.55)        # alpha test
        nt.links.new(thr, bsdf.inputs['Alpha'])
        nrm_p = tex_dir / ('T_%sCard_Normal.png' % card)
        if nrm_p.is_file():
            n_img = nt.nodes.new('ShaderNodeTexImage')
            n_img.image = bpy.data.images.load(str(nrm_p), check_existing=True)
            n_img.image.colorspace_settings.name = 'Non-Color'
            nt.links.new(uvn.outputs['UV'], n_img.inputs['Vector'])
            nmap = nt.nodes.new('ShaderNodeNormalMap')
            nt.links.new(n_img.outputs['Color'], nmap.inputs['Color'])
            nt.links.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])
    elif kind == 'piste':
        colour = scale_colour(nt, colour, corduroy_factor(nt, coords))
    nt.links.new(colour, bsdf.inputs['Base Color'])
    if rough is not None:
        nt.links.new(rough, bsdf.inputs['Roughness'])
    else:
        bsdf.inputs['Roughness'].default_value = 0.9 if kind in ('trees', 'card') else 0.7
    camd = nt.nodes.new('ShaderNodeCameraData')
    div = nt.nodes.new('ShaderNodeMath'); div.operation = 'DIVIDE'; div.inputs[1].default_value = 7000.0
    nt.links.new(camd.outputs['View Distance'], div.inputs[0])
    neg = nt.nodes.new('ShaderNodeMath'); neg.operation = 'MULTIPLY'; neg.inputs[1].default_value = -1.0
    nt.links.new(div.outputs[0], neg.inputs[0])
    ex = nt.nodes.new('ShaderNodeMath'); ex.operation = 'EXPONENT'
    nt.links.new(neg.outputs[0], ex.inputs[0])
    fac = nt.nodes.new('ShaderNodeMath'); fac.operation = 'SUBTRACT'; fac.inputs[0].default_value = 1.0
    nt.links.new(ex.outputs[0], fac.inputs[1])
    emi = nt.nodes.new('ShaderNodeEmission')
    emi.inputs['Color'].default_value = (*HAZE, 1.0)
    emi.inputs['Strength'].default_value = 1.0
    mixs = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(fac.outputs[0], mixs.inputs[0])
    nt.links.new(bsdf.outputs[0], mixs.inputs[1])
    nt.links.new(emi.outputs[0], mixs.inputs[2])
    outn = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(mixs.outputs[0], outn.inputs['Surface'])
    haze_nodes.append(div)
    haze_colour_nodes.append(emi)
    return mat


def hdri_setup(world):
    """Sky from the scanned HDRI, rotated so its sun lines up with SUN; returns (haze colour, HDRI name) or None."""
    path = SCANNED / 'HDRI' / 'horn-koppe_snow_4k.hdr'
    if not path.is_file():
        found = sorted((SCANNED / 'HDRI').glob('*.hdr')) if (SCANNED / 'HDRI').is_dir() else []
        if not found:
            return None
        path = found[0]
    img = bpy.data.images.load(str(path), check_existing=True)
    w_, h_ = img.size
    px = np.empty(w_ * h_ * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(h_, w_, 4)[:, :, :3]                    # row 0 = bottom (nadir)
    lum = px @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    upper = lum[h_ // 2:]
    r_, c_ = np.unravel_index(np.argmax(upper), upper.shape)
    az_h = float((0.5 - (c_ + 0.5) / w_) * 2 * np.pi)          # Cycles equirect: u = 0.5 - atan2(y, x) / 2pi
    el_h = float((r_ + 0.5) / (h_ - h_ // 2) * 90.0)
    az_t = float(np.arctan2(SUN[1], SUN[0]))
    band = px[int(h_ * 0.5):int(h_ * 0.56)].reshape(-1, 3)
    clamp = np.minimum(1.0, 8.0 / np.maximum(lum, 1e-6))[:, :, None]      # remove the HDRI's sun (in memory only, file untouched)
    full = np.empty((h_, w_, 4), dtype=np.float32)
    full[:, :, :3], full[:, :, 3] = px * clamp, 1.0
    img.pixels.foreach_set(full.reshape(-1))
    haze = np.clip(np.median(band, axis=0), 0.0, 4.0)
    world.use_nodes = True
    wn = world.node_tree
    wn.nodes.clear()
    wtc = wn.nodes.new('ShaderNodeTexCoord')
    wmap = wn.nodes.new('ShaderNodeMapping')
    wmap.inputs['Rotation'].default_value = (0.0, 0.0, az_h - az_t)
    wn.links.new(wtc.outputs['Generated'], wmap.inputs['Vector'])
    env = wn.nodes.new('ShaderNodeTexEnvironment')
    env.image = img
    wn.links.new(wmap.outputs['Vector'], env.inputs['Vector'])
    bg = wn.nodes.new('ShaderNodeBackground')
    bg.inputs['Strength'].default_value = 1.0
    wn.links.new(env.outputs['Color'], bg.inputs['Color'])
    wout = wn.nodes.new('ShaderNodeOutputWorld')
    wn.links.new(bg.outputs[0], wout.inputs['Surface'])
    print('MOUNTAIN_PREVIEW_HDRI %s size=%dx%d brightest_sky_px_az_deg=%.0f el_deg~%.0f peak_lum=%.1f rotated_z_deg=%.0f '
          'haze_rgb=(%.2f, %.2f, %.2f)' % (path.name, w_, h_, np.degrees(az_h), el_h, float(upper.max()),
                                          np.degrees(az_h - az_t), *haze))
    return haze, path.name, el_h


def gradient_sky(world):
    world.use_nodes = True
    wn = world.node_tree
    wn.nodes.clear()
    wtc = wn.nodes.new('ShaderNodeTexCoord')
    wsep = wn.nodes.new('ShaderNodeSeparateXYZ')
    wn.links.new(wtc.outputs['Generated'], wsep.inputs[0])
    ramp = wn.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.0, 0.45
    ramp.color_ramp.elements[0].color = (*HAZE, 1.0)
    ramp.color_ramp.elements[1].color = (0.22, 0.42, 0.85, 1.0)
    wn.links.new(wsep.outputs['Z'], ramp.inputs['Fac'])
    bg = wn.nodes.new('ShaderNodeBackground')
    bg.inputs['Strength'].default_value = 0.6
    wn.links.new(ramp.outputs['Color'], bg.inputs['Color'])
    wout = wn.nodes.new('ShaderNodeOutputWorld')
    wn.links.new(bg.outputs[0], wout.inputs['Surface'])


if PREVIEW_ENGINE in ('CYCLES', 'EEVEE'):
    for o_, m_ in ((obj, make_material('M_Terrain')), (bobj, make_material('M_Backdrop', far=True)),
                   (strip_obj, make_material('M_Piste', kind='piste')), (tree_obj, make_material('M_ConiferCards', kind='card')),
                   (larch_obj, make_material('M_LarchCards', kind='card', card='Larch'))):
        o_.data.materials.append(m_)
    world = scene.world or bpy.data.worlds.new('World')
    scene.world = world
    sky = hdri_setup(world)
    if sky is None:
        gradient_sky(world)
    else:
        for emi in haze_colour_nodes:
            emi.inputs['Color'].default_value = (*sky[0], 1.0)
    sun = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN'))
    sun.data.energy = 4.5
    sun.data.color = (1.0, 0.74, 0.48)
    sun.data.angle = np.radians(0.6)
    sun.rotation_euler = Vector(tuple(-SUN)).to_track_quat('-Z', 'Y').to_euler()   # the HDRI's own sun is clamped
    scene.collection.objects.link(sun)
    if PREVIEW_ENGINE == 'CYCLES':
        scene.render.engine = 'CYCLES'
        cy = scene.cycles
        cy.device = 'CPU'
        cy.samples = int(os.environ.get('VENTO_PREVIEW_SAMPLES', '32'))
        cy.use_adaptive_sampling = True
        cy.use_denoising = True
        for attr_name, value in (('denoiser', 'OPENIMAGEDENOISE'), ('max_bounces', 4), ('diffuse_bounces', 3),
                                 ('glossy_bounces', 2), ('transmission_bounces', 0), ('volume_bounces', 0),
                                 ('transparent_max_bounces', 16), ('caustics_reflective', False), ('caustics_refractive', False)):
            try:
                setattr(cy, attr_name, value)
            except Exception as exc:
                print('MOUNTAIN_PREVIEW_NOTE cycles.%s not set: %s' % (attr_name, exc))
        scene.render.threads_mode = 'FIXED'
        scene.render.threads = int(os.environ.get('VENTO_PREVIEW_THREADS', '12'))
        scene.render.use_persistent_data = True
    else:
        scene.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in engines else 'BLENDER_EEVEE_NEXT'
        if hasattr(scene.eevee, 'taa_render_samples'):
            scene.eevee.taa_render_samples = 24
    try:
        scene.view_settings.view_transform = 'AgX'
    except Exception as exc:
        print('MOUNTAIN_PREVIEW_NOTE view transform: %s' % exc)
    for look in ('AgX - Medium High Contrast', 'Medium High Contrast'):
        try:
            scene.view_settings.look = look
            break
        except Exception:
            pass
    scene.view_settings.exposure = float(os.environ.get('VENTO_PREVIEW_EXPOSURE', '-0.2'))
else:
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.display.shading.light = 'STUDIO'
    scene.display.shading.color_type = 'VERTEX'
    scene.display.shading.show_shadows = True
    scene.display.light_direction = tuple(SUN)
    scene.display.render_aa = '8'
    scene.view_settings.view_transform = 'Standard'
    for m_ in (mesh, bmesh, strip_mesh, tree_mesh, larch_mesh):
        m_.color_attributes.active_color = m_.color_attributes['Albedo']
scene.render.resolution_percentage = int(os.environ.get('VENTO_PREVIEW_PERCENT', '100'))
print('MOUNTAIN_PREVIEW_ENGINE %s scanned_textures=%s' % (scene.render.engine, sorted(
    str(p.relative_to(OUT)) for p in SCANNED.glob('Textures/*/*_diff_4k.jpg')) if SCANNED.is_dir() else 'none'))


def render(name, lens, location, target, haze_m):
    for node in haze_nodes:
        node.inputs[1].default_value = haze_m
    cam.data.lens = lens
    cam.location = location
    cam.rotation_euler = (Vector(target) - Vector(location)).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = str(OUT / (PREVIEW % name))
    t = time.time()
    bpy.ops.render.render(write_still=True)
    print('MOUNTAIN_PREVIEW %s lens=%d cam=(%.0f, %.0f, %.0f) target=(%.0f, %.0f, %.0f) render_s=%.0f' % (
        scene.render.filepath, lens, *location, *target, time.time() - t))


def on_piste(x, up=1.7):
    return (x, float(np.interp(x, run_x, run_c)), float(np.interp(x, run_x, run_z)) + up)


only = os.environ.get('VENTO_PREVIEW_ONLY', '')
mid_spire = spire_info[1]
finish_eye = (1118.0, 14.0, float(bilinear_grid(Z, xs, ys, np.array([1118.0]), np.array([14.0]))[0]) + 1.7)
target_look = (1900.0, float(np.interp(TARGET_EYE_X, run_x, run_c)) - 60.0, float(run_z[-1]) - 90.0)
for args in (('overview', 27, (-500.0, -1500.0, 900.0), (560.0, 20.0, -120.0), 9000.0),
             ('start', 16, on_piste(0.0), (160.0, 8.0, -9.0), 5500.0),
             ('mid', 18, on_piste(500.0), on_piste(640.0, 4.0), 5500.0),
             ('spires', 24, on_piste(420.0), (mid_spire[0], mid_spire[1], mid_spire[2] - 60.0), 5500.0),
             ('finish', 20, finish_eye, on_piste(820.0, 25.0), 5500.0),
             ('target', 20, on_piste(TARGET_EYE_X), target_look, 5500.0)):
    if not only or args[0] in only.split(','):
        render(*args)
side = os.environ.get('VENTO_SIDE_BY_SIDE', '')
ref_p = OUT / 'Reference' / 'target_suncrest_piste.webp'
if side and ref_p.is_file() and (OUT / (PREVIEW % 'target')).is_file():     # scratch file: target | our render
    imgs = []
    for path in (ref_p, OUT / (PREVIEW % 'target')):
        im = bpy.data.images.load(str(path))
        im.scale(960, 540)
        a = np.empty(960 * 540 * 4, dtype=np.float32)
        im.pixels.foreach_get(a)
        imgs.append(a.reshape(540, 960, 4))
    both = np.concatenate([imgs[0], np.ones((540, 8, 4), dtype=np.float32), imgs[1]], axis=1)
    out_im = bpy.data.images.new('SideBySide', both.shape[1], both.shape[0], alpha=False)
    out_im.pixels.foreach_set(both.reshape(-1))
    out_im.filepath_raw, out_im.file_format = side, 'PNG'
    out_im.save()
    print('MOUNTAIN_SIDE_BY_SIDE %s (left: owner target, right: v2 target camera)' % side)
print('MOUNTAIN_DONE t=%.0fs' % (time.time() - T0))
