"""Vento resort props for AlpineWorld (Blender 5.3, headless).

    blender.exe -b --factory-startup --python make_vento_props.py -- <output folder>

Builds low-poly, game-ready props (conifers + billboard LODs, gondola tower and cabin, base station,
groomer shed, groomer, safety netting), exports one FBX per prop, re-imports each FBX to verify it,
and renders two Blender previews (a contact sheet and a forest view) into the output folder.
Conventions: metres, +Z up, origin at ground centre (min Z = 0), lift/travel/long axis along X,
building fronts face -Y, groomer front is +X. Materials are named slots only (no textures).
"""
import math
import random
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

OUT = Path(sys.argv[sys.argv.index('--') + 1])
OUT.mkdir(parents=True, exist_ok=True)
SCRATCH = Path.cwd()
SHEET_NAME = 'vento_props_blender_preview.png'
FOREST_NAME = 'vento_props_forest_preview.png'

MATERIAL_COLOURS = {
    'M_Bark': (0.20, 0.13, 0.08, 1), 'M_Needles': (0.03, 0.085, 0.045, 1), 'M_Snow': (0.93, 0.95, 0.98, 1),
    'M_Copper': (0.72, 0.38, 0.17, 1), 'M_Stone': (0.47, 0.47, 0.46, 1), 'M_Glass': (0.20, 0.27, 0.33, 1),
    'M_Steel': (0.56, 0.58, 0.61, 1), 'M_RedPaint': (0.74, 0.06, 0.05, 1), 'M_Timber': (0.46, 0.28, 0.14, 1),
    'M_Net': (0.96, 0.36, 0.05, 1), 'M_Rubber': (0.05, 0.05, 0.055, 1), 'M_LarchNeedles': (0.86, 0.47, 0.07, 1),
}
TRI_BUDGET = {
    'SM_Conifer_A': 600, 'SM_Conifer_B': 600, 'SM_Conifer_C': 600,
    'SM_Conifer_A_LOD1': 8, 'SM_Conifer_B_LOD1': 8, 'SM_Conifer_C_LOD1': 8, 'SM_Larch_A': 600, 'SM_Larch_A_LOD1': 8,
    'SM_GondolaTower': 800, 'SM_GondolaCabin': 800, 'SM_BaseStation': 4000,
    'SM_GroomerShed': 1500, 'SM_Groomer': 1500, 'SM_SafetyNetPost': 60, 'SM_SafetyNetSection': 200,
}
TAU = 2 * math.pi

# ---------------------------------------------------------------- scene and materials
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete()
scene = bpy.context.scene


