"""Build Suncrest's parked groomer in UE 5.9. Pure geometry in cm, +X forward, Z up."""
from collections import namedtuple
import math


MAP = '/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest'
OLD = '/Game/AlpineWorld/Props/Vento/SM_Groomer'
TARGET = '/Game/AlpineWorld/Props/Groomer/SM_VentoGroomerV2'
OUTSIDE = 'Resort_Groomer_1'
MAT_DIR = '/Game/AlpineWorld/Materials/Vento/'
# The light aluminium finish uses Vento's bright metal, the rams its dark metal.
MATERIALS = dict(BodyPaint='M_RedPaint', Chassis='M_FrameBlack', Rubber='M_Rubber',
                 Aluminium='M_Steel', Glass='M_Glass', Lights='M_LanternGlass',
                 Hydraulics='M_SignMetal', Comb='M_RubberMat')
RED, BLACK, RUBBER, ALLOY, GLASS, LIGHT, STEEL, MAT = MATERIALS
SINK_CM = 0.0
TRACK_HALF_RUN = 145
STRAIGHT_STEPS, END_STEPS = 30, 14
WING_SWEEP = 32
COMB_PITCH = 5


def need(ok, message):
    if not ok:
        raise RuntimeError(message)


def sub(a, b):
    return tuple(x-y for x, y in zip(a, b))


def offset(a, b, scale=1):
    return tuple(x+scale*y for x, y in zip(a, b))


def cross(a, b):
    x, y, z = a
    i, j, k = b
    return y*k-z*j, z*i-x*k, x*j-y*i


def unit(v):
    length = math.hypot(*v)
    need(length > 1e-8, 'Degenerate axis or triangle')
    return tuple(c/length for c in v)


def circle(n):
    for i in range(n):
        a = math.tau*i/n
        yield math.cos(a), math.sin(a)


class Part(namedtuple('Part', 'name slot rings loop', defaults=(False,))):
    """Loft transformed cross sections. Rings run CCW looking back along the path."""
    def faces(self):
        if not self.loop:
            yield self.rings[0][::-1]
            yield self.rings[-1]
        for i in range(0 if self.loop else 1, len(self.rings)):
            a, b = self.rings[i-1], self.rings[i]
            for j in range(len(a)):
                yield a[j-1], a[j], b[j], b[j-1]

    def reflected(self):
        return Part(self.name, self.slot, [
            [(x, -y, z) for x, y, z in reversed(r)] for r in self.rings], self.loop)


def bounds(parts):
    points = [p for part in parts for r in part.rings for p in r]
    return tuple((min(axis), max(axis)) for axis in zip(*points))


def section(x0, x1, half, z, cut):
    """Clipped corners on a horizontal body panel."""
    return [(x0+cut, -half, z), (x1-cut, -half, z), (x1, -half+cut, z),
            (x1, half-cut, z), (x1-cut, half, z), (x0+cut, half, z),
            (x0, half-cut, z), (x0, -half+cut, z)]


class Assembly(list):
    def panel(self, name, slot, *levels):
        self.append(Part(name, slot, [section(*level) for level in levels]))

    def box(self, name, slot, center, size, pitch=0):
        # Rotate in the XZ plane around the part centre (radians).
        a, b, c = (d/2 for d in size)
        x, y, z = center
        co, si = math.cos(pitch), math.sin(pitch)
        self.append(Part(name, slot, [
            [(x+i*co-k*si, y+j, z+i*si+k*co)
             for i, j in ((-a, -b), (a, -b), (a, b), (-a, b))]
            for k in (-c, c)]))

    def tube(self, name, slot, a, b, radius, n=12, bevel=0):
        axis = unit(sub(b, a))
        u = unit(cross((0, 0, 1) if abs(axis[2]) < .9 else (1, 0, 0), axis))
        v = cross(axis, u)
        levels = [(a, radius), (b, radius)]
        if bevel:
            levels = [(a, radius-bevel), (offset(a, axis, bevel), radius),
                      (offset(b, axis, -bevel), radius), (b, radius-bevel)]
        self.append(Part(name, slot, [
            [offset(offset(p, u, r*c), v, r*s) for c, s in circle(n)] for p, r in levels]))

    def ram(self, name, a, b, radius):
        d = sub(b, a)
        self.tube(name, STEEL, a, offset(a, d, .62), radius, 16, 1)
        self.tube(name, BLACK, offset(a, d, .56), offset(a, d, .65), radius+1, 16)
        self.tube(name, ALLOY, offset(a, d, .63), b, radius*.62, 16)
        for x, y, z in (a, b):
            self.tube(name, STEEL, (x, y-7, z), (x, y+7, z), radius+2, 16)
            self.tube(name, ALLOY, (x, y-8, z), (x, y+8, z), radius*.65)


