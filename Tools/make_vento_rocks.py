"""Blender: 4 angular limestone boulders (about 2 m) -> SourceArt/Vento/Rocks/SM_VentoRock_{A..D}.fbx.
blender -b --factory-startup --python Tools/make_vento_rocks.py"""
import bpy, bmesh, math, random, os
from mathutils import Vector, noise
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'SourceArt', 'Vento', 'Rocks')
os.makedirs(OUT, exist_ok=True)

def rock(seed):
    rng = random.Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=5, radius=1.0)
    stretch = Vector((rng.uniform(.9, 1.5), rng.uniform(.8, 1.3), rng.uniform(.55, .9)))
    planes = [Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(.3, .6))).normalized() for _ in range(rng.randint(6, 10))]
    offs = [rng.uniform(.55, .85) for _ in planes]
    for v in bm.verts:
        p = v.co.copy()
        n = noise.fractal(p*1.6 + Vector((seed*7.1, 0, 0)), .5, 2.0, 4)
        p *= 1 + .22*n
        for pl, o in zip(planes, offs):   # planar cuts = angular facets
            d = p.dot(pl)
            if d > o: p -= pl*(d - o)*.92
        p.z += .035*math.sin(p.z*18 + seed)     # faint strata
        p.x *= stretch.x; p.y *= stretch.y; p.z *= stretch.z
        v.co = p
    me = bpy.data.meshes.new('SM_VentoRock_' + 'ABCD'[seed])
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(me.name, me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    ob.location.z = -min(v.co.z for v in me.vertices) - .15   # sit with 15 cm sunk
    bpy.ops.object.transform_apply(location=True)
    for p in me.polygons: p.use_smooth = False
    me.materials.append(bpy.data.materials.new('M_Rock'))
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.cube_project(cube_size=1.0, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    return ob

for i in range(4):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ob = rock(i)
    ob.select_set(True)
    bpy.ops.export_scene.fbx(filepath=os.path.join(OUT, ob.name + '.fbx'), use_selection=True,
                             apply_scale_options='FBX_SCALE_ALL', global_scale=1.0, mesh_smooth_type='FACE')
    print('ROCK', ob.name, len(ob.data.polygons), 'faces')
print('VENTO_ROCKS_OK')