def make_material(name, rgba):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = rgba
    mat.roughness = 0.8
    tree = mat.node_tree
    if tree is None or not tree.nodes:
        try:
            mat.use_nodes = True
        except Exception:
            pass
        tree = mat.node_tree
    if tree is not None:
        bsdf = next((n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if bsdf is None:
            bsdf = tree.nodes.new('ShaderNodeBsdfPrincipled')
            out = tree.nodes.new('ShaderNodeOutputMaterial')
            tree.links.new(bsdf.outputs[0], out.inputs[0])
        bsdf.inputs['Base Color'].default_value = rgba
        bsdf.inputs['Roughness'].default_value = 0.8
    return mat


MATS = {name: make_material(name, rgba) for name, rgba in MATERIAL_COLOURS.items()}
MATERIAL_ORDER = list(MATERIAL_COLOURS)


# ---------------------------------------------------------------- mesh builder
class Builder:
    """Collects closed primitives; winding is fixed later (recalc + signed volume per island)."""

    def __init__(self):
        self.v, self.f, self.m = [], [], []

    def add(self, pts, faces, mat):
        base = len(self.v)
        self.v += [tuple(p) for p in pts]
        for i, face in enumerate(faces):
            self.f.append(tuple(base + j for j in face))
            self.m.append(mat if isinstance(mat, str) else mat[i])

    def box(self, centre, size, mat, rz=0.0, ry=0.0, rx=0.0):
        """mat: one name or six names (bottom, top, -Y, +Y, -X, +X)."""
        rot = Matrix.Rotation(rz, 3, 'Z') @ Matrix.Rotation(ry, 3, 'Y') @ Matrix.Rotation(rx, 3, 'X')
        h = Vector(size) * .5
        pts = [Vector(centre) + rot @ Vector((sx * h.x, sy * h.y, sz * h.z))
               for sz in (-1, 1) for sy in (-1, 1) for sx in (-1, 1)]
        self.add(pts, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], mat)

    def span(self, lo, hi, mat):
        """Axis-aligned box from two corners."""
        lo, hi = Vector(lo), Vector(hi)
        self.box((lo + hi) * .5, hi - lo, mat)

    def loft(self, rings, mat, capmat=None):
        """Closed rings of equal point count joined by quads, n-gon caps. mat: name, per band, or f(band, i)."""
        n = len(rings[0])
        pts = [p for ring in rings for p in ring]
        faces, mats = [], []
        for k in range(len(rings) - 1):
            for i in range(n):
                faces.append((k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i))
                mats.append(mat(k, i) if callable(mat) else mat if isinstance(mat, str) else mat[k])
        cap = capmat or mats[0]
        faces += [tuple(range(n)), tuple(range((len(rings) - 1) * n, len(rings) * n))]
        self.add(pts, faces, mats + [cap, cap])

    def cyl(self, p0, p1, r0, r1, sides, mat, capmat=None, phase=0.0):
        p0, p1 = Vector(p0), Vector(p1)
        d = (p1 - p0).normalized()
        u = d.cross(Vector((0, 0, 1)) if abs(d.z) < .9 else Vector((1, 0, 0))).normalized()
        w = d.cross(u)
        ring = lambda p, r: [p + r * (math.cos(phase + TAU * i / sides) * u + math.sin(phase + TAU * i / sides) * w)
                             for i in range(sides)]
        self.loft([ring(p0, r0), ring(p1, r1)], mat, capmat)


def make_object(name, b, centre_xy=True, unit_uv=False):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(b.v, [], b.f)
    used = [m for m in MATERIAL_ORDER if m in set(b.m)]
    for m in used:
        mesh.materials.append(MATS[m])
    mesh.polygons.foreach_set('material_index', [used.index(m) for m in b.m])
    mesh.update()

    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.faces.index_update()
    seen, open_islands, flipped = set(), 0, 0
    for start in bm.faces:
        if start.index in seen:
            continue
        seen.add(start.index)
        stack, island = [start], []
        while stack:
            face = stack.pop()
            island.append(face)
            for edge in face.edges:
                for other in edge.link_faces:
                    if other.index not in seen:
                        seen.add(other.index)
                        stack.append(other)
        edges = {e for face in island for e in face.edges}
        if all(len(e.link_faces) == 2 for e in edges):
            assert all(e.is_contiguous for e in edges), '%s: inconsistent winding' % name
            if sum(f.verts[0].co.dot(f.verts[1].co.cross(f.verts[2].co)) for f in island) < 0:
                bmesh.ops.reverse_faces(bm, faces=island)
                flipped += 1
            volume = sum(f.verts[0].co.dot(f.verts[1].co.cross(f.verts[2].co)) for f in island)
            assert volume > 0, '%s: closed island with non-positive volume' % name
        else:
            open_islands += 1
    lo = Vector([min(v.co[i] for v in bm.verts) for i in range(3)])
    hi = Vector([max(v.co[i] for v in bm.verts) for i in range(3)])
    shift = Vector((-(lo.x + hi.x) * .5 if centre_xy else 0, -(lo.y + hi.y) * .5 if centre_xy else 0, -lo.z))
    bmesh.ops.translate(bm, verts=bm.verts[:], vec=shift)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()

    lo, hi = lo + shift, hi + shift
    uv = mesh.uv_layers.new(name='UVMap')
    for poly in mesh.polygons:
        axis = max(range(3), key=lambda i: abs(poly.normal[i]))
        for li in poly.loop_indices:
            co = mesh.vertices[mesh.loops[li].vertex_index].co
            if unit_uv:
                h = 1 if axis == 0 else 0
                uv.data[li].uv = ((co[h] - lo[h]) / (hi[h] - lo[h]), co.z / hi.z)
            else:
                uv.data[li].uv = (co.y, co.z) if axis == 0 else (co.x, co.z) if axis == 1 else (co.x, co.y)
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    obj['open_islands'] = open_islands
    return obj


# ---------------------------------------------------------------- conifers
def conifer(seed, height, radius, tiers, side_choices):
    """Stacked drooping, star-shaped branch tiers: snow on the inner top, green tips, dark underside."""
    rng = random.Random(seed)
    b = Builder()
    lean = Vector((rng.uniform(-.02, .02), rng.uniform(-.02, .02)))
    r0, top_z = .016 * height + .06, height * .93
    b.loft([[(r0 * math.cos(TAU * i / 5), r0 * math.sin(TAU * i / 5), 0) for i in range(5)],
            [(lean.x * top_z + .03 * math.cos(TAU * i / 5), lean.y * top_z + .03 * math.sin(TAU * i / 5), top_z)
             for i in range(5)]], 'M_Bark')
    z_first = .2 * height
    step = (height - z_first) / (tiers - 1)
    for k in range(tiers):
        u = k / (tiers - 1)
        za = z_first + (height - z_first) * u ** .93
        r = radius * (1 - u) ** .85 * rng.uniform(.86, 1.1) + .3
        droop = max(.66 * r, 1.5 * step) * rng.uniform(.92, 1.15)
        n = rng.choice(side_choices)
        phase = rng.uniform(0, TAU)
        cx = lean.x * za + rng.uniform(-.05, .05) * r
        cy = lean.y * za + rng.uniform(-.05, .05) * r
        tx, ty = rng.uniform(-.07, .07), rng.uniform(-.07, .07)
        apex = Vector((cx, cy, za))
        pts = [apex, Vector((cx, cy, za - .42 * droop))]
        for i in range(n):
            a = phase + TAU * (i + rng.uniform(-.2, .2)) / n
            rt = r * rng.uniform(.72, 1.2)
            tip = Vector((cx + rt * math.cos(a), cy + rt * math.sin(a), za - droop * rng.uniform(.85, 1.2)))
            a2 = phase + TAU * (i + .5 + rng.uniform(-.12, .12)) / n
            rn = r * rng.uniform(.5, .74)
            notch = Vector((cx + rn * math.cos(a2), cy + rn * math.sin(a2), za - droop * rn / r * rng.uniform(.95, 1.2)))
            mid = apex + (tip - apex) * rng.uniform(.42, .82) + Vector((0, 0, .05 * r + .03))
            for p in (tip, notch, mid):
                p.z = min(p.z + tx * (p.x - cx) + ty * (p.y - cy), height)
            pts += [tip, notch, mid]
        T = lambda i: 2 + 3 * (i % n)
        N = lambda i: 3 + 3 * (i % n)
        M = lambda i: 4 + 3 * (i % n)
        faces, mats = [], []
        for i in range(n):
            faces += [(0, M(i), N(i)), (0, N(i), M(i + 1)), (N(i - 1), T(i), M(i)), (M(i), T(i), N(i)),
                      (1, N(i), T(i)), (1, T(i + 1), N(i))]
            mats += ['M_Snow', 'M_Snow', 'M_Needles', 'M_Needles', 'M_Needles', 'M_Needles']
        b.add(pts, faces, mats)
    return b


def larch(seed, height, radius, tiers):
    """Autumn/winter larch: open crown of separate golden sprays on a visible trunk, only a dusting of snow."""
    rng = random.Random(seed)
    b = Builder()
    r0, top_z = .017 * height + .06, height * .97
    b.loft([[(r0 * math.cos(TAU * i / 5), r0 * math.sin(TAU * i / 5), 0) for i in range(5)],
            [(.03 * math.cos(TAU * i / 5), .03 * math.sin(TAU * i / 5), top_z) for i in range(5)]], 'M_Bark')
    z_first = .24 * height
    for k in range(tiers):
        u = k / (tiers - 1)
        z = z_first + (height - z_first) * u ** .95
        r = radius * (1 - u) ** .7 * rng.uniform(.8, 1.1) + .25
        count = 5 if k % 2 == 0 else 4
        phase = rng.uniform(0, TAU)
        for i in range(count):
            a = phase + TAU * (i + rng.uniform(-.25, .25)) / count
            length = r * rng.uniform(.75, 1.2)
            if k == tiers - 1:                                              # leader
                out, up, length = Vector((0, 0, 1)), Vector((math.cos(a), math.sin(a), 0)), .9
                root = Vector((0, 0, height - length))
            else:
                out = Vector((math.cos(a), math.sin(a), rng.uniform(-.28, .12))).normalized()
                up = Vector((0, 0, 1))
                root = Vector((0, 0, z + rng.uniform(-.25, .25)))
            side = out.cross(up).normalized()
            lift = side.cross(out).normalized()
            tip = root + out * length
            left = root + out * length * .5 + side * length * .27 - lift * length * .06
            right = root + out * length * .58 - side * length * .27 - lift * length * .06
            top = root + out * length * .45 + lift * length * .13
            bottom = root + out * length * .55 - lift * length * .16
            for q in (tip, left, right, top, bottom):
                q.z = min(q.z, height)
            snowy = rng.random() < .4 and k < tiers - 1
            b.add([root, tip, left, top, right, bottom],
                  [(0, 2, 3), (0, 3, 4), (0, 4, 5), (0, 5, 2), (1, 3, 2), (1, 4, 3), (1, 5, 4), (1, 2, 5)],
                  ['M_Snow' if snowy else 'M_LarchNeedles'] * 2 + ['M_LarchNeedles'] * 6)
    return b


def billboard(width, height, mat='M_Needles'):
    b = Builder()
    w = width * .5
    b.add([(-w, 0, 0), (w, 0, 0), (w, 0, height), (-w, 0, height)], [(0, 1, 2, 3)], mat)
    b.add([(0, -w, 0), (0, w, 0), (0, w, height), (0, -w, height)], [(0, 1, 2, 3)], mat)
    return b


# ---------------------------------------------------------------- gondola
def gondola_tower():
    """Line direction is X, cross-arm along Y."""
    b = Builder()
    b.box((0, 0, .4), (2.6, 2.6, .8), 'M_Stone')
    b.cyl((0, 0, .8), (0, 0, .95), .9, .9, 10, 'M_Steel')
    b.cyl((0, 0, .95), (0, 0, 16.3), .6, .4, 10, 'M_Steel')
    b.box((-.66, 0, 8.6), (.08, .5, 15.0), 'M_Steel')                       # ladder
    b.box((0, 0, 16.55), (1.1, 1.3, .8), 'M_Steel')                         # head
    b.box((0, 0, 16.6), (.5, 7.0, .45), 'M_Steel')                          # cross-arm
    for side in (-1, 1):
        y = side * 3.2
        b.box((0, y, 16.42), (4.0, .22, .3), 'M_Steel')                     # sheave beam
        b.box((0, side * 2.6, 16.2), (.25, 1.4, .2), 'M_Steel', rx=side * .35)   # brace
        for x in (-1.5, -.5, .5, 1.5):
            b.cyl((x, y - .08, 16.78), (x, y + .08, 16.78), .27, .27, 8, 'M_Rubber', 'M_Steel')
        yc = side * 3.85
        b.box((0, yc, 16.15), (4.2, .7, .06), 'M_Steel')                    # catwalk
        b.box((0, yc + side * .32, 17.25), (4.2, .05, .05), 'M_Steel')      # hand rail
        for x in (-2.05, 0, 2.05):
            b.box((x, yc + side * .32, 16.7), (.05, .05, 1.1), 'M_Steel')
        b.box((0, side * 1.9, 17.4), (.2, .2, 1.3), 'M_Steel')              # lifting frame post
    b.box((0, 0, 18.0), (.2, 4.2, .2), 'M_Steel')
    return b


def rounded_rect(hx, hy, c, z):
    return [(hx - c, -hy, z), (hx, -hy + c, z), (hx, hy - c, z), (hx - c, hy, z),
            (-hx + c, hy, z), (-hx, hy - c, z), (-hx, -hy + c, z), (-hx + c, -hy, z)]


def gondola_cabin():
    """8-seat cabin, travel along X, doors on -Y, standing on the ground with its hanger arm on top."""
    b = Builder()
    rings = [rounded_rect(.85, .75, .2, 0), rounded_rect(1.1, 1.0, .25, .28), rounded_rect(1.1, 1.0, .25, .9),
             rounded_rect(1.1, 1.0, .25, 1.02), rounded_rect(1.04, .94, .25, 2.0), rounded_rect(.95, .85, .25, 2.2),
             rounded_rect(.6, .5, .15, 2.3)]
    b.loft(rings, ['M_Rubber', 'M_Rubber', 'M_RedPaint', 'M_Glass', 'M_Rubber', 'M_Rubber'], 'M_Rubber')
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box((sx * .96, sy * .86, 1.5), (.36, .07, 1.0), 'M_Rubber', rz=-sx * sy * math.pi / 4)   # corner pillars
        b.box((sx * .55, -1.06, .75), (.55, .1, .5), 'M_Steel')             # ski racks
        b.box((sx * 1.09, 0, 1.5), (.05, .07, 1.0), 'M_Rubber')             # end pillars
    b.box((0, -1.0, 1.25), (.07, .06, 1.9), 'M_Steel')                      # door split
    b.box((0, 1.0, 1.5), (.07, .05, 1.0), 'M_Rubber')
    b.box((0, 0, 2.36), (.6, .45, .12), 'M_Steel')                          # hanger
    b.box((0, 0, 3.0), (.14, .14, 1.2), 'M_Steel')
    b.box((0, .19, 3.8), (.14, .14, .62), 'M_Steel', rx=-.72)
    b.box((0, .4, 4.05), (.6, .22, .16), 'M_Steel')                         # grip
    return b


# ---------------------------------------------------------------- base station
ROOF_PEAK, ROOF_Y0 = 13.3, -5.0


def roof_z(y):
    d = y - ROOF_Y0
    return ROOF_PEAK - (.0185 if d < 0 else .0118) * d * d


def base_station():
    """Hall x -29..12 with glazed front on -Y, covered gondola bay x 12..29, one curved copper roof."""
    b = Builder()
    ys = np.linspace(-18.0, 17.5, 17)
    n = len(ys)
    top = [(float(y), roof_z(y)) for y in ys]
    profile = top + [(y, z - .45) for y, z in reversed(top)]
    roof_mat = lambda k, i: 'M_Copper' if i < n else 'M_Timber' if n <= i < 2 * n - 1 else 'M_Copper'
    b.loft([[(x, y, z) for y, z in profile] for x in (-30.0, 30.0)], roof_mat, 'M_Timber')
    seams = np.linspace(-29.6, 29.6, 21)
    for x in seams:                                                         # standing seams
        b.loft([[(x - .1, y, z - .14), (x + .1, y, z - .14), (x, y, z + .26)] for y, z in top[::2]], 'M_Copper')
    rng = random.Random(5)                                                  # snow lying between the seams
    patches = []
    for p in range(len(seams) - 1):
        melt = int(round(6.5 + 1.5 * math.sin(p * .9) + rng.uniform(-1, 1)))
        patches.append((p, max(4, min(9, melt)), n - 1))                    # crown and back slope, ragged melt line
        if rng.random() < .4:
            patches.append((p, 0, 2))                                       # front eave
    for p, j0, j1 in patches:
        xl, xr = seams[p] + .08, seams[p + 1] - .08
        steps = sorted(set(list(range(j0, j1, 2)) + [j1]))
        rings = []
        for j in steps:
            y, z = top[j]
            t = .05 if (j == j0 and j0 > 0) or (j == j1 and j1 < n - 1) else .32
            rings.append([(xl, y, z - .05), (xl, y, z + t), (xr, y, z + t), (xr, y, z - .05)])
        b.loft(rings, 'M_Snow')

    # hall: stone base, timber upper volume with glass front
    b.span((-29, -16, 0), (12, 16, 4.5), 'M_Stone')
    upper = [(-15.6, 4.5), (15.6, 4.5)] + [(y, roof_z(y) - .45) for y in (15.6, 10, 5, 0, -5, -10, -15.6)]
    hall_mat = lambda k, i: 'M_Glass' if i == len(upper) - 1 else 'M_Timber'
    b.loft([[(x, y, z) for y, z in upper] for x in (-28.6, 11.6)], hall_mat, 'M_Timber')
    col_top = roof_z(-16.3) - .45
    col_x = np.linspace(-28.6, 11.6, 8)
    for x in col_x:                                                         # glulam columns
        b.span((x - .25, -16.65, 0), (x + .25, -15.95, col_top), 'M_Timber')
    for x in (col_x[:-1] + col_x[1:]) * .5:                                 # mullions
        b.span((x - .08, -15.75, 4.5), (x + .08, -15.6, roof_z(-15.7) - .45), 'M_Timber')
    b.span((-28.6, -15.85, 7.4), (11.6, -15.6, 7.7), 'M_Timber')            # transom
    b.span((col_x[2], -16.25, .3), (col_x[4], -15.95, 3.7), 'M_Glass')               # entrance
    b.span((col_x[2] - .6, -18.0, 3.85), (col_x[4] + .6, -16.0, 4.15), 'M_Timber')             # canopy
    b.span((col_x[2] - .6, -18.0, 0), (col_x[4] + .6, -16.0, .3), 'M_Stone')                   # steps
    for x in ((col_x[0] + col_x[1]) * .5, (col_x[5] + col_x[6]) * .5, (col_x[6] + col_x[7]) * .5):
        b.span((x - 1.2, -16.08, 1.9), (x + 1.2, -15.95, 3.5), 'M_Glass')   # stone-level windows
    b.span((-28.72, -11, 5.2), (-28.55, 3, 9.4), 'M_Glass')                 # gable window
    b.span((-28.78, -4.15, 5.2), (-28.55, -3.85, 9.4), 'M_Timber')
    b.span((-28.78, -11, 7.15), (-28.55, 3, 7.45), 'M_Timber')
    for y in (-10, -3, 4, 11):
        b.span((-29.06, y - 1.2, 1.6), (-28.95, y + 1.2, 3.4), 'M_Glass')
    b.span((-19.1, 8.9, 4.5), (-16.9, 11.1, 13.0), 'M_Stone')               # chimney
    b.span((-19.3, 8.7, 13.0), (-16.7, 11.3, 13.25), 'M_Copper')

    # gondola bay
    b.span((12, -16, 0), (29, 16, 1.0), 'M_Stone')
    b.span((12, 15.2, 1.0), (29, 16, 4.5), 'M_Stone')
    b.span((12, 15.3, 4.5), (29, 15.9, roof_z(15.6) - .45), 'M_Timber')
    for x, y in ((17.6, -15.4), (23.2, -15.4), (28.6, -15.4), (28.6, -9.0), (28.6, 9.0)):
        b.span((x - .3, y - .3, 1.0), (x + .3, y + .3, roof_z(y) - .45), 'M_Steel')
    b.span((19.4, -.6, 1.0), (20.6, .6, 6.2), 'M_Steel')                    # bullwheel pillar
    b.cyl((20, 0, 6.2), (20, 0, 6.55), 3.5, 3.5, 12, 'M_Steel', 'M_Rubber')
    b.span((13, -.5, 6.9), (29.5, .5, 7.5), 'M_Steel')                      # carriage beam
    for y in (-3.5, 3.5):
        b.span((13, y - .15, 6.9), (29.5, y + .15, 7.3), 'M_Steel')         # station rails
        b.span((27.9, y - .1, 7.3), (28.1, y + .1, roof_z(y) - .45), 'M_Steel')
        b.span((14.9, y - .1, 7.3), (15.1, y + .1, roof_z(y) - .45), 'M_Steel')
    return b


# ---------------------------------------------------------------- groomer shed and groomer
def groomer_shed():
    """Three open bays on -Y, stone lower walls, timber upper walls, snow-covered low-pitch roof."""
    b = Builder()
    b.span((-19.2, -9.1, 0), (19.2, 9.2, .15), 'M_Stone')
    b.span((-19.2, 8.7, .15), (19.2, 9.2, 2.2), 'M_Stone')
    b.span((-19.15, 8.75, 2.2), (19.15, 9.15, 5.2), 'M_Timber')
    for s in (-1, 1):
        b.span((s * 19.2, -9.1, .15), (s * 18.7, 8.7, 2.2), 'M_Stone')
        b.span((s * 19.15, -9.05, 2.2), (s * 18.75, 8.75, 5.2), 'M_Timber')
        b.loft([[(x, -9.05, 5.2), (x, 9.15, 5.2), (x, 0, 6.85)] for x in (s * 19.15, s * 18.75)], 'M_Timber')
        for y in (-4, 3):
            b.span((s * 19.2, y - 1.1, 3.0), (s * 19.26, y + 1.1, 4.3), 'M_Glass')
        b.span((s * 6.35, -8.3, .15), (s * 6.05, 8.7, 4.6), 'M_Timber')     # bay partitions
    for x in (-18.6, -6.2, 6.2, 18.6):
        b.span((x - .6, -9.3, 0), (x + .6, -8.5, 4.6), 'M_Stone')           # piers
    b.span((-19.2, -9.2, 4.6), (19.2, -8.6, 5.2), 'M_Timber')               # lintel
    for x in (-12.4, 0, 12.4):
        b.span((x - 5.6, -8.95, 4.2), (x + 5.6, -8.55, 4.6), 'M_Steel')     # door roller housings
    for x in np.linspace(-19.0, 19.0, 15):
        b.span((x - .1, -10.0, 4.78), (x + .1, -8.6, 5.0), 'M_Timber')      # rafter tails
    deck = [(-10, 4.95), (0, 6.9), (10, 4.95), (10, 5.2), (0, 7.15), (-10, 5.2)]
    snow = [(-9.7, 5.24), (0, 7.17), (9.7, 5.24), (9.8, 5.6), (0, 7.62), (-9.8, 5.6)]
    b.loft([[(x, y, z) for y, z in deck] for x in (-20.0, 20.0)], 'M_Timber')
    b.loft([[(x, y, z) for y, z in snow] for x in (-19.7, 19.7)], 'M_Snow')
    return b


def groomer():
    """Piste basher, front (+X) blade, rear tiller."""
    b = Builder()
    track = [(-1.75, .25), (-1.45, 0), (1.25, 0), (1.7, .35), (1.62, .75), (1.3, .95), (-1.4, .95), (-1.75, .7)]
    for s in (-1, 1):
        y0, y1 = s * .75, s * 2.1
        b.loft([[(x, y, z) for x, z in track] for y in (y0, y1)], 'M_Rubber')
        for x in np.linspace(-1.2, 1.2, 7):
            b.span((x - .04, min(y0, y1) - .03, .95), (x + .04, max(y0, y1) + .03, 1.0), 'M_Steel')   # grousers
        for x in (-1.2, -.4, .4, 1.2):
            b.cyl((x, y1, .36), (x, y1 + s * .06, .36), .3, .3, 6, 'M_Steel')
        b.cyl((-1.42, y1, .64), (-1.42, y1 + s * .06, .64), .24, .24, 6, 'M_Steel')
        b.box((1.55, s * .6, .6), (.9, .14, .14), 'M_Steel', ry=.25)        # blade push arms
        b.box((-2.0, s * .6, .7), (.8, .12, .12), 'M_Steel', ry=-.5)        # tiller lift arms
        b.box((2.32, s * 2.25, .76), (.5, .06, 1.42), 'M_RedPaint')         # blade wings
        b.box((1.32, s * 1.28, 2.0), (.05, .3, .32), 'M_Rubber')            # mirrors
        b.box((1.5, s * .7, 1.3), (.1, .3, .18), 'M_Steel')                 # head lights
    b.span((-1.6, -.75, .4), (1.5, .75, 1.1), 'M_RedPaint')                 # chassis
    b.span((-1.75, -2.1, 1.02), (1.55, 2.1, 1.1), 'M_RedPaint')             # track covers
    b.span((-1.7, -1.15, 1.1), (-.15, 1.15, 1.8), 'M_RedPaint')             # engine deck
    b.span((-1.6, -.9, 1.8), (-.4, .9, 1.9), 'M_Rubber')
    b.cyl((-1.25, .95, 1.8), (-1.25, .95, 2.55), .07, .07, 6, 'M_Steel')    # exhaust
    b.span((-.15, -1.05, 1.1), (1.5, 1.05, 1.6), 'M_RedPaint')              # cab base
    low = [(-.15, -1.05, 1.6), (1.55, -1.05, 1.6), (1.55, 1.05, 1.6), (-.15, 1.05, 1.6)]
    high = [(0, -.9, 2.55), (1.12, -.9, 2.55), (1.12, .9, 2.55), (0, .9, 2.55)]
    b.loft([low, high], 'M_Glass')
    b.span((-.1, -.97, 2.55), (1.25, .97, 2.67), 'M_RedPaint')              # cab roof
    b.span((1.1, -.8, 2.67), (1.2, .8, 2.78), 'M_Steel')                    # light bar
    b.span((.15, -.08, 2.67), (.31, .08, 2.85), 'M_Net')                    # beacon
    cx, cz = 2.75, .76                                                      # blade (concave to +X)
    angles = [math.radians(a) for a in (120, 150, 180, 210, 240)]
    arc = [(cx + .85 * math.cos(a), cz + .85 * math.sin(a)) for a in angles]
    arc += [(cx + .93 * math.cos(a), cz + .93 * math.sin(a)) for a in reversed(angles)]
    b.loft([[(x, y, z) for x, z in arc] for y in (-2.25, 2.25)], 'M_RedPaint')
    b.cyl((-2.35, -2.2, .38), (-2.35, 2.2, .38), .36, .36, 8, 'M_RedPaint')  # tiller housing
    b.box((-2.78, 0, .12), (.6, 4.4, .05), 'M_Rubber', ry=-.12)             # finisher mat
    b.span((-2.45, -1.6, .72), (-2.25, 1.6, .86), 'M_Steel')
    return b


# ---------------------------------------------------------------- safety netting
def net_post(b, x, foot=True):
    b.cyl((x, 0, 0), (x, 0, 1.94), .035, .03, 6, 'M_RedPaint')
    b.box((x, 0, 1.97), (.09, .09, .06), 'M_Rubber')
    if foot:
        b.cyl((x, 0, 0), (x, 0, .03), .12, .12, 6, 'M_Rubber')


def safety_net_post():
    b = Builder()
    net_post(b, 0)
    return b


def safety_net_section():
    b = Builder()
    for x in (-4.965, 4.965):
        net_post(b, x, foot=False)
    xs = np.linspace(-4.93, 4.93, 6)
    sag = [.07 * (1 - (2 * i / 5 - 1) ** 2) for i in range(6)]
    b.loft([[(x, -.01, .3 + s * .5), (x, .01, .3 + s * .5), (x, .01, 1.86 - s), (x, -.01, 1.86 - s)]
            for x, s in zip(xs, sag)], 'M_Net')
    b.loft([[(x, -.016, 1.85 - s), (x, .016, 1.85 - s), (x, .016, 1.9 - s), (x, -.016, 1.9 - s)]
            for x, s in zip(xs, sag)], 'M_RedPaint')
    return b


# ---------------------------------------------------------------- build
props = []
for letter, seed, height, radius, tiers, sides in (('A', 11, 9.0, 1.75, 11, (7, 8)), ('B', 23, 12.0, 2.25, 13, (6, 7)),
                                                   ('C', 37, 16.0, 2.8, 14, (6, 7))):
    tree = make_object('SM_Conifer_' + letter, conifer(seed, height, radius, tiers, sides), centre_xy=False)
    props.append(tree)
    lod = make_object('SM_Conifer_%s_LOD1' % letter, billboard(max(tree.dimensions.x, tree.dimensions.y), height),
                      centre_xy=False, unit_uv=True)
    props.append(lod)
larch_obj = make_object('SM_Larch_A', larch(51, 12.0, 2.3, 12), centre_xy=False)
props.append(larch_obj)
props.append(make_object('SM_Larch_A_LOD1', billboard(max(larch_obj.dimensions.x, larch_obj.dimensions.y), 12.0,
                                                     'M_LarchNeedles'), centre_xy=False, unit_uv=True))
props.append(make_object('SM_GondolaTower', gondola_tower(), centre_xy=False))
props.append(make_object('SM_GondolaCabin', gondola_cabin()))
props.append(make_object('SM_BaseStation', base_station()))
props.append(make_object('SM_GroomerShed', groomer_shed()))
props.append(make_object('SM_Groomer', groomer()))
props.append(make_object('SM_SafetyNetPost', safety_net_post(), centre_xy=False))
props.append(make_object('SM_SafetyNetSection', safety_net_section()))
assert sorted(o.name for o in props) == sorted(TRI_BUDGET), 'prop list does not match the budget table'
bpy.context.view_layer.update()

# ---------------------------------------------------------------- export, report, re-import check
total_bytes = 0
for obj in props:
    mesh = obj.data
    tris = len(mesh.polygons)
    assert all(len(p.vertices) == 3 for p in mesh.polygons)
    assert tris <= TRI_BUDGET[obj.name], '%s: %d tris over budget %d' % (obj.name, tris, TRI_BUDGET[obj.name])
    min_z = min(v.co.z for v in mesh.vertices)
    assert abs(min_z) < 1e-3, '%s: min Z is %.4f' % (obj.name, min_z)
    assert len(mesh.uv_layers) == 1
    if obj.name.endswith('_LOD1'):
        uvs = np.array([d.uv[:] for d in mesh.uv_layers[0].data])
        assert uvs.min() > -1e-6 and uvs.max() < 1 + 1e-6 and uvs.max() > .999 and uvs.min() < .001
    dims = tuple(obj.dimensions)
    slots = [m.name for m in mesh.materials]
    for o in bpy.data.objects:
        o.select_set(False)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    fbx = str(OUT / (obj.name + '.fbx'))
    bpy.ops.export_scene.fbx(filepath=fbx, use_selection=True, global_scale=1, apply_unit_scale=True,
                             apply_scale_options='FBX_SCALE_UNITS', axis_forward='-Y', axis_up='Z',
                             bake_anim=False, add_leaf_bones=False, mesh_smooth_type='FACE', colors_type='LINEAR')
    total_bytes += Path(fbx).stat().st_size

    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=fbx)
    back = [o for o in bpy.data.objects if o not in before]
    assert len(back) == 1, '%s: expected one object in the FBX, got %d' % (obj.name, len(back))
    bpy.context.view_layer.update()
    corners = np.array([back[0].matrix_world @ Vector(c) for c in back[0].bound_box])
    back_lo, back_dims = corners.min(axis=0), corners.max(axis=0) - corners.min(axis=0)
    assert np.abs(back_dims - np.array(dims)).max() < 2e-3, '%s: re-import dims %s != %s' % (obj.name, back_dims, dims)
    assert abs(back_lo[2]) < 2e-3, '%s: re-import min Z %.4f' % (obj.name, back_lo[2])
    assert len(back[0].data.polygons) == tris, '%s: re-import polygons %d != %d' % (obj.name, len(back[0].data.polygons), tris)
    assert [m.name.split('.')[0] for m in back[0].data.materials] == slots, '%s: re-import material slots differ' % obj.name
    for o in back:
        data = o.data
        bpy.data.objects.remove(o)
        bpy.data.meshes.remove(data)
    for mat in [m for m in bpy.data.materials if m.name not in MATERIAL_COLOURS and m.users == 0]:
        bpy.data.materials.remove(mat)
    print('VENTO_PROP %s tris=%d dims_m=(%.2f, %.2f, %.2f) materials=[%s] open_islands=%d fbx_reimport=ok' % (
        obj.name, tris, dims[0], dims[1], dims[2], ', '.join(slots), obj['open_islands']))