def belt_path():
    # Tangent stations around a stadium. Each shoe lands halfway to the next.
    h = TRACK_HALF_RUN
    for side, start in ((1, 0), (-1, math.pi)):
        for i in range(STRAIGHT_STEPS):
            yield side*h*(2*i/STRAIGHT_STEPS-1), start
        for i in range(END_STEPS):
            yield side*h, start+math.pi*i/END_STEPS


def track_point(station, y, radius):
    x, a = station
    return x+radius*math.sin(a), y, 46-radius*math.cos(a)


def track():
    p = Assembly()
    path = list(belt_path())
    for y in (94, 129, 168, 204):
        p.append(Part('belt', RUBBER, [
            [track_point(t, yy, r) for yy, r in
             ((y-11, 40), (y+11, 40), (y+11, 35), (y-11, 35))]
            for t in path], True))
    for i, t in enumerate(path):
        a, b = track_point(path[i-1], 149, 40), track_point(t, 149, 40)
        pitch = math.atan2(b[2]-a[2], b[0]-a[0])
        mid = offset(a, sub(b, a), .5)
        normal = (math.sin(pitch), 0, -math.cos(pitch))
        p.box('shoe', ALLOY, offset(mid, normal, .5), (7, 142, 2), pitch)
        p.box('cleat', ALLOY, offset(mid, normal, 3.6), (2.6, 142, 4.8), pitch)
        for y in (94, 204):
            base = (mid[0]+2.3*math.cos(pitch), y, mid[2]+2.3*math.sin(pitch))
            p.tube('shoe fastener', STEEL, offset(base, normal, 1),
                   offset(base, normal, 2.4), 1, 6)
    p.box('bogie', BLACK, (0, 133, 46), (310, 104, 33))
    for i in range(-2, 3):
        x = i*TRACK_HALF_RUN/2

        def disc(name, slot, y0, y1, r, bevel=0):
            p.tube(name, slot, (x, y0, 46), (x, y1, 46), r, 36, bevel)

        disc('road wheel', RUBBER, 179, 209, 35.5, 3)
        disc('rim', STEEL, 205, 211, 26, 1.5)
        disc('rim inset', BLACK, 210, 212, 22)
        disc('hub', RED, 211, 215, 14, 1)
        disc('axle cap', ALLOY, 214, 217, 7, .8)
        for c, s in circle(8):
            p.tube('lug', ALLOY, (x+10*c, 214, 46+10*s), (x+10*c, 216, 46+10*s), 1.3, 6)
        for c, s in circle(6):
            p.tube('hub spoke', STEEL, (x+10*c, 211, 46+10*s),
                   (x+24*c, 211, 46+24*s), 3, 8)
    return p

