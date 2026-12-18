"""Model low-poly resort figures, a snow groomer and snow cannons in Blender and bake them into src/people.js.
Run from the project directory: python3 art/people.py  (needs `pip install bpy`).
Adapted from the earlier AlpineWorld Blender riders. Figures are static extras for
lift queues and terminals, so each stays under 1100 triangles and carries colour
slots (jacket, pants, helmet) that scenery.js tints per mountain and per person.
"""
import bpy, bmesh, math
from mathutils import Vector

JACKET, PANTS, HELMET, SKIN, DARK, GOGGLE, SKI, STEEL, HIVIS, WOOD, ACCENT, PACK, RED, GLASS, TRACK, LAMP, YELLOW = range(17)
# Slots 0-2 and 10 (jacket panel) are tinted per person at runtime.
FIXED = ['#000', '#000', '#000', '#d9a27f', '#1c1f24', '#2b3440', '#e8eef5', '#8f99a3', '#ffb21c', '#6c4232', '#000', '#2a2f36', '#c4202b', '#1f2c38', '#2b2d30', '#fff3c4', '#f2c21b']

def finish(o, slot):
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    a = o.data.color_attributes.new('slot', 'FLOAT_COLOR', 'CORNER')
    for d in a.data: d.color = (slot / 255, 0, 0, 1)
    return o

def prim(kind, slot, loc=(0, 0, 0), sc=(1, 1, 1), rot=(0, 0, 0), **kw):
    {'cube': lambda: bpy.ops.mesh.primitive_cube_add(size=1, location=loc),
     'cyl': lambda: bpy.ops.mesh.primitive_cylinder_add(vertices=kw.get('v', 8), radius=kw.get('r', .1), depth=kw.get('d', 1), location=loc),
     'cone': lambda: bpy.ops.mesh.primitive_cone_add(vertices=kw.get('v', 8), radius1=kw.get('r', .1), radius2=kw.get('r2', .1), depth=kw.get('d', 1), location=loc),
     'ball': lambda: bpy.ops.mesh.primitive_uv_sphere_add(segments=kw.get('seg', 8), ring_count=kw.get('rings', 5), radius=kw.get('r', 1), location=loc)}[kind]()
    o = bpy.context.active_object; o.scale = sc; o.rotation_euler = rot
    if kw.get('bevel'):
        bpy.ops.object.transform_apply(scale=True)
        m = o.modifiers.new('b', 'BEVEL'); m.width = kw['bevel']; m.segments = 2
        bpy.ops.object.modifier_apply(modifier='b')
    if kw.get('dome'):  # keep the upper half only: a helmet shell
        bm = bmesh.new(); bm.from_mesh(o.data)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -.25], context='VERTS')
        bm.to_mesh(o.data); bm.free()
    return finish(o, slot)

def limb(a, b, r, slot, r2=None, v=8):
    """Tapered segment, overlapping a little past each joint so elbows and knees stay closed."""
    a, b = Vector(a), Vector(b); d = b - a; n = d.normalized()
    a, b = a - n * r * .5, b + n * (r2 or r) * .5; d = b - a
    return prim('cone', slot, loc=(a + b) / 2, rot=d.to_track_quat('Z', 'Y').to_euler(), r=r, r2=r2 or r, d=d.length, v=v)

