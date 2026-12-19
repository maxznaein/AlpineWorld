"""Blender -b --factory-startup --python-exit-code 1 -P Tools/make_vento_station_v2.py -- final
Use draft instead of final for quick renders. Optional asset names select views.
"""
import ctypes
import sys
from pathlib import Path
from math import sin, cos, pi, sqrt
from mathutils import Vector as V

# The existing kit runs main unconditionally. Load its definitions only.
kit = Path(__file__).with_name('make_vento_station.py')
exec(compile(kit.read_text(encoding='utf-8-sig').rsplit('\nmain()', 1)[0], str(kit), 'exec'))
OUT = kit.resolve().parents[1]/'SourceArt/Vento/StationV2'
OUT.mkdir(exist_ok=True)
FINAL = 'final' in ARGS
FBX_KW.update(apply_scale_options='FBX_SCALE_ALL', path_mode='STRIP', use_triangles=True)
ASSET_MATS = tuple('M_'+s for s in 'Glass Timber Stone Steel Concrete PaddingOrange RoofSnow Rubber WindowLit Copper'.split())
G,T,S,M,C,O,N,R,L,K = ASSET_MATS
X,Y,Z = V((1,0,0)),V((0,1,0)),V((0,0,1))
if sys.platform=='win32':
    # i7-14700K Windows CPU sets 0..15 are efficiency class 1
    kernel = ctypes.windll.kernel32
    assert kernel.SetProcessAffinityMask(ctypes.c_void_p(-1),65535)
    mask = ctypes.c_size_t()
    assert kernel.GetProcessAffinityMask(ctypes.c_void_p(-1),ctypes.byref(mask),ctypes.byref(ctypes.c_size_t()))
    print('CPU mask',hex(mask.value))
    assert mask.value==65535

bpy.ops.wm.read_factory_settings(use_empty=True)
for name,col in [(M,(.12,.16,.2)),(R,(.012,.018,.025)),(C,(.36,.37,.38)),
                 (O,(1,.125,.012)),(N,(.83,.9,1)),(L,(1,.62,.28))]:
    mat_simple(name,col,.28 if name==M else .58, .65 if name==M else 0,
               emission=col if name==L else None,estr=4 if name==L else 0)

glass=mat_glass(G)
for node in glass.node_tree.nodes:
    if node.type=='BSDF_TRANSPARENT': node.inputs[0].default_value=(.35,.51,.67,1)

def box(m,x,y,z,w,d,h):
    mb.obox((x,y,z),X,(w,d,h),m)

def beam(m,a,b,w,d=None):
    a,b=V(a),V(b)
    mb.sweep([a,b],[w]*2,[d or w]*2,m,Y if abs((b-a).normalized().y)<.95 else X)

def pipe(m,a,b,r,n=10):
    mb.cyl(a,b,r,r,m,6 if low else n)

def rail(a,b):
    a,b=V(a),V(b)
    count=math.ceil((b-a).length/1.45)
    for i in range(count+1):
        p=a.lerp(b,i/count)
        beam(M,p,p+Z*1.05,.085)
    for h in ([.48] if low else [.21,.43,.65,.87]):
        beam(M,a+Z*h,b+Z*h,.038)
    beam(T,a+Z*1.08,b+Z*1.08,.13)

def lamp(x,y,z):
    box(M,x,y,z+.24,.46,.4,.09)
    box(L,x,y,z,.29,.28,.42)
    box(M,x,y,z-.23,.34,.34,.08)
    if not low:
        for i in [-1,1]:
            box(M,x+i*.14,y-.14,z,.033,.035,.44)

def steps(x,y,w,n):
    for i in range(n):
        h=.175*(n-i)
        box(C,x,y-.18-i*.36,h/2,w,.365,h)
        if not low: box(M,x,y-.345-i*.36,h-.02,w,.04,.04)
    for s in [-1,1]:
        u=x+s*(w/2-.12)
        for i in [0,n-1]:
            beam(M,(u,y-.18-i*.36,.175*(n-i)),(u,y-.18-i*.36,.175*(n-i)+1),.065)
        beam(T,(u,y-.18,.175*n+1),(u,y+.18-n*.36,1.175),.09)