def body(p):
    p.panel('keel', BLACK, (-167, 149, 60, 29, 16), (-185, 176, 74, 84, 21),
            (-182, 171, 74, 103, 18))
    p.panel('deck', STEEL, (-190, 177, 131, 95, 23), (-193, 183, 134, 104, 25))
    p.panel('engine', RED, (-185, 8, 114, 103, 15), (-183, 8, 112, 149, 16),
            (-166, 5, 101, 167, 19), (-154, 2, 94, 171, 18))
    p.panel('bonnet vent', BLACK, (-140, -43, 72, 170, 9), (-139, -44, 71, 174, 9))
    for x in range(-133, -46, 7):
        p.box('louvre', STEEL, (x, 0, 174), (3, 132, 3), .25)
    p.tube('silencer', BLACK, (-53, 73, 165), (-53, 73, 211), 11, 24, 2)
    p.tube('stack', STEEL, (-53, 73, 210), (-53, 73, 251), 6, 20)
    p.tube('elbow', STEEL, (-53, 73, 249), (-66, 73, 259), 6, 20)
    p.tube('outlet', BLACK, (-66, 73, 259), (-67, 73, 259.8), 4.7, 20)

    p.panel('cab nose', RED, (-18, 172, 115, 103, 19), (-17, 188, 119, 128, 24),
            (-12, 171, 112, 151, 22))
    p.panel('seal', BLACK, (-13, 172, 113, 149, 22), (-10, 169, 111, 156, 21))
    # A deep wraparound windscreen, wider at the sill and projecting over the nose.
    low, high = (-9, 167, 109, 154, 21), (1, 193, 103, 254, 22)
    p.panel('cab glass', GLASS, low, high)
    for i, (a, b) in enumerate(zip(section(*low), section(*high))):
        p.tube('pillar', BLACK if i in (2, 3) else RED, a, b, 4, 12)
    p.panel('visor', BLACK, (-4, 197, 110, 251, 20), (-7, 200, 114, 258, 22))
    p.panel('roof', RED, (-6, 200, 114, 258, 22), (-3, 196, 111, 265, 23),
            (9, 181, 98, 271, 25))
    p.box('light bar', BLACK, (179, 0, 271), (16, 166, 14))
    for y in range(-72, 73, 12):
        p.box('work light', LIGHT, (187, y, 271), (3, 9, 8))
    p.tube('beacon base', BLACK, (42, 0, 269), (42, 0, 277), 12, 20, 1)
    p.tube('beacon', LIGHT, (42, 0, 276), (42, 0, 290), 9, 20, 2)

    for s in (-1, 1):
        p.tube('roof rail', STEEL, (26, s*85, 279), (128, s*85, 279), 2.4)
        for x in (27, 127):
            p.tube('rail foot', BLACK, (x, s*85, 266), (x, s*85, 280), 3)
        p.box('running board', RED, (0, s*137, 101), (309, 32, 9))
        p.box('tread plate', BLACK, (5, s*138, 106), (280, 26, 3))
        for x in range(-123, 144, 12):
            p.box('step grip', STEEL, (x, s*138, 108), (3, 23, 2))
        p.box('side intake', BLACK, (-104, s*113, 132), (84, 4, 28))
        for x in range(-140, -64, 7):
            p.box('vent', STEEL, (x, s*116, 132), (3, 3, 27), -.27)
        p.box('radiator', BLACK, (-184, s*49, 132), (5, 86, 35))
        for z in range(118, 150, 4):
            p.box('radiator fin', STEEL, (-187, s*49, z), (2, 83, 1.1))
        for y in range(12, 92, 10):
            p.box('grille', BLACK, (-188, s*y, 133), (2, 1.5, 33))
        p.box('tail surround', BLACK, (-190, s*91, 108), (10, 32, 16))
        p.box('tail lens', RED, (-195, s*91, 108), (3, 26, 10))
        p.box('headlamp surround', BLACK, (184, s*69, 126), (12, 46, 19))
        for y in (58, 79):
            p.box('headlamp', LIGHT, (190, s*y, 126), (4, 17, 11))
        p.box('rear work light', BLACK, (-5, s*72, 254), (13, 34, 14))
        p.box('rear lens', LIGHT, (-12, s*72, 254), (3, 28, 9))
        p.tube('door post', BLACK, (46, s*109, 153), (48, s*103, 254), 3)
        p.tube('handle', STEEL, (56, s*111, 167), (77, s*111, 167), 3)
        p.tube('mirror arm', BLACK, (148, s*106, 233), (159, s*148, 235), 2.6)
        p.tube('mirror stay', BLACK, (144, s*108, 204), (159, s*148, 225), 2)
        p.box('mirror', BLACK, (159, s*149, 221), (10, 19, 36))
        p.box('mirror face', GLASS, (154, s*149, 221), (2, 15, 31))
        p.tube('wiper arm', BLACK, (170, s*70, 155), (181, s*23, 198), 1.6, 8)
        p.tube('wiper blade', BLACK, (173, s*19, 166), (190, s*27, 230), 2, 8)


