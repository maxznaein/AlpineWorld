"""Vento snow kit. Run from project root in background Blender 5.3.
-- build [family] | verify | preview 1..6 [detail|crest|tracks|lineup|shelf]
See snow_look_spec.md for launch, placement and shading.
"""

import json
import random
import sys
from functools import lru_cache
from math import cos, sin, exp, pi, sqrt, radians
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree

OUT = Path(__file__).resolve().parents[1] / "SourceArt/Vento/SnowKit"
ROCKS = OUT.parent / "Rocks"
FAMILIES = dict(
    Drift_Long=4,
    Drift_Mound=4,
    BankPiste=4,
    TreeWell=3,
    RockSnowCap=4,
    SnowShelf=3,
    SastrugiPatch=3,
    Cornice=2,
    SnowChunks=1,
    SkiTrackStrip=3,
)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = "METRIC"


def read(path):
    bpy.ops.object.select_all(action="DESELECT")
    bpy.ops.import_scene.fbx(filepath=str(path), use_custom_normals=True)
    (ob,) = bpy.context.selected_objects
    return ob


def rock(i):
    return read(ROCKS / f"SM_VentoRock_{'ABCD'[i]}.fbx")


def smooth(t):
    u = max(0, min(t, 1))
    return u * u * (3 - 2 * u)


def bell(t):
    return exp(-t * t)


def n(x, y, seed, octaves=4):
    return noise.fractal((x + 12.7 * seed, y, seed * 2.13), 0.79, 2.08, octaves)


@lru_cache(None)
def ico(level):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=level, radius=1)
    bm.verts.index_update()
    verts = [v.co[:] for v in bm.verts]
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return verts, faces


