"""Run from Unreal with Blender 5.3 -b --factory-startup, affinity FFFF."""
import bpy, json, random, math, sys
import numpy as np
from pathlib import Path
from mathutils import Vector as V
from math import sin, cos, tau

root=Path(__file__).resolve().parents[1]/'SourceArt/Vento'
out=root/'Trees'
tex=out/'Textures'
pre=out/'previews'
for folder in (tex,pre): folder.mkdir(parents=True,exist_ok=True)
scan=root/'Scanned'
model=scan/'Models/fir_tree_01'
g=json.loads((model/'fir_tree_01_2k.gltf').read_text())

def read(i):
    a=g['accessors'][i]
    b=g['bufferViews'][a['bufferView']]
    n=3 if a['type']=='VEC3' else 1
    return np.fromfile(model/'fir_tree_01.bin', {5126:'f4',5123:'u2',5125:'u4'}[a['componentType']],a['count']*n,offset=b.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,3)

def coords(p):
    return read(p['attributes']['POSITION'])[:,[0,2,1]]*[1,-1,1]

# Recover ordered cross sections from contiguous swept tubes in the CC0 glTF.
def boughs(m):
    p=m['primitives'][0]
    v=coords(p)
    edges=read(p['indices']).astype(int)
    spans=np.zeros(len(v)+1,int)
    np.add.at(spans,edges.min(1),1)
    np.add.at(spans,edges.max(1),-1)
    curves=[]
    for ids in np.split(np.arange(len(v)),np.flatnonzero(spans.cumsum()[:-1]==0)+1):
        if len(ids)<12: continue
        a=v[ids]
        width=next((j for j in range(3,9) if np.linalg.norm(a[j]-a[0])>.085),5)
        a=a[:len(a)//width*width].reshape(-1,width,3).mean(1)
        a-=a[0].copy()
        r=np.linalg.norm(a[-1,:2])
        if r<.85: continue
        x,y=a[-1,:2]/r
        curves.append(a@np.array([[x,-y,0],[y,x,0],[0,0,1]])/r)
    print('Scan paths',len(curves),flush=True)
    return curves
paths=[boughs(m) for m in g['meshes']]

def pixels(im):
    buf=np.empty((im.size[1],im.size[0],4),'f')
    im.pixels.foreach_get(buf.ravel())
    return buf

def write(name,ch,a):
    h,w=a.shape[:2]
    im=bpy.data.images.new(name+ch,w,h,alpha=False)
    if ch!='BaseColor': im.colorspace_settings.name='Non-Color'
    buf=np.ones((h,w,4),'f')
    buf[:,:,:3]=a
    im.pixels.foreach_set(np.clip(buf,0,1).ravel())
    im.file_format='PNG'
    im.filepath_raw=str(tex/f'{name}_{ch}.png')
    im.save()
    bpy.data.images.remove(im)

def maps(name,c,mask,height):
    dy,dx=np.gradient(height)
    n=np.stack((-dx,dy,np.ones_like(dx)),2)
    n/=np.linalg.norm(n,axis=2,keepdims=True)
    # Extend color under the mask for mip filtering.
    valid=mask>0
    for _ in range(9):
        for axis in (0,1):
            for offset in (-1,1):
                fill=~valid & np.roll(valid,offset,axis)
                c[fill]=np.roll(c,offset,axis)[fill]
                valid|=fill
    write(name,'BaseColor',c)
    write(name,'Normal',.5+.5*n)
    write(name,'Opacity',mask[:,:,None])

def bark():
    for key,ch in [('diff','BaseColor'),('nor_dx','Normal')]:
        im=bpy.data.images.load(str(scan/f'Textures/pine_bark/pine_bark_{key}_4k.jpg'))
        if key!='diff': im.colorspace_settings.name='Non-Color'
        im.scale(2048,2048)
        write('Bark',ch,pixels(im)[:,:,:3])
        bpy.data.images.remove(im)
    write('Bark','Opacity',np.ones((32,32,1)))

# Paint a branching spray in UV space. Snow settles in overlapping lobes
# along secondary stems, leaving the outermost needles showing.
def spray(name,load,gold=False):
    rng=random.Random(736+int(load*100))
    u=rng.uniform
    h,w=1024,768
    c=np.zeros((h,w,3),'f')
    bump=np.zeros((h,w),'f')
    def oval(x,y,r,s,col,depth):
        a,b=max(0,int(x-r)),min(w,int(x+r)+1)
        d,e=max(0,int(y-s)),min(h,int(y+s)+1)
        if a>=b or d>=e:return
        yy,xx=np.ogrid[d:e,a:b]
        z=1-((xx-x)/r)**2-((yy-y)/s)**2
        use=z>0
        t=np.sqrt(z[use])
        c[d:e,a:b][use]=col*(.66+.34*t[:,None])
        bump[d:e,a:b][use]=depth*t
    def line(x,y,X,Y,r,col):
        length=int(max(abs(x-X),abs(y-Y)))+1
        f=np.linspace(0,1,length)
        i=np.rint(x+(X-x)*f).astype(int)
        j=np.rint(y+(Y-y)*f).astype(int)
        for k in range(-r,r+1):
            a=i+(k if abs(Y-y)>abs(X-x) else 0)
            b=j+(k if abs(Y-y)<=abs(X-x) else 0)
            ok=(a>=3)&(a<w-3)&(b>=3)&(b<h-3)
            c[b[ok],a[ok]]=col
            bump[b[ok],a[ok]]=1.2
    wood=np.array([.105,.052,.022])
    leaf=np.array([.72,.39,.065] if gold else [.029,.076,.048])
    line(384,0,384,962,6,wood)
    for j in range(31):
        side=(-1)**j
        y=45+j*29
        x=384
        X=x+side*u(.68,1)*(303*(1-j/34)**.65)
        Y=y+u(100,205)*(1-j/44)
        if j==30:X,Y=384,976
        line(x,y,X,Y,3,wood)
        for k in range(11):
            f=.14+.086*k
            a=x+(X-x)*f
            b=y+(Y-y)*f
            angle=math.atan2(Y-y,X-x)+(-1)**k*u(.25,1.04)
            l=u(39,104)*(1-.52*f)
            dx,dy=l*cos(angle),l*sin(angle)
            line(a,b,a+dx,b+dy,1,wood)
            tone=leaf*u(.45,1.55)*(.64+.65*f)
            for i in range(14 if gold else 36):
                t=rng.randrange(5)/5 if gold else rng.random()
                A,B=a+dx*t,b+dy*t
                ang=angle+u(-1.65,1.65)
                size=u(10,31)
                line(A,B,A+size*cos(ang),B+size*sin(ang),1,tone*u(.58,1.5))
        if load and rng.random()<load:
            for f in np.linspace(.01,u(.56,.94),15):
                r=u(16,43)*(.52+load*.65)*(1-.32*f)
                oval(x+(X-x)*f+u(-9,9),y+(Y-y)*f+u(-10,10),r,r*u(.72,1.4),np.array([.74,.82,.91])*u(.85,1.05),r*.32)
    maps(name,c,(bump>0).astype('f'),bump*.54)

def material(name):
    mat=bpy.data.materials.new(name)
    mat.use_nodes=True
    tree=mat.node_tree
    bs=tree.nodes.get('Principled BSDF')
    bs.inputs['Roughness'].default_value=.79
    link=tree.links.new
    def image(ch):
        node=tree.nodes.new('ShaderNodeTexImage')
        node.image=bpy.data.images.load(str(tex/f'{name}_{ch}.png'))
        if ch!='BaseColor':node.image.colorspace_settings.name='Non-Color'
        return node.outputs[0]
    link(image('BaseColor'),bs.inputs['Base Color'])
    if name!='Bark':
        test=tree.nodes.new('ShaderNodeMath')
        test.operation='GREATER_THAN'
        test.inputs[1].default_value=.36
        link(image('Opacity'),test.inputs[0])
        link(test.outputs[0],bs.inputs['Alpha'])
    invert=tree.nodes.new('ShaderNodeVectorMath')
    invert.operation='MULTIPLY_ADD'
    invert.inputs[1].default_value=(1,-1,1)
    invert.inputs[2].default_value=(0,1,0)
    link(image('Normal'),invert.inputs[0])
    normal=tree.nodes.new('ShaderNodeNormalMap')
    link(invert.outputs[0],normal.inputs[1])
    link(normal.outputs[0],bs.inputs['Normal'])
    return mat

up=V((0,0,1))
class Mesh:
    def __init__(self):
        self.v,self.f,self.uv,self.ids=[],[],[],[]
    def quad(self,points,slot,u=0,U=1,v=0,W=1):
        i=len(self.v)
        self.v.extend(points)
        self.f.append((i,i+1,i+2,i+3))
        self.uv.extend([(u,v),(U,v),(U,W),(u,W)])
        self.ids.append(slot)
    def tube(self,pts,r,n):
        prev=None
        length=0
        axis=(pts[-1]-pts[0]).normalized()
        x=axis.orthogonal().normalized()
        y=axis.cross(x)
        for j,p in enumerate(pts):
            ring=[p+(x*cos(tau*k/n)+y*sin(tau*k/n))*r[j] for k in range(n)]
            if prev:
                end=length+(p-pts[j-1]).length
                for k in range(n):
                    self.quad([prev[k-1],prev[k],ring[k],ring[k-1]],0,k/n,(k+1)/n,length,end)
                length=end
            prev=ring
    def build(self,name,mats):
        me=bpy.data.meshes.new(name)
        me.from_pydata(self.v,[],self.f)
        for mat in mats:me.materials.append(mat)
        me.polygons.foreach_set('material_index',np.asarray(self.ids,'i'))
        me.uv_layers.new().data.foreach_set('uv',np.asarray(self.uv,'f').ravel())
        import bmesh
        bm=bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.00001)
        bmesh.ops.triangulate(bm,faces=list(bm.faces))
        bm.to_mesh(me)
        bm.free()
        me.update()
        for face in me.polygons:face.use_smooth=True
        ob=bpy.data.objects.new(name,me)
        bpy.context.collection.objects.link(ob)
        return ob

