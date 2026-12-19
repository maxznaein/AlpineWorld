"""Reproject the three Vento cliff islands in UE 5.9. Local metres, UE axes."""
import math
import struct
import sys
from pathlib import Path

if __package__:
    from .reshape_vento_rock_v4 import MAP, lattice, need, noise, smooth, unit
else:
    # The Python commandlet need not put Tools on the search path.
    if '__file__' in globals():
        tools_dir = Path(__file__).resolve().parent
    else:
        import unreal
        tools_dir = Path(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_dir())) / 'Tools'
    sys.path.insert(0, str(tools_dir))
    try:
        from reshape_vento_rock_v4 import MAP, lattice, need, noise, smooth, unit
    finally:
        sys.path.pop(0)


SOURCE = '/Game/AlpineWorld/Mountains/Vento/V3/SM_VentoBackdrop_v3'
TARGET = '/Game/AlpineWorld/Mountains/Vento/V3/SM_VentoBackdrop_v4'
TERRAIN = '/Game/AlpineWorld/Materials/M_VentoTerrain.M_VentoTerrain'
RANGE_TRIS = 1200000
SPOKES, ROWS, PINNED, RIM = 420, 151, 6, 117
CLIFF_TRIS = SPOKES * (2 * ROWS - 1)
BASE_COUNT = PINNED * SPOKES

# v3 centres (Y reflected), radii, original lean, new shoulder datum.
TOWERS = ((5660, -1029, 270, 286, -.72, 898),
          (5570, -348, 324, 349, .52, 1090),
          (5740, 399, 295, 321, -.38, 842))
# Asymmetric fault blocks in the piste view. Lateral offset, height change.
FAULTS = (((-174, 80), (-92, -54), (-33, 101), (74, 82), (153, -128)),
          ((-204, 115), (-116, 95), (47, -45), (129, -119), (202, 63)),
          ((-181, 74), (-97, 101), (-5, -68), (59, 49), (148, -127)))
# Azimuth, half-width in metres, incision, horizontal drift with height.
CUTS = (((2.81, 61, 76, 44), (3.59, 37, 51, -29), (.4, 80, 65, 32)),
        ((2.53, 66, 104, -56), (3.42, 46, 72, 35), (5.12, 65, 87, 60)),
        ((3.18, 57, 91, 49), (4.05, 43, 57, -31), (1.31, 75, 78, 56)))
BEDS = ((543, 26), (624, 37), (763, 24), (815, 16), (932, 31), (1054, 22))


def base_rings(points):
    """Recover the buried sweeps without assuming FBX or editor vertex order."""
    need(len(points) == SPOKES * ROWS + 1, 'Unexpected cliff vertex count')
    ids = [i for i, p in enumerate(points) if p[2] < -45]
    need(len(ids) == BASE_COUNT, 'Unexpected buried rings')
    y0 = sum(points[i][1] for i in ids) / len(ids)
    k = min(range(3), key=lambda n: abs(TOWERS[n][1] - y0))
    cx, cy, rx, ry, tilt, _ = TOWERS[k]
    need(abs(y0-cy) < 40, 'Check backdrop orientation and units')
    ids.sort(key=lambda i: points[i][2])
    ordered = []
    for j in range(PINNED):
        row = [None] * SPOKES
        shift = tilt * j / RIM
        for i in ids[j*SPOKES:(j+1)*SPOKES]:
            x, y, z = points[i]
            need(abs(z - points[ids[j*SPOKES]][2]) < .01 and
                 (j != 0 or abs(z + 241) < .01), 'Unexpected base height')
            a = math.atan2((y-cy+36*shift)/ry, (x-cx-59*shift)/rx)
            index = round(a * SPOKES / math.tau) % SPOKES
            need(row[index] is None, 'Ambiguous base azimuth')
            row[index] = i
        ordered.extend(row)
    return k, ordered


