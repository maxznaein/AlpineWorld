"""Run with python -B Tools/test_reshape_vento_backdrop_v4.py. No editor required."""
import math
import random
import struct
import unittest
import zlib
from bisect import bisect_left
from collections import Counter
from pathlib import Path
from unittest.mock import Mock

if __package__:
    from . import reshape_vento_backdrop_v4 as b
else:
    import reshape_vento_backdrop_v4 as b


def example(k):
    # Only the buried sweeps carry through. Deliberately give the upper
    # samples a useless shape to catch any accidental dependence on v3 ribs.
    cx, cy, rx, ry, tilt, _ = b.TOWERS[k]
    points = []
    for j in range(b.PINNED):
        shift = tilt*j/117
        for i in range(b.SPOKES):
            a = math.tau*i/b.SPOKES
            points.append((cx+rx*math.cos(a)+59*shift,
                           cy+ry*math.sin(a)-36*shift, -241+36*j))
    points.extend([(cx, cy, 701)]*(b.ROWS*b.SPOKES+1-len(points)))
    return points


class GeometryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = example(1)
        cls.colors = [(i/len(cls.source), .3, .2, .9) for i in range(len(cls.source))]
        _, cls.points, cls.faces, cls.normals, cls.masks = b.reshape(cls.source, cls.colors)

    def test_buried_rings_and_repeatability(self):
        self.assertEqual(self.points[:b.BASE_COUNT], self.source[:b.BASE_COUNT])
        self.assertEqual(self.masks[:b.BASE_COUNT], self.colors[:b.BASE_COUNT])
        order = list(range(len(self.source)))
        random.Random(389).shuffle(order)
        k, points, faces, ns, masks = b.reshape([self.source[i] for i in order],
                                                [self.colors[i] for i in order])
        self.assertEqual(k, 1)
        self.assertEqual((points, faces, ns, masks),
                         (self.points, self.faces, self.normals, self.masks))

    def test_reject_corrupt_base(self):
        points = example(0)
        points[0] = points[1]
        self.assertRaises(RuntimeError, b.base_rings, points)
        points[0] = (0., 0., 0.)
        self.assertRaises(RuntimeError, b.base_rings, points)

    def test_closed_sides_open_bottom_and_budget(self):
        self.assertEqual(1200000+3*len(self.faces), 1579260)
        edges = Counter((a, c) for face in self.faces
                        for a, c in zip(face, face[1:]+face[:1]))
        self.assertEqual(max(edges.values()), 1)
        boundary = {(a, c) for a, c in edges if (c, a) not in edges}
        self.assertEqual(boundary, {((i+1) % b.SPOKES, i) for i in range(b.SPOKES)})

    def test_normals_and_terrain_channels(self):
        ledges = rock = 0
        for p, n, mask in zip(self.points[b.BASE_COUNT:], self.normals[b.BASE_COUNT:],
                              self.masks[b.BASE_COUNT:]):
            self.assertAlmostEqual(math.hypot(*n), 1.)
            self.assertEqual(mask[1:], (0., 0., 1.))
            if 600 < p[2] < 930:
                if n[2] >= .83:
                    self.assertEqual(mask[0], 0.)
                    ledges += 1
                if abs(n[2]) < .51:
                    self.assertEqual(mask[0], 1.)
                    rock += 1
        self.assertGreater(ledges, 300)
        self.assertGreater(rock, 5000)

    def test_broken_skyline_and_no_folded_rows(self):
        peaks = []
        for k in range(3):
            points = b.sweep(k, example(k)[:b.BASE_COUNT])
            peaks.append(max(z for x, y, z in points))
            rim = points[b.RIM*b.SPOKES:(b.RIM+1)*b.SPOKES]
            self.assertGreater(max(p[2] for p in rim)-min(p[2] for p in rim), 150)
            self.assertTrue(all(points[i][2] < points[i+b.SPOKES][2]
                                for i in range(b.RIM*b.SPOKES)))
            cx, cy = b.TOWERS[k][:2]
            radii = [math.hypot(x-cx, y-cy) for x, y, _ in points[b.RIM*b.SPOKES:]]
            self.assertTrue(all(a > c for a, c in zip(radii, radii[b.SPOKES:])))
        self.assertGreater(peaks[1]-peaks[0], 140)
        self.assertGreater(peaks[0]-peaks[2], 50)

    def test_render_check_allows_splits_but_rejects_motion_or_loss(self):
        expected = set(map(b.metre_key, [(1., -0., 2.), (3., 4., 5.)]))
        actual = [(300, 400, 500), (100, 0, 200), (100, 0, 200)]
        b.verify_positions(expected, actual)
        self.assertRaises(RuntimeError, b.verify_positions, expected, actual[1:])
        actual[0] = (300, 400, 500.01)
        self.assertRaises(RuntimeError, b.verify_positions, expected, actual)