class Sculpt:
    def __init__(self, i, lod):
        self.i = i
        self.lod = lod
        self.verts, self.faces = [], []

    def grid(self, nx, ny, point, wrap=False, caps=True):
        # Regular rings along X, optionally cyclic around the section.
        base = len(self.verts)
        stride = ny if wrap else ny + 1
        for a in range(nx + 1):
            for b in range(stride):
                self.verts.append(point(2 * a / nx - 1, 2 * b / ny - 1))
        for a in range(nx):
            for b in range(ny):
                p = base + a * stride + b
                q = p + 1 if b + 1 < stride else p + 1 - stride
                if (a + b) % 2:
                    self.faces.extend(((p, p + stride, q), (q, p + stride, q + stride)))
                else:
                    self.faces.extend(((p, p + stride, q + stride), (p, q + stride, q)))
        if wrap and caps:
            for start, reverse in ((base, False), (base + nx * stride, True)):
                end = len(self.verts)
                self.verts.append(tuple(np.mean(self.verts[start : start + stride], axis=0)))
                for j in range(stride):
                    p, q = start + j, start + (j + 1) % stride
                    self.faces.append((end, q, p) if reverse else (end, p, q))

    def clod(self, pos, radii, seed, level, cut):
        # Compress onto oblique fracture planes. Keep freshly tumbled faces rounder.
        points, faces = ico(level)
        base = len(self.verts)
        a = seed * 7.11
        for x, y, z in points:
            d = x * 0.78 + y * 0.32 - z * 0.53
            k = 1 + 0.15 * n(x * 1.4 + z, y * 1.8, seed, 3) - cut * max(0, d - 0.58)
            u, v, w = [
                max(-1 + cut * 0.23, min(1 - cut * 0.23, t * k)) * r for t, r in zip((x, y, z), radii)
            ]
            self.verts.append(
                (
                    pos[0] + u * cos(a) - v * sin(a),
                    pos[1] + v * cos(a) + u * sin(a),
                    pos[2] + w + 0.13 * v,
                )
            )
        self.faces.extend(tuple(base + j for j in f) for f in faces)

    def Drift_Long(self):
        i = self.i
        length, width, h = [(6, 2.35, 0.47), (8.5, 3.6, 0.72), (11, 3.1, 0.61), (14, 4.4, 1.04)][i]

        def surface(u, v):
            x = length * 0.5 * u
            envelope = smooth((1 - abs(u)) / 0.38)
            bend = 0.165 * sin(4 * u + i) + 0.098 * n(0.31 * x, 2, i, 2) + 0.024 * n(1.52 * x, v * 3, i)
            lip = 0.34 + bend
            y = 0.5 * width * (v + bend * 0.55)
            d = (v - lip) / (1 - lip if v > lip else 1 + lip)
            # Extended fetch, scoured flutes and a tight roll onto the lee slope.
            if d < 0:
                p = (1 + d) ** 1.65 * (1 - 0.62 * d)
                p += 0.035 * n(x * 0.7, v * 8, 2 + i) * smooth(-d * 6) * smooth((d + 1) * 4)
            else:
                p = (1 - smooth(d**0.54)) * (1 - 0.19 * sin(pi * d))
            scallop = 0.84 + 0.14 * sin(4 * u + 2 * i) + 0.16 * n(0.29 * x, 1.6 * v, i, 3)
            z = h * envelope * p * scallop
            z += envelope * (0.019 * n(1.8 * x, 3 * y, i) + 0.008 * n(x * 5, y * 7, i + 3))
            return x, y, z - 0.026

        self.grid([184, 130, 88][self.lod], [72, 48, 30][self.lod], surface)

    def Drift_Mound(self):
        i = self.i
        l, w, h = [(1, 0.81, 0.21), (1.85, 1.29, 0.37), (2.9, 2.3, 0.54), (4, 2.68, 0.75)][i]

        def surface(u, v):
            x, y = 0.5 * l * u, 0.5 * w * v
            r = ((u + 0.11 * sin(v * 3 + i)) ** 2 + (v + 0.09 * sin(4 * u)) ** 2) ** 0.5
            r += 0.115 * n(1.7 * u, 1.7 * v, i)
            p = (0.94 + 0.12 * sin(4 * v + i) + 0.09 * n(3 * u, 3 * v, i + 3)) * smooth(1.13 - 1.18 * r)
            z = (h * p + 0.012 * n(7 * x, 7 * y, i)) * smooth((1 - max(abs(u), abs(v))) * 7)
            return x, y, z - 0.016

        size = [98, 68, 44][self.lod]
        self.grid(size, size, surface)

    def BankPiste(self):
        i = self.i

        def surface(u, v):
            x = u * 2
            a = smooth((0.955 - abs(u)) / 0.16)
            # C starts, D ends. At joins the final 9 cm share a fixed profile.
            fade = smooth((1 + (u if i == 2 else -u)) / 0.57) if i >= 2 else 1
            d = v + a * (0.085 * sin(x * 4 + i) + 0.104 * n(2 * x, v, i))
            p = smooth((1 - abs(d)) / 0.84)
            h = 0.255 + a * (0.065 * sin(4 * x + i) + 0.084 * n(2 * x, 1, i) + 0.046 * i)
            grit = 0.049 * n(x * 6, v * 4, i) + 0.031 * n(16 * x, 10 * v, i + 2)
            return (
                x,
                v * 0.68,
                fade
                * (
                    p * h
                    + (grit * a + 0.032 * n(max(0, 1.91 - abs(x)) * 7, v * 4, 52) * (1 - a))
                    * smooth((1 - abs(v)) * 3)
                )
                - 0.022,
            )

        self.grid([136, 92, 52][self.lod], 44, surface)
        rng = random.Random(411 + i)
        for j in range([117, 77, 44][self.lod]):
            u = rng.uniform(-0.66 if i == 2 else -0.94, 0.66 if i == 3 else 0.94)
            v = rng.uniform(-0.77, 0.77)
            x, y, z = surface(u, v)
            r = rng.uniform(0.045, 0.106) if j < 28 else rng.uniform(0.012, 0.048)
            self.clod(
                (x, y, z - 0.31 * r),
                (r, 0.81 * r, 0.75 * r),
                i * 120 + j + 1,
                2 if j < [52, 28, 14][self.lod] else 1,
                0.94,
            )

    def TreeWell(self):
        i = self.i

        def surface(u, v):
            # Increasing radius then CCW angle. Leave the central shaft open.
            t, a = 0.5 * (u + 1), pi * v
            r = 0.102 + (1.17 + i * 0.32) * t
            x, y = r * cos(a), r * sin(a)
            d = t - 0.08 * n(x, y, i) - 0.045 * sin(a * 3 + i)
            wind = 0.33 + 0.122 * cos(a + i * 2) + 0.095 * n(x * 2, y * 2, i + 3)
            rim = smooth((d - 0.035) / 0.29) * smooth((1 - d) / 0.69)
            z = rim * wind - 0.135 * smooth(1 - 6 * t) + 0.017 * n(x * 6, y * 6, i)
            return x * (1 + 0.13 * i), y, z - 0.025

        self.grid([77, 54, 34][self.lod], [160, 112, 74][self.lod], surface, True, False)

    def RockSnowCap(self):
        i = self.i
        ob = rock(i)
        pts = [ob.matrix_world @ v.co for v in ob.data.vertices]
        tree = BVHTree.FromPolygons(pts, [p.vertices[:] for p in ob.data.polygons])
        bpy.data.objects.remove(ob, do_unlink=True)
        centre = Vector(np.mean(pts, axis=0))
        depth = [0.21, 0.15, 0.245, 0.18][i]

        def surface(u, v):
            # Trace from the rock interior, round the fringe back into the rock.
            t, a = 0.5 * (u + 1), pi * v
            theta = 0.014 + t * (
                1.33 + 0.18 * cos(3 * a + i) + 0.23 * sin(a + i) + 0.13 * n(cos(a), sin(a), i)
            )
            direction = Vector((sin(theta) * cos(a), sin(theta) * sin(a), cos(theta)))
            hit = tree.ray_cast(centre, direction)[0]
            x, y, z = hit
            over = smooth((t - 0.72) / 0.28)
            offset = 0.063 + 0.048 * n(x * 2, y * 2, i) - 0.164 * over
            lift = depth * (1 + 0.21 * n(1.6 * x, y * 1.6, i)) + 0.012 * n(8 * x, y * 8, i)
            return hit + direction * offset + Vector((0, 0, lift * (1 - over) - 0.085 * over))

        nx, ny = [(78, 152), (52, 108), (36, 76)][self.lod]
        self.grid(nx, ny, surface, True)
        # Diffuse rock facets into the blanket without flattening the rolled edge.
        rings = np.array(self.verts[:-2]).reshape(nx + 1, ny, 3)
        for _ in range([28, 14, 7][self.lod]):
            rings[1:-1] = 0.36 * rings[1:-1] + 0.16 * (
                rings[2:]
                + rings[:-2]
                + np.roll(rings[1:-1], 1, axis=1)
                + np.roll(rings[1:-1], -1, axis=1)
            )
        self.verts[:-2] = rings.reshape(-1, 3).tolist()

    def SnowShelf(self, cornice=False):
        i = self.i
        l = 10 if cornice else (3, 4.5, 6)[i]
        w = (2.1, 2.82)[i] if cornice else (0.63, 0.82, 1.06)[i]
        # Section in YZ, from the buried heel over the crown and back under.
        sections = [
            (-0.69, -0.045),
            (-0.57, 0.066),
            (-0.29, 0.16),
            (0.06, 0.227),
            (0.32, 0.215),
            (0.49, 0.166),
            (0.55, 0.096),
            (0.52, 0.003),
            (0.45, -0.078),
            (0.34, -0.101),
            (0.225, -0.056),
            (0.08, -0.088),
            (-0.16, -0.235),
            (-0.46, -0.196),
        ]
        if cornice:
            sections[5:10] = [
                (0.55, 0.191),
                (0.64, 0.158),
                (0.58, 0.098),
                (0.42, 0.031),
                (0.30, -0.067),
            ]

        def surface(u, v):
            s = (v + 1) * 0.5 * len(sections)
            j = int(s)
            k = s - j
            a, b, c, d = (sections[q % len(sections)] for q in range(j - 1, j + 3))
            y, z = [
                0.5
                * (
                    2 * h
                    + (m - g) * k
                    + (2 * g - 5 * h + 4 * m - o) * k * k
                    + (3 * (h - m) + o - g) * k**3
                )
                for g, h, m, o in zip(a, b, c, d)
            ]
            x = 0.5 * l * u
            taper = 0.06 + 0.94 * sqrt(max(0, 1 - u**8))
            f = n(2 * x / w, y, i)
            amount = smooth(y + 0.65)
            y += amount * (0.136 * f + 0.061 * sin(7 * u + i))
            z += (0.072 * f + 0.022 * n(6 * x / w, y * 5, i) + 0.04 * sin(5 * u + i)) * amount
            return x, w * (y * taper - 0.31 * (1 - taper)), w * z * taper

        self.grid([180, 128, 86][self.lod], [70, 42, 28][self.lod], surface, True)

    def Cornice(self):
        self.SnowShelf(True)

    def SastrugiPatch(self):
        i = self.i
        rng = random.Random(81 + i)
        tongues = [
            (
                rng.uniform(-1.82, 1.82),
                rng.uniform(-2.44, 2.44),
                rng.uniform(0.55, 1.88),
                rng.uniform(0.22, 0.61),
                rng.uniform(0.051, 0.183),
            )
            for _ in range(28)
        ]

        def surface(u, v):
            x, y = 3 * u, 3 * v
            s = y + 0.096 * sin(2 * x + i) + 0.097 * n(0.78 * x, 1.25 * y, i)
            z = 0.046 + 0.027 * n(x, y * 2, i) + 0.012 * n(4 * x, 8 * y, i)
            for a, b, l, w, h in tongues:
                if abs(x - a) > l or abs(s - b) > w:
                    continue
                d = (s - b) / w
                z += h * (1 - ((x - a) / l) ** 2) ** 2 * smooth(1 - abs(d) * (3.4 if d < 0 else 1))
            return x, y, z * smooth((1 - max(abs(u), abs(v))) * 5) - 0.023

        self.grid([99, 72, 49][self.lod], [148, 108, 76][self.lod], surface)

    def SnowChunks(self):
        rng = random.Random(919)
        for j in range(12):
            x, y = (j % 4 - 1.5) * 0.40 + rng.uniform(-0.115, 0.115), (j // 4 - 1) * 0.39 + rng.uniform(
                -0.1, 0.1
            )
            r = rng.uniform(0.055, 0.172)
            cut = 0.95 if j % 3 else 0.12
            self.clod(
                (x, y, 0.48 * r),
                (r, r * (1 - 0.24 * cut), r * (1 - 0.31 * cut)),
                j + 61,
                [4, 3, 3][self.lod] if j < 6 else [4, 4, 3][self.lod],
                cut,
            )

    def SkiTrackStrip(self):
        i = self.i

        def surface(u, v):
            x = u * 10
            offset = (0.88 * u * u, 1.18 * sin(3 * u), -1.64 * u * u)[i]
            y = v * 0.56
            # Low packed bed with twin troughs and displaced snow on both sides.
            d = abs(y) - 0.185 - 0.009 * sin(x * 1.7 + i)
            rough = n(x * 7, y * 22, i)
            side = 0.033 if d > 0 else 0.021
            z = (
                0.016
                - 0.015 * bell((d / 0.054) ** 2)
                + (side + 0.014 * rough) * bell((abs(d) - 0.074) / 0.025)
            )
            z += 0.003 * n(x * 2, 14 * y, i)
            z *= smooth((1 - abs(v)) / 0.42) * smooth((1 - abs(u)) / 0.069)
            return x, y + offset, z - 0.003

        self.grid([268, 188, 112][self.lod], [54, 44, 34][self.lod], surface)