# height, spread radius, clear stem fraction, taper exponent, droop, snow, whorls, arms
variants=[
 ('Spire',18.6,2.85,.16,.84,.22,.32,26,6),
 ('Drift',13.4,3.18,.147,.71,.39,.88,24,6),
 ('Ridge',15.8,3.45,.21,.66,.14,.18,22,7),
 ('Frost',11.7,2.32,.154,1.03,.31,.74,25,6),
 ('Amber',16.7,3.48,.25,.71,.07,0,23,5),
 ('Ochre',12.8,2.87,.29,.56,.19,0,20,5)]

def tree(index,lod):
    name,H,R,low,taper,drop,snow,tiers,arms=variants[index]
    rng=random.Random(420+index)
    u=rng.uniform
    gold=index>=4
    geo=Mesh()
    def stem(t):
        return V((.13*sin(8*t)*t+.24*t*t*sin(index),.125*t*sin(11*t),H*t))
    steps=12 if lod else 26
    ts=np.linspace(0,1,steps+1)
    geo.tube([stem(t) for t in ts],[.009+H*.012*(1-t)**.83*(1+.65*math.exp(-40*t)) for t in ts],6 if lod else 10)
    for j in range(tiers):
        phase=u(0,tau)
        for k in range(arms):
            f=(j+u(-.36,.38))/tiers
            t=low+(1-low)*f
            a=phase+tau*k/arms+u(-.28,.28)
            d=V((cos(a),sin(a),0))
            side=up.cross(d)
            r=R*(1-f)**taper*u(.59,1.14)+.06
            curve=rng.choice(paths[index%3])
            sag=drop*u(.57,1.4)
            def point(q):
                i=q*(len(curve)-1)
                b=min(int(i),len(curve)-2)
                x,y,z=curve[b]+(curve[b+1]-curve[b])*(i-b)
                return stem(t)+r*(d*(.55*x+.45*q)+side*y+up*(.42*z-sag*q+.15*q**4+.33*f**4*q))
            pts=[point(i/3) for i in range(4)]
            radius=.007+.009*r
            geo.tube([pts[0],pts[-1]] if lod else pts,[radius,.003] if lod else [radius,.74*radius,.44*radius,.003],3)
            # Each fan folds along its rachis. LOD1 spans whole boughs.
            rand=random.Random(index*99999+j*100+k)
            w=rand.uniform
            count=((5+index-4) if gold else 3+int(j%3==0)) if lod else 18
            for m in range(count):
                sign=(-1)**m
                q=(.08+.84*m/count) if not lod else (.62*m/(count-1))
                p=pts[0].lerp(pts[-1],q) if lod else point(q)
                span=(.29+r*.33)*(1-.53*q)*w(.75,1.26)
                if lod:
                    tip=pts[0].lerp(pts[-1],min(1,q+.55))+side*sign*span*.51+d*span*.33
                    tip+=up*w(-.34,.21)*span
                else:
                    tip=p+span*(d*w(.31,.86)+side*sign*w(.37,.97)+up*w(-.91 if gold else -.78,.38))
                if m==count-1:
                    tip=pts[-1]+d*span*.52+up*span*.13
                axis=tip-p
                width=axis.cross(up+side*w(-1.4,1.4)).normalized()*span*(.71 if lod else .43)
                if gold:width*=.55 if not lod else .61
                fold=-up*span*w(.14,.46)
                if gold:slot=1
                else:slot=2 if w(0,1)<snow else 1
                for h in [-1,1]:
                    offset=width*h+fold
                    edge=[p+offset*.83,tip+offset]
                    if h<0:geo.quad([edge[0],p,tip,edge[1]],slot,0,.5)
                    else:geo.quad([p,edge[0],edge[1],tip],slot,.5,1)
    for k in range(8):
        d=V((cos(k*2.4),sin(k*2.4),0))
        p=stem(.963+.003*k)
        edge=up.cross(d)*.11
        tip=p+d*(.29-k*.029)+up*.32
        for h in [-1,1]:
            a=edge*h-up*.06
            geo.quad([p,p+a,tip+a,tip],1,.5,.5+.5*h)
    for p in geo.v:
        if p.z<0:p.z=0.01
    return geo.build(name+'_LOD'+str(lod),[mats['Bark']]+([mats['Gold']] if gold else [mats['Fir'],mats['Snow']]))