FBX = Path(__file__).resolve().parents[1]/'SourceArt/Vento/MountainV3/SM_VentoBackdrop_v3.fbx'


def rib_variance(k, spokes):
    """Mean squared radial departure from an 11-spoke running mean."""
    cx, cy = b.TOWERS[k][:2]
    levels = range(580, 661, 5)
    profiles = [[] for _ in levels]
    for spoke in spokes:
        z = [p[2] for p in spoke]
        radii = [math.hypot(x-cx, y-cy) for x, y, _ in spoke]
        for level, profile in zip(levels, profiles):
            i = bisect_left(z, level)
            t = (level-z[i-1])/(z[i]-z[i-1])
            profile.append(radii[i-1]*(1-t)+radii[i]*t)
    total = 0.
    for profile in profiles:
        padded = profile[-5:] + profile + profile[:5]
        total += sum((r-sum(padded[i:i+11])/11)**2 for i, r in enumerate(profile))
    return total/(len(levels)*b.SPOKES)


@unittest.skipUnless(FBX.is_file(), 'Optional v3 binary source unavailable')
class SourceTests(unittest.TestCase):
    def test_actual_source_positions(self):
        # This specific binary FBX has a single Geometry with compressed doubles.
        data = FBX.read_bytes()
        start = data.index(b'Vertices') + len(b'Vertices')
        kind, count, encoding, size = struct.unpack_from('<cIII', data, start)
        self.assertEqual((kind, count, encoding), (b'd', 792263*3, 1))
        raw = zlib.decompress(data[start+13:start+13+size])
        coords = ((x, -y, z) for x, y, z in struct.iter_unpack('<ddd', raw))
        locked = b.lock_range(next(coords) for _ in range(602000))
        self.assertEqual(len(locked), 602000)
        moved = 0
        before = after = 0.
        for k in range(3):
            source = [next(coords) for _ in range(63421)]
            tower, ids = b.base_rings(source)
            self.assertEqual(k, tower)
            base = [source[i] for i in ids]
            result = b.sweep(k, base)
            original = set(map(b.metre_key, source))
            updated = set(map(b.metre_key, result))
            self.assertEqual(original & updated, set(map(b.metre_key, base)))
            self.assertTrue(locked.isdisjoint(updated))
            moved += len(updated-original)
            # FBX order is spoke-major. Restrict to the monotone lower walls.
            before += rib_variance(k, (source[i:i+76] for i in range(0, 63420, 151)))
            after += rib_variance(k, (result[i:118*420:420] for i in range(420)))
        self.assertEqual(moved, 182703)
        self.assertLess(math.sqrt(after/before), .5)
        self.assertIsNone(next(coords, None))


class RetryTests(unittest.TestCase):
    def setUp(self):
        self.api = Mock()
        self.source, self.old, self.fresh = Mock(), Mock(), Mock()
        self.source.get_path_name.return_value = b.object_path(b.SOURCE)
        for target in (self.old, self.fresh):
            target.get_path_name.return_value = b.object_path(b.TARGET)
        self.api.assets.load_asset.return_value = self.old
        self.api.assets.duplicate_asset.return_value = self.fresh
        self.api.comp.static_mesh = self.old
        self.api.comp.set_static_mesh.side_effect = lambda mesh: setattr(self.api.comp, 'static_mesh', mesh)
        self.api.comp.get_material.return_value.get_path_name.return_value = b.TERRAIN

    def duplicate(self):
        return b.duplicate(self.api.assets, self.source, self.api.comp, self.api.levels)

    def test_retry_detaches_before_deleting_only_v4(self):
        self.assertIs(self.duplicate(), self.fresh)
        calls = [call[0] for call in self.api.mock_calls]
        self.assertLess(calls.index('levels.save_current_level'), calls.index('assets.delete_asset'))
        self.api.comp.set_static_mesh.assert_called_once_with(self.source)
        self.api.assets.delete_asset.assert_called_once_with(b.TARGET)
        self.api.assets.duplicate_asset.assert_called_once_with(b.SOURCE, b.TARGET)

    def test_save_failure_and_redirector_block_deletion(self):
        self.api.levels.save_current_level.return_value = False
        self.assertRaises(RuntimeError, self.duplicate)
        self.api.assets.load_asset.return_value = self.source
        self.assertRaises(RuntimeError, self.duplicate)
        self.api.assets.delete_asset.assert_not_called()
        self.api.assets.duplicate_asset.assert_not_called()

    def test_first_run(self):
        self.api.comp.static_mesh = self.source
        self.api.assets.does_asset_exist.return_value = False
        self.assertIs(self.duplicate(), self.fresh)
        self.api.assets.delete_asset.assert_not_called()
        self.api.levels.save_current_level.assert_not_called()


if __name__ == '__main__':
    unittest.main()