def blade(p):
    # Three concave mouldboards, each lofted up the arc. Sweep the wings forward.
    def edge(y, z):
        return 242 + .009*(z-60)**2 + max(0, abs(y)-172)*WING_SWEEP/88

    def sheet(name, slot, y0, y1, zs, back, front):
        p.append(Part(name, slot, [
            [(edge(y, z)+dx, y, z) for dx, y in
             ((back, y0), (front, y0), (front, y1), (back, y1))] for z in zs]))

    for lo, hi in ((-260, -173), (-172, 172), (173, 260)):
        sheet('blade', RED, lo, hi, range(10, 111, 5), -6, 0)
        sheet('cutting edge', ALLOY, lo, hi, (4, 10, 17), -7, 1)
        sheet('top rail', STEEL, lo, hi, (106, 110, 115), -8, 2)
        for y in range(lo+8, hi, 15):
            x = edge(y, 13)
            p.tube('edge stud', STEEL, (x, y, 13), (x+2.5, y, 13), 1.7, 6)
        for y in range(lo+9, hi-5, 34):
            sheet('blade rib', STEEL, y-2, y+2, range(15, 106, 10), -15, -5)
    p.box('pivot carrier', BLACK, (232, 0, 59), (16, 330, 18))
    p.tube('kingpin', STEEL, (220, 0, 27), (220, 0, 88), 11, 20)
    for s in (-1, 1):
        p.ram('rake', (218, s*9, 74), (246, s*34, 96), 5)
        p.tube('push arm', STEEL, (130, s*53, 44), (230, s*67, 54), 10, 8)
        p.ram('lift', (152, s*49, 91), (226, s*60, 45), 6)
        p.ram('angle', (197, s*55, 55), (231, s*141, 65), 5)
        p.ram('wing', (229, s*123, 60), (249, s*232, 60), 5)
        p.tube('wing hinge', BLACK, (236, s*172, 32), (236, s*172, 88), 8, 16)
        p.tube('wing pin', ALLOY, (236, s*172, 29), (236, s*172, 91), 4)
        sheet('cheek', RED, *sorted((s*254, s*260)), range(10, 111, 5), -7, 19)