def facets(x, y, seed):
    """Piecewise planar fractures, interpolated in a triangular lattice."""
    i, j = math.floor(x), math.floor(y)
    u, v = x-i, y-j
    corner = lattice(i, j, seed) if u+v < 1 else lattice(i+1, j+1, seed)
    return (corner*abs(1-u-v) + min(u, 1-v)*lattice(i+1, j, seed)
            + min(v, 1-u)*lattice(i, j+1, seed))


def wall_radius(k, a, p, q, z):
    """Project away all v3 flutes. Cut dipping shelves into a broad buttress."""
    seed = 790 + 31*k
    shoulder = TOWERS[k][-1]
    h = (z-470)/(shoulder-470)
    # Cartesian samples around the loop keep the angular seam continuous.
    def field(scale, vertical, offset):
        return noise((p+.42*z)/scale, q/scale+z/vertical, seed+offset)

    radius = 1.02 - .11*max(0., h) - .12*smooth(.50, 1, h)
    relief = 28*field(162, 330, 1) + 12*field(59, 81, 2)
    relief += 21*facets((q-.43*p+.22*z)/70, (p+.23*q+z)/108, seed+14)
    relief += 10*facets((q+.73*p-.17*z)/31, (p-.31*q+z)/37, seed+15)
    # Flared talus fans climb into the chutes. The source plinth hides the toe.
    fan = noise(p/105, q/105, seed+3)
    relief += (123 + 45*fan) * (1-smooth(436, 613+65*fan, z))
    datum = z + .056*q - .024*p + 13*field(146, 205, 4) + 5*field(42, 67, 16)
    for n, (level, depth) in enumerate(BEDS):
        d = datum - level
        if abs(d) < 116:
            # Interrupt the outcrop along strike. Recess above each tread.
            extent = smooth(-.54, .41, noise(p/126, q/102, seed+5+n) + .15)
            relief += depth*extent*(1-smooth(10, 116, abs(d)))*(.36-smooth(-8, 8, d))
    cut = 0.
    drift_noise = 18*field(92, 142, 12)
    for angle, width, depth, drift in CUTS[k]:
        distance = 300*math.remainder(a-angle, math.tau)
        distance += drift*(h-.5) + drift_noise
        cut += depth * max(0., 1-abs(distance)/width)**1.35
    relief -= cut * smooth(490, 709, z) * (.9 + .28*field(110, 163, 13))
    return radius + relief/300


def crest(k, p, q):
    """Fault offsets continue across the cap, terminating in a broken skyline."""
    seed = 911 + 10*k
    s = q + .19*p + 19*noise(p/115, q/115, seed)
    z = -112 + .09*p
    for edge, step in FAULTS[k]:
        z += step*smooth(edge-16, edge+16, s)
    return z + 37*facets(p/83, q/75, seed+1) + 20*facets(p/34, q/34, seed+2)


def sweep(k, base):
    cx, cy, rx, ry, _, shoulder = TOWERS[k]
    points = list(base) + [None] * (SPOKES * (ROWS-PINNED))
    for i in range(SPOKES):
        a = math.tau*i/SPOKES
        u, v = math.cos(a), math.sin(a)
        block = (u**6 + v**6)**(-1/6)
        p, q = rx*u*block, ry*v*block
        bx, by, _ = base[-SPOKES+i]
        high = crest(k, p, q)
        for j in range(PINNED, RIM+1):
            if j < 12:
                z = (6, 73, 146, 221, 292, 351)[j-PINNED]
            else:
                z = 410 + (shoulder-410)*(j-12)/(RIM-12)
            radius = wall_radius(k, a, p, q, z)
            x, y = cx+p*radius, cy+q*radius
            if j < 12:
                blend = smooth(-50, 345, z)
                x, y = bx+blend*(x-bx), by+blend*(y-by)
            z += high*smooth(shoulder-345, shoulder, z)
            points[j*SPOKES+i] = (x, y, z)
        # Contract the actual rim to a single pole, continuing the faults.
        for j in range(RIM+1, ROWS):
            t = (j-RIM)/(ROWS-RIM)
            x, y = cx+p*radius*(1-t), cy+q*radius*(1-t)
            z = shoulder + crest(k, p*(1-t), q*(1-t)) + 127*smooth(0, .76, t)
            points[j*SPOKES+i] = (x, y, z)
    points.append((cx, cy, shoulder+crest(k, 0, 0)+127))
    return points