def create_mesh(name, sculpt, mat):
    me = bpy.data.meshes.new(name)
    me.from_pydata(sculpt.verts, [], sculpt.faces)
    assert not me.validate(), name
    me.update()
    me.materials.append(mat)
    me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), dtype=bool))
    # Absolute metre box projection. XY on terrain, switch planes on steep returns.
    uv = me.uv_layers.new(name="UV0")
    f = np.asarray(sculpt.faces)
    pts = np.asarray(sculpt.verts)[f]
    normals = np.cross(pts[:, 1] - pts[:, 0], pts[:, 2] - pts[:, 0])
    axis = abs(normals).argmax(1)
    coords = np.take_along_axis(pts, np.array([[1, 2], [2, 0], [0, 1]])[axis, None, :], axis=2)
    uv.data.foreach_set("uv", coords.astype("f").ravel())
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def assets(family=None):
    for kind, count in FAMILIES.items():
        if family and kind != family:
            continue
        for i in range(count):
            name = "SM_" + kind + ("_" + "ABCD"[i] if count > 1 else "")
            for lod in range(3):
                yield kind, i, lod, name + (f"_LOD{lod}" if lod else "")


def build(family=None):
    if family is not None and family not in FAMILIES:
        raise ValueError(f"Unknown family {family}. Choose from {', '.join(FAMILIES)}")
    reset()
    mat = bpy.data.materials.new("M_Snow")
    for kind, i, lod, name in assets(family):
        sculpt = Sculpt(i, lod)
        getattr(sculpt, kind)()
        ob = create_mesh(name, sculpt, mat)
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        assert 2000 <= len(sculpt.faces) <= 30000, (name, len(sculpt.faces))
        bpy.ops.export_scene.fbx(
            filepath=str(OUT / (name + ".fbx")),
            use_selection=True,
            global_scale=1,
            apply_scale_options="FBX_SCALE_ALL",
            axis_forward="Y",
            axis_up="Z",
            mesh_smooth_type="FACE",
            bake_anim=False,
            add_leaf_bones=False,
        )
        print("BUILT", name, len(sculpt.faces), flush=True)
        bpy.data.objects.remove(ob, do_unlink=True)
        bpy.data.meshes.remove(bpy.data.meshes[name])