def tiller(p):
    p.tube('rotor', STEEL, (-249, -218, 26), (-249, 218, 26), 21, 32)
    # Leave the teeth exposed underneath the rolled guard. Reinforced bands
    # wrap over its ends and the lift arm mounts.
    def hood(name, slot, lo, hi, inner, outer):
        rings = []
        for degrees in range(0, 201, 10):
            a = math.radians(degrees)
            rings.append([(-249+r*math.cos(a), y, 26+r*math.sin(a))
                          for r, y in ((inner, lo), (outer, lo), (outer, hi), (inner, hi))])
        p.append(Part(name, slot, rings))

    hood('rotor cover', BLACK, -217, 217, 22, 25)
    for y in (-210, -88, 0, 88, 210):
        hood('guard band', STEEL, y-3, y+3, 24, 27)
    p.box('tiller rail', BLACK, (-248, 0, 53), (37, 454, 19))
    p.box('guard', RED, (-249, 0, 64), (42, 450, 6))
    p.box('crosshead', STEEL, (-241, 0, 73), (19, 356, 13))
    p.box('hitch', BLACK, (-184, 0, 82), (24, 131, 51))
    for s in (-1, 1):
        p.tube('tow arm', STEEL, (-169, s*45, 54), (-245, s*87, 56), 9, 8)
        p.ram('tiller lift', (-185, s*23, 101), (-243, s*64, 69), 6)
        p.ram('tiller tilt', (-242, s*66, 74), (-249, s*194, 56), 5)
        p.tube('end bearing', BLACK, (-249, s*212, 26), (-249, s*228, 26), 24, 24)
        p.tube('drive', STEEL, (-249, s*227, 26), (-249, s*233, 26), 15, 24, 2)
        p.box('skirt', MAT, (-256, s*235, 25), (66, 6, 46))
        p.box('skid', STEEL, (-261, s*235, 3), (62, 10, 4))
        p.box('skid nose', STEEL, (-220, s*235, 8.5), (24, 9.8, 4), .46)
        for x in (-279, -255, -231):
            p.tube('skirt bolt', ALLOY, (x, s*237, 39), (x, s*240, 39), 2.5, 6)
        for j in range(3):
            # Slack loops over the lift linkage, clamped at the manifold.
            hose = []
            for i in range(13):
                t = i/12
                hose.append((-190-63*t, s*(14+j*7+29*t*t),
                             101-37*t+(145-10*j)*t*(1-t)))
            for a, b in zip(hose, hose[1:]):
                p.tube('flex hose', RUBBER, a, b, 2.8, 10)
            p.tube('coupler', ALLOY, hose[-2], hose[-1], 4, 6)
    for y in range(-210, 211, 7):
        p.box('tooth', ALLOY, (-266, y, 17), (6, 3, 26), -.45)

    # Draped rubber segments and finer raised ribs follow the same curved profile.
    def flap(name, lo, hi, bottom, top):
        p.append(Part(name, MAT, [
            [(x, lo, z+bottom), (x, lo, z+top), (x, hi, z+top), (x, hi, z+bottom)]
            for x, z in ((-263, 45), (-281, 18), (-298, 5), (-320, 1))]))

    for y in range(-230, 230, 46):
        flap('finisher', y, y+45.5, 0, 3)
        p.box('retainer', STEEL, (-268, y+23, 49), (6, 44, 9))
        for yy in (y+6, y+40):
            p.tube('retainer bolt', ALLOY, (-270, yy, 49), (-273, yy, 49), 2, 6)
    for y in range(-228, 229, COMB_PITCH):
        flap('comb', y, y+1.8, 2, 5)


def parts():
    machine = Assembly()
    right = track()
    machine.extend(right)
    machine.extend(part.reflected() for part in right)
    body(machine)
    blade(machine)
    tiller(machine)
    return machine

class Buffers:
    """Split at hard edges. Project each face in metres for tangent generation."""
    def __init__(self):
        self.vertices, self.normals, self.uv, self.triangles = [], [], [], []

    def add(self, face):
        start = len(self.vertices)
        u = unit(sub(face[1], face[0]))
        n = unit(cross(u, sub(face[2], face[0])))
        v = cross(n, u)
        for point in face:
            self.vertices.append(point)
            self.normals.append(n)
            delta = sub(point, face[0])
            self.uv.append(tuple(sum(x*y for x, y in zip(axis, delta))/100 for axis in (u, v)))
        for i in range(1, len(face)-1):
            # UE GeometryCore takes edge2 cross edge1.
            self.triangles.append((start, start+i+1, start+i))


def mesh_buffers(machine):
    buffers = {slot: Buffers() for slot in MATERIALS}
    for part in machine:
        for face in part.faces():
            buffers[part.slot].add(face)
    return buffers


