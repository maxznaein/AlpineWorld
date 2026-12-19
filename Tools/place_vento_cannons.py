"""UE 5.9 editor Python. Snow lances along both edges of the Suncrest piste, as real resorts have: a yellow cabinet, a
tall leaning pole and a nozzle head, built from the engine's basic shapes. Marker VENTO_CANNONS_OK.
shortcut: no snow plume yet (a running game here cannot spawn effects), add one when weather/low-coverage logic lands."""
import math
import unreal as u

MAP = '/Game/AlpineWorld/Mountains/Vento/Suncrest/L_Suncrest'
LABEL = 'Vento_Cannon_'
EVERY, FIRST, LAST = 9000, 6000, 100000      # one lance each 90 m, alternating sides
OUTSIDE = 260.0                              # cm beyond the groomed edge
POLE_CM, LEAN = 900.0, 14.0
COLORS = {'Yellow': (.85, .55, .03), 'Steel': (.45, .47, .5), 'Dark': (.03, .03, .035)}


def need(ok, msg):
    if not ok: raise RuntimeError(msg)


# copied from place_vento_people.py (importing that script would run it): the headless editor has no physics scene to trace against (r103)
class Ground:
    CELL = 1000.0
    def __init__(self, mountain):
        mesh = mountain.static_mesh_component.static_mesh
        verts, tris = u.ProceduralMeshLibrary.get_section_from_static_mesh(mesh, 0, 0)[:2]
        o = mountain.get_actor_location()
        self.v = [(p.x+o.x, p.y+o.y, p.z+o.z) for p in verts]
        self.t = [(tris[i], tris[i+1], tris[i+2]) for i in range(0, len(tris), 3)]
        self.cells = {}
        for k, tri in enumerate(self.t):
            xs = [self.v[i][0] for i in tri]; ys = [self.v[i][1] for i in tri]
            for gx in range(int(min(xs)//self.CELL), int(max(xs)//self.CELL)+1):
                for gy in range(int(min(ys)//self.CELL), int(max(ys)//self.CELL)+1):
                    self.cells.setdefault((gx, gy), []).append(k)
    def __call__(self, x, y):
        for k in self.cells.get((int(x//self.CELL), int(y//self.CELL)), ()):
            (x0, y0, z0), (x1, y1, z1), (x2, y2, z2) = (self.v[i] for i in self.t[k])
            d = (y1-y2)*(x0-x2)+(x2-x1)*(y0-y2)
            if d == 0: continue
            a = ((y1-y2)*(x-x2)+(x2-x1)*(y-y2))/d; b = ((y2-y0)*(x-x2)+(x0-x2)*(y-y2))/d; c = 1-a-b
            if min(a, b, c) >= -1e-6: return a*z0+b*z1+c*z2
        return None


def paint(name, rgb):
    path = '/Game/AlpineWorld/Resort/M_Cannon_' + name
    if u.EditorAssetLibrary.does_asset_exist(path): return u.load_asset(path)
    mel = u.MaterialEditingLibrary
    mat = u.AssetToolsHelpers.get_asset_tools().create_asset('M_Cannon_' + name, '/Game/AlpineWorld/Resort', u.Material, u.MaterialFactoryNew())
    c = mel.create_material_expression(mat, u.MaterialExpressionConstant3Vector, -300, 0); c.set_editor_property('constant', u.LinearColor(*rgb, 1))
    r = mel.create_material_expression(mat, u.MaterialExpressionConstant, -300, 200); r.set_editor_property('r', .2 if name == 'Steel' else .55)
    m = mel.create_material_expression(mat, u.MaterialExpressionConstant, -300, 300); m.set_editor_property('r', 1.0 if name == 'Steel' else 0.0)
    need(mel.connect_material_property(c, '', u.MaterialProperty.MP_BASE_COLOR) and mel.connect_material_property(r, '', u.MaterialProperty.MP_ROUGHNESS)
         and mel.connect_material_property(m, '', u.MaterialProperty.MP_METALLIC), 'wire ' + name)
    u.EditorAssetLibrary.save_loaded_asset(mat)
    return mat


def main():
    actors = u.get_editor_subsystem(u.EditorActorSubsystem); levels = u.get_editor_subsystem(u.LevelEditorSubsystem)
    need(levels.load_level(MAP), 'load ' + MAP)
    scene = {a.get_actor_label(): a for a in actors.get_all_level_actors()}
    for label, a in scene.items():
        if label.startswith(LABEL): need(actors.destroy_actor(a), 'remove ' + label)
    strip, mountain = scene['Suncrest_Strip'], scene['Vento_Mountain']

    on_strip, on_snow = Ground(strip), Ground(mountain)

    mats = {k: paint(k, v) for k, v in COLORS.items()}
    shapes = {k: u.load_asset('/Engine/BasicShapes/' + k) for k in ('Cube', 'Cylinder')}

    def part(label, shape, mat, loc, rot, scale):
        a = actors.spawn_actor_from_class(u.StaticMeshActor, loc, rot)
        a.set_actor_label(label); a.set_folder_path('Cannons'); a.set_actor_scale3d(scale)
        c = a.static_mesh_component; c.set_static_mesh(shapes[shape]); c.set_material(0, mats[mat])

    placed = 0
    for i, x in enumerate(range(FIRST, LAST, EVERY)):
        ys = [y for y in range(-9000, 9001, 100) if on_strip(x, y) is not None]
        need(ys, 'no piste at x=%d' % x)
        side = 1 if i % 2 else -1
        y = (ys[-1] if side > 0 else ys[0]) + side * OUTSIDE
        g = on_snow(x, y)
        if g is None: continue                                   # off the mountain mesh: no lance at this spot
        name = '%s%02d_' % (LABEL, i)
        roll = -side * LEAN                                      # leans in over the piste (r104: +side leaned away and left the head floating)
        top = u.Vector(x, y - side * math.sin(math.radians(LEAN)) * POLE_CM, g + math.cos(math.radians(LEAN)) * POLE_CM)
        part(name + 'Cabinet', 'Cube', 'Yellow', u.Vector(x, y, g + 45), u.Rotator(roll=0, pitch=0, yaw=0), u.Vector(.7, .6, .9))
        part(name + 'Pole', 'Cylinder', 'Steel', u.Vector(x, (y + top.y) / 2, (g + top.z) / 2), u.Rotator(roll=roll, pitch=0, yaw=0), u.Vector(.09, .09, POLE_CM / 100))
        part(name + 'Head', 'Cylinder', 'Dark', top, u.Rotator(roll=roll - side * 60, pitch=0, yaw=0), u.Vector(.16, .16, .7))
        u.log('CANNON %d at %.0f %.0f %.0f side=%d' % (i, x, y, g, side)); placed += 1
    need(placed >= 6, 'only %d lances placed' % placed)
    need(levels.save_current_level(), 'save')
    u.log('VENTO_CANNONS_OK lances=%d' % placed)


main()