def copy_kit(builder,positions):
    ob=builder()
    for xyz in positions:
        off=len(mb.verts)
        for v in ob.data.vertices: mb.v(V(xyz)+v.co)
        for f in ob.data.polygons:
            slot=ob.data.materials[f.material_index].name
            mb.face([off+i for i in f.vertices],{G:G,T:T,'M_EmissiveGreen':L,'M_RedPaint':R}.get(slot,M))
    bpy.data.objects.remove(ob,do_unlink=True)

def arch(x):
    return 7+6.3*sqrt(max(0,1-(x/23)**6))

def station():
    box(S,0,0,.61,39,22,1.22)
    box(C,0,0,1.31,40,23,.18)
    steps(9,-11.5,10,8)
    # Rolled shell, mitred end ribs and clerestory
    n=24 if low else 76
    xs=[23*sin(pi*(i/n-.5)) for i in range(n+1)]
    def curve(m,y,z,w,d):
        mb.sweep([V((x,y,arch(x)+z)) for x in xs],[w]*(n+1),[d]*(n+1),m,Y)
    curve(T,0,0,.46,29.6)
    curve(K,0,.29,.16,29.88)
    curve(N,0,.57,.46,30)
    for s in [-1,1]:
        curve(M,s*14.85,.03,.35,.16)
        curve(T,s*13.95,-.46,.58,.5)
        box(M,0,s*13.8,7.32,45.9,.46,.52)
        box(T,0,s*13.82,7,45.6,.33,.18)
        for i in range(-22,23,2):
            y=s*13.7
            h=arch(i)-7.32
            box(M,i,y,7.32+h/2,.15,.24,h)
            if i<22:
                mb.poly([(i,y,7.32),(i+2,y,7.32),(i+2,y,arch(i+2)),(i,y,arch(i))][:: -s],G)
        box(M,0,y,9.05,45,.21,.125)
        box(M,0,y,11.65,41,.21,.125)
        for i in range(-13,14,2):
            box(M,s*22.9,i,7.1,.3,.12,.5)
        # balcony edges
        rail((-20,s*11.42,1.4),(-10,s*11.42,1.4))
        rail((14,s*11.42,1.4),(20,s*11.42,1.4))
        rail((s*19.9,-11.42,1.4),(s*19.9,11.42,1.4))
        for i in range(-9,10,2):
            box(G,s*17,i,4.18,.05,2,5.55)
            box(M,s*17,i-1,4.2,.18,.13,5.6)
        for z in [2,4.7,6.85]: box(M,s*17,0,z,.21,20,.14)
        for x in ([-16,-14,-12,2,16] if s==-1 else range(-16,17,2)):
            box(G,x,s*10,4.2,2,.06,5.6)
            box(M,x-1,s*10,4.2,.16,.16,5.6)

    for s in [-1,1]:
        box(R,0,s*13.49,8.12,44,.08,1.52)
        for z in [7.53,7.79,8.05,8.31,8.57,8.83]:
            box(T,0,s*13.88,z,44.7,.16,.145)
        box(M,0,s*14,8.99,45,.21,.17)
        box(M,0,s*14,7.29,46,.27,.26)
        for x in range(-21,22,2):
            box(L,x,s*13.8,6.85,1.32,.18,.07)
        for x in [-22,22]:
            box(M,x,s*13.7,8.13,1.44,.29,1.84)
    for y in [-12,-8,-4,0,4,8,12]:
        curve(T,y,-.52,.66,.53)
        for s in [-1,1]:
            x=s*18
            box(S,x,y,1.65,1.22,1.16,3.3)
            box(C,x,y,3.32,1.33,1.24,.18)
            box(T,x,y,7.67,.66,.68,8.7)
            for j in [-1,1]:
                beam(T,(x,y,4.6),(x+j*4,y,arch(x+j*4)-.5),.62,.61)
            lamp(x,y-.51,4.25)
            if not low:
                for z in [3.7,4.6,5.1]:
                    for dx in [-.17,.17]: pipe(M,(x+dx,y-.38,z),(x+dx,y+.38,z),.052,8)
    for x in range(-21,22,2):
        box(T,x,0,arch(x)-.38,.23,29,.36)
    # U return, dual suspension rails and carriers
    for x in [-9,-1]:
        box(M,x,-4.5,5.74,.42,21,.45)
        box(R,x,-4.5,1.42,3.5,14,.055)
        for y in range(-12,9,4):
            box(M,x,y,9.1,.2,.21,6.5)
        if not low:
            for i in range(42):
                y=-14.7+i*.49
                pipe(R,(x-.34,y,5.96),(x+.34,y,5.96),.19,12)
    arc=[V((-5+4*cos(i*pi/24),6+4*sin(i*pi/24),5.74)) for i in range(25)]
    mb.sweep(arc,[.42]*25,[.45]*25,M,Z)
    pipe(M,(-5,6,5.7),(-5,6,12.6),.43)
    for i in range(12):
        beam(M,(-5,6,6),(-5+4*cos(i*pi/6),6+4*sin(i*pi/6),6),.15)
    copy_kit(build_cabin,[(-9,-12.7,1.58),(-1,-9.6,1.58),(-9,1,1.58),(-1,4,1.58)])
    box(T,8,-9.8,6.6,14,.65,.78)
    box(R,9,-8,1.425,10,6,.05)
    copy_kit(build_turnstile,[(4+i*1.36,-9.6,1.45) for i in range(7)])
    for x in [3,15]:
        box(T,x,-10,4.2,.46,.48,5.6)
        lamp(x,-10.4,4.5)
    for x in range(4,15,2):
        box(L,x,-10.2,6.14,1.55,.2,.12)
        rail((x,-7,1.46),(x,-2,1.46))
    for x in [-14,1,16]:
        pipe(M,(x,-13,0),(x,-13,6.95),.16)
        pipe(O,(x,-13,0),(x,-13,2.5),.42,16)