def export(ob,lod):
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active=ob
    n=len(ob.data.polygons)
    assert n<=[15000,3600,600][lod]
    print('Export',ob.name,n,flush=True)
    from mathutils import Matrix
    ob.data.transform(Matrix.Scale(100,4))
    scene.unit_settings.scale_length=.01
    result=bpy.ops.export_scene.fbx(filepath=str(out/(ob.name+'.fbx')),use_selection=True,axis_forward='-Y',axis_up='Z',apply_unit_scale=True,apply_scale_options='FBX_SCALE_NONE',bake_anim=False,path_mode='RELATIVE',use_mesh_modifiers=False)
    ob.data.transform(Matrix.Scale(.01,4))
    scene.unit_settings.scale_length=1
    assert 'FINISHED' in result
    return n

bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.unit_settings.system='METRIC'
if '--reuse' not in sys.argv:
    bark()
    spray('Fir',.065)
    spray('Snow',.96)
    spray('Gold',0,True)
mats={key:material(key) for key in ['Bark','Fir','Snow','Gold']}
scene.render.engine='CYCLES'
scene.cycles.device='CPU'
scene.cycles.samples=14
scene.cycles.max_bounces=2
scene.cycles.transparent_max_bounces=36
scene.cycles.use_denoising=True
scene.render.threads_mode='FIXED'
scene.render.threads=12
scene.render.resolution_percentage=100
scene.world=bpy.data.worlds.new('Winter')
scene.world.use_nodes=True
nodes=scene.world.node_tree
sky=nodes.nodes.new('ShaderNodeTexEnvironment')
sky.image=bpy.data.images.load(str(scan/'HDRI/passendorf_snow_4k.hdr'))
bg=nodes.nodes.get('Background')
nodes.links.new(sky.outputs[0],bg.inputs[0])
bg.inputs[1].default_value=1.0
bpy.ops.object.light_add(type='SUN',location=(-8,-5,8))
sun=bpy.context.object
sun.data.energy=3.1
sun.data.angle=.085
sun.data.color=(1,.86,.69)
sun.rotation_euler=(-sun.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add()
cam=scene.camera=bpy.context.object
cam.data.type='ORTHO'
bpy.ops.mesh.primitive_plane_add(size=450)
floor=bpy.context.object
floor.data.materials.append(bpy.data.materials.new('Ground'))
floor.data.materials[0].diffuse_color=(.76,.83,.93,1)

def render(name,H,grove=False):
    scene.render.resolution_x=1280 if grove else 512
    scene.render.resolution_y=900 if grove else 896
    cam.location=(0,-45,H*.5+(6 if grove else 0))
    cam.rotation_euler=(V((0,0,H*.5))-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.ortho_scale=30 if grove else H*1.14
    floor.hide_render=not grove
    scene.render.film_transparent=not grove
    scene.render.filepath=str(pre/(name+'.png'))
    bpy.ops.render.render(write_still=True)
    if grove:return
    im=bpy.data.images.load(scene.render.filepath)
    rgba=pixels(im)
    alpha=rgba[:,:,3]
    color=rgba[:,:,:3].copy()
    maps(name.split('_')[0],color,alpha,.45*alpha)
    bpy.data.images.remove(im)

def billboard(name,H):
    mesh=Mesh()
    h=H*1.14
    for d in [V((1,0,0)),V((0,1,0))]:
        a=d*h*256/896
        p=up*((H-h)/2)
        mesh.quad([p-a,p+a,p+a+h*up,p-a+h*up],0)
    return mesh.build(name+'_LOD2',[material(name)])

counts=[]
grove=[]
for i,(name,H,*_) in enumerate(variants):
    high=tree(i,0)
    a=export(high,0)
    low=tree(i,1)
    b=export(low,1)
    low.hide_render=True
    grove.append(low)
    render(high.name,H)
    high.hide_render=True
    card=billboard(name,H)
    c=export(card,2)
    card.hide_render=True
    counts.append(f'{name:10} {H:4.1f} m   {a:5}   {b:4}   {c:3}')
for ob,(x,y) in zip(grove,[(-6,4),(1,-2),(10,3),(-10,-3),(-2,8),(5.7,-4)]):
    ob.hide_render=False
    ob.location=(x,y,0)
render('Grove_LOD1',18.6,True)
print(*counts,sep='\n')

# Check the exported files using Blender's FBX reader in a metre scene.
for ob in list(scene.objects): bpy.data.objects.remove(ob,do_unlink=True)
for name,H,*_ in variants:
    for level in range(3):
        file=out/f'{name}_LOD{level}.fbx'
        bpy.ops.wm.fbx_import(filepath=str(file))
        obj=next(o for o in scene.objects if o.type=='MESH')
        n=len(obj.data.polygons)
        print('Verified',file.name,n,tuple(obj.dimensions),flush=True)
        assert n==int(counts[[v[0] for v in variants].index(name)].split()[3+level])
        assert abs(obj.dimensions.z/H-(1.14 if level==2 else 1))<.055
        assert obj.data.uv_layers and obj.data.materials
        bpy.data.objects.remove(obj,do_unlink=True)

