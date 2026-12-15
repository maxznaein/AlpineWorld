"""Model low-poly resort figures in Blender and bake them into src/people.js.
Run from the project directory: python3 art/people.py  (needs `pip install bpy`).
Adapted from the earlier AlpineWorld Blender riders. Figures are static extras for
lift queues and terminals, so each stays near 200 triangles and carries colour
slots (jacket, pants, helmet) that scenery.js tints per mountain and per person.
"""
import bpy, bmesh, math
from mathutils import Vector

# Palette indices: 0 jacket, 1 pants, 2 helmet are tinted at runtime.
JACKET, PANTS, HELMET, SKIN, DARK, GOGGLE, SKI, STEEL, HIVIS, WOOD = range(10)
FIXED = ['#000', '#000', '#000', '#d9a27f', '#1c1f24', '#2b3440', '#e8eef5', '#8f99a3', '#ffb21c', '#6c4232']

def finish(o, slot):
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    a = o.data.color_attributes.new('slot', 'FLOAT_COLOR', 'CORNER')
    for d in a.data: d.color = (slot / 255, 0, 0, 1)
    return o

def prim(kind, slot, loc=(0, 0, 0), sc=(1, 1, 1), rot=(0, 0, 0), **kw):
    {'cube': lambda: bpy.ops.mesh.primitive_cube_add(size=1, location=loc),
     'cyl': lambda: bpy.ops.mesh.primitive_cylinder_add(vertices=kw.get('v', 6), radius=kw.get('r', .1), depth=kw.get('d', 1), location=loc),
     'ball': lambda: bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=kw.get('s', 1), radius=kw.get('r', 1), location=loc)}[kind]()
    o = bpy.context.active_object; o.scale = sc; o.rotation_euler = rot
    return finish(o, slot)

def limb(a, b, r, slot, v=6):
    a, b = Vector(a), Vector(b); d = b - a
    return prim('cyl', slot, loc=(a + b) / 2, rot=d.to_track_quat('Z', 'Y').to_euler(), r=r, d=d.length, v=v)

def body(P, lean=0, arms=None):
    """Standing adult, Blender Z up, facing -Y. Height about 1.75 m with helmet."""
    A = P.append
    for s in (-1, 1):
        A(prim('cube', DARK, (s * .11, -.03, .09), (.13, .3, .18)))                      # boot
        A(limb((s * .11, 0, .17), (s * .11, -.04 + lean * .3, .5), .075, PANTS))      # shin
        A(limb((s * .11, -.04 + lean * .3, .5), (s * .1, lean * .5, .9), .09, PANTS))  # thigh
    A(prim('cube', PANTS, (0, lean * .5, .92), (.34, .22, .16)))
    A(prim('cube', JACKET, (0, lean * .7, 1.2), (.4, .25, .5), rot=(lean * .4, 0, 0)))
    A(prim('cube', JACKET, (0, lean * .8, 1.47), (.3, .2, .08), rot=(lean * .4, 0, 0)))  # collar
    head = Vector((0, lean * .9 - .02, 1.6))
    A(prim('ball', SKIN, head, r=.1))
    A(prim('ball', HELMET, head + Vector((0, .01, .04)), sc=(1.02, 1.08, .9), r=.12))
    A(prim('cube', GOGGLE, head + Vector((0, -.1, .02)), (.2, .05, .07)))
    for s in (-1, 1):
        shoulder = Vector((s * .23, lean * .75, 1.4))
        elbow, hand = (arms or {}).get(s, (shoulder + Vector((s * .05, -.03, -.27)), shoulder + Vector((s * .06, -.12, -.52))))
        A(limb(shoulder, elbow, .055, JACKET)); A(limb(elbow, hand, .05, JACKET))
        A(prim('ball', DARK, hand, r=.055))
    return P

def skis(P, y=0, spread=.11):
    for s in (-1, 1):
        P.append(prim('cube', SKI, (s * spread, y - .05, .015), (.085, 1.65, .025)))
        P.append(prim('cube', SKI, (s * spread, y - .88, .06), (.085, .12, .025), rot=(-.6, 0, 0)))

def figure(kind):
    P = []
    if kind == 'queue':  # waiting in line, poles planted ahead
        arms = {s: (Vector((s * .3, -.12, 1.2)), Vector((s * .3, -.3, 1.02))) for s in (-1, 1)}
        body(P, -.03, arms); skis(P)
        for s in (-1, 1): P.append(limb((s * .3, -.3, 1.08), (s * .34, -.45, 0), .012, STEEL, 4))
    elif kind == 'carry':  # walking to the lift, skis over the right shoulder
        arms = {1: (Vector((.3, .05, 1.3)), Vector((.22, -.05, 1.52))),
                -1: (Vector((-.27, .1, 1.18)), Vector((-.25, .18, .95)))}
        body(P, 0, arms)
        P.append(prim('cube', SKI, (.24, .25, 1.55), (.09, 1.7, .05), rot=(-.35, 0, 0)))
    elif kind == 'board':  # snowboarder holding the board upright beside them
        arms = {1: (Vector((.32, -.02, 1.18)), Vector((.4, -.05, .98)))}
        body(P, 0, arms)
        P.append(prim('cube', HELMET, (.45, -.05, .76), (.05, .28, 1.5)))
    elif kind == 'attendant':  # lift operator in hi-vis with a shovel
        arms = {1: (Vector((.3, -.12, 1.15)), Vector((.18, -.3, 1.05))),
                -1: (Vector((-.3, -.12, 1.15)), Vector((-.12, -.3, .9)))}
        body(P, 0, arms)
        for o in P:
            if o.data.color_attributes['slot'].data[0].color[0] * 255 > JACKET - .5 and o.data.color_attributes['slot'].data[0].color[0] * 255 < JACKET + .5:
                for d in o.data.color_attributes['slot'].data: d.color = (HIVIS / 255, 0, 0, 1)
        P.append(limb((.2, -.32, 1.12), (-.15, -.3, .25), .02, WOOD, 4))
        P.append(prim('cube', STEEL, (-.17, -.31, .15), (.24, .04, .26), rot=(.2, 0, 0)))
    return P

out = {}
for kind in ('queue', 'carry', 'board', 'attendant'):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    parts = figure(kind)
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts: o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    mesh = bpy.context.active_object.data
    bm = bmesh.new(); bm.from_mesh(mesh); bmesh.ops.triangulate(bm, faces=bm.faces[:]); bm.to_mesh(mesh); bm.free()
    slot = mesh.color_attributes['slot'].data
    pos, col = [], []
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            v = mesh.vertices[mesh.loops[li].vertex_index].co
            pos += [round(v.x * 1000), round(v.z * 1000), round(-v.y * 1000)]  # Blender Z up to three Y up; figures face +Z
            col.append(round(slot[li].color[0] * 255))
    out[kind] = (pos, col[::3])  # one slot per triangle
    print(kind, len(col) // 3, 'triangles')

with open('src/people.js', 'w') as f:
    f.write('// Generated by art/people.py from Blender. Positions in millimetres, one colour slot per triangle.\n')
    f.write('export const fixed=' + repr(FIXED).replace("'", "'") + '\n')
    f.write('export const people={\n')
    for k, (p, c) in out.items():
        f.write(f"  {k}:{{p:[{','.join(map(str, p))}],\n    c:[{','.join(map(str, c))}]}},\n")
    f.write('}\n')