def topology(points):
    """Clockwise UE faces, short diagonals, shared angular seam and cap pole."""
    faces = []
    for i in range(SPOKES):
        a, d = i, (i+1) % SPOKES
        for _ in range(1, ROWS):
            b, c = a+SPOKES, d+SPOKES
            if math.dist(points[a], points[c]) < math.dist(points[b], points[d]):
                faces.extend(((a, b, c), (a, c, d)))
            else:
                faces.extend(((a, b, d), (b, c, d)))
            a, d = b, c
        faces.append((a, len(points)-1, d))
    return faces


def normals(points, faces):
    accum = [[0., 0., 0.] for _ in points]
    for i, j, k in faces:
        x, y, z = points[i]
        a, b, c = points[k]
        d, e, f = points[j]
        a, b, c = a-x, b-y, c-z
        d, e, f = d-x, e-y, f-z
        nx, ny, nz = b*f-c*e, c*d-a*f, a*e-b*d
        need(math.hypot(nx, ny, nz) > 1e-6, 'Degenerate cliff face')
        for idx in (i, j, k):
            n = accum[idx]
            n[0] += nx
            n[1] += ny
            n[2] += nz
    return [unit(*n) for n in accum]


def reshape(points, colors):
    k, ids = base_rings(points)
    result = sweep(k, [points[i] for i in ids])
    faces = topology(result)
    ns = normals(result, faces)
    # M_VentoTerrain adds red to its steepness term. No forest or piste here.
    masks = [colors[i] for i in ids]
    masks.extend((1-smooth(.51, .83, nz), 0., 0., 1.) for _, _, nz in ns[BASE_COUNT:])
    return k, result, faces, ns, masks


def position_key(x, y, z):
    """Static mesh render positions are float32 centimetres. Normalize signed zero."""
    return struct.pack('<fff', x or 0., y or 0., z or 0.)


def metre_key(point):
    x, y, z = point
    return position_key(100*x, 100*y, 100*z)


def lock_range(points):
    """Identify the v3 rectangular cutout and both rows of its overlap."""
    fixed = set()
    edge = buried = 0
    for x, y, z in points:
        ratio = max(abs(x-550)/1150, abs(y)/950)
        r = math.hypot(x-550, y)
        need(ratio > 0 and r <= 9000.01, 'Invalid range footprint')
        offset = r - r/ratio
        need(offset >= -.01 or abs(offset+30) < .01, 'Unexpected intrusion into piste')
        edge += abs(offset) < .01
        buried += abs(offset+30) < .01
        fixed.add(metre_key((x, y, z)))
    need((len(fixed), edge, buried) == (602000, 2000, 2000), 'Unexpected range or join')
    return fixed


def verify_positions(expected, vertices_cm):
    # The render build can reorder and split vertices at attribute seams.
    actual = {position_key(x, y, z) for x, y, z in vertices_cm}
    if actual != expected:
        raise RuntimeError(f'Position mismatch: {len(expected-actual)} missing, '
                           f'{len(actual-expected)} unexpected')


def positions(u, dynamic):
    _, coords, gaps = u.GeometryScript_MeshQueries.get_all_vertex_positions(dynamic, False)
    need(not gaps, 'Noncompact position list')
    for v in u.GeometryScript_List.convert_vector_list_to_array(coords):
        yield v.x/100, v.y/100, v.z/100