def run():
    global mb,low,SAMPLES,RES
    RES=(960,540)
    SAMPLES=16 if FINAL else 3
    setup_world()
    setup_render()
    sc=bpy.context.scene
    sc.cycles.max_bounces=5
    sc.cycles.transparent_max_bounces=12
    bpy.ops.object.light_add(type='SUN')
    sun=bpy.context.object
    sun.rotation_euler=V((.55,.8,-.74)).to_track_quat('-Z','Y').to_euler()
    sun.data.energy=4
    sun.data.angle=.065
    bpy.ops.mesh.primitive_plane_add(size=500,location=(0,0,-.015))
    bpy.context.object.data.materials.append(get_mat(N))
    for name,builder,eye,target in assets:
        if len(ARGS)>1 and name not in ARGS: continue
        for low in [False,True]:
            mb=MB()
            mb.slots=list(ASSET_MATS)
            builder()
            label='SM_'+name+('_LOD1' if low else '')
            ob=mb.build(label)
            normalise(ob)
            bpy.context.view_layer.update()
            print('CHECK',label,tri_count(ob),tuple(ob.dimensions),flush=True)
            if FINAL:
                print('ROUNDTRIP',label,export_check(ob,label,low),flush=True)
            if not low and 'check' not in ARGS:
                sc.camera.location=eye
                sc.camera.rotation_euler=(V(target)-V(eye)).to_track_quat('-Z','Y').to_euler()
                sc.camera.data.lens=46
                sc.render.filepath=str(OUT/(name+'.png'))
                bpy.ops.render.render(write_still=True)
            bpy.data.objects.remove(ob,do_unlink=True)

def gable(w,d,e,r):
    for s in [-1,1]:
        def slope(m,y,z,h,b):
            beam(m,(0,y,r+z),(s*w,y,e+z),h,b)
        slope(T,0,0,.36,d*2)
        slope(K,0,.23,.14,d*2+.12)
        slope(N,0,.51,.46,d*2+.23)
        for j in [-1,1]:
            slope(T,j*d,-.14,.46,.3)
            slope(M,j*(d+.17),.12,.085,.06)
        for i in range(1,10):
            box(T,s*w*i/10,0,r+(e-r)*i/10-.29,.2,d*2+.25,.29)
        for i in range(-int(d)+1,int(d),2):
            slope(T,i,-.38,.44,.21)
        pipe(M,(s*w, -d,e-.16),(s*w,d,e-.16),.13,14)

