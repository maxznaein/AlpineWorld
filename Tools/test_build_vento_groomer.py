"""Run with python -B Tools/test_build_vento_groomer.py. No Unreal required."""
from collections import Counter
import math
from types import SimpleNamespace
import unittest

if __package__:
    from . import build_vento_groomer as g
else:
    import build_vento_groomer as g


class GroomerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.machine = g.parts()
        cls.buffers = g.mesh_buffers(cls.machine)

    def test_dimensions(self):
        chassis = g.Assembly()
        g.body(chassis)
        g.tiller(chassis)
        (rear, front), _, height = g.bounds(chassis)
        self.assertEqual(front-rear, 520)
        self.assertEqual(height, (1, 290))
        blade = g.Assembly()
        g.blade(blade)
        x, y, z = g.bounds(blade)
        self.assertEqual(y, (-260, 260))
        self.assertGreater(x[1], front)
        self.assertLessEqual(z[0], 5)
        self.assertEqual(sum(q.name == 'blade' for q in blade), 3)
        self.assertEqual(g.bounds(self.machine), ((rear, x[1]), y, (0, 290)))

    def test_ground_contact(self):
        touching = Counter()
        for part in self.machine:
            bottom = min(z for ring in part.rings for x, y, z in ring)
            self.assertGreaterEqual(bottom, 0, part.name)
            if bottom < 1e-6:
                touching[part.name] += 1
        self.assertEqual(touching, {'cleat': 2*g.STRAIGHT_STEPS})

    def test_tracks(self):
        names = {q.name for q in g.track()}
        tracks = [q for q in self.machine if q.name in names]
        self.assertEqual(g.bounds(tracks)[1], (-220, 220))
        left = [q for q in tracks if q.rings[0][0][1] < 0]
        right = [q for q in tracks if q.rings[0][0][1] > 0]
        self.assertEqual(len(left), len(right))
        self.assertEqual(sum(q.name == 'road wheel' for q in left), 5)
        for l, r in zip(left, right):
            self.assertEqual((l.name, l.slot), (r.name, r.slot))
            self.assertEqual([[(x, -y, z) for x, y, z in reversed(ring)]
                              for ring in l.rings], r.rings)
            self.assertTrue(all(y > 0 for ring in r.rings for x, y, z in ring))

    def test_closed_parts_face_outward(self):
        for part in self.machine:
            edges = Counter()
            volume6 = 0
            for face in part.faces():
                edges.update(zip(face, face[1:]+face[:1]))
                for i in range(1, len(face)-1):
                    area = g.cross(face[i], face[i+1])
                    volume6 += sum(x*y for x, y in zip(face[0], area))
            self.assertGreater(volume6, 0, part.name)
            self.assertTrue(all(n == edges[b, a] == 1 for (a, b), n in edges.items()), part.name)

    def test_triangle_budget_and_materials(self):
        self.assertEqual(len(self.buffers), 8)
        self.assertEqual(list(self.buffers), list(g.MATERIALS))
        self.assertTrue(all(buf.triangles for buf in self.buffers.values()))
        total = sum(len(buf.triangles) for buf in self.buffers.values())
        self.assertTrue(40000 <= total <= 80000, total)

    def test_unreal_winding_and_uvs(self):
        for buf in self.buffers.values():
            self.assertEqual(len(buf.vertices), len(buf.normals))
            self.assertEqual(len(buf.vertices), len(buf.uv))
            for i, j, k in buf.triangles:
                a, b, c = buf.vertices[i], buf.vertices[j], buf.vertices[k]
                normal = g.unit(g.cross(g.sub(c, a), g.sub(b, a)))
                self.assertLess(math.dist(normal, buf.normals[i]), 1e-7)
                u, v = g.sub(buf.uv[j], buf.uv[i])
                s, t = g.sub(buf.uv[k], buf.uv[i])
                self.assertGreater(abs(u*t-v*s), 1e-9)

    def test_mountain_height(self):
        ground = g.Ground.__new__(g.Ground)
        ground.origin = SimpleNamespace(x=10, y=-20, z=100)
        ground.vertices = [SimpleNamespace(x=x, y=y, z=z)
                           for x, y, z in [(0, 0, 0), (10, 0, 5), (0, 10, 10)]]
        ground.indices = [0, 1, 2]
        self.assertAlmostEqual(ground(12, -17), 104)
        self.assertAlmostEqual(ground(15, -15), 107.5)
        with self.assertRaises(RuntimeError):
            ground(19, -11)


if __name__ == '__main__':
    unittest.main()