def colors(u, dynamic):
    _, mask, valid, gaps = u.GeometryScript_VertexColors.get_mesh_per_vertex_colors(
        dynamic, False)
    need(valid and not gaps, 'Missing cliff colours')
    return [(c.r, c.g, c.b, c.a) for c in u.GeometryScript_List.convert_color_list_to_array(mask)]


def append_cliff(u, dynamic, points, faces, ns, masks):
    buffers = u.GeometryScriptSimpleMeshBuffers()
    buffers.vertices = [u.Vector(100*x, 100*y, 100*z) for x, y, z in points]
    buffers.normals = [u.Vector(*n) for n in ns]
    buffers.vertex_colors = [u.LinearColor(*c) for c in masks]
    # Seamless disc for tangent generation even on vertical faces. Terrain
    # shading itself uses world position. Leave the range's World10m UVs intact.
    circle = [(math.cos(i*math.tau/SPOKES), math.sin(i*math.tau/SPOKES))
              for i in range(SPOKES)]
    buffers.uv0 = [u.Vector2D(r*x, r*y) for r in range(ROWS, 0, -1)
                   for x, y in circle] + [u.Vector2D(0., 0.)]
    buffers.triangles = [u.IntVector(*f) for f in faces]
    before = dynamic.get_triangle_count()
    u.GeometryScript_MeshEdits.append_buffers_to_mesh(dynamic, buffers)
    need(dynamic.get_triangle_count() == before + CLIFF_TRIS, 'Rejected cliff triangles')


def build_backdrop(u, source):
    lod = u.GeometryScriptMeshReadLOD(lod_type=u.GeometryScriptLODType.SOURCE_MODEL)
    opts = u.GeometryScriptCopyMeshFromAssetOptions(request_tangents=False)
    mesh, outcome = u.GeometryScript_AssetUtils.copy_mesh_from_static_mesh(
        source, u.DynamicMesh(), opts, lod)
    need(outcome == u.GeometryScriptOutcomePins.SUCCESS, 'Read backdrop LOD0 failed')
    _, parts = u.GeometryScript_MeshDecomposition.split_mesh_by_components(mesh, None)
    parts = sorted(parts, key=lambda p: p.get_triangle_count())
    need([p.get_triangle_count() for p in parts] == [CLIFF_TRIS]*3 + [RANGE_TRIS],
         'Expected the v3 range and three separate cliffs')
    result = parts[-1]
    need(u.GeometryScript_MeshQueries.get_num_uv_sets(result) == 1, 'Expected World10m only')
    expected = lock_range(positions(u, result))
    u.log('VENTO_BACKDROP_V4_JOIN locked range island tris=1200000 vertices=602000 '
          'rectangle_m=(550,0)+/-(1150,950) edge=2000 buried_30m=2000 '
          'tower_lock=z<-45m (6 rings per cliff)')
    seen = set()
    moved = 0
    for part in parts[:-1]:
        old = list(positions(u, part))
        k, points, faces, ns, masks = reshape(old, colors(u, part))
        need(k not in seen, 'Duplicate tower')
        seen.add(k)
        keys = set(map(metre_key, points))
        changed = len(keys.difference(map(metre_key, old)))
        need(changed == len(points)-BASE_COUNT, 'Unexpected tower displacement')
        moved += changed
        expected.update(keys)
        snow = sum(r == 0 for r, _, _, _ in masks[BASE_COUNT:])
        need(snow > 0, 'Missing snow ledges')
        u.log(f'VENTO_BACKDROP_V4_CLIFF id={k} moved={changed} snow={snow} '
              f'top_m={max(p[2] for p in points):.1f}')
        append_cliff(u, result, points, faces, ns, masks)
    return result, expected, moved


def object_path(package):
    return package + '.' + package.rsplit('/', 1)[1]