def body(P, lean=0, arms=None, pack=False):
    """Standing adult, Blender Z up, facing -Y. About 1.76 m with helmet."""
    A = P.append
    hip, chest = Vector((0, lean * .5, .93)), Vector((0, lean * .7 - .01, 1.27))
    for s in (-1, 1):
        A(prim('cube', DARK, (s * .1, -.04, .1), (.125, .3, .2), bevel=.035))          # ski boot
        knee = Vector((s * .105, -.07 + lean * .3, .5))
        A(limb((s * .1, 0, .19), knee, .075, PANTS, .082))                              # shin, baggy pants
        A(limb(knee, hip + Vector((s * .095, 0, -.02)), .085, PANTS, .1))             # thigh
    A(prim('ball', PANTS, hip, (.2, .14, .12), seg=10))                                # pelvis
    A(prim('cone', JACKET, hip + Vector((0, .005, .07)), (1, .72, 1), r=.215, r2=.19, d=.26, v=12))  # long baggy hem over the hips
    A(prim('ball', JACKET, hip + Vector((0, .005, .2)), (.195, .14, .12), seg=10))
    A(prim('ball', JACKET, chest, (.215, .145, .2), rot=(lean * .4, 0, 0), seg=10))   # puffy chest
    A(prim('ball', ACCENT, chest + Vector((0, .005, .085)), (.222, .15, .1), rot=(lean * .4, 0, 0), seg=10))  # two-tone shoulder yoke
    A(prim('cyl', JACKET, chest + Vector((0, .01, .18)), r=.075, d=.1))                # collar
    A(prim('ball', JACKET, chest + Vector((0, .11, .17)), (.11, .06, .07), seg=8, rings=4))  # rolled hood
    if pack:
        A(prim('cube', PACK, chest + Vector((0, .2, -.04)), (.27, .13, .4), bevel=.04))
    head = chest + Vector((0, -.005, .335))
    A(prim('cyl', SKIN, head + Vector((0, .01, -.09)), r=.043, d=.07, v=6))           # neck
    A(prim('ball', SKIN, head, (.083, .098, .108), seg=10))
    A(prim('ball', HELMET, head + Vector((0, .012, .022)), (.118, .133, .126), seg=12, rings=6, dome=True))
    A(prim('cyl', DARK, head + Vector((0, .008, .018)), (1, 1.12, 1), r=.1, d=.034, v=10))  # goggle strap
    A(prim('ball', GOGGLE, head + Vector((0, -.1, .02)), (.085, .03, .038), seg=8, rings=4))
    for s in (-1, 1):
        shoulder = chest + Vector((s * .2, .01, .1))
        A(prim('ball', JACKET, shoulder, (.068, .068, .065), seg=8, rings=4))
        elbow, hand = (arms or {}).get(s, (shoulder + Vector((s * .05, -.03, -.27)), shoulder + Vector((s * .06, -.12, -.52))))
        A(limb(shoulder, elbow, .062, JACKET, .053)); A(limb(elbow, hand, .052, JACKET, .046))
        A(prim('ball', DARK, hand, (.048, .052, .062), seg=8, rings=4))                # mitten
    return P

def skis(P, y=0, spread=.11):
    for s in (-1, 1):
        P.append(prim('cube', SKI, (s * spread, y - .05, .015), (.085, 1.65, .025)))
        P.append(prim('cube', SKI, (s * spread, y - .88, .06), (.085, .12, .025), rot=(-.6, 0, 0)))

def figure(kind):
    P = []
    if kind == 'queue':  # waiting in line, poles planted ahead
        arms = {s: (Vector((s * .3, -.12, 1.2)), Vector((s * .3, -.3, 1.02))) for s in (-1, 1)}
        body(P, -.03, arms, pack=True); skis(P)
        for s in (-1, 1): P.append(limb((s * .3, -.3, 1.08), (s * .34, -.45, 0), .012, STEEL, v=4))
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
            if round(o.data.color_attributes['slot'].data[0].color[0] * 255) == JACKET:
                for d in o.data.color_attributes['slot'].data: d.color = (HIVIS / 255, 0, 0, 1)
        P.append(limb((.2, -.32, 1.12), (-.15, -.3, .25), .02, WOOD, v=4))
        P.append(prim('cube', STEEL, (-.17, -.31, .15), (.24, .04, .26), rot=(.2, 0, 0)))
    return P