print('VENTO_PROPS_TOTAL count=%d fbx_bytes=%d folder=%s' % (len(props), total_bytes, OUT))

# ---------------------------------------------------------------- previews (Blender renders)
marker_mat = make_material('M_ScaleMarker', (0.05, 0.25, 0.95, 1))
ground_mat = make_material('M_PreviewGround', (0.86, 0.88, 0.9, 1))
hb = Builder()
hb.span((-.15, -.1, 0), (.15, .1, .85), 'M_Rubber')
hb.span((-.23, -.13, .85), (.23, .13, 1.5), 'M_Rubber')
hb.span((-.11, -.11, 1.55), (.11, .11, 1.8), 'M_Rubber')
human = make_object('PreviewHuman180cm', hb)
human.data.materials[0] = marker_mat
gb = Builder()
gb.add([(-600, -600, 0), (600, -600, 0), (600, 600, 0), (-600, 600, 0)], [(0, 1, 2, 3)], 'M_Snow')
ground = make_object('PreviewGround', gb)
ground.data.materials[0] = ground_mat

world = bpy.data.worlds.new('PreviewWorld')
world.color = (0.9, 0.92, 0.95)
scene.world = world
cam = bpy.data.objects.new('PreviewCam', bpy.data.cameras.new('PreviewCam'))
scene.collection.objects.link(cam)
scene.camera = cam
cam.data.clip_start, cam.data.clip_end = .1, 3000
scene.render.engine = 'BLENDER_WORKBENCH'
scene.display.shading.light = 'STUDIO'
scene.display.shading.color_type = 'MATERIAL'
scene.display.shading.show_shadows = True
scene.display.shading.shadow_intensity = .45
scene.display.shading.show_cavity = True
scene.display.light_direction = Vector((.45, .35, .82)).normalized()
scene.view_settings.view_transform = 'Standard'
scene.render.image_settings.file_format = 'PNG'
scene.render.resolution_percentage = 100