def lodge():
    gable(10,9,7,11.2)
    box(S,0,0,1.62,16,12,3.24)
    box(C,0,0,3.26,19,17,.28)
    steps(0,-8.5,3.6,19)
    for s in [-1,1]:
        rail((s*1.8,-8.37,3.4),(s*9.38,-8.37,3.4))
        rail((s*9.38,-8.37,3.4),(s*9.38,8.37,3.4))
        for y in range(-8,9,2):
            box(S,s*9,y,1.6,.68,.68,3.2)
            box(T,s*8.5,y,5.02,.28,.32,3.25)
            beam(T,(s*8.5,y,5.3),(s*7,y,7.35),.27)
            if y%4==0: lamp(s*8.8,y,5)
        for j in [-1,1]:
            box(T,s*7,j*4,5.56,.29,4,4.32)
        for i in range(-5,6):
            box(T,s*7,i,5.64,.42,.14,4.48)
        for z in [3.8,6.3,7.6]:
            box(T,s*7,0,z,.46,12,.2)
        box(G,s*7,0,5.6,.06,4,4.4)
        for x in range(-8,9,2):
            if x:
                box(S,x,s*7.8,1.59,.6,.68,3.18)
                box(T,x,s*7.8,4.95,.26,.27,3.15)
                for j in [-1,1]:
                    beam(T,(x,s*7.8,5.48),(x+j*.83,s*7.8,6.45),.17)
            if abs(x)<=6:
                h=10.8-.42*abs(x)
                box(T,x,s*6,(h+3.4)/2,.33,.48,h-3.4)
                if x<6:
                    y=s*6
                    mb.poly([(x,y,3.4),(x+2,y,3.4),(x+2,y,10.9-.42*abs(x+2)),(x,y,h+.1)][::-s],G)
                    box(M,x+1,y,5.23,.075,.12,3.66)
                    if abs(x+1)>1:
                        box(T,x+1,y,3.9,2,.24,1)
                        box(R,x+1,s*6.03,1.6,1.68,.12,1.94)
                        box(L,x+1,s*6.11,1.6,1.47,.05,1.74)
                        for z in [.68,1.66,2.53]:
                            box(T,x+1,s*6.18,z,1.75,.18,.13)
                        box(T,x+1,s*6.18,1.6,.1,.13,1.8)
        for x in [-6,-2,2,6]:
            lamp(x,s*8.1,5.34)
        for z in [6.52,7.25]:
            box(T,0,s*6,z,14,.41,.26)
        box(T,0,s*7.8,6.5,18,.38,.32)
        box(T,0,s*6.35,6.18,3.7,.12,.72)
        box(T,0,s*6.07,1.57,2.2,.18,3.14)
        for j in [-1,1]:
            box(T,6.5*j,s*6,5.53,1,.31,4.26)
        x,y=s*3,s*2.7
        box(S,x,y,10.15,1.18,1.22,3.65)
        box(C,x,y,12,1.46,1.52,.16)
        for j in [-1,1]:
            box(M,x+j*.48,y,12.26,.13,.9,.45)
        box(M,x,y,12.53,1.61,1.6,.15)
        box(N,x,y,12.68,1.63,1.62,.2)
    rail((-9.38,8.37,3.4),(9.38,8.37,3.4))
    for x in [-6,-3,3,6]:
        for y in [-7.08,7.08]:
            box(T,x,y,4.18,1.82,.68,.1)
            for j in [-1,1]:
                box(T,x,y+j*.58,3.84,1.8,.29,.1)
                for k in [-1,1]:
                    box(M,x+k*.56,y+j*.58,3.61,.1,.15,.42)
                box(M,x+j*.56,y,3.78,.15,.26,.76)

assets=[('LodgeBeside',lodge,(21,-35,10),(0,0,5)),('StationV2',station,(31,-74,10),(0,0,6))]
run()
