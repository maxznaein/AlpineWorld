"""Run with python -B Tools/test_reshape_vento_rock_v4.py. No Unreal required."""
import math
import random
import unittest
from collections import Counter

import reshape_vento_rock_v4 as rock


class RockTests(unittest.TestCase):
    def test_exclusions(self):
        p, n = (33., 22., 230.), (.8, 0., .6)
        for args in (dict(protected=True), dict(green=.00001), dict(blue=.02001)):
            self.assertEqual(rock.displace(p, n, 1., **args), p)
        self.assertEqual(rock.displace(p, n, .55), p)
        self.assertEqual(rock.displace(p, (0, 0, 1), 1.), p)
        self.assertNotEqual(rock.displace(p, n, 1., blue=.02), p)

    def test_piste_distance(self):
        points = [(-30., -15., -400.), (300., 0., 100.), (500., 0., 0.)]
        piste = rock.Piste(points, [(0, 0, b, 1) for b in (.021, 1., .02)])
        for x, y in ((-30, -15), (6, 33), (-90, -15), (300, -60)):
            self.assertTrue(piste.contains((x, y, 9000)))
        self.assertFalse(piste.contains((6, 33.001, 0)))
        self.assertFalse(piste.contains(points[2]))
        self.assertRaises(RuntimeError, rock.Piste, points, [(0, 0, 0, 1)]*3)

    def test_repeatable_bounded_relief(self):
        rng = random.Random(991)
        changes = []
        for _ in range(1000):
            p = tuple(rng.uniform(-400, 400) for _ in range(3))
            n = rock.unit(1, .2, rng.uniform(.03, .9))
            q = rock.displace(p, n, .97, 77)
            self.assertEqual(q, rock.displace(p, n, .97, 77))
            self.assertEqual(p[:2], q[:2])
            self.assertLessEqual(math.dist(q, p), rock.MAX_MOVE+1e-10)
            changes.append(q[2]-p[2])
        self.assertLess(min(changes), -10)
        self.assertGreater(max(changes), 10)
        self.assertNotEqual(rock.displace(p, n, .97, 76), q)

    def test_beds(self):
        heights = [rock.bed(i, 93) for i in range(-30, 31)]
        spacing = [b-a for a, b in zip(heights, heights[1:])]
        self.assertTrue(3 <= min(spacing) < 10 < max(spacing) <= 25)
        for h in heights:
            self.assertAlmostEqual(rock.terrace(h-.5, 2, 93), h)
            self.assertAlmostEqual(rock.terrace(h+.5, 2, 93), h)

    def test_refined_wall(self):
        # Sloped grid with a blue strip, a distant tree and a low-rock point.
        points = [(x, y, 2*y) for x in range(0, 141, 5) for y in range(0, 61, 5)]
        colors = [(float(x != 125), float(x == 115), float(x == 0), 1.)
                  for x, y, z in points]
        faces = []
        for i in range(len(points)-13):
            if i % 13 != 12:
                faces.extend([(i, i+1, i+14), (i, i+14, i+13)])
        old = colors.copy()
        out, ns, refined, active = rock.reshape(points, colors, faces)
        self.assertTrue(len(faces) < len(refined) <= 3*len(faces))
        self.assertTrue(any(a and n[2] > .75 for a, n in zip(active, ns)))
        for i, ((x, y, z), edit) in enumerate(zip(points, active)):
            if x <= 60 or x in (115, 125):
                self.assertFalse(edit)
            if edit:
                self.assertEqual(colors[i][0], .025 if ns[i][2] > .75 else 1.)
                self.assertEqual(colors[i][1:], (0., 0., 1.))
            else:
                self.assertEqual(out[i], points[i])
                self.assertEqual(colors[i], old[i])
        # Only the perimeter may have edges without opposite neighbours.
        edges = Counter()
        for a, b, c in refined:
            x, y, _ = out[a]
            u, v, _ = out[b]
            s, t, _ = out[c]
            self.assertLess((u-x)*(t-y)-(v-y)*(s-x), 0)
            edges.update([(a, b), (b, c), (c, a)])
        for (a, b), count in edges.items():
            self.assertEqual(count, 1)
            if not edges[b, a]:
                x, y, _ = out[a]
                u, v, _ = out[b]
                self.assertTrue((x == u and x in (0, 140)) or (y == v and y in (0, 60)))

    def test_render_buffer_check(self):
        source = [(0, 0, 1), (1, 1, 1)]
        flags = [False, True]
        built = [(100, 100, 150), (0, 0, 100)]
        self.assertEqual(rock.verify_positions(source, flags, built), (1, 0.))
        for bad in ([(0, 0, 100.01)], [(0, .01, 100)], []):
            self.assertRaises(RuntimeError, rock.verify_positions, source, flags, built[:1]+bad)


if __name__ == '__main__':
    unittest.main()