def render_tile(index, width, height, placements, human_at, view_dir, lens=60.0, zoom=1.0):
    for o in props + [human, ground]:
        o.hide_render = True
    shown = []
    for name, (x, y), rz in placements:
        o = bpy.data.objects[name]
        o.location, o.rotation_euler, o.hide_render = (x, y, 0), (0, 0, rz), False
        shown.append(o)
    human.location, human.hide_render = (human_at[0], human_at[1], 0), False
    bpy.context.view_layer.update()
    pts = np.array([o.matrix_world @ Vector(c) for o in shown + [human] for c in o.bound_box])
    centre = (pts.min(axis=0) + pts.max(axis=0)) * .5
    radius = float(np.linalg.norm(pts - centre, axis=1).max())
    fov = 2 * math.atan(18.0 * min(width, height) / max(width, height) / lens)
    direction = Vector(view_dir).normalized()
    cam.data.lens = lens
    cam.location = Vector(centre) + direction * (radius / math.sin(fov * .5) * .86 / zoom)
    cam.rotation_euler = (-direction).to_track_quat('-Z', 'Y').to_euler()
    scene.render.resolution_x, scene.render.resolution_y = width, height
    path = str(SCRATCH / ('vento_props_tile_%d.png' % index))
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return path, width, height


TILES = (
    # row 0 (top): base station | conifers and LOD planes | gondola tower
    (0, 960, 540, [('SM_BaseStation', (0, 0), 0)], (22, -24), (.55, -1, .42), 1.12),
    (0, 480, 540, [('SM_Conifer_A', (-8, 0), 0), ('SM_Conifer_B', (-1, 0), 0), ('SM_Conifer_C', (7, 0), 0),
                   ('SM_Conifer_A_LOD1', (-7, 12), .5), ('SM_Conifer_B_LOD1', (0, 12), .5),
                   ('SM_Conifer_C_LOD1', (8, 12), .5), ('SM_Larch_A', (14.5, 0), 0),
                   ('SM_Larch_A_LOD1', (16, 12), .5)], (-4.5, -1.5), (-.25, -1, .22), 1.0),
    (0, 480, 540, [('SM_GondolaTower', (0, 0), 0)], (2.5, -2.5), (.75, -1, .12), 1.0),
    # row 1 (bottom): groomer shed | groomer | cabin | net section and post
    (1, 640, 540, [('SM_GroomerShed', (0, 0), 0)], (0, -13), (.5, -1, .38), 1.1),
    (1, 480, 540, [('SM_Groomer', (0, 0), 0)], (3.6, 1.6), (.38, -1, .32), 1.05),
    (1, 400, 540, [('SM_GondolaCabin', (0, 0), 0)], (2.1, .6), (.7, -1, .25), 1.0),
    (1, 400, 540, [('SM_SafetyNetSection', (0, 0), 0), ('SM_SafetyNetPost', (-2, -2.5), 0)], (1, -2.5), (.9, -1, .3), 1.1),
)
sheet = np.ones((1080, 1920, 4), np.float32)
cursor = [0, 0]
for index, (row, width, height, placements, human_at, view_dir, zoom) in enumerate(TILES):
    path, w, h = render_tile(index, width, height, placements, human_at, view_dir, zoom=zoom)
    image = bpy.data.images.load(path)
    pixels = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(pixels)
    y0 = 540 if row == 0 else 0                     # image rows run bottom-up
    sheet[y0:y0 + h, cursor[row]:cursor[row] + w] = pixels.reshape(h, w, 4)
    sheet[y0:y0 + h, cursor[row]:cursor[row] + 2] = (.3, .3, .3, 1)
    cursor[row] += w
    bpy.data.images.remove(image)
