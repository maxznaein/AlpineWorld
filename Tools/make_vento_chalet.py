"""Blender -b --factory-startup -P Tools/make_vento_chalet.py. Dimensions in metres."""
import bpy, bmesh, random
from math import sin, cos, pi, atan
from mathutils import Vector
from pathlib import Path

out = Path(__file__).resolve().parents[1]/'SourceArt/Vento/Chalet'
(out/'previews').mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
oak='oak_veneer_01'
stone='rustic_stone_wall_02'
palette=dict(Timber=(oak,.32,.22,.16),Trim=(oak,.64,.43,.28),Stone=(stone,1,1,1),
             Plaster=(None,.56,.48,.36),Slate=(stone,.11,.13,.16),Iron=(None,.026,.022,.02),
             Snow=('snow_02',1,1,1),Light=(None,1,.44,.105),Cloth=(None,.96,.71,.43),
             Fir=(None,.043,.135,.049),Bloom=(None,.68,.018,.013))
materials={}
for name,(scan,*rgb) in palette.items():
    m=materials[name]=bpy.data.materials.new(name)
    m.use_nodes=True
    tree=m.node_tree
    shader=tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=(*rgb,1)
    shader.inputs['Roughness'].default_value=.76
    if scan:
        tex=tree.nodes.new('ShaderNodeTexImage')
        tex.image=bpy.data.images.load(str(out.parent/'Scanned/Textures'/scan/(scan+'_diff_4k.jpg')),check_existing=True)
        mix=tree.nodes.new('ShaderNodeMixRGB')
        mix.blend_type='MULTIPLY'
        mix.inputs[0].default_value=1
        mix.inputs[2].default_value=(*rgb,1)
        tree.links.new(tex.outputs[0],mix.inputs[1])
        tree.links.new(mix.outputs[0],shader.inputs[0])
        height=tree.nodes.new("ShaderNodeTexImage")
        height.image=bpy.data.images.load(str(out.parent/"Scanned/Textures"/scan/(scan+"_disp_4k.jpg")),check_existing=True)
        height.image.colorspace_settings.name="Non-Color"
        bump=tree.nodes.new("ShaderNodeBump")
        bump.inputs["Distance"].default_value=.068 if name=="Stone" else .018
        bump.inputs["Strength"].default_value=.64
        tree.links.new(height.outputs[0],bump.inputs["Height"])
        tree.links.new(bump.outputs[0],shader.inputs["Normal"])
    if name in ('Light','Cloth'):
        shader.inputs['Emission Color'].default_value=(*rgb,1)
        shader.inputs['Emission Strength'].default_value=3 if name=='Light' else .55

def shape(mat,points,polys,rounding=0,smooth=False):
    start=len(verts)
    for x,y,z in points:
        verts.append(((x,y,z),(-y,x,z),(-x,-y,z),(y,-x,z))[side])
    for f in polys:
        faces.append(tuple(start+i for i in f))
        tags.append((list(materials).index(mat),smooth))
    if near and rounding:
        groups.setdefault((rounding,list(materials).index(mat)),set()).update(range(start,len(verts)))

def prism(m,outline,y,d,r=0):
    n=len(outline)
    shape(m,[(x,t,z) for t in (y-d/2,y+d/2) for x,z in outline],
          [tuple(range(n)),tuple(reversed(range(n,2*n)))]+
          [(i,i+n,(i+1)%n+n,(i+1)%n) for i in range(n)],r)

def box(m,x,y,z,w,d,h,r=0,a=0):
    prism(m,[(x+i*w*cos(a)-j*h*sin(a),z+i*w*sin(a)+j*h*cos(a))
             for i,j in ((-.5,-.5),(.5,-.5),(.5,.5),(-.5,.5))],y,d,r)

def puff(m,x,y,z,w,d,h):
    n=6
    pts=[(x,y,z-h),(x,y,z+h)]
    for t in (-.46,.46):
        pts.extend((x+w*.89*cos(i*pi/3),y+d*.89*sin(i*pi/3),z+t*h) for i in range(n))
    polys=[]
    for i in range(n):
        a,b=2+i,2+(i+1)%n
        polys.extend([(0,b,a),(a,b,b+n,a+n),(1,a+n,b+n)])
    shape(m,pts,polys,smooth=True)