def verify():
    reset()
    records = {}
    previous = 30001
    joint = None
    for kind, i, lod, name in assets():
        path = OUT / (name + ".fbx")
        ob = read(path)
        me = ob.data
        assert len(me.materials) == 1 and me.materials[0].name == "M_Snow", name
        assert len(me.uv_layers) == 1 and me.uv_layers[0].name == "UV0", name
        assert np.allclose(np.array(ob.matrix_world), np.eye(4), atol=1e-5), name
        count = len(me.polygons)
        assert lod == 0 or count < previous, name
        previous = count
        assert len(me.loops) == 3 * count and 2000 <= count <= 30000, name
        xyz = np.empty(len(me.vertices) * 3, dtype="f")
        me.vertices.foreach_get("co", xyz)
        xyz = xyz.reshape(-1, 3)
        indices = np.empty(count * 3, dtype="i")
        me.loops.foreach_get("vertex_index", indices)
        pts = xyz[indices].reshape(-1, 3, 3)
        normals = np.cross(pts[:, 1] - pts[:, 0], pts[:, 2] - pts[:, 0])
        assert np.min(np.linalg.norm(normals, axis=1)) > 1e-10, name
        coords = np.empty(count * 6, dtype="f")
        me.uv_layers[0].data.foreach_get("uv", coords)
        uv = coords.reshape(-1, 3, 2)
        a, b = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]
        areas = abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0])
        assert np.allclose(areas, abs(normals).max(1), atol=2e-6), name
        if kind == "BankPiste":
            for end in (-2, 2):
                edge = xyz[xyz[:, 0] == end]
                edge = edge[edge[:, 1].argsort()]
                if (i, end) in [(2, -2), (3, 2)]:
                    assert max(edge[:, 2]) < 0
                    continue
                assert len(edge) == 45, name
                if joint is None:
                    joint = edge
                assert np.allclose(joint[:, 1:], edge[:, 1:], atol=1e-6), name
        lo, hi = xyz.min(0), xyz.max(0)
        records[name] = dict(
            tris=count,
            extent_m=np.round((hi - lo).astype(float), 4).tolist(),
            z_m=[round(float(z), 4) for z in (lo[2], hi[2])],
        )
        mat = me.materials[0]
        bpy.data.objects.remove(ob, do_unlink=True)
        bpy.data.meshes.remove(me)
        bpy.data.materials.remove(mat)
    (OUT / "stats.json").write_text(json.dumps(records, indent=2) + "\n")
    print("VERIFIED", len(records), "FBXs")