assert cursor == [1920, 1920]
sheet[538:542] = (.3, .3, .3, 1)
out_image = bpy.data.images.new('VentoPropsSheet', 1920, 1080, alpha=False)
out_image.pixels.foreach_set(sheet.ravel())
out_image.filepath_raw = str(OUT / SHEET_NAME)
out_image.file_format = 'PNG'
out_image.save()
print('VENTO_PROPS_PREVIEW %s (Blender Workbench contact sheet, blue figure = 1.8 m)' % out_image.filepath_raw)

# forest preview: conifers on a gentle slope with a 30 m corridor, low warm sun, skier eye height
for o in props + [human, ground]:
    o.location, o.rotation_euler, o.hide_render = (0, 0, 0), (0, 0, 0), True
SLOPE = -.11
height_at = lambda x, y: SLOPE * x + .012 * y
fb = Builder()
corners = [(-150, -400), (700, -400), (700, 400), (-150, 400)]
fb.add([(x, y, height_at(x, y)) for x, y in corners], [(0, 1, 2, 3)], 'M_Snow')
slope_mesh = bpy.data.meshes.new('PreviewSlope')
slope_mesh.from_pydata(fb.v, [], fb.f)
slope_mesh.materials.append(MATS['M_Snow'])
slope = bpy.data.objects.new('PreviewSlope', slope_mesh)
scene.collection.objects.link(slope)