def groomer():
    """Piste groomer facing -Y: twin tracks, cab, light bar, front blade, rear tiller and comb."""
    P = []; A = P.append
    for s in (-1, 1):
        A(prim('cube', TRACK, (s * 1.45, 0, .5), (.95, 4.6, .95), bevel=.32))
        for y in (-1.5, -.5, .5, 1.5): A(prim('cyl', STEEL, (s * 1.96, y, .48), rot=(0, math.pi / 2, 0), r=.3, d=.06, v=10))
    A(prim('cube', RED, (0, .2, 1.18), (2.3, 4.4, .55), bevel=.08))          # chassis
    A(prim('cube', RED, (0, 1.25, 1.85), (2.0, 2.0, .85), bevel=.12))         # engine hood
    A(prim('cube', RED, (0, -.75, 2.2), (2.1, 1.8, 1.5), bevel=.1))           # cab
    A(prim('cube', GLASS, (0, -1.68, 2.3), (1.9, .06, 1.05), rot=(-.22, 0, 0)))  # windscreen
    for s in (-1, 1):
        A(prim('cube', GLASS, (s * 1.06, -.75, 2.35), (.04, 1.5, .9)))
        A(limb((s * 1.05, -1.6, 2.6), (s * 1.35, -1.75, 2.55), .025, STEEL, v=4)); A(prim('cube', DARK, (s * 1.38, -1.75, 2.42), (.06, .14, .26)))
    A(prim('cube', DARK, (0, -.75, 3.0), (2.15, 1.85, .12), bevel=.03))      # roof
    A(prim('cube', DARK, (0, -1.45, 3.12), (1.8, .14, .16)))                   # light bar
    for x in (-.6, -.2, .2, .6): A(prim('cube', LAMP, (x, -1.53, 3.12), (.22, .03, .1)))
    for s in (-1, 1): A(prim('cube', LAMP, (s * .75, -1.7, 1.25), (.28, .04, .14)))
    A(prim('cyl', DARK, (.7, 1.7, 2.7), r=.07, d=.7))                          # exhaust
    A(prim('cube', STEEL, (0, -3.05, .62), (4.4, .18, 1.0), rot=(.18, 0, 0), bevel=.04))  # front blade
    for s in (-1, 1): A(limb((s * .8, -2.95, .75), (s * .6, -1.9, 1.05), .07, STEEL))
    A(limb((0, 2.35, 1.0), (0, 3.0, .7), .09, STEEL))                           # tiller arm
    A(prim('cyl', RED, (0, 3.2, .45), rot=(0, math.pi / 2, 0), r=.42, d=3.9, v=12))  # tiller drum hood
    A(prim('cube', DARK, (0, 3.85, .12), (3.9, .6, .05), rot=(-.25, 0, 0)))    # rubber comb flap
    return P

def cannon():
    """Fan snow gun on a wheeled tower base, barrel tilted toward -Y."""
    P = []; A = P.append
    for x in (-.45, .45): A(prim('cyl', TRACK, (x, 0, .25), rot=(0, math.pi / 2, 0), r=.25, d=.14, v=10))
    A(prim('cube', STEEL, (0, 0, .42), (1.0, .7, .14)))
    A(limb((0, 0, .45), (0, 0, 1.5), .06, STEEL))
    A(prim('cyl', YELLOW, (0, -.25, 1.85), rot=(1.25, 0, 0), r=.5, d=.95, v=14))
    A(prim('cyl', DARK, (0, -.71, 1.7), rot=(1.25, 0, 0), r=.44, d=.05, v=14))
    A(prim('cube', YELLOW, (0, .3, 1.35), (.45, .35, .5)))
    return P

out = {}
for kind in ('queue', 'carry', 'board', 'attendant', 'groomer', 'cannon'):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    parts = {'groomer': groomer, 'cannon': cannon}.get(kind, lambda: figure(kind))()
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
    # Share corners: unique (position, slot) vertices plus a triangle index list.
    verts, index, seen = [], [], {}
    for i in range(len(col)):
        key = (*pos[i * 3:i * 3 + 3], col[i])
        if key not in seen: seen[key] = len(verts); verts.append(key)
        index.append(seen[key])
    out[kind] = ([v for key in verts for v in key[:3]], [key[3] for key in verts], index)
    print(kind, len(col) // 3, 'triangles', len(verts), 'vertices')

import base64, struct
with open('src/people.js', 'w') as f:
    f.write('// Generated by art/people.py from Blender. Base64 int16 millimetre positions, uint8 colour slot per vertex, uint16 triangle index.\n')
    f.write('export const fixed=' + repr(FIXED) + '\n')
    f.write('const read=(s,T)=>new T(Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer)\n')
    f.write('export const people={\n')
    for k, (p, c, i) in out.items():
        pb = base64.b64encode(struct.pack('<%dh' % len(p), *p)).decode()
        cb = base64.b64encode(bytes(c)).decode()
        ib = base64.b64encode(struct.pack('<%dH' % len(i), *i)).decode()
        f.write(f"  {k}:{{p:read('{pb}',Int16Array),c:read('{cb}',Uint8Array),i:read('{ib}',Uint16Array)}},\n")
    f.write('}\n')
