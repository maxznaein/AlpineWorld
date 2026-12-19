"""Pure-Python helpers (no `unreal` import) so they can be unit-tested outside the editor. Units follow the Suncrest
scripts: lane/forest maths in metres, ground/piste maths in centimetres."""
import math

CELL = 1000.0


def smooth(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


class TriGround:
    """Height of a triangle mesh at (x, y) via a hash grid + barycentric Z (the Ground class copied in every Suncrest
    place_* script). verts: [(x, y, z)] world cm; tris: [(a, b, c)] indices."""

    def __init__(self, verts, tris):
        self.v, self.t, self.cells = verts, tris, {}
        for k, tri in enumerate(tris):
            xs = [verts[i][0] for i in tri]
            ys = [verts[i][1] for i in tri]
            for gx in range(int(min(xs) // CELL), int(max(xs) // CELL) + 1):
                for gy in range(int(min(ys) // CELL), int(max(ys) // CELL) + 1):
                    self.cells.setdefault((gx, gy), []).append(k)

    def __call__(self, x, y):
        for k in self.cells.get((int(x // CELL), int(y // CELL)), ()):
            (x0, y0, z0), (x1, y1, z1), (x2, y2, z2) = (self.v[i] for i in self.t[k])
            d = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
            if d == 0:
                continue
            a = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / d
            b = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / d
            c = 1 - a - b
            if min(a, b, c) >= -1e-6:
                return a * z0 + b * z1 + c * z2
        return None


def centre_line(points, bin_cm=1000):
    """Mean lateral y per x-bin of the strip's vertices (world cm) -> {bin: y}. place_vento_pisteprops.py logic."""
    bins = {}
    for x, y in points:
        bins.setdefault(int(x // bin_cm), []).append(y)
    return {k: sum(v) / len(v) for k, v in bins.items()}


def strip_blocked_cells(points, cell=600):
    """Set of grid cells touched by the strip (rocks keep-out, place_vento_rocks.py)."""
    return {(int(x // cell), int(y // cell)) for x, y in points}


def make_free(blocked, boxes, cell=600):
    """free(x, y) -> False inside the 3x3 neighbourhood of a blocked cell or any (cx, cy, half_x, half_y) box."""
    def free(x, y):
        gx, gy = int(x // cell), int(y // cell)
        if any((gx + i, gy + j) in blocked for i in (-1, 0, 1) for j in (-1, 0, 1)):
            return False
        return not any(abs(x - cx) < ex and abs(y - cy) < ey for cx, cy, ex, ey in boxes)
    return free


class Lanes:
    """Run lanes of the forest: fan out above the nets and gather at the foot (place_vento_forest_v3.routes/clear).
    p = layout['forest'] dict. Distances in metres along the strip (x) and across (y)."""
    STEP = 4

    def __init__(self, p, x_end_m):
        self.p, self.x_end = p, int(x_end_m)
        self.crown = p['crown_margin_m']
        self.lines = {x: tuple(self.routes(x)) for x in range(0, self.x_end + 1, self.STEP)}

    def routes(self, x):
        s, b = self.p['spread'], self.p['bend']
        spread = (s['base'] + s['gain'] * smooth(x / s['rise_m'])) * (1 - s['fade'] * smooth((x - s['fade_start_m']) / s['fade_len_m']))
        for i, (offset, radius) in enumerate(zip(self.p['run_offsets_m'], self.p['run_radii_m'])):
            bend = b['a1'] * math.sin(x / b['p1'] + i * b['ph1']) + b['a2'] * math.sin(x / b['p2'] - i * b['ph2'])
            yield spread * (offset + bend), radius

    def clear(self, x, y):
        lo = max(0, math.ceil((x - 24) / self.STEP) * self.STEP)
        for k in range(lo, min(self.x_end + 1, int(x + 24) + 1), self.STEP):
            for cy, radius in self.lines[k]:
                if (x - k) ** 2 + (y - cy) ** 2 < (radius + self.crown) ** 2:
                    return False
        return True


def kelvin_to_rgb(k):
    """Tanner Helland approximation, 1000-40000 K -> (r, g, b) 0-255."""
    t = min(max(k, 1000), 40000) / 100.0
    r = 255 if t <= 66 else 329.698727446 * (t - 60) ** -0.1332047592
    g = 99.4708025861 * math.log(t) - 161.1195681661 if t <= 66 else 288.1221695283 * (t - 60) ** -0.0755148492
    b = 255 if t >= 66 else (0 if t <= 19 else 138.5177312231 * math.log(t - 10) - 305.0447927307)
    return tuple(int(min(255, max(0, round(c)))) for c in (r, g, b))


def hex_rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def expand(item, key):
    """Yard entries give x/y either as a number or [start, stop, step] -> list of values."""
    v = item[key]
    return list(range(v[0], v[1], v[2])) if isinstance(v, list) and len(v) == 3 else [v]