rng = random.Random(77)
placed = []
tree_meshes = [bpy.data.objects['SM_Conifer_' + c].data for c in 'ABC'] + [larch_obj.data]
attempts = 0
while len(placed) < 800 and attempts < 200000:
    attempts += 1
    x, y = rng.uniform(6, 260), rng.uniform(17.5, 75) * rng.choice((-1, 1))
    if any((x - px) ** 2 + (y - py) ** 2 < 3.2 ** 2 for px, py in placed):
        continue
    placed.append((x, y))
    inst = bpy.data.objects.new('ForestTree%03d' % len(placed), rng.choices(tree_meshes, (3, 4, 3, 2.5))[0])
    inst.location = (x, y, height_at(x, y) - .1)
    inst.rotation_euler = (0, 0, rng.uniform(0, TAU))
    inst.scale = (rng.uniform(.8, 1.2),) * 3
    scene.collection.objects.link(inst)
human.hide_render = False
human.location = (38, -6, height_at(38, -6))

sun_data = bpy.data.lights.new('PreviewSun', 'SUN')
sun_data.energy, sun_data.color, sun_data.angle = 6.0, (1.0, .6, .3), math.radians(2)
sun = bpy.data.objects.new('PreviewSun', sun_data)
sun.rotation_euler = Vector((.45, 1.0, -.26)).to_track_quat('-Z', 'Y').to_euler()
scene.collection.objects.link(sun)
cam.data.lens = 26
cam.location = (0, 1.5, height_at(0, 1.5) + 1.7)
target = Vector((160, 3, height_at(160, 3) + 9))
cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
scene.render.resolution_x, scene.render.resolution_y = 1920, 1080
scene.render.filepath = str(OUT / FOREST_NAME)