def bind(comp, mesh, levels):
    comp.get_owner().modify()
    comp.modify()
    comp.set_static_mesh(mesh)
    need(comp.static_mesh == mesh and comp.get_material(0).get_path_name() == TERRAIN,
         'Backdrop mesh or terrain material binding failed')
    need(levels.save_current_level(), 'Failed to save Suncrest')


def duplicate(assets, source, comp, levels):
    need(source.get_path_name() == object_path(SOURCE) and SOURCE != TARGET,
         'Invalid v3 source')
    current = comp.static_mesh.get_path_name()
    need(current in (object_path(SOURCE), object_path(TARGET)), 'Unexpected backdrop asset')
    if assets.does_asset_exist(TARGET):
        previous = assets.load_asset(TARGET)
        need(previous and previous.get_path_name() == object_path(TARGET) and previous != source,
             'Refusing to delete an unexpected asset or redirector')
        del previous
        if current == object_path(TARGET):
            # Leave a valid on-disk binding even if this retry fails mid-build.
            bind(comp, source, levels)
        need(assets.delete_asset(TARGET), 'Could not remove previous backdrop v4')
    target = assets.duplicate_asset(SOURCE, TARGET)
    need(target and target != source and target.get_path_name() == object_path(TARGET),
         'Backdrop duplication failed')
    return target


def main():
    import unreal as u

    assets = u.EditorAssetLibrary
    levels = u.get_editor_subsystem(u.LevelEditorSubsystem)
    actors = u.get_editor_subsystem(u.EditorActorSubsystem)
    source = assets.load_asset(SOURCE)
    need(source and source.get_path_name() == object_path(SOURCE), 'Missing backdrop v3')
    before = source.get_num_triangles(0)
    need(before == RANGE_TRIS + 3*CLIFF_TRIS and source.get_num_sections(0) == 1
         and source.get_material(0).get_path_name() == TERRAIN, 'Unexpected v3 LOD0 or material')
    dynamic, expected, moved = build_backdrop(u, source)
    need(levels.load_level(MAP), 'Failed to load Suncrest')
    matches = [a for a in actors.get_all_level_actors() if a.get_actor_label() == 'Vento_Backdrop']
    need(len(matches) == 1, 'Expected one Vento_Backdrop')
    comp = matches[0].static_mesh_component
    need(comp.get_material(0).get_path_name() == TERRAIN, 'Unexpected backdrop material')
    target = duplicate(assets, source, comp, levels)
    options = u.GeometryScriptCopyMeshToAssetOptions(
        enable_recompute_normals=False, enable_recompute_tangents=True,
        replace_materials=False, emit_transaction=False)
    _, outcome = u.GeometryScript_AssetUtils.copy_mesh_to_static_mesh(
        dynamic, target, options, u.GeometryScriptMeshWriteLOD())
    need(outcome == u.GeometryScriptOutcomePins.SUCCESS, 'Write backdrop LOD0 failed')
    tris = target.get_num_triangles(0)
    need(tris == dynamic.get_triangle_count() and tris <= 2*before
         and target.get_num_sections(0) == 1, 'Unexpected LOD0 topology or budget')
    need(target.get_num_lods() == 2 and 0 < target.get_num_triangles(1) < tris,
         'Missing reduced backdrop LOD')
    need(target.get_material(0) == source.get_material(0), 'Asset material changed')
    vertices = u.ProceduralMeshLibrary.get_section_from_static_mesh(target, 0, 0)[0]
    verify_positions(expected, ((v.x, v.y, v.z) for v in vertices))
    u.log(f'VENTO_BACKDROP_V4_CHECK before={before} lod1={target.get_num_triangles(1)} '
          'protected_max_move_cm=0')
    need(assets.save_loaded_asset(target, False), 'Failed to save backdrop v4')
    bind(comp, target, levels)
    u.log(f'VENTO_BACKDROP_V4_OK tris={tris} moved={moved}')


if __name__ == '__main__':
    main()