def shutter(x,y,z):
    if near:
        # Radial quads link the through-cut to the rectangular perimeter.
        hole=[]; rim=[]
        for i in range(16):
            a=i*pi/8
            u,v=cos(a),sin(a)
            radius=.155 if i%2==0 else .051
            hole.append((x+u*radius,z+v*radius))
            rim.append((x+.236*u/max(abs(u),abs(v)),z+.72*v/max(abs(u),abs(v))))
        pts=[(u,t,v) for t in (y-.04,y+.04) for ring in (hole,rim) for u,v in ring]
        polys=[]
        for i in range(16):
            j=(i+1)%16
            polys.extend([(i,i+16,j+16,j),(i+32,j+32,j+48,i+48),
                          (i,j,j+32,i+32),(i+16,i+48,j+48,j+16)])
        shape('Trim',pts,polys)
        box('Iron',x,y+.05,z,.39,.012,.39)
        for s in (-1,1):
            box('Timber',x+s*.18,y-.042,z,.009,.009,1.43)
    else:
        box('Trim',x,y,z,.47,.08,1.44)
    if not far:
        for t in (-.51,.51):
            box('Iron',x,y-.055,z+t,.49,.036,.078)
            if near:
                for u in (-.17,.17):
                    puff('Slate',x+u,y-.08,z+t,.022,.016,.022)

def window(x,y,z):
    box('Light',x,y,z,1.36,.1,1.44)
    if not far:
        for s in (-1,1):
            box('Trim',x,y-.074,z+s*.76,1.68,.22,.14,.012)
            box('Timber',x+s*.69,y-.076,z,.115,.18,1.45)
            for i in range(3 if near else 1):
                u=x+s*(.60-i*.067)
                prism('Cloth',[(u-.05,z-.7),(u+.05,z-.7),(u+.05+s*.074,z-.24),
                               (u+.08,z+.7),(u-.08,z+.7),(u-.05+s*.074,z-.24)],y-.065-i*.008,.019)
        box('Snow',x,y-.15,z-.66,1.62,.22,.074,.032)
    for s in (-1,1):
        shutter(x+s*1.02,y-.015,z)
        if not far:
            box('Trim',x,y-.115,z+s*.236,1.35,.06,.049)
    box('Trim',x,y-.116,z,.07,.065,1.46)

def roof():
    for s in (-1,1):
        a=-s*atan(.62)
        box('Slate',s*2.92,-.32,7.29,6.91,10.9,.21,0,a)
        box('Trim',s*2.88,-.32,7.11,6.82,10.98,.24,.025,a)
        if not far:
            for i in range(13):
                box('Timber',s*5.19,-5.52+i*.86,5.47,1.39,.19,.25,.022,a)
            box('Timber',s*2.89,-5.825,7.01,6.8,.15,.24,.015,a)
    # Rounded edge rolls on both axes, joined continuously across the ridge.
    nx,ny=[(36,38),(16,10),(8,4)][lod]
    def axis(n,w):
        return [-w-.19,-w-.14]+[-w+2*w*i/n for i in range(n+1)]+[w+.14,w+.19]
    xs,ys=axis(nx,5.81),axis(ny,5.45)
    pts=[]; polys=[]
    for j,y in enumerate(ys):
        for i,x in enumerate(xs):
            dip=(0,.08,.28)
            edge=dip[max(0,2-min(i,len(xs)-1-i))]+dip[max(0,2-min(j,len(ys)-1-j))]
            noise=.047*sin(5*x+y*3)+.034*cos(y*7-x*2)+.023*sin(13*y+x*9)
            k=len(pts); n=len(xs)
            pts.append((x,y-.32,9.73-.62*abs(x)-edge+noise))
            if i*j: polys.append((k-n-1,k-n,k,k-1))
    border=list(range(n))+list(range(2*n-1,len(pts),n))+list(range(len(pts)-2,len(pts)-n-1,-1))+list(range(len(pts)-2*n,0,-n))
    for a,b in zip(border,border[1:]+border[:1]):
        k=len(pts)
        for idx in (a,b):
            x,y,z=pts[idx]
            pts.append((x*.972,(y+.32)*.966-.32,9.17-.62*abs(x)))
        polys.append((b,a,k,k+1))
    shape('Snow',pts,polys,smooth=True)
    if near:
        for s in (-1,1):
            for i in range(44):
                puff('Snow',s*5.86,-5.68+i*.25,5.79+random.uniform(-.06,.08),.2,.245,random.uniform(.15,.31))

