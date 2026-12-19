"""Suncrest lift visuals. UE 5.9 editor Python, centimetres, +X along travel."""
import math
import random
from collections import defaultdict

import unreal as u

ROOT = '/Game/AlpineWorld/'
MAP = ROOT + 'Mountains/Vento/Suncrest/L_Suncrest'
KIT = ROOT + 'Props/Lift/Suncrest52'
PREFIX = 'Vento_Wire_R52_'
V = u.Vector
actors = u.get_editor_subsystem(u.EditorActorSubsystem)
levels = u.get_editor_subsystem(u.LevelEditorSubsystem)
eal = u.EditorAssetLibrary

ROPE_CM, DRAW_CM = 5.0, 16.0
STEP, OVERLAP = 450, 4
SAG = {'Chair': .021, 'Gondola': .016}
CABINS_PER_LANE = 16
CABIN_DROP = 408
OCCUPANCY = .72
UP = V(0, 0, 1)


def need(ok, message):
    if not ok:
        raise RuntimeError('WIRE: ' + message)


def heading(d):
    return math.degrees(math.atan2(d.y, d.x))


def horizontal(d):
    length = math.hypot(d.x, d.y)
    need(length > .01, 'vertical or empty span')
    return V(d.x / length, d.y / length, 0)


def yaw(angle):
    return u.Rotator(roll=0, pitch=0, yaw=angle)


def bottom(mesh):
    b = mesh.get_bounds()
    return b.origin.z - b.box_extent.z


def unit(mesh, cm):
    """Mesh units per authored cm. Lift and resort FBXs imported at different scales."""
    size = 2 * mesh.get_bounds().box_extent.z
    need(size > 0, 'empty bounds ' + mesh.get_name())
    return size / cm