def build_mesh(u, machine):
    assets = u.EditorAssetLibrary
    materials = [u.load_asset(MAT_DIR+name) for name in MATERIALS.values()]
    need(all(materials), 'Missing Vento groomer material')
    dynamic = u.DynamicMesh()
    total = 0
    for index, (slot, data) in enumerate(mesh_buffers(machine).items()):
        buffers = u.GeometryScriptSimpleMeshBuffers()
        buffers.vertices = [u.Vector(*p) for p in data.vertices]
        buffers.normals = [u.Vector(*n) for n in data.normals]
        buffers.uv0 = [u.Vector2D(*uv) for uv in data.uv]
        buffers.triangles = [u.IntVector(*tri) for tri in data.triangles]
        u.GeometryScript_MeshEdits.append_buffers_to_mesh(dynamic, buffers, index)
        total += len(data.triangles)
        need(data.triangles and dynamic.get_triangle_count() == total, 'Append failed '+slot)
        u.log(f'GROOMER slot={slot} material={MATERIALS[slot]} tris={len(data.triangles)}')
    need(40000 <= total <= 80000, f'Triangle budget exceeded or underfilled ({total})')

    if assets.does_asset_exist(TARGET):
        mesh = u.load_asset(TARGET)
        need(isinstance(mesh, u.StaticMesh), 'Expected a static mesh at '+TARGET)
        u.log(f'GROOMER rebuilding {TARGET} old_tris={mesh.get_num_triangles(0)}')
    else:
        create = u.GeometryScriptCreateNewStaticMeshAssetOptions(
            enable_collision=False, enable_recompute_tangents=True)
        mesh, outcome = u.GeometryScript_NewAssetUtils.create_new_static_mesh_asset_from_mesh(
            dynamic, TARGET, create)
        need(mesh and outcome == u.GeometryScriptOutcomePins.SUCCESS, 'Create failed '+TARGET)
    need(mesh.get_path_name().split('.')[0] == TARGET, 'Unexpected target package')
    # The creation API has no material list. Write LOD0 with the named slots on every run.
    options = u.GeometryScriptCopyMeshToAssetOptions(
        enable_recompute_normals=False, enable_recompute_tangents=True,
        replace_materials=True, new_materials=materials, new_material_slot_names=list(MATERIALS),
        emit_transaction=False)
    _, outcome = u.GeometryScript_AssetUtils.copy_mesh_to_static_mesh(
        dynamic, mesh, options, u.GeometryScriptMeshWriteLOD())
    need(outcome == u.GeometryScriptOutcomePins.SUCCESS, 'Groomer LOD0 write failed')
    need(mesh.get_num_triangles(0) == total and mesh.get_num_sections(0) == len(materials),
         'Unexpected built topology')
    need(len(mesh.static_materials) == len(materials), 'Unexpected slot count')
    for i, slot in enumerate(MATERIALS):
        need(mesh.get_material(i) == materials[i] and
             str(mesh.static_materials[i].material_slot_name).lower() == slot.lower(), 'Bad slot '+slot)
    b = mesh.get_bounds()
    for axis, (lo, hi) in zip('xyz', bounds(machine)):
        center, extent = getattr(b.origin, axis), getattr(b.box_extent, axis)
        need(abs(center-extent-lo) < .1 and abs(center+extent-hi) < .1, 'Bad bounds '+axis)
    need(assets.save_loaded_asset(mesh, False), 'Groomer save failed')
    return mesh


class Ground:
    """Read only the mountain triangles over the parking spot."""
    def __init__(self, u, mountain):
        comp = mountain.static_mesh_component
        scale, rot = comp.get_world_scale(), comp.get_world_rotation()
        need((scale.x, scale.y, scale.z) == (1, 1, 1) and rot.pitch == rot.roll == rot.yaw == 0,
             'Expected unrotated unit-scale Vento mountain')
        self.vertices, self.indices = u.ProceduralMeshLibrary.get_section_from_static_mesh(
            comp.static_mesh, 0, 0)[:2]
        self.origin = mountain.get_actor_location()

    def __call__(self, x, y):
        x, y = x-self.origin.x, y-self.origin.y
        for i in range(0, len(self.indices), 3):
            a, b, c = (self.vertices[self.indices[i+j]] for j in range(3))
            if not min(a.x, b.x, c.x) <= x <= max(a.x, b.x, c.x):
                continue
            d = (b.y-c.y)*(a.x-c.x)+(c.x-b.x)*(a.y-c.y)
            if not d:
                continue
            s = ((b.y-c.y)*(x-c.x)+(c.x-b.x)*(y-c.y))/d
            t = ((c.y-a.y)*(x-c.x)+(a.x-c.x)*(y-c.y))/d
            if min(s, t, 1-s-t) >= -1e-6:
                return self.origin.z+s*a.z+t*b.z+(1-s-t)*c.z
        raise RuntimeError('No mountain below outside groomer')