def preview_material(stone, stage):
    mat = bpy.data.materials.new("Limestone" if stone else "Snow")
    tree = mat.node_tree
    create = tree.nodes.new
    link = tree.links.new
    bsdf = tree.nodes.get("Principled BSDF")
    ins = bsdf.inputs
    position = create("ShaderNodeNewGeometry").outputs["Position"]

    def texture(scale, detail=3):
        tex = create("ShaderNodeTexNoise")
        link(position, tex.inputs["Vector"])
        tex.inputs["Scale"].default_value = scale
        tex.inputs["Detail"].default_value = detail
        return tex.outputs["Fac"]

    def bump(height, strength, distance, prev=None):
        node = create("ShaderNodeBump")
        link(height, node.inputs["Height"])
        if prev is not None:
            link(prev, node.inputs["Normal"])
        node.inputs["Strength"].default_value = strength
        node.inputs["Distance"].default_value = distance
        return node.outputs["Normal"]

    def ramp(fac, stops):
        node = create("ShaderNodeValToRGB")
        link(fac, node.inputs[0])
        for e, (p, rgb) in zip(node.color_ramp.elements, stops):
            e.position = p
            e.color = (*rgb, 1)
        return node.outputs[0]

    if stone:
        link(
            ramp(texture(4, 8), [(0.29, (0.018, 0.014, 0.013)), (0.7, (0.34, 0.31, 0.25))]),
            ins["Base Color"],
        )
        link(bump(texture(36, 6), 0.64, 0.046, bump(texture(7, 5), 0.7, 0.095)), ins["Normal"])
        ins["Roughness"].default_value = 0.81
    else:
        ins["Base Color"].default_value = (0.82, 0.855, 0.90, 1)
        ins["Roughness"].default_value = 0.64
        ins["IOR"].default_value = 1.31
        ins["Subsurface Weight"].default_value = 0.12
        ins["Subsurface Radius"].default_value = (0.44, 0.74, 1)
        ins["Subsurface Scale"].default_value = 0.028
        link(bump(texture(41, 4), 0.38, 0.006, bump(texture(5), 0.27, 0.019)), ins["Normal"])
        if stage >= 3:
            fine = bump(texture(73, 2), 0.68, 0.011, bump(texture(9, 4), 0.46, 0.028))
            link(fine, ins["Normal"])
            link(
                ramp(texture(90, 2), [(0.28, (0.56, 0.615, 0.75)), (0.69, (0.95, 0.955, 0.975))]),
                ins["Base Color"],
            )
            if stage >= 4:
                mid = bump(texture(11, 3), 0.58, 0.021)
                link(bump(texture(89, 2), 0.45, 0.007, mid), ins["Normal"])
                link(
                    ramp(texture(51, 3), [(0.24, (0.655, 0.713, 0.8)), (0.71, (0.96, 0.965, 0.97))]),
                    ins["Base Color"],
                )
            cells = create("ShaderNodeTexVoronoi")
            link(position, cells.inputs["Vector"])
            cells.inputs["Scale"].default_value = 32 if stage == 3 else (18 if stage == 4 else 25)
            stars = ramp(cells.outputs["Distance"], [(0.018, (1, 0.96, 0.92)), (0.105, (0, 0, 0))])
            if stage >= 4:
                dot = create("ShaderNodeVectorMath")
                dot.operation = "DOT_PRODUCT"
                dot.inputs[1].default_value = (-0.91, 0.26, 0.35)
                link(create("ShaderNodeNewGeometry").outputs["Normal"], dot.inputs[0])
                gate = create("ShaderNodeMath")
                gate.operation = "MULTIPLY"
                gate.use_clamp = True
                link(dot.outputs["Value"], gate.inputs[0])
                link(stars, gate.inputs[1])
                stars = gate.outputs[0]
            if stage < 5:
                link(stars, ins["Emission Color"])
                ins["Emission Strength"].default_value = 5 if stage == 3 else 17
            else:
                # A direct-light glint proxy for comparison, no glow in shadow.
                gain = create("ShaderNodeMath")
                gain.operation = "MULTIPLY"
                gain.inputs[1].default_value = 12
                link(stars, gain.inputs[0])
                glint = create("ShaderNodeBsdfDiffuse")
                link(gain.outputs[0], glint.inputs["Color"])
                add = create("ShaderNodeAddShader")
                link(glint.outputs[0], add.inputs[0])
                link(bsdf.outputs[0], add.inputs[1])
                link(add.outputs[0], tree.nodes.get("Material Output").inputs[0])
    return mat


