"""Suncrest editor commandlet. Geometry Script, Editor Scripting Utilities,
Procedural Mesh Component and Python Script Plugin. Pure geometry uses metres.
"""
import math
import struct
from functools import lru_cache


MAP = '/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest'
SOURCE = 'SM_VentoMountain_v3'
TARGET = 'SM_VentoMountain_v4'
SEED = 42917
MAX_MOVE = 24.0
RADIUS = 60.0


def need(ok, message):
    if not ok:
        raise RuntimeError(message)


def smooth(a, b, x):
    t = min(1., max(0., (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


@lru_cache(maxsize=32768)
def lattice(i, j, seed):
    # Stable across Python versions, including negative lattice coordinates.
    n = (i * 73856093 ^ j * 19349663 ^ seed * 83492791) & 0xffffffff
    n = ((n ^ (n >> 16)) * 0x7feb352d) & 0xffffffff
    n = ((n ^ (n >> 15)) * 0x846ca68b) & 0xffffffff
    return (n ^ (n >> 16)) / 2147483647.5 - 1


def noise(x, y, seed):
    i, j = math.floor(x), math.floor(y)
    s, t = smooth(0, 1, x-i), smooth(0, 1, y-j)
    a = (1-s)*lattice(i, j, seed) + s*lattice(i+1, j, seed)
    b = (1-s)*lattice(i, j+1, seed) + s*lattice(i+1, j+1, seed)
    return a + t*(b-a)


def bed(i, seed):
    # Jitter a common datum across the entire mountain. Intervals are 3..25 m.
    return 14*i + 5.5*lattice(i, 0, seed)


def terrace(z, slope, seed):
    """Flatten a shelf about each bed and steepen the intervening risers.

    Convert horizontal tread depth to elevation using rise/run. Reserve at
    least 30% for the riser even on near-vertical or unusually thin beds.
    """
    i = math.floor(z/14)
    if z < bed(i, seed):
        i -= 1
    elif z >= bed(i+1, seed):
        i += 1
    lo, hi = bed(i, seed), bed(i+1, seed)
    # Both sides of a given bed share its depth, even across interval boundaries.
    lower = min((3.5 + 2.5*lattice(i, 1, seed))*slope/2, .35*(hi-lo))
    upper = min((3.5 + 2.5*lattice(i+1, 1, seed))*slope/2, .35*(hi-lo))
    if z <= lo+lower:
        return lo
    if z >= hi-upper:
        return hi
    return lo + (hi-lo)*(z-lo-lower)/(hi-lo-lower-upper)


class Piste:
    """Exact inclusive XY disk queries, including across negative cell edges."""
    CELL = 15

    def __init__(self, points, colors):
        self.cells = {}
        for (x, y, _), (_, _, b, _) in zip(points, colors):
            if b > .02:
                key = math.floor(x/self.CELL), math.floor(y/self.CELL)
                self.cells.setdefault(key, []).append((x, y))
        need(self.cells, 'No piste mask in LOD0')

    def contains(self, point):
        x, y, _ = point
        step = self.CELL
        radius = RADIUS + 1e-9  # include cell boundaries after cm conversion
        for i in range(math.floor((x-radius)/step), math.floor((x+radius)/step)+1):
            for j in range(math.floor((y-radius)/step), math.floor((y+radius)/step)+1):
                cell = self.cells.get((i, j))
                if cell:
                    for px, py in cell:
                        if (x-px)**2 + (y-py)**2 <= radius**2:
                            return True
        return False


def eligible(normal, rock):
    return rock > .55 and 0 < normal[2] < .75


def displace(point, normal, rock, seed=SEED, *, protected=False, green=0., blue=0.):
    """Return a new point. Moving only Z preserves the terrain's XY triangulation."""
    if protected or green > 0 or blue > .02 or not eligible(normal, rock):
        return point
    x, y, z = point
    nx, ny, nz = normal
    slope = math.hypot(nx, ny)/nz
    strength = smooth(.55, .90, rock) * (1-smooth(.57, .75, nz))
    # Broad block warp. Narrow, almost vertical joints wander with elevation.
    warp = noise(x/96, y/85, seed)
    u = x + 13*warp + 3*math.sin(z/31 + y/90)
    v = y + 9*noise(x/74, y/81, seed+1)
    joint = abs(noise(u/23, v/26, seed+2) + .16*noise(u/7, v/7, seed+3))
    cut = 1-smooth(.015, .16, joint)
    # Vento's high ridge is above the start datum. Break its steep rims
    # into separate crowns without lifting the low-R snow caps.
    crown = smooth(85, 270, z) * smooth(1.2, 3.5, slope)
    peak = 13*noise(u/32, v/29, seed+4) + 5*noise(u/12, v/12, seed+5)
    # Short, rough talus ramps on the shallower toes of the walls.
    toe = (1-smooth(1., 1.75, slope)) * (1-smooth(65, 210, z))
    apron = toe*(2.4 + 1.3*noise(x/5, y/5, seed+6))
    h = z + 7*warp - (6 + 7*crown)*cut + crown*peak + apron
    dip = 2*noise(x/130, y/130, seed+7)
    shelf = terrace(h+dip, slope, seed+8) - dip
    dz = h-z + (1-.68*toe)*(shelf-h)
    return x, y, z + strength*min(MAX_MOVE, max(-MAX_MOVE, dz))


def unit(x, y, z):
    length = math.hypot(x, y, z)
    return x/length, y/length, z/length


def normals(points, triangles):
    """Area-weighted, upward normals independent of UE's winding convention."""
    accum = [[0., 0., 0.] for _ in points]
    for i, j, k in triangles:
        x, y, z = points[i]
        a, b, c = points[j]
        d, e, f = points[k]
        a, b, c = a-x, b-y, c-z
        d, e, f = d-x, e-y, f-z
        nx, ny, nz = b*f-c*e, c*d-a*f, a*e-b*d
        need(nz != 0, 'Degenerate or vertical face in mountain heightfield')
        if nz < 0:
            nx, ny, nz = -nx, -ny, -nz
        for idx in (i, j, k):
            n = accum[idx]
            n[0] += nx
            n[1] += ny
            n[2] += nz
    return [unit(*n) for n in accum]


def split_face(a, b, c, ab, bc, ca):
    """All shared edges get identical midpoints, including at patch boundaries."""
    if ab is None and bc is None and ca is None:
        return [(a, b, c)]
    if ab is not None and bc is not None and ca is not None:
        return [(a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca)]
    for _ in range(3):
        if ab is not None and ca is None:
            if bc is None:
                return [(a, ab, c), (ab, b, c)]
            return [(a, ab, c), (ab, b, bc), (ab, bc, c)]
        a, b, c = b, c, a
        ab, bc, ca = bc, ca, ab
    raise RuntimeError('Invalid edge split')


def midpoint(a, b):
    return tuple((x+y)*.5 for x, y in zip(a, b))


def refine(points, colors, triangles, source_normals, active, piste):
    """Split long eligible edges, charging at most two new faces per edge."""
    limit = 3*len(triangles)
    for _ in range(3):
        budget = (limit-len(triangles))//2
        splits = {}
        for a, b, c in triangles:
            if not (active[a] or active[b] or active[c]):
                continue
            for i, j in ((a, b), (b, c), (c, a)):
                if not (active[i] and active[j]) or (i, j) in splits:
                    continue
                if math.dist(points[i], points[j]) <= 3.25:
                    continue
                mid = midpoint(points[i], points[j])
                if piste.contains(mid):
                    continue
                normal = unit(*midpoint(source_normals[i], source_normals[j]))
                color = midpoint(colors[i], colors[j])
                if not eligible(normal, color[0]):
                    continue
                splits[i, j] = splits[j, i] = len(points)
                points.append(mid)
                colors.append(color)
                source_normals.append(normal)
                active.append(True)
                budget -= 1
                if not budget:
                    break
            if not budget:
                break
        if not splits:
            break
        faces = []
        for tri in triangles:
            a, b, c = tri
            if active[a] or active[b] or active[c]:
                faces.extend(split_face(a, b, c, splits.get((a, b)),
                                        splits.get((b, c)), splits.get((c, a))))
            else:
                faces.append(tri)
        triangles = faces
        if len(triangles) >= limit-1:
            break
    need(len(triangles) <= limit, 'Exceeded LOD0 triangle budget')
    return triangles


def reshape(points, colors, triangles):
    """Extend source arrays for new vertices. Retain all original IDs."""
    need(len(points) == len(colors), 'Incomplete vertex mask')
    piste = Piste(points, colors)
    ns = normals(points, triangles)
    active = [eligible(n, r) and g <= 0 and b <= .02 and not piste.contains(p)
              for p, n, (r, g, b, _) in zip(points, ns, colors)]
    need(any(active), 'No eligible rock')
    triangles = refine(points, colors, triangles, ns, active, piste)
    result = list(points)
    for i, edit in enumerate(active):
        if edit:
            result[i] = displace(points[i], ns[i], colors[i][0])
    del ns
    updated = normals(result, triangles)
    for i, edit in enumerate(active):
        if edit:
            r, g, b, a = colors[i]
            colors[i] = (.025 if updated[i][2] > .75 else max(.90, r), g, b, a)
    return result, updated, triangles, active


def read_source(u, mesh):
    # ProceduralMeshLibrary omits colours. Keep positions, topology and
    # masks in one ID space, from the same source model (not reduced LOD1).
    lod = u.GeometryScriptMeshReadLOD(lod_type=u.GeometryScriptLODType.SOURCE_MODEL)
    opts = u.GeometryScriptCopyMeshFromAssetOptions(request_tangents=False)
    dynamic, outcome = u.GeometryScript_AssetUtils.copy_mesh_from_static_mesh(
        mesh, u.DynamicMesh(), opts, lod)
    need(outcome == u.GeometryScriptOutcomePins.SUCCESS, 'Read LOD0 failed')
    queries, lists = u.GeometryScript_MeshQueries, u.GeometryScript_List
    _, positions, gaps = queries.get_all_vertex_positions(dynamic, False)
    need(not gaps, 'Noncompact vertex IDs')
    _, indices, gaps = queries.get_all_triangle_indices(dynamic, False)
    need(not gaps, 'Noncompact triangle IDs')
    # V3 was authored with one mask per grid vertex, repeated on its corners.
    _, mask, valid, gaps = u.GeometryScript_VertexColors.get_mesh_per_vertex_colors(
        dynamic, False)
    need(valid and not gaps, 'Missing or incomplete colour overlay')
    points = [(p.x/100, p.y/100, p.z/100)
              for p in lists.convert_vector_list_to_array(positions)]
    colors = [(c.r, c.g, c.b, c.a) for c in lists.convert_color_list_to_array(mask)]
    triangles = [(t.x, t.y, t.z) for t in lists.convert_triangle_list_to_array(indices)]
    need(len(triangles) == mesh.get_num_triangles(0), 'Unexpected LOD0 reduction')
    need(len({p[:2] for p in points}) == len(points), 'Expected a welded XY grid')
    need(any(c[1] > 0 for c in colors), 'Missing tree mask')
    return points, colors, triangles


def build_dynamic(u, points, ns, colors, triangles):
    # Assign arrays separately to limit peak Python wrapper memory. Recreate
    # the planar 10 m UVs so the tangent build has a nondegenerate UV channel.
    buffers = u.GeometryScriptSimpleMeshBuffers()
    buffers.vertices = [u.Vector(100*x, 100*y, 100*z) for x, y, z in points]
    buffers.normals = [u.Vector(*n) for n in ns]
    buffers.uv0 = [u.Vector2D(x/10, -y/10) for x, y, _ in points]
    buffers.vertex_colors = [u.LinearColor(*c) for c in colors]
    buffers.triangles = [u.IntVector(*t) for t in triangles]
    dynamic = u.DynamicMesh()
    u.GeometryScript_MeshEdits.append_buffers_to_mesh(dynamic, buffers)
    need(dynamic.get_triangle_count() == len(triangles), 'Rejected terrain triangles')
    return dynamic


def float_cm(metres):
    # The static mesh position buffer stores float32 centimetres.
    return struct.unpack('f', struct.pack('f', metres*100))[0]


def verify_positions(points, active, built_cm):
    """Compare the actual render buffer by XY. UE may reorder/split vertices."""
    expected = {(float_cm(x), float_cm(y)): (float_cm(z), edit)
                for (x, y, z), edit in zip(points, active)}
    need(len(expected) == len(points), 'Duplicate XY positions after conversion')
    seen = set()
    moved = 0
    protected_max = 0.
    for x, y, z in built_cm:
        key = x, y
        need(key in expected, 'Built mesh changed XY coordinates')
        original, edit = expected[key]
        delta = abs(z-original)
        need(math.isfinite(delta), 'Invalid position')
        if not edit:
            protected_max = max(protected_max, delta)
        elif delta and key not in seen:
            moved += 1
        seen.add(key)
    need(len(seen) == len(expected), 'Built mesh lost terrain vertices')
    need(protected_max == 0., f'Protected vertex moved {protected_max} cm')
    need(moved > 0, 'No rock moved')
    return moved, protected_max


def main():
    import unreal as u

    levels = u.get_editor_subsystem(u.LevelEditorSubsystem)
    actors = u.get_editor_subsystem(u.EditorActorSubsystem)
    assets = u.EditorAssetLibrary
    need(levels.load_level(MAP), 'Failed to load Suncrest')
    matches = [a for a in actors.get_all_level_actors()
               if a.get_actor_label() == 'Vento_Mountain']
    need(len(matches) == 1, 'Expected one Vento_Mountain')
    actor = matches[0]
    comp = actor.static_mesh_component
    scale, rot = comp.get_world_scale(), comp.get_world_rotation()
    need((scale.x, scale.y, scale.z) == (1, 1, 1) and rot.pitch == rot.roll == 0,
         'Piste radius requires an upright, unit-scale terrain')
    source = comp.static_mesh
    need(source and source.get_name() == SOURCE, 'Expected the v3 mountain on actor')
    path = source.get_path_name().split('.')[0]
    need(path.startswith('/Game/AlpineWorld/'), 'Unexpected mountain package')
    dest = path.rsplit('/', 1)[0] + '/' + TARGET
    need(not assets.does_asset_exist(dest), 'Refusing to replace existing ' + dest)
    need(source.get_num_sections(0) == 1 and comp.get_num_materials() == 1,
         'Expected a single terrain material')
    material = comp.get_material(0)
    need(material, 'Missing terrain material')
    points, colors, triangles = read_source(u, source)
    before = len(triangles)
    u.log(f'VENTO_ROCK_V4_SOURCE tris={before} vertices={len(points)}')
    result, ns, triangles, active = reshape(points, colors, triangles)
    after = len(triangles)
    snow = sum(edit and n[2] > .75 for n, edit in zip(ns, active))
    need(snow > 0, 'No snow ledges generated')
    u.log(f'VENTO_ROCK_V4_GEOMETRY before={before} after={after} snow={snow}')
    dynamic = build_dynamic(u, result, ns, colors, triangles)
    del result, ns, colors, triangles

    target = assets.duplicate_asset(path, dest)
    need(target and target != source and target.get_path_name() == dest+'.'+TARGET,
         'Could not duplicate mountain safely')
    # Supply our recalculated normals, exactly those used for the snow test.
    options = u.GeometryScriptCopyMeshToAssetOptions(
        enable_recompute_normals=False, enable_recompute_tangents=True,
        replace_materials=False, emit_transaction=False)
    _, outcome = u.GeometryScript_AssetUtils.copy_mesh_to_static_mesh(
        dynamic, target, options, u.GeometryScriptMeshWriteLOD())
    need(outcome == u.GeometryScriptOutcomePins.SUCCESS, 'Write LOD0 failed')
    need(target.get_num_sections(0) == 1 and target.get_num_triangles(0) == after
         and after <= 3*before, 'Unexpected built mesh topology')
    need(target.get_material(0) == source.get_material(0), 'Asset material changed')
    vertices = u.ProceduralMeshLibrary.get_section_from_static_mesh(target, 0, 0)[0]
    moved, maximum = verify_positions(points, active, ((v.x, v.y, v.z) for v in vertices))
    u.log(f'VENTO_ROCK_V4_CHECK protected_max_move={maximum} cm')
    need(assets.save_loaded_asset(target, False), 'Failed to save v4')
    actor.modify()
    comp.modify()
    need(comp.set_static_mesh(target) and comp.static_mesh == target, 'Swap failed')
    need(comp.get_material(0) == material, 'Actor material changed')
    need(levels.save_current_level(), 'Failed to save Suncrest')
    u.log(f'VENTO_ROCK_V4_OK tris={after} moved={moved} protected_max_move={maximum}')


if __name__ == '__main__':
    main()