class Ground:
    """Read terrain triangles once. No trace, collision edit or dependency on a renderer."""
    def __init__(self, mountain):
        c = mountain.static_mesh_component
        verts, indices = u.ProceduralMeshLibrary.get_section_from_static_mesh(c.static_mesh, 0, 0)[:2]
        need(verts and indices and len(indices) % 3 == 0, 'terrain section')
        transform = c.get_world_transform()
        v = [transform.transform_location(p) for p in verts]
        self.cells = {}
        for i in range(0, len(indices), 3):
            tri = [v[indices[i+j]] for j in range(3)]
            xs = [int(p.x // 1000) for p in tri]
            ys = [int(p.y // 1000) for p in tri]
            for x in range(min(xs), max(xs)+1):
                for y in range(min(ys), max(ys)+1):
                    self.cells.setdefault((x, y), []).append(tri)

    def __call__(self, x, y):
        for a, b, c in self.cells.get((int(x//1000), int(y//1000)), ()):
            d = (b.y-c.y)*(a.x-c.x) + (c.x-b.x)*(a.y-c.y)
            if not d:
                continue
            s = ((b.y-c.y)*(x-c.x) + (c.x-b.x)*(y-c.y)) / d
            t = ((c.y-a.y)*(x-c.x) + (a.x-c.x)*(y-c.y)) / d
            if min(s, t, 1-s-t) >= -1e-6:
                return a.z*s + b.z*t + c.z*(1-s-t)
        raise RuntimeError('no ground at %.1f %.1f' % (x, y))


def sheaves(kind, mesh, xf):
    """Two ends of each wheel train, ordered across the line by world Y."""
    gondola = kind == 'Gondola'
    height, top = (1810, 1705) if gondola else (
        (1432, 1380) if mesh.get_name().endswith('_A') else (932, 880))
    k = unit(mesh, height)
    trains = []
    for side in (-1, 1):
        pair = []
        for end in (-1, 1):
            x, y = (end*150, side*320) if gondola else (side*350, end*137.5)
            p = xf.transform_location(V(x*k, y*k, bottom(mesh)+top*k))
            pair.append(p + UP*(ROPE_CM/2))
        trains.append(sorted(pair, key=lambda p: -p.x))
    return sorted(trains, key=lambda pair: pair[0].y)


def catenary(a, b, ratio):
    """Unequal-height catenary. Solve its horizontal shift from the endpoint rise."""
    d = b-a
    run = math.hypot(d.x, d.y)
    need(run > 1, 'invalid span')
    # a_parameter ~= run^2 / (8 * sag). Compensate for the chord slope.
    radius = d.length() / (8*ratio)
    shift = math.asinh(d.z / (2*radius*math.sinh(run/(2*radius)))) - run/(2*radius)
    n = max(2, math.ceil(d.length()/STEP))
    points = [a]
    for i in range(1, n):
        t = i/n
        rise = radius*(math.cosh(shift+run*t/radius)-math.cosh(shift))
        points.append(V(a.x+d.x*t, a.y+d.y*t, a.z+rise))
    return points + [b]


def turnaround(wire, centre, forward, radius, reach):
    """Trace the rear half of the bullwheel, then the straight loading guides."""
    right = V(-forward.y, forward.x, 0)
    arc = [centre + right*(radius*math.cos(i*math.pi/24)) -
           forward*(radius*math.sin(i*math.pi/24)) for i in range(25)]
    ends = [arc[0]+forward*reach, arc[-1]+forward*reach]
    wire.path([ends[0]] + arc + [ends[1]])
    return sorted(ends, key=lambda p: p.y)


def boarding_rail(wire, station, xf):
    """Detached boarding loop under StationV2's rails, through its four baked grips."""
    k = unit(station, 1410)

    def rail(x, y):
        return xf.transform_location(V(x*k, y*k, bottom(station)+552*k))

    # The front is imported +Y. The clamp bottoms are at 551 cm and
    # the underside of the rail is at 551.5 cm (make_vento_station_v2.py).
    arc = [rail(-500+400*math.cos(i*math.pi/24), -600-400*math.sin(i*math.pi/24))
           for i in range(25)]
    wire.path([rail(-100, 1490)] + arc + [rail(-900, 1490)])


# Linear RGB plus roughness in vertex alpha. One draw section for all solid
# parts of a model, with a second section only for the cabin glazing.
STEEL = (.37, .44, .50, .34)
BRIGHT = (.74, .80, .83, .26)
IRON = (.083, .108, .145, .4)
BLACK = (.017, .023, .032, .58)
WHITE = (.88, .90, .86, .37)
RED = (.73, .022, .035, .29)
ORANGE = (.97, .23, .026, .54)
GOLD = (.99, .63, .035, .42)
TEAL = (.012, .45, .42, .49)
BLUE = (.033, .21, .85, .44)
PLUM = (.41, .055, .34, .55)
GLASS = (.045, .115, .19, .105)
SIDES = (-1, 1)


def cross(a, b):
    return V(a.y*b.z-a.z*b.y, a.z*b.x-a.x*b.z, a.x*b.y-a.y*b.x)


def dot(a, b):
    return a.x*b.x + a.y*b.y + a.z*b.z


def normalized(d):
    length = d.length()
    need(length > 1e-5, 'degenerate edge')
    return d*(1/length)


class Section:
    def __init__(self):
        self.vertices, self.normals, self.colors, self.uv, self.tris = [], [], [], [], []

    def face(self, color, points):
        start = len(self.vertices)
        x = normalized(points[1]-points[0])
        n = normalized(cross(x, points[2]-points[0]))
        y = cross(n, x)
        for p in points:
            self.vertices.append(p)
            self.normals.append(n)
            self.colors.append(u.LinearColor(*color))
            d = p-points[0]
            self.uv.append(u.Vector2D(dot(x, d)/100, dot(y, d)/100))
        # GeometryCore uses edge2 cross edge1 for the front face.
        for i in range(1, len(points)-1):
            self.tris.append(u.IntVector(start, start+i+1, start+i))


class Model:
    def __init__(self):
        self.sections = defaultdict(Section)

    def loft(self, color, *rings):
        """Convex rings in CCW order looking back from the last ring."""
        face = self.sections['Glass' if color == GLASS else 'Finish'].face
        face(color, rings[0][::-1])
        for a, b in zip(rings, rings[1:]):
            for i in range(len(a)):
                face(color, [a[i-1], a[i], b[i], b[i-1]])
        face(color, rings[-1])

    def shell(self, color, *profiles):
        def ring(z, x, y, cut):
            pts = [(x-cut, y), (-x+cut, y), (-x, y-cut), (-x, -y+cut),
                   (-x+cut, -y), (x-cut, -y), (x, -y+cut), (x, y-cut)]
            return [V(a, b, z) for a, b in pts]
        self.loft(color, *(ring(*p) for p in profiles))

    def box(self, color, centre, size):
        x, y, z = (s*.5 for s in size)
        self.loft(color, *[[V(*centre)+V(i*x, j*y, h)
                            for i, j in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
                           for h in (-z, z)])

    def tube(self, color, start, end, radius, sides=8, tip=None):
        a, b = V(*start), V(*end)
        axis = normalized(b-a)
        x = normalized(cross(axis, UP if abs(axis.z) < .95 else V(0, 1, 0)))
        y = cross(axis, x)
        offsets = [x*math.cos(math.tau*i/sides)+y*math.sin(math.tau*i/sides)
                   for i in range(sides)]
        self.loft(color, [a+d*radius for d in offsets], [b+d*(tip or radius) for d in offsets])

    def bend(self, color, radius, *path, sides=6):
        for a, b in zip(path, path[1:]):
            self.tube(color, a, b, radius, sides)


def tower(height, gauge, half):
    """Pivot at rope level between the two sheave trains. Keep hardware full size on tall towers."""
    m = Model()
    z = -height
    m.box((.44, .43, .39, .9), (0, 0, z+5), (222, 222, 160))
    m.tube(IRON, (0, 0, z+85), (0, 0, z+102), 95, 16)
    m.tube(STEEL, (0, 0, z+98), (0, 0, -55), 68, 16, 42)
    m.tube(ORANGE, (0, 0, z+102), (0, 0, z+235), 79, 12)
    for level in (z+109, z+226):
        m.tube(IRON, (0, 0, level), (0, 0, level+6), 80, 12)
    for i in range(1, math.ceil(height/650)):
        h = z+(height-240)*i/math.ceil(height/650)+160
        r = 68-26*(h-z-98)/(height-153)+6
        m.tube(IRON, (0, 0, h), (0, 0, h+12), r, 16)
    # Ladder on the downhill face, with brackets and raised handholds.
    for side in SIDES:
        m.box(BRIGHT, (-94, side*25, -height*.5+143), (7, 7, height-174))
    for i, level in enumerate(range(int(z)+254, -40, 34)):
        m.box(IRON, (-94, 0, level), (6, 54, 5))
        if i % 7 == 0:
            m.box(STEEL, (-65, 0, level), (66, 12, 7))

    m.box(IRON, (0, 0, -67), (112, 130, 86))
    m.box(STEEL, (0, 0, -62), (52, gauge*2+54, 42))
    m.box(BRIGHT, (0, 0, 104), (29, gauge*2+94, 18))
    for side in SIDES:
        y = gauge*side
        m.tube(IRON, (0, 0, -238), (0, y*.77, -70), 15)
        m.tube(STEEL, (0, y*.52, -56), (0, y*.71, 100), 11)
        m.box(ORANGE, (0, y+side*40, 104), (31, 18, 21))
        # Inboard service walk with a guard rail, separate walking surface and posts.
        walk = y-side*72
        m.box(IRON, (0, walk, -46), (2*half+60, 76, 9))
        rail = walk-side*34
        for x in (-half-20, 0, half+20):
            m.box(STEEL, (x, rail, 5), (6, 6, 104))
        for h in (10, 56):
            m.box(BRIGHT, (0, rail, h), (2*half+46, 6, 6))
        m.box(IRON, (0, y, -69), (half*2+24, 19, 26))
        for i in range(6):
            x = half*(2*i/5-1)
            h = -22-DRAW_CM/2
            m.box(STEEL, (x, y, -49), (13, 20, 38))
            for color, width, radius in ((BLACK, 13, 22), (BRIGHT, 15, 15), (IRON, 19, 7)):
                m.tube(color, (x, y-width, h), (x, y+width, h), radius, 10)
    return m


def rope():
    m = Model()
    m.tube(BLACK, (-50, 0, 0), (50, 0, 0), DRAW_CM/2)
    return m


def grip():
    # Separate pivot lets the jaw pitch with the rope while the carrier stays upright.
    m = Model()
    m.tube(IRON, (-42, 0, 0), (42, 0, 0), 14)
    for x in (-32, 19):
        m.tube(BRIGHT, (x, 0, 0), (x+13, 0, 0), 18)
    m.box(STEEL, (0, 10, -7), (42, 24, 21))
    m.tube(BRIGHT, (-8, 10, 6), (28, 31, 23), 5)
    m.tube(BLACK, (28, 24, 23), (28, 39, 23), 10)
    return m


def cabin():
    m = Model()
    m.bend(BRIGHT, 11, (0, 14, 0), (0, 48, -21), (0, 59, -87),
           (0, 45, -110), (0, 0, -123), sides=10)
    m.tube(IRON, (-34, 0, -124), (34, 0, -124), 16)
    for side in SIDES:
        m.box(STEEL, (0, 63*side, -139), (152, 15, 16))
    m.box(IRON, (0, 0, -134), (53, 150, 14))

    z = -CABIN_DROP
    m.shell(BLACK, (z, 112, 110, 25), (z+13, 135, 126, 32))
    m.shell(RED, (z+13, 135, 126, 32), (-348, 150, 139, 36), (-327, 151, 140, 36))
    m.shell(BRIGHT, (-342, 151, 141, 36), (-336, 152, 142, 36))
    m.shell(BLACK, (-329, 153, 142, 37), (-319, 153, 142, 37))
    # Bowed panes reflect the sky at different angles across the belt line.
    m.shell(GLASS, (-319, 149, 139, 36), (-239, 154, 142, 36), (-173, 135, 126, 32))
    m.shell(IRON, (-174, 140, 131, 32), (-163, 137, 128, 32))
    m.shell(RED, (-163, 137, 128, 32), (-148, 119, 110, 29))
    m.shell(STEEL, (-148, 118, 109, 28), (-143, 111, 102, 28))
    for s in SIDES:
        for t in SIDES:
            m.bend(RED, 9, (s*114, t*139, -326), (s*118, t*142, -239),
                   (s*103, t*126, -166))
            m.bend(IRON, 7, (s*149, t*103, -326), (s*154, t*106, -239),
                   (s*135, t*94, -166))
            m.bend(BLACK, 5, (s*63, t*139, -325), (s*63, t*142, -239),
                   (s*63, t*126, -169))
            m.box(IRON, (s*63, t*136, -358), (8, 12, 71))
        m.bend(IRON, 5, (s*149, 0, -325), (s*154, 0, -239), (s*135, 0, -169))
        m.bend(BLACK, 4, (0, s*131, -389), (0, s*143, -239), (0, s*126, -169))
        # Door baskets with ski dividers, bindings and upturned tips.
        m.box(STEEL, (0, s*152, -372), (114, 42, 12))
        m.box(IRON, (0, s*171, -357), (114, 7, 32))
        for x in range(-54, 55, 27):
            m.box(BRIGHT, (x, s*153, -355), (5, 44, 36))
        for x, color in zip((-40, -13, 14, 41), (GOLD, WHITE, BLACK, TEAL)):
            m.box(color, (x, s*156, -292), (13, 5, 151))
            m.tube(color, (x, s*156, -217), (x, s*164, -203), 6, 6)
            m.box(BLACK, (x, s*163, -298), (14, 12, 34))
        m.box(BRIGHT, (0, s*166, -315), (112, 7, 7))
        for x in (-53, 53):
            m.box(IRON, (x, s*152, -315), (6, 31, 7))
    return m


def chair():
    m = Model()
    m.bend(STEEL, 8, (0, 12, 0), (0, 36, -16), (-12, 42, -68),
           (-12, 28, -87), (-12, 0, -94), sides=8)
    m.box(IRON, (-12, 0, -97), (24, 62, 13))
    # Bent bail, padded slats, seat pan and four individual foot bars.
    m.bend(BRIGHT, 5, (-16, -145, -208), (-16, -145, -119), (-12, -122, -99),
           (-12, 122, -99), (-16, 145, -119), (-16, 145, -208), sides=8)
    m.box(IRON, (0, 0, -232), (59, 289, 10))
    for x in (-21, -7, 7, 21):
        m.box(RED, (x, 0, -224), (12, 276, 9))
    for z in (-209, -191, -173):
        m.box(RED, (-29, 0, z), (12, 279, 15))
    m.box(WHITE, (-36, 0, -191), (3, 275, 5))
    for s in SIDES:
        y = s*143
        m.bend(IRON, 5, (-30, y, -168), (-22, y, -231), (29, y, -231))
        m.bend(STEEL, 4, (-16, y, -168), (33, y, -168), (53, y, -185))
        m.tube(BLACK, (-16, y-7, -168), (-16, y+7, -168), 9)
    m.tube(IRON, (53, -145, -185), (53, 145, -185), 5)
    for y in (-102, -34, 34, 102):
        m.tube(STEEL, (53, y, -185), (49, y, -268), 3.5, 6)                # r90: the seated people's skis hung ~22 cm above the old bar at -289
        m.box(BLACK, (49, y, -268), (30, 55, 6))
        m.tube(BRIGHT, (53, y-24, -185), (53, y+24, -185), 5.5)
    return m


# Jacket, trousers, helmet and ski tops. Each variant is one instanced model.
OUTFITS = ((GOLD, IRON, BLACK, RED), (TEAL, BLACK, WHITE, ORANGE),
           (BLUE, IRON, GOLD, WHITE), (ORANGE, (.024, .079, .17, .58), WHITE, BLUE),
           (WHITE, PLUM, RED, TEAL), (PLUM, BLACK, TEAL, GOLD))


def rider(outfit):
    coat, pants, helmet, ski = outfit
    m = Model()
    m.tube(coat, (-4, 0, -210), (-9, 0, -166), 17, 8, 22)
    m.tube(coat, (-9, 0, -166), (-8, 0, -156), 22, 8, 13)
    m.tube(IRON, (-8, 0, -159), (-6, 0, -148), 13)
    m.tube(BLACK, (-6, 0, -150), (-5, 0, -132), 11)
    m.tube(helmet, (-6, 0, -144), (-6, 0, -130), 15, 8, 13)
    m.tube(helmet, (-6, 0, -130), (-6, 0, -125), 13, 8, 7)
    m.box((.13, .39, .58, .14), (6, 0, -142), (7, 25, 9))
    for s in SIDES:
        y = 13*s
        m.bend(coat, 8, (-7, s*18, -166), (9, s*24, -192), (38, s*21, -180))
        m.tube(BLACK, (36, s*21, -180), (49, s*21, -179), 7, 6)
        m.tube(pants, (-10, s*10, -209), (33, y, -210), 11, 6)
        m.tube(pants, (33, y, -206), (39, y, -255), 11, 6, 9)
        m.box(IRON, (40, y, -260), (21, 17, 26))
        m.box(BLACK, (46, y, -276), (35, 16, 13))
        m.box(ski, (49, y, -284), (157, 12, 4))
        m.tube(ski, (126, y, -284), (140, y, -275), 5, 5, 3)
    return m


# View-dependent alpine horizon for dark panes even away from reflection captures.
# The lit surface still receives the scene's own specular reflections.
REFLECTION = """
float az = atan2(LiftRay.y, LiftRay.x);
float ridge = 0.07 + 0.095*sin(az*9) + 0.043*sin(az*21) + 0.025*sin(az*48);
float h = LiftRay.z - ridge;
float3 sky = lerp(float3(.52,.74,.94),float3(.07,.23,.46),saturate(LiftRay.z*2));
float3 rock = lerp(float3(.021,.049,.075),float3(.32,.48,.60),smoothstep(-.13,0,h));
float3 env = lerp(rock,sky,smoothstep(-.009,.009,h));
return env * .47;
"""


def material(slot):
    mel = u.MaterialEditingLibrary
    name = 'M_Lift52_' + slot
    path = KIT + '/' + name
    if eal.does_asset_exist(path):
        mat = u.load_asset(path)
    else:
        mat = u.AssetToolsHelpers.get_asset_tools().create_asset(name, KIT, u.Material, u.MaterialFactoryNew())
    need(isinstance(mat, u.Material) and mat.get_path_name().split('.')[0] == path, path)
    usage = 'used_with_instanced_static_meshes'
    old = (mel.get_num_material_expressions(mat), mat.get_editor_property(usage))
    mat.modify()
    mel.delete_all_material_expressions(mat)
    mat.set_editor_property(usage, True)

    def node(cls, x, y, **props):
        obj = mel.create_material_expression(mat, cls, x, y)
        need(obj, 'expression ' + str(cls))
        for key, value in props.items():
            obj.set_editor_property(key, value)
        return obj

    def connect(source, pin, prop):
        need(mel.connect_material_property(source, pin, prop)
             and mel.get_material_property_input_node(mat, prop) == source, name + ' ' + str(prop))

    color = node(u.MaterialExpressionVertexColor, -380, 0)
    connect(color, 'RGB', u.MaterialProperty.MP_BASE_COLOR)
    connect(color, 'A', u.MaterialProperty.MP_ROUGHNESS)
    if slot == 'Glass':
        ray = node(u.MaterialExpressionReflectionVectorWS, -800, 340)
        pin = u.CustomInput()
        pin.set_editor_property('input_name', 'LiftRay')
        reflection = node(u.MaterialExpressionCustom, -420, 340, description='Suncrest horizon',
                          inputs=[pin], output_type=u.CustomMaterialOutputType.CMOT_FLOAT3,
                          code=REFLECTION)
        need(mel.connect_material_expressions(ray, '', reflection, 'LiftRay'), 'reflection vector')
        connect(reflection, '', u.MaterialProperty.MP_EMISSIVE_COLOR)
        connect(node(u.MaterialExpressionConstant, -380, 180, r=.92), '', u.MaterialProperty.MP_SPECULAR)
    new = (mel.get_num_material_expressions(mat), mat.get_editor_property(usage))
    need(new[1] and eal.save_loaded_asset(mat, False), 'save ' + path)
    u.log(f'WIRE {name} (nodes, instanced) {old} -> {new}')
    return mat


def build(name, model, materials):
    """Write only the generated LOD0 assets. No imports or texture dependencies."""
    path = KIT + '/SM_Lift52_' + name
    dynamic = u.DynamicMesh()
    total = 0
    slots = list(model.sections)
    for index, data in enumerate(model.sections.values()):
        buf = u.GeometryScriptSimpleMeshBuffers()
        buf.vertices, buf.normals = data.vertices, data.normals
        buf.uv0, buf.vertex_colors, buf.triangles = data.uv, data.colors, data.tris
        u.GeometryScript_MeshEdits.append_buffers_to_mesh(dynamic, buf, index)
        total += len(data.tris)
        need(data.tris and dynamic.get_triangle_count() == total, 'append ' + name)
    need(0 < total < 6000, 'mesh budget ' + name)
    if eal.does_asset_exist(path):
        mesh = u.load_asset(path)
        need(isinstance(mesh, u.StaticMesh), path)
        old = mesh.get_num_triangles(0)
    else:
        old = 0
        options = u.GeometryScriptCreateNewStaticMeshAssetOptions(
            enable_collision=False, enable_recompute_tangents=True)
        mesh, outcome = u.GeometryScript_NewAssetUtils.create_new_static_mesh_asset_from_mesh(
            dynamic, path, options)
        need(mesh and outcome == u.GeometryScriptOutcomePins.SUCCESS, 'create ' + name)
    need(mesh.get_path_name().split('.')[0] == path, 'unexpected mesh package')
    mats = [materials[key] for key in slots]
    options = u.GeometryScriptCopyMeshToAssetOptions(
        enable_recompute_normals=False, enable_recompute_tangents=True,
        replace_materials=True, new_materials=mats, new_material_slot_names=slots,
        emit_transaction=False)
    _, outcome = u.GeometryScript_AssetUtils.copy_mesh_to_static_mesh(
        dynamic, mesh, options, u.GeometryScriptMeshWriteLOD())
    need(outcome == u.GeometryScriptOutcomePins.SUCCESS and mesh.get_num_triangles(0) == total
         and mesh.get_num_sections(0) == len(slots)
         and all(mesh.get_material(i) == mat for i, mat in enumerate(mats)), 'LOD0 ' + path)
    need(eal.save_loaded_asset(mesh, False), 'save ' + path)
    u.log(f'WIRE {name} triangles {old} -> {total}')
    return mesh


def install(name, mesh, transforms):
    holder = actors.spawn_actor_from_class(u.Actor, V(0, 0, 0))
    need(holder and transforms, 'empty ' + name)
    holder.set_actor_label(PREFIX + name)
    sub = u.get_engine_subsystem(u.SubobjectDataSubsystem)
    root = sub.k2_gather_subobject_data_for_instance(holder)[0]
    handle, why = sub.add_new_subobject(u.AddNewSubobjectParams(
        parent_handle=root, new_class=u.HierarchicalInstancedStaticMeshComponent))
    lib = u.SubobjectDataBlueprintFunctionLibrary
    c = lib.get_object(lib.get_data(handle))
    need(c, str(why))
    need(c.set_static_mesh(mesh), 'assign ' + name)
    c.set_collision_profile_name('NoCollision')
    c.set_collision_enabled(u.CollisionEnabled.NO_COLLISION)
    holder.set_actor_enable_collision(False)
    c.set_cull_distances(0, 0)
    c.add_instances(transforms, False, True)
    need(c.get_instance_count() == len(transforms)
         and c.get_collision_enabled() == u.CollisionEnabled.NO_COLLISION, 'instances ' + name)
    for i, xf in enumerate(transforms):
        current = c.get_instance_transform(i, True)
        need(current and (current.translation-xf.translation).length() < .5, 'placement ' + name)


def survey(scene):
    """Retain original actors, instances, collision and transforms as the line authority."""
    towers = {'Chair': [], 'Gondola': []}
    legacy, chairs, previous = [], [], []
    cabins = riders = 0
    stations = {}
    for actor in scene:
        label = actor.get_actor_label()
        if label.startswith(PREFIX):
            previous.append(actor)
            continue
        if label.startswith('Vento_Rider_'):
            legacy.append(actor.skeletal_mesh_component)
            riders += 1
            continue
        if label in ('Resort_BaseStation', 'Vento_Wire_ChairBase', 'Vento_Wire_ChairSummit',
                     'Vento_Wire_GondolaBase', 'Vento_Wire_GondolaSummit'):
            c = actor.static_mesh_component
            need(label not in stations and c.static_mesh, 'station ' + label)
            stations[label] = (c.static_mesh, c.get_world_transform())
            continue
        if not (label in ('Vento_ChairLift', 'Vento_Wire_Chair', 'Vento_Wire_Gondola')
                or label.startswith(('Resort_GondolaTower_', 'Resort_GondolaCabin_'))):
            continue
        for c in actor.get_components_by_class(u.StaticMeshComponent):
            if not c.static_mesh:
                continue
            mesh = c.static_mesh
            name = mesh.get_name()
            instanced = isinstance(c, u.InstancedStaticMeshComponent)
            n = c.get_instance_count() if instanced else 1
            if name == 'SM_LiftCable':
                legacy.append(c)
                continue
            if name not in ('SM_LiftTower_A', 'SM_LiftTower_B', 'SM_GondolaTower',
                            'SM_LiftChair_Red', 'SM_LiftChair_Riders',
                            'SM_GondolaCabin', 'SM_GondolaCabin_Red'):
                continue
            legacy.append(c)
            for i in range(n):
                xf = c.get_instance_transform(i, True) if instanced else c.get_world_transform()
                need(xf, 'transform ' + label)
                if 'Tower' in name:
                    towers['Gondola' if 'Gondola' in name else 'Chair'].append((mesh, xf))
                elif 'Chair' in name:
                    chairs.append(xf.translation)
                else:
                    cabins += 1
    need(len(stations) == 5 and chairs and cabins and all(len(v) >= 2 for v in towers.values()),
         'expected installed Suncrest stations, carriers and both tower lines')
    for line in towers.values():
        line.sort(key=lambda pair: -pair[1].translation.x)
    u.log(f'WIRE source towers={[len(v) for v in towers.values()]} chairs={len(chairs)} '
          f'cabins={cabins} riders={riders} stations unchanged={list(stations)}')
    return towers, chairs, stations, legacy, previous


def terminals(kind, stations, wire):
    """Read the installed returns in place, including the two asymmetric wheel supports."""
    ends = []
    if kind == 'Gondola':
        base = stations['Resort_BaseStation']
        need(base[0].get_name() == 'SM_StationV2', 'station rail')
        boarding_rail(wire, *base)
    for suffix in ('Base', 'Summit'):
        label = 'Vento_Wire_' + kind + suffix
        mesh, xf = stations[label]
        floor = xf.transform_location(V(0, 0, bottom(mesh)))
        if kind == 'Chair':
            need(mesh.get_name() == 'SM_LiftTerminal', label)
            inward = horizontal(xf.transform_location(V(0, -1, 0))-xf.translation)
            ends.append(turnaround(wire, floor-inward*320+UP*147, inward, 250, 915))
        else:
            need(mesh.get_name() == 'SM_StationBullwheel', label)
            inward = horizontal(xf.transform_location(V(1, 0, 0))-xf.translation)
            right = V(-inward.y, inward.x, 0)
            height = 493*unit(mesh, 608)*xf.scale3d.z
            centre = floor-inward*200+right*50.75+UP*height
            ends.append(turnaround(wire, centre, inward, 209, 630))
    return ends


def pitched(d):
    rise = math.degrees(math.atan2(d.z, math.hypot(d.x, d.y)))
    return u.Rotator(roll=0, pitch=rise, yaw=heading(d))


class Wire:
    def __init__(self):
        self.transforms = []

    def path(self, points):
        for a, b in zip(points, points[1:]):
            count = max(1, math.ceil((b-a).length()/STEP))
            d = (b-a)*(1/count)
            length = d.length()
            need(1 < length <= STEP+.01, 'bad cable segment')
            scale = V((length+OVERLAP)/100, 1, 1)
            for i in range(count):
                xf = u.Transform(a+d*(i+.5), pitched(d), scale)
                tip = xf.transform_location(V(50, 0, 0))
                need((tip-(a+d*(i+1))).length() <= OVERLAP/2+.1, 'rope rotation')
                self.transforms.append(xf)


def free_span(kind, a, b, ground):
    # Preserve some sag on steep approaches, but ease it where a convex slope
    # would otherwise swallow the rope. Check the chords actually drawn.
    ratio = SAG[kind]
    for _ in range(6):
        points = catenary(a, b, ratio)
        gaps = []
        for p, q in zip(points, points[1:]):
            for sample in (p, (p+q)*.5, q):
                gaps.append(sample.z-ground(sample.x, sample.y))
        if min(gaps) >= (450 if kind == 'Gondola' else 100):
            break
        ratio *= .7
    mid = len(points)//2
    sag = a.z+(b.z-a.z)*mid/(len(points)-1)-points[mid].z
    need(min(gaps) > DRAW_CM/2 and sag > 0, 'buried or taut cable ' + str(a))
    u.log(f'WIRE {kind} from {a} to {b} mid_sag_cm={sag:.1f} min_rope_gap_cm={min(gaps):.1f}')
    return points


def build_line(kind, line, stations, ground, models, instances):
    wire = Wire()
    trains = [sheaves(kind, *item) for item in line]
    for (mesh, xf), (left, right) in zip(line, trains):
        centre = (left[0]+left[1]+right[0]+right[1])*.25
        direction = left[1]-left[0]
        height = centre.z - xf.transform_location(V(0, 0, bottom(mesh))).z
        gauge, half = (right[0]-left[0]).length()/2, direction.length()/2
        need(750 < height < 4000 and 300 < gauge < 380 and 125 < half < 165,
             f'unexpected {kind} tower dimensions {height} {gauge} {half}')
        # Half-centimetre heights survive slight differences in imported bounds.
        name = f'{kind}Tower{round(height*10)}mm'
        if name not in models:
            models[name] = tower(height, gauge, half)
        head = u.Transform(centre, yaw(heading(direction)), V(1, 1, 1))
        # Local +Y points toward decreasing world Y on this uphill (-X) line.
        for pair, side in zip((right, left), SIDES):
            for end, p in zip(SIDES, pair):
                need((head.transform_location(V(half*end, gauge*side, 0))-p).length() < .5,
                     'sheave alignment')
        instances[name].append(head)
        u.log(f'WIRE {mesh.get_name()} at {xf.translation} -> {name} rope centre={centre}')
    start, finish = terminals(kind, stations, wire)
    lanes = []
    for lane in (0, 1):
        spans = []
        prev = start[lane]
        for i, train in enumerate(trains):
            a, b = train[lane]
            points = free_span(kind, prev, a, ground)
            wire.path(points)
            wire.path([a, b])
            if i or kind == 'Gondola':
                spans.append(points)
            prev = b
        points = free_span(kind, prev, finish[lane], ground)
        wire.path(points)
        if kind == 'Gondola':
            spans.append(points)
        lanes.append(spans)
    instances['Rope'].extend(wire.transforms)
    u.log(f'WIRE {kind} sag={SAG[kind]} drawn_cm={DRAW_CM} segments={len(wire.transforms)}')
    return lanes


def position(spans, lane, distance):
    """Measure along the complete 3D line. Reject the trains and their approaches."""
    prev = spans[0][0]
    for points in spans:
        distance -= (points[0]-prev).length()
        if distance < 245:
            return None
        for a, b in zip(points, points[1:]):
            d = b-a
            if distance <= d.length():
                q = a+d*(distance/d.length())
                if (points[-1]-q).length() < 245:
                    return None
                return q, d if lane == 0 else d*(-1)
            distance -= d.length()
        prev = points[-1]
    return None


def cabins_on_line(lanes, ground, instances):
    for lane, spans in enumerate(lanes):
        points = [p for span in spans for p in span]
        pitch = sum((b-a).length() for a, b in zip(points, points[1:]))/CABINS_PER_LANE
        # Shift the entire string together, never individual cabins. Stagger the returns.
        phases = sorted(range(5, 96), key=lambda i: abs(i-(28 if lane == 0 else 72)))
        for phase in phases:
            plan = [position(spans, lane, (i+phase/100)*pitch) for i in range(CABINS_PER_LANE)]
            if not all(plan):
                continue
            clearance = min(q.z-CABIN_DROP-ground(q.x+x, q.y+y)
                            for q, d in plan for x in (-140, 0, 140) for y in (-140, 0, 140))
            if clearance >= 80:
                break
        else:
            raise RuntimeError(f'WIRE no clear uniform cabin spacing lane={lane}')
        for q, d in plan:
            instances['Cabin'].append(u.Transform(q, yaw(heading(d)), V(1, 1, 1)))
            instances['Grip'].append(u.Transform(q, pitched(d), V(1, 1, 1)))
        u.log(f'WIRE cabins lane={lane} n={len(plan)} pitch_cm={pitch:.1f} '
              f'phase={phase}% min_floor_gap_cm={clearance:.1f}')


def project(p, lanes):
    """Preserve the source chair cadence. Snap onto the new chords away from the wheels."""
    best = None
    for lane, spans in enumerate(lanes):
        for points in spans:
            for a, b in zip(points, points[1:]):
                d = b-a
                run = math.hypot(d.x, d.y)
                lo = 205/run if a is points[0] else 0
                hi = 1-205/run if b is points[-1] else 1
                need(lo <= hi, 'span too short for grip')
                t = ((p.x-a.x)*d.x+(p.y-a.y)*d.y)/run**2
                q = a+d*max(lo, min(hi, t))
                distance = math.hypot(p.x-q.x, p.y-q.y)
                if best is None or distance < best[0]:
                    best = distance, q, lane, d if lane == 0 else d*(-1)
    need(best and best[0] < 600, 'unmatched chair at ' + str(p))
    return best[1:]


def chairs_on_line(chairs, lanes, ground, instances):
    rng = random.Random(2205)
    plan = [(*project(p, lanes), p) for p in chairs]
    plan.sort(key=lambda row: (row[1], -row[0].x))
    target = round(len(plan)*OCCUPANCY)
    order = sorted(range(len(plan)), key=lambda i: rng.random()+.38*plan[i][1])
    occupied = set(order[:target])
    riders = 0
    for i, (q, lane, d, old) in enumerate(plan):
        angle = yaw(heading(d))
        xf = u.Transform(q, angle, V(1, 1, 1))
        instances['Chair'].append(xf)
        instances['Grip'].append(u.Transform(q, pitched(d), V(1, 1, 1)))
        count = rng.choice((1, 2, 2, 3, 3, 4)) if i in occupied else 0
        clearance = min(q.z-292-ground(q.x+x, q.y+y)
                        for x in (-140, 0, 140) for y in (-145, 0, 145))
        need(clearance > 0, 'buried chair ' + str(q))
        u.log(f'WIRE chair {i} {old} -> {q} lane={lane} riders={count} clear_cm={clearance:.1f}')
        for offset, outfit in zip(rng.sample((-102, -34, 34, 102), count),
                                  rng.sample(range(len(OUTFITS)), count)):
            origin = xf.transform_location(V(0, offset, 0))
            instances[f'Rider{outfit}'].append(u.Transform(origin, angle, V(1, 1, 1)))
            riders += 1
    need(0 < target <= riders <= 4*target, 'occupancy')
    u.log(f'WIRE occupied={target}/{len(plan)} people={riders}')
    return riders


def main():
    need(levels.load_level(MAP), 'load ' + MAP)
    scene = list(actors.get_all_level_actors())
    mountains = [a for a in scene if a.get_actor_label() == 'Vento_Mountain']
    need(len(mountains) == 1, 'expected one Vento_Mountain')
    towers, chairs, stations, legacy, previous = survey(scene)
    ground = Ground(mountains[0])
    models = dict(Rope=rope(), Cabin=cabin(), Chair=chair(), Grip=grip())
    instances = defaultdict(list)
    lanes = {kind: build_line(kind, line, stations, ground, models, instances)
             for kind, line in towers.items()}
    cabins_on_line(lanes['Gondola'], ground, instances)
    riders = chairs_on_line(chairs, lanes['Chair'], ground, instances)
    for i, outfit in enumerate(OUTFITS):
        if f'Rider{i}' in instances:
            models[f'Rider{i}'] = rider(outfit)
    need(models.keys() == instances.keys(), 'unexpected instance batch')
    counts = {k: sum(len(s.tris) for s in m.sections.values()) for k, m in models.items()}
    total = sum(counts[k]*len(batch) for k, batch in instances.items())
    need(total < 300000, f'instanced triangle budget {total}')
    old_counts = {}
    for actor in previous:
        name = actor.get_actor_label()[len(PREFIX):]
        components = actor.get_components_by_class(u.InstancedStaticMeshComponent)
        need(name not in old_counts and len(components) == 1 and components[0].static_mesh
             and components[0].static_mesh.get_path_name().startswith(KIT + '/SM_Lift52_')
             and components[0].get_collision_enabled() == u.CollisionEnabled.NO_COLLISION,
             'unexpected previous lift actor ' + name)
        old_counts[name] = components[0].get_instance_count()
    u.log(f'WIRE batches {old_counts} -> {dict((k, len(v)) for k, v in instances.items())}')
    u.log(f'WIRE triangles unique={sum(counts.values())} placed={total} batches={len(models)}')

    materials = {key: material(key) for key in ('Finish', 'Glass')}
    meshes = {key: build(key, model, materials) for key, model in models.items()}
    # Never edit the source arrays. play_vento.py discovers its ride via instance counts.
    for c in legacy:
        old = c.is_visible()
        collision = c.get_collision_enabled()
        if old:
            c.get_owner().modify()
            c.modify()
            c.set_visibility(False, False)
        need(not c.is_visible() and c.get_collision_enabled() == collision, 'legacy visibility')
        u.log(f'WIRE {c.get_owner().get_actor_label()} {c.get_name()} visible {old} -> False')
    u.log(f'WIRE generated actors {len(previous)} -> {len(models)}')
    for actor in previous:
        need(actors.destroy_actor(actor), 'remove previous lift visuals')
    for name, transforms in instances.items():
        install(name, meshes[name], transforms)
        u.log(f'WIRE {name} instances={len(transforms)} triangles={len(transforms)*counts[name]}')
    need(levels.save_current_level(), 'save ' + MAP)
    u.log('VENTO_LIFT_WIRES_OK wires=%d riders=%d cabins=%d triangles=%d' %
          (len(instances['Rope']), riders, len(instances['Cabin']), total))


main()