def preview(stage, view="field"):
    if stage not in range(1, 7):
        raise ValueError("Choose a pass from 1 through 6")
    reset()
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 12
    sc.cycles.max_bounces = 3
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 960, 540, 100
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Medium High Contrast"
    sc.view_settings.exposure = 0.58
    sc.world = bpy.data.worlds.new("Blue sky")
    if stage == 1:
        sc.world.color = (0.32, 0.49, 0.83)
    else:
        bg = sc.world.node_tree.nodes.get("Background")
        bg.inputs["Color"].default_value = (0.24, 0.425, 0.92, 1)
        bg.inputs["Strength"].default_value = 0.68
    bpy.ops.object.light_add(type="SUN")
    sun = bpy.context.object
    sun.data.energy = 9.4
    if stage >= 2:
        sun.data.energy = 7.3
        sc.view_settings.exposure = 0.26
    if stage >= 3:
        bg.inputs["Strength"].default_value = 0.415
        sun.data.energy = 7.9
        sc.view_settings.exposure = 0.35
    sun.data.color = (1, 0.85, 0.71)
    sun.data.angle = radians(1.2)
    sun.rotation_euler = (
        Vector((-1, 0.46 if stage == 1 else (-0.18 if stage == 2 else 0.21), 0.39))
        .to_track_quat("Z", "Y")
        .to_euler()
    )
    snow = preview_material(False, stage)
    stone = preview_material(True, stage)

    def place(ob, x, y, angle, s, mat, z=0):
        ob.data.materials[0] = mat
        ob.location = (x, y, z)
        ob.rotation_euler.z = angle
        ob.scale = (s, s, s)

    def load(name, x, y, angle=0, s=1, z=0):
        place(read(OUT / ("SM_" + name + ".fbx")), x, y, angle, s, snow, z)

    def boulder(i, x, y, a, s):
        z = -0.18 * s if stage >= 5 else 0
        place(rock(i), x, y, a, s, stone, z)
        load("RockSnowCap_" + "ABCD"[i], x, y, a, s, z)

    bpy.ops.mesh.primitive_plane_add(size=220)
    bpy.context.object.data.materials.append(snow)
    for j in range(7):
        load(
            "Drift_Long_" + "DBCA"[j % 4],
            j * 5 - 14,
            (9 if stage == 1 else 14) + j % 3,
            3.1 + 0.11 * j,
            2 + j % 3 if stage == 1 else 1.55 + j % 2,
        )
    load("Drift_Long_B", -1.8, 2.35, 3.36)
    load("Drift_Long_D", 4, 4.8, 2.82)
    load("Drift_Long_A", -3.3, 0.83, 2.92)
    load("Drift_Mound_B", 1.62, 0.24, 0.1)
    load("Drift_Mound_C", 2.6, 1.81, -0.41)
    load("Drift_Mound_A", 0.1, 0.59)
    boulder(0, 1, 0.94, 0.23, 0.86)
    boulder(3, 2.65, 0.72, -1.1, 0.38)
    boulder(2, -3.4, 2.6, 1.34, 0.67)
    for j, letter in enumerate("CABD"):
        load("BankPiste_" + letter, 4 * j - 6, -1.16)
    load("SnowChunks", -0.72, -1.79, 0.61, 0.71)
    load("SastrugiPatch_A", -3.85, 1.5, 2.87, 0.89)

    eye, aim, lens = (-3.1, -6.4, 2.05), (-0.17, 0.32, 0.38), 43
    if stage >= 2:
        eye, aim, lens = (-2.3, -6.14, 1.88), (-0.31, 0.32, 0.49), 38
    if stage >= 3:
        eye, aim, lens = (-2.82, -5.62, 2.14), (-0.22, -0.32, 0.41), 40
    if stage >= 4:
        load("Drift_Mound_B", 0.95, -0.015, -0.71, 0.84)
        load("Drift_Mound_A", 0.13, 0.37, 0.42, 1.31)
        load("SnowChunks", 0.92, -1.65, 0.17, 0.47)
        load("SnowChunks", -1.68, -1.66, 0.33, 0.39)
        load("SastrugiPatch_C", -0.77, 1.48, 0.23, 0.84)
        eye, aim, lens = (-2.1, -5.92, 1.83), (-0.22, -0.22, 0.38), 42
        sun.data.angle = radians(0.63)
        bg.inputs["Strength"].default_value = 0.335
        sc.cycles.samples = 22
    if stage >= 5:
        # Preview-only combed piste. Fade ridges under the foot of the berm.
        piste = Sculpt(0, 0)

        def groomed(u, v):
            x, y = u * 13, -6.7 + v * 5.36
            d = 0.5 + 0.5 * cos((y + 0.005 * sin(2 * x) + 0.002 * n(x, 3 * y, 31)) * 2 * pi / 0.053)
            weight = smooth((-1.43 - y) * 5)
            z = 0.002 + 0.008 * d**1.45 + 0.002 * n(x * 6, 9 * y, 11)
            return x, y, weight * z - 0.001

        if view in ("field", "detail", "tracks"):
            piste.grid(90, 1812, groomed)
            create_mesh("Preview piste", piste, snow)
        eye, aim, lens = (-2.64, -5.84, 2.09), (-0.09, -0.48, 0.29), 41
        sun.data.energy = 8.55
        sc.cycles.samples = 28 if view == "field" else 16
    if stage >= 6:
        bg.inputs["Color"].default_value = (0.15, 0.325, 0.98, 1)
        bg.inputs["Strength"].default_value = 0.31
        sun.data.energy = 7.8
        sun.rotation_euler = Vector((-1, 0.37, 0.39)).to_track_quat("Z", "Y").to_euler()
        boulder(1, -1.66, 0.77, 0.21, 0.32)
        load("Drift_Mound_A", -1.53, 0.41, 0.52, 1.07)
        load("SnowChunks", 0.4, -1.78, 0.5, 0.29)
        eye, aim, lens = (-2.48, -5.68, 1.97), (-0.11, -0.45, 0.31), 40
        sc.cycles.samples = 36
    if view == "tracks":
        sun.rotation_euler = Vector((-0.33, 0.95, 0.4)).to_track_quat("Z", "Y").to_euler()
        load("SkiTrackStrip_B", 0, -4.82, 0, 1, 0.002)
        eye, aim, lens = (-8.9, -5.57, 1.56), (-4.62, -4.64, 0.09), 37
    elif view == "crest":
        load("Cornice_B", -3, 32, pi)
        load("Cornice_A", 6.15, 32.1, pi - 0.056)
        load("SastrugiPatch_B", -1, 27.1, -0.35)
        load("SastrugiPatch_C", 3, 27.4, 0.24, 0.86)
        load("SastrugiPatch_A", -4.3, 28.53, 0.09, 0.94)
        eye, aim, lens = (-4.31, 22.7, 1.42), (-0.2, 28.71, 0.27), 39
    elif view == "lineup":
        for j in range(4):
            boulder(j, 2.39 * j - 3.61, 30, 0.65 * j, 0.89)
        for j in range(3):
            load("TreeWell_" + "ABC"[j], 3.13 * j - 3.42, 27, 0, 0.76)
            bpy.ops.mesh.primitive_cylinder_add(
                vertices=32, radius=0.125, depth=1.16, location=(3.13 * j - 3.42, 27, 0.45)
            )
            bpy.context.object.data.materials.append(stone)
        eye, aim, lens = (0.34, 19.1, 5.48), (0, 28.4, 0.39), 35
    elif view == "detail":
        eye, aim, lens = (-1.48, -3.13, 0.51), (-0.36, -1.5, 0.154), 47
    elif view == "shelf":
        for j in range(3):
            x = [-3.7, -0.6, 3.73][j]
            load("SnowShelf_" + "ABC"[j], x, 30, pi, 0.82, 1.32)
            bpy.ops.mesh.primitive_cube_add(location=(x, 30.19, 0.63))
            block = bpy.context.object
            block.scale = ((3 + 1.5 * j) * 0.41, 0.205, 0.64)
            block.data.materials.append(stone)
        eye, aim, lens = (-3.7, 20.66, 2.63), (-0.36, 30, 1.08), 30
    elif view != "field":
        raise ValueError(view)
    bpy.ops.object.camera_add(location=eye)
    cam = sc.camera = bpy.context.object
    cam.rotation_euler = (Vector(aim) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = lens
    sc.render.filepath = str(OUT / f"preview_{stage}_{view}.png")
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1 :]
    OUT.mkdir(parents=True, exist_ok=True)
    if args[0] == "build":
        build(*args[1:])
        if len(args) == 1:
            verify()
    elif args[0] == "verify":
        verify()
    elif args[0] == "preview":
        preview(int(args[1]), *args[2:])
    else:
        raise ValueError(args)