def build():
    global side
    side=0
    box('Stone',0,0,1.39,9.6,8,3.66)
    box('Timber',0,0,4.55,9.58,7.98,2.7)
    prism('Timber',[(-4.8,5.86),(4.8,5.86),(0,8.86)],0,8)
    for side in range(4):
        w,y=(4,-4.8) if side%2 else (4.8,-4)
        if near:
            for row in range(11):
                box('Trim' if row%5==1 else 'Timber',0,y,3.34+.244*row,w*2+.21,.16,.239,.012)
            for row in range(2):
                n=round(w*3)
                for i in range(n):
                    box('Stone',(i+.5)*2*w/n-w,y,.11+.29*row,2*w/n-.012,random.uniform(.19,.32),.298,.033)
            for i in range(9):
                box('Stone',w-.24,y,.71+i*.29,.49 if i%2 else .68,.19,.29,.025)
            if not side%2:
                for i in range(-19,20):
                    h=2.83-abs(i)*.144
                    box('Timber',i*.23,y,5.86+h/2,.224,.16,h)
        if not far:
            for s in (-1,1):
                box('Timber',s*(w-.17),y,4.55,.26,.4,2.73,.023)
            box('Trim',0,y,3.17,2*w+.3,.39,.2,.018)
            if side%2==0:
                for i in range(-2,3):
                    z=8.43-abs(i)*1.32
                    x=i*2.13
                    box('Timber',x,y-.86,z,.29,1.98,.34,.025)
                    if near:
                        prism('Trim',[(x-.105,z-.28),(x+.105,z-.28),(x+.14,z-.15),(x-.14,z-.15)],y-.78,1.93,.009)
                        box('Trim',x,y-1.86,z,.21,.054,.23,.015)
                box('Trim',0,y-.14,5.91,9.7,.25,.26,.023)
                box('Trim',0,y-.13,7.24,.27,.26,2.54,.023)
        for x in (-2.57,2.57) if not side%2 else (0,):
            for z in (1.77,4.77):
                window(x,y-.176,z)
    side=0
    roof()
    if near:
        # Small carved rosette set into the king post.
        box("Trim",0,-4.27,7.21,.61,.12,.61,.024,pi/4)
        prism("Iron",[(sin(i*pi/8)*(.32 if i%2==0 else .122),7.21+cos(i*pi/8)*(.32 if i%2==0 else .122)) for i in reversed(range(16))],-4.34,.028)
        for i in range(28):
            x=(i-13.5)*.314
            box("Iron",x,-5.506,3.25,.043,.026,.043)
        box("Slate",0,-.32,9.08,.32,10.94,.22,.036)
        box("Trim",0,-5.87,8.93,.2,.108,.2,.015,pi/4)
    if near:
        for s in (-1,1):
            box("Trim",s*1.62,-4.24,6.49,1.6,.2,.19,.018,s*.79)
            box("Trim",s*4.26,-4.3,5.49,1.12,.19,.17,.018,-s*.83)
    box('Stone',-3.15,1.7,8.03,1.06,1.12,3.82,.04)
    box('Stone',-3.15,1.7,9.8,1.26,1.32,.16,.035)
    box('Iron',-3.15,1.7,10,.81,.87,.35)
    if not far:
        for s in (-1,1):
            for t in (-1,1):
                box('Stone',-3.15+s*.45,1.7+t*.48,10,.18,.18,.48)
    box('Slate',-3.15,1.7,10.26,1.34,1.43,.13)
    box('Snow',-3.15,1.7,10.44,1.42,1.5,.32,.145)
    box('Plaster',0,-4.06,1.57,1.97,.18,2.95,.038)
    box('Timber',0,-4.17,1.59,1.43,.14,2.36)
    for i in range(3):
        box('Stone',0,-4.61-i*.34,.2-i*.095,2.23+i*.17,.92,.55-i*.15,.028)
    if not far:
        for i in range(7):
            box('Trim',.18*(i-3),-4.25,1.55,.175,.066,2.15,.007)
        for s in (-1,1):
            box('Trim',s*.755,-4.21,1.61,.17,.29,2.41,.016)
            box('Timber',0,-4.30,1.24+s*.43,1.27,.08,.13)
            x=s*1.13
            box('Iron',x,-4.25,2.49,.065,.51,.068)
            box('Light',x,-4.49,2.21,.22,.22,.38)
            for t in (-1,1):
                box('Iron',x,-4.49,2.21+t*.216,.32,.32,.064)
                for u in (-1,1):
                    box('Iron',x+t*.116,-4.49+u*.116,2.21,.028,.028,.41)
            if near: puff('Iron',x,-4.49,2.47,.205,.205,.14)
        box('Light',0,-4.34,2.08,.54,.036,.45)
        box('Trim',0,-4.37,2.08,.052,.051,.48)
        box('Trim',0,-4.37,2.08,.56,.051,.05)
        puff('Iron',.46,-4.39,1.41,.077,.09,.077)
    box('Trim',0,-4.71,3.23,8.87,1.57,.21,.021)
    for z in (3.47,4.34):
        box('Timber',0,-5.39,z,8.83,.16,.14,.016)
    box('Snow',0,-5.39,4.45,8.87,.21,.09,.04)
    for i in range(5):
        x=(i-2)*2.16
        box('Trim',x,-5.39,3.56,.18,.21,1.63,.021)
        if not far:
            box('Timber',x,-4.78,3.045,.22,1.72,.21,.019)
            # Knee brace in the YZ plane
            side=1
            box('Trim',-4.59,-x,2.75,1.17,.17,.16,.015,-.51)
            side=0
    count=[48,40,16][lod]
    for i in range(count):
        x=-4.32+(i+.5)*8.64/count
        box('Trim',x,-5.39,3.89,.097,.105,.8,.01)
        if near: box('Timber',x,-5.39,3.84,.134,.136,.34,.012)
    for s in (-1,1):
        box('Timber',s*4.32,-4.7,4.34,.16,1.48,.14)
        if not far:
            for i in range(7):
                box('Trim',s*4.32,-4.16-i*.17,3.83,.11,.11,1)
    for x in (-2.75,0,2.75):
        box('Trim',x,-5.58,4.12,1.69,.34,.32,.024)
        box('Fir',x,-5.64,4.33,1.61,.38,.19)
        box('Snow',x,-5.62,4.455,1.65,.41,.11,.05)
        if near:
            for i in range(12):
                u=x-.76+i*.138
                puff('Fir',u,-5.81,4.28,.16,.14,random.uniform(.14,.32))
                puff('Bloom',u,-5.92,random.uniform(4.17,4.415),.094,.09,.089)
                puff('Snow',u,-5.76,4.46,.16,.17,random.uniform(.08,.17))
        elif not far:
            box('Bloom',x,-5.84,4.31,1.54,.07,.11)