def main():
    import unreal as u

    levels = u.get_editor_subsystem(u.LevelEditorSubsystem)
    actors = u.get_editor_subsystem(u.EditorActorSubsystem)
    need(levels.load_level(MAP), 'Load Suncrest failed')
    all_actors = actors.get_all_level_actors()

    def one(label):
        matches = [a for a in all_actors if a.get_actor_label() == label]
        need(len(matches) == 1, f'Expected one {label}, found {len(matches)}')
        return matches[0]

    # place_vento_resort.py parked two outside. The bay vehicle is part of
    # SM_GroomerGarage. Only the near, low-X vehicle is visible in r36_piste.
    garage = one('Resort_GroomerShed')
    other = one('Resort_Groomer_2')
    actor = one(OUTSIDE)
    comp = actor.static_mesh_component
    old = comp.static_mesh
    need(old and old.get_path_name().split('.')[0] in (OLD, TARGET), 'Unexpected outside mesh')
    loc, rot = actor.get_actor_location(), actor.get_actor_rotation()
    shed = garage.get_actor_location()
    need(loc.x < shed.x < other.get_actor_location().x and loc.y > shed.y,
         'Groomer parking layout changed')
    collision = comp.get_collision_enabled()
    u.log(f'GROOMER untouched garage={garage.static_mesh_component.static_mesh.get_name()} '
          f'other={other.get_actor_label()} at={other.get_actor_location()}')
    u.log(f'GROOMER old actor={OUTSIDE} mesh={old.get_name()} tris={old.get_num_triangles(0)} '
          f'location={loc} rotation={rot} scale={actor.get_actor_scale3d()} collision={collision}')
    snow = Ground(u, one('Vento_Mountain'))(loc.x, loc.y)
    mesh = build_mesh(u, parts())
    b = mesh.get_bounds()
    bottom = b.origin.z-b.box_extent.z
    z = snow-bottom-SINK_CM
    actor.modify()
    comp.modify()
    if old != mesh:
        need(comp.set_static_mesh(mesh), 'Groomer swap failed')
    for i in range(len(MATERIALS)):
        if comp.get_material(i) != mesh.get_material(i):
            comp.set_material(i, None)
    comp.set_collision_enabled(u.CollisionEnabled.NO_COLLISION)
    actor.set_actor_scale3d(u.Vector(1, 1, 1))
    actor.set_actor_location_and_rotation(
        u.Vector(loc.x, loc.y, z), u.Rotator(roll=0, pitch=0, yaw=rot.yaw), False, False)
    pos, facing = actor.get_actor_location(), actor.get_actor_rotation()
    scale = actor.get_actor_scale3d()
    need(abs(pos.x-loc.x)+abs(pos.y-loc.y)+abs(pos.z-z) < .01 and
         abs(math.remainder(facing.yaw-rot.yaw, 360)) < .01 and
         abs(facing.roll)+abs(facing.pitch) < .01 and (scale.x, scale.y, scale.z) == (1, 1, 1),
         'Groomer placement failed')
    need(comp.static_mesh == mesh and comp.get_collision_enabled() == u.CollisionEnabled.NO_COLLISION
         and all(comp.get_material(i) == mesh.get_material(i) for i in range(len(MATERIALS))),
         'Groomer component check failed')
    u.log(f'GROOMER new actor={OUTSIDE} mesh={mesh.get_name()} location={pos} rotation={facing} '
          f'scale={scale} snow={snow:.3f} bottom={bottom:.3f} collision={comp.get_collision_enabled()}')
    need(levels.save_current_level(), 'Save Suncrest failed')
    u.log(f'VENTO_GROOMER_V2_OK tris={mesh.get_num_triangles(0)}')


if __name__ == '__main__':
    main()