forest_engine = 'BLENDER_WORKBENCH'
if '--forest-workbench' not in sys.argv:
    for engine in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
        try:
            scene.render.engine = engine
            forest_engine = engine
            break
        except TypeError:
            continue
if forest_engine != 'BLENDER_WORKBENCH':
    sky = (.42, .58, .9, 1)
    tree = world.node_tree
    if tree is None or not tree.nodes:
        try:
            world.use_nodes = True
        except Exception:
            pass
        tree = world.node_tree
    background = next((n for n in tree.nodes if n.type == 'BACKGROUND'), None) if tree else None
    if background is None and tree is not None:
        background = tree.nodes.new('ShaderNodeBackground')
        tree.links.new(background.outputs[0], tree.nodes.new('ShaderNodeOutputWorld').inputs[0])
    if background is not None:
        background.inputs[0].default_value = sky
        background.inputs[1].default_value = .5
    world.color = sky[:3]
    try:
        scene.eevee.taa_render_samples = 24
    except Exception:
        pass
else:
    scene.display.light_direction = Vector((-.45, -1.0, .35)).normalized()
bpy.ops.render.render(write_still=True)
print('VENTO_PROPS_FOREST_PREVIEW %s engine=%s trees=%d (Blender render)' % (scene.render.filepath, forest_engine, len(placed)))