for lod in range(3):
    near,far=lod==0,lod==2
    random.seed(284)
    verts,faces,tags,groups=[],[],[],{}
    build()
    name='SM_VentoChalet_LOD'+str(lod)
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    for m in materials.values(): mesh.materials.append(m)
    for p,(idx,smooth) in zip(mesh.polygons,tags):
        p.material_index=idx
        p.use_smooth=smooth
    bm=bmesh.new()
    bm.from_mesh(mesh)
    bm.verts.ensure_lookup_table()
    batches=[(r,[bm.verts[i] for i in ids]) for r,ids in groups.items()]
    for (r,idx),vs in batches:
        bmesh.ops.bevel(bm,geom=vs+list({e for v in vs for e in v.link_edges}),offset=r,segments=2 if r>=.04 else 1,material=idx,affect='EDGES')
    bmesh.ops.triangulate(bm,faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    uv=mesh.uv_layers.new()
    for p in mesh.polygons:
        axis=max(range(3),key=lambda i:abs(p.normal[i]))
        scale=(2.9,2.9,3.6,3,3,1,2,1,1,1,1)[p.material_index]
        for i in p.loop_indices:
            x,y,z=mesh.vertices[mesh.loops[i].vertex_index].co
            u,v=((y,z),(x,z),(x,y))[axis]
            if p.material_index in (0,1) and 3.2 < p.center.z < 5.9 and (abs(p.center.y)<4.09 and abs(p.center.x)<4.89): u,v=v,-u
            uv.data[i].uv=(u/scale,v/scale)
    ob=bpy.data.objects.new(name,mesh)
    scene.collection.objects.link(ob)
    ob.select_set(True)
    print(name,len(mesh.polygons),flush=True)
    bpy.ops.export_scene.fbx(filepath=str(out/(name+'.fbx')),use_selection=True,global_scale=1,
        apply_unit_scale=True,apply_scale_options='FBX_SCALE_UNITS',axis_forward='-Y',axis_up='Z',mesh_smooth_type='FACE',bake_anim=False)
    ob.select_set(False)
    ob.hide_render=not near

bpy.ops.mesh.primitive_plane_add(size=500)
bpy.context.object.data.materials.append(materials['Snow'])
bpy.ops.object.camera_add(location=(-14,-25,7.25))
cam=scene.camera=bpy.context.object
cam.rotation_euler=(Vector((0,-.4,4.94))-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.lens=47
scene.world=bpy.data.worlds.new('Sky')
scene.world.use_nodes=True
scene.world.node_tree.nodes.get('Background').inputs[0].default_value=(.69,.88,1.28,1)
bpy.ops.object.light_add(type='SUN')
sun=bpy.context.object
sun.rotation_euler=Vector((.68,1,-.62)).to_track_quat('-Z','Y').to_euler()
sun.data.energy=3.5
sun.data.angle=.14
sun.data.color=(1,.86,.72)
for x in (-1.13,1.13):
    bpy.ops.object.light_add(type='POINT',location=(x,-4.76,2.19))
    lamp=bpy.context.object.data
    lamp.energy=52
    lamp.color=(1,.42,.085)
scene.render.engine='CYCLES'
scene.cycles.samples=16
scene.cycles.use_denoising=True
scene.render.resolution_x=1280
scene.render.resolution_y=1000
scene.render.resolution_percentage=100
scene.render.filepath=str(out/'previews/chalet.png')
bpy.ops.render.render(write_still=True)



