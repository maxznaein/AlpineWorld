"""Vento scan conversion and procedural detail. Blender 5.3, Cycles CPU.

Run with the owner's /affinity FFFF launcher. Re-running resumes completed sets.
Optional arguments after the output directory: --sets Copper Glulam; --review.
Normal PNGs are tangent-space DirectX (+X, -Y, +Z); ORM is linear R=AO,
G=roughness, B=metallic. AO includes an artistic micro-cavity term because
the baking mesh is flat. BaseColor PNGs are sRGB; all other maps are linear.
Every surface is baked on a one-unit square with a full 0..1 UV layout.
Physical repeat: Copper 4m, Stone 3m, Glulam 1m, Snow 2m, Corduroy 1m,
RubberMat 1m, Dolomite 12m, Bark 1m. Timber grain/roof seams run along V.
The time budget stops between complete sets; resume using the same command.
"""
import bpy
import math
import random
import os
import sys
import time
import json
import argparse
import numpy as np
from pathlib import Path
from mathutils import Vector

START = time.monotonic()
args_in = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
parser = argparse.ArgumentParser()
parser.add_argument('output', nargs='?', default='SourceArt/Vento/Textures')
parser.add_argument('--sets', nargs='+')
parser.add_argument('--review', action='store_true')
parser.add_argument('--force', action='store_true')
parser.add_argument('--sheet', action='store_true', help='contact sheet and validation only')
args = parser.parse_args(args_in)
OUT = Path(args.output).resolve()
OUT.mkdir(parents=True, exist_ok=True)
(OUT / 'previews').mkdir(exist_ok=True)
# Belt and braces: launch affinity is inherited, and Windows process affinity
# is also set here before starting Cycles threads.
if os.name == 'nt':
    import ctypes
    from ctypes import wintypes
    kernel=ctypes.WinDLL('kernel32',use_last_error=True)
    kernel.GetCurrentProcess.restype=wintypes.HANDLE
    kernel.SetProcessAffinityMask.argtypes=[wintypes.HANDLE,ctypes.c_size_t]
    kernel.SetProcessAffinityMask.restype=wintypes.BOOL
    if not kernel.SetProcessAffinityMask(kernel.GetCurrentProcess(), 0xFFFF):
        raise RuntimeError('Could not enforce performance-core affinity FFFF')

SETS = [('Copper',2048),('Glulam',2048),('Stone',2048),('Snow',2048),
        ('Corduroy',2048),('RubberMat',2048),('Dolomite',1024),('Bark',1024)]

SCAN=OUT.parent/'Scanned'
HDR=SCAN/'HDRI/alps_field_4k.hdr'
sources=dict(Snow='snow_02',Corduroy='snow_02',Stone='rustic_stone_wall_02',
             Dolomite='marble_cliff_03',Glulam='oak_veneer_01',Bark='pine_bark')

def read_pixels(path,res,data=True):
    im=bpy.data.images.load(str(path),check_existing=False)
    if data:im.colorspace_settings.name='Non-Color'
    if res:im.scale(res,res)
    a=np.empty((im.size[1],im.size[0],4),np.float32)
    im.pixels.foreach_get(a.ravel())
    bpy.data.images.remove(im)
    return a

def write_pixels(name,channel,rgb):
    h,w=rgb.shape[:2]
    im=bpy.data.images.new(channel,width=w,height=h,alpha=False)
    im.colorspace_settings.name='sRGB' if channel=='BaseColor' else 'Non-Color'
    a=np.ones((h,w,4),np.float32)
    a[:,:,:3]=np.clip(rgb,0,1)
    im.pixels.foreach_set(a.ravel())
    save_image(im,OUT/f'T_{name}_{channel}.png')
    bpy.data.images.remove(im)

def unit(x):
    return x/np.maximum(np.linalg.norm(x,axis=2,keepdims=True),1e-6)

def scanned(name,res):
    src=sources[name]
    def get(key):
        return read_pixels(SCAN/'Textures'/src/f'{src}_{key}_4k.jpg',res,key!='diff')[:,:,:3]
    rgb=get('diff')
    normal=unit(get('nor_dx')*2-1)
    rough=get('rough')[:,:,0]
    ao=get('ao')[:,:,0]
    if name=='Glulam':
        rgb*=np.array([1.18,.81,.49])
        # Stagger the veneer longitudinally per 4 cm lamella.
        for i in range(25):
            a,b=round(i*res/25),round((i+1)*res/25)
            for arr in (rgb,normal,rough,ao):
                arr[:,a:b]=np.roll(arr[:,a:b],i*347,axis=0)
            rgb[:,a:b]*=.94+.085*math.sin(27*i)
            rgb[:,a:a+2]*=.62
    if name=='Corduroy':
        u=(np.arange(res,dtype=np.float32)+.5)/res
        phase=math.tau*40*(u[None,:]+.0008*np.sin(3*math.tau*u[:,None]))
        normal[:,:,:2]*=.39
        normal[:,:,0]-=.58*np.cos(phase)
        normal[:,:,2]=1
        normal=unit(normal)
        ao*=.89+.11*np.sin(phase)
        rgb[:]=.72*rgb+.28*np.array([.88,.91,.96])
        rough*=.72
    write_pixels(name,'BaseColor',rgb)
    write_pixels(name,'Normal',normal*.5+.5)
    write_pixels(name,'ORM',np.stack([ao,rough,np.zeros_like(ao)],axis=2))
    report(name,res)

def reset():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    for group in (bpy.data.meshes,bpy.data.curves,bpy.data.materials,bpy.data.images,bpy.data.lights,bpy.data.cameras):
        for block in list(group):
            if block.users==0:group.remove(block)
    s = bpy.context.scene
    s.render.film_transparent=False
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.cycles.samples = 8
    s.cycles.use_denoising = False
    s.render.threads_mode = 'FIXED'
    # Keep power/load modest as well as excluding the faulty E cores.
    s.render.threads = 3
    s.cycles.max_bounces=4
    s.cycles.diffuse_bounces=2
    s.cycles.glossy_bounces=2
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGBA'
    s.render.image_settings.color_depth = '8'
    s.view_settings.view_transform = 'Standard'
    s.view_settings.look = 'None'
    s.view_settings.exposure = 0
    s.view_settings.gamma = 1
    return s

def linear(c):
    return tuple(v/12.92 if v <= .04045 else ((v+.055)/1.055)**2.4 for v in c)

class Nodes:
    def __init__(self,name):
        self.mat=bpy.data.materials.new('Vento_'+name)
        self.mat.use_nodes=True
        self.ns=self.mat.node_tree.nodes
        self.ns.clear()
        self.l=self.mat.node_tree.links
        self.out=self.n('ShaderNodeOutputMaterial')
        uv=self.n('ShaderNodeTexCoord')
        sep=self.n('ShaderNodeSeparateXYZ',Vector=uv.outputs['UV'])
        self.u,self.v=sep.outputs['X'],sep.outputs['Y']
    def put(self,s,v):
        if hasattr(v,'node'): self.l.new(v,s)
        else: s.default_value=v
    def n(self,kind,**inputs):
        n=self.ns.new(kind)
        for k,v in inputs.items(): self.put(n.inputs[k],v)
        return n
    def m(self,op,a,b=None):
        n=self.n('ShaderNodeMath'); n.operation=op
        self.put(n.inputs[0],a)
        if b is not None:self.put(n.inputs[1],b)
        return n.outputs[0]
    def add(self,a,b):return self.m('ADD',a,b)
    def mul(self,a,b):return self.m('MULTIPLY',a,b)
    def sub(self,a,b):return self.m('SUBTRACT',a,b)
    def comb(self,x,y,z):return self.n('ShaderNodeCombineXYZ',X=x,Y=y,Z=z).outputs[0]
    def periodic(self,fu=1,fv=1):
        u=self.mul(self.u,math.tau*fu);v=self.mul(self.v,math.tau*fv)
        return self.comb(self.m('COSINE',u),self.m('SINE',u),self.m('COSINE',v)),self.m('SINE',v)
    def noise(self,scale,fu=1,fv=1,detail=3,rough=.65):
        xyz,w=self.periodic(fu,fv)
        n=self.n('ShaderNodeTexNoise');n.noise_dimensions='4D'
        for k,v in {'Vector':xyz,'W':w,'Scale':scale,'Detail':detail,'Roughness':rough}.items():self.put(n.inputs[k],v)
        return n.outputs['Fac']
    def ramp(self,f,colors):
        n=self.n('ShaderNodeValToRGB',Fac=f)
        ramp=n.color_ramp
        for el in list(ramp.elements)[2:]:ramp.elements.remove(el)
        for i,(pos,col) in enumerate(colors):
            e=ramp.elements[i] if i<2 else ramp.elements.new(pos)
            e.position=pos;e.color=(*linear(col),1)
        return n.outputs['Color']
    def mix(self,f,a,b):
        n=self.n('ShaderNodeMixRGB');n.blend_type='MIX'
        for i,v in enumerate([f,a,b]):self.put(n.inputs[i],v)
        return n.outputs[0]
    def gray(self,f,a,b):return self.add(a,self.mul(f,b-a))
    def smooth(self,f,a,b):
        n=self.n('ShaderNodeMapRange',Value=f,**{'From Min':a,'From Max':b})
        n.interpolation_type='SMOOTHSTEP';n.clamp=True
        return n.outputs[0]
    def wave(self,coord,count):
        # Wave nodes have exact integer period because their input is scaled
        # by tau/20 (Blender's band-wave phase multiplier).
        n=self.n('ShaderNodeTexWave',Vector=self.comb(self.mul(coord,math.tau*count/20),0,0),Scale=1)
        n.wave_type='BANDS';n.bands_direction='X';n.wave_profile='SIN'
        return n.outputs['Fac']

def material(name):
    g=Nodes(name);u,v=g.u,g.v
    broad=g.noise(2.1);fine=g.noise(75,detail=2);mid=g.noise(12)
    opacity=None;metal=0;ao=1
    if name=='Copper':
        phase=g.m('FRACT',g.mul(u,8))
        edge=g.m('MINIMUM',phase,g.sub(1,phase))
        seam=g.sub(1,g.smooth(edge,.007,.025))
        horizontal=g.noise(1.8,1,14,detail=1)
        # Reflectance is clean rose copper, not brown cloud noise. Only faint
        # rolling-mill streaks interrupt the broad smooth panel colour.
        tone=g.add(.5,g.add(g.mul(g.sub(horizontal,.5),.38),g.mul(g.sub(g.noise(.6,detail=1),.5),.15)))
        color=g.ramp(tone,[(0,(.59,.294,.196)),(.5,(.775,.47,.333)),(1,(.84,.55,.40))])
        edgezone=g.sub(1,g.smooth(edge,.035,.13))
        patina=g.mul(edgezone,g.smooth(g.noise(5,1,3),.62,.73))
        color=g.mix(g.mul(patina,.65),color,(*linear((.32,.38,.27)),1))
        oil=g.mul(g.m('POWER',g.m('SINE',g.mul(phase,math.pi)),2),g.sub(g.noise(.8,1,2,detail=1),.5))
        h=g.add(g.mul(seam,.0075),g.add(g.mul(oil,.0013),g.mul(horizontal,.000025)))
        rough=g.add(g.gray(horizontal,.25,.43),g.mul(patina,.15))
        metal=g.sub(1,g.mul(patina,.8));ao=g.sub(1,g.mul(seam,.10))
    elif name=='RubberMat':
        x=g.sub(g.m('FRACT',g.mul(u,25)),.5)
        y=g.sub(g.m('FRACT',g.mul(v,25)),.5)
        radius=g.m('SQRT',g.add(g.mul(x,x),g.mul(y,y)))
        opacity=g.smooth(radius,.238,.258)
        rim=g.smooth(radius,.25,.30)
        rubber=g.ramp(mid,[(.1,(.021,.025,.028)),(.9,(.068,.073,.078))])
        color=g.mix(opacity,(.0003,.0004,.0005,1),rubber)
        h=g.add(g.mul(rim,.0022),g.mul(fine,.00022))
        wear=g.mul(g.sub(1,g.smooth(radius,.29,.37)),opacity)
        color=g.mix(g.mul(wear,.28),color,(*linear((.11,.12,.125)),1))
        rough=g.gray(fine,.51,.72);ao=g.gray(rim,.28,1)
    bs=g.n('ShaderNodeBsdfPrincipled')
    for k,val in {'Base Color':color,'Roughness':rough,'Metallic':metal}.items():g.put(bs.inputs[k],val)
    bump=g.n('ShaderNodeBump',Height=h,Strength=1,Distance=1)
    g.put(bs.inputs['Normal'],bump.outputs['Normal'])
    g.put(g.out.inputs['Surface'],bs.outputs[0])
    return g,bs,color,g.comb(ao,rough,metal),opacity

def save_image(img,path):
    pending=path.with_name(path.stem+'.pending.png')
    img.filepath_raw=str(pending);img.file_format='PNG';img.save()
    publish(pending,path)
    img.filepath_raw=str(path)

def publish(pending,path):
    with open(pending,'r+b') as f:
        if f.read(8)!=b'\x89PNG\r\n\x1a\n':raise RuntimeError('Invalid PNG: '+str(pending))
        os.fsync(f.fileno())
    os.replace(pending,path)

def render_png(scene,path):
    pending=path.with_name(path.stem+'.pending.png')
    scene.render.filepath=str(pending)
    bpy.ops.render.render(write_still=True)
    publish(pending,path)

def emit_bake(g,source):
    e=g.n('ShaderNodeEmission',Color=source,Strength=1)
    g.put(g.out.inputs['Surface'],e.outputs[0])
    return e

def bake_set(name,res):
    s=reset();s.cycles.samples=1
    bpy.ops.mesh.primitive_plane_add(size=1)
    plane=bpy.context.object
    g,bs,color,orm,opacity=material(name)
    plane.data.materials.append(g.mat)
    target=g.n('ShaderNodeTexImage');g.ns.active=target
    channels=[('BaseColor',color),('Normal',None),('ORM',orm)]
    if opacity is not None:channels.append(('Opacity',opacity))
    for channel,source in channels:
        print('VENTO_BAKE',name,channel,flush=True)
        img=bpy.data.images.new(name+'_'+channel,width=res,height=res,alpha=False,float_buffer=False)
        img.colorspace_settings.name='sRGB' if channel=='BaseColor' else 'Non-Color'
        target.image=img;g.ns.active=target
        s.render.bake.margin=0;s.render.bake.use_clear=True
        if channel=='Normal':
            g.put(g.out.inputs['Surface'],bs.outputs[0])
            s.render.bake.normal_space='TANGENT'
            s.render.bake.normal_r='POS_X';s.render.bake.normal_g='NEG_Y';s.render.bake.normal_b='POS_Z'
            bpy.ops.object.bake(type='NORMAL')
        else:
            emission=emit_bake(g,source)
            bpy.ops.object.bake(type='EMIT')
            g.ns.remove(emission)
        save_image(img,OUT/f'T_{name}_{channel}.png')
        bpy.data.images.remove(img)
    (OUT/f'.{name}.complete').write_text('v1 DirectX normal; sRGB base, linear ORM/normal/opacity\n')
    report(name,res)

def report(name,res):
    paths=sorted(OUT.glob(f'T_{name}_*.png'))
    if isinstance(res,int):res=f'{res}x{res}'
    print('VENTO_TEXTURE '+name+' '+str(res)+' '+ ' '.join(p.name+'='+str(p.stat().st_size)+'B' for p in paths),flush=True)

def simple_mat(name,c,rough=.8):
    m=bpy.data.materials.new(name);m.diffuse_color=(*linear(c),1);m.use_nodes=True
    b=m.node_tree.nodes.get('Principled BSDF');b.inputs['Base Color'].default_value=(*linear(c),1)
    b.inputs['Roughness'].default_value=rough
    return m

class MeshBuilder:
    def __init__(self):self.v=[];self.f=[];self.mi=[]
    def cone(self,a,b,r1,r2,mat,sides=6):
        a,b=Vector(a),Vector(b);d=(b-a).normalized();t=d.cross(Vector((0,1,0)))
        if t.length<.01:t=d.cross(Vector((1,0,0)))
        t.normalize();q=d.cross(t);off=len(self.v)
        for p,r in ((a,r1),(b,r2)):
            for i in range(sides):
                p2=p+r*(math.cos(i*math.tau/sides)*t+math.sin(i*math.tau/sides)*q)
                self.v.append(tuple(p2))
        for i in range(sides):self.f.append((off+i,off+(i+1)%sides,off+sides+(i+1)%sides,off+sides+i));self.mi.append(mat)
        self.f.append(tuple(off+sides+i for i in range(sides)));self.mi.append(mat)
    def blob(self,c,scale,mat,rng):
        # Low-poly elongated needle spray / irregular rounded snow cushion.
        off=len(self.v);c=Vector(c);sx,sy,sz=scale
        self.v.append(tuple(c+Vector((0,0,sz*.65))))
        for z,r in ((.25,1),(-.45,.80)):
            for i in range(7):
                a=i*math.tau/7;rr=r*rng.uniform(.75,1.18)
                self.v.append(tuple(c+Vector((sx*rr*math.cos(a),sy*rr*math.sin(a),sz*z))))
        self.v.append(tuple(c-Vector((0,0,sz))))
        for i in range(7):
            j=(i+1)%7
            for face in ((off,off+1+i,off+1+j),(off+1+i,off+8+i,off+8+j,off+1+j),(off+15,off+8+j,off+8+i)):
                self.f.append(face);self.mi.append(mat)
    def object(self,mats):
        mesh=bpy.data.meshes.new('TreeGeometry');mesh.from_pydata(self.v,[],self.f);mesh.update()
        ob=bpy.data.objects.new('ProceduralTree',mesh);bpy.context.collection.objects.link(ob)
        for m in mats:mesh.materials.append(m)
        for p,i in zip(mesh.polygons,self.mi):p.material_index=i;p.use_smooth=True
    def tuft(self,center,axis,length,width,mat,rng,count=12):
        """Actual thin needle triangles, rather than solid foliage blobs."""
        p=Vector(center);d=Vector(axis).normalized()
        t=d.cross(Vector((0,1,0)))
        if t.length<.01:t=d.cross(Vector((1,0,0)))
        t.normalize();q=d.cross(t)
        for k in range(count):
            a=k*math.tau/count+rng.uniform(-.2,.2)
            radial=t*math.cos(a)+q*math.sin(a)
            base=p+d*rng.uniform(-.015,.018)
            tip=base+(radial*.75+d*rng.uniform(.35,.9))*length*rng.uniform(.7,1.2)
            side=radial.cross(d).normalized()*width
            off=len(self.v);self.v.extend((tuple(base-side),tuple(base+side),tuple(tip)))
            self.f.append((off,off+1,off+2));self.mi.append(mat)

def tree_geometry(geo,rng,larch):
    height=8.4
    def trunk(z):return Vector((.055*math.sin(z*.62),.03*math.cos(z),z))
    for j in range(20):
        z0=height*j/20;z1=height*(j+1)/20
        geo.cone(trunk(z0),trunk(z1),.14*(1-z0/height)+.008,.14*(1-z1/height)+.004,0,8)
    tiers=18 if larch else 24
    low=1.5 if larch else .9
    for tier in range(tiers):
        z=low+(height-low-.3)*tier/tiers+rng.uniform(-.11,.11)
        rad=(1-z/height)**.8*(2.35 if larch else 2.55)
        n=rng.randint(4,6) if larch else rng.randint(6,8)
        for k in range(n):
            a=k*math.tau/n+tier*2.399+rng.uniform(-.3,.3)
            d=Vector((math.cos(a),math.sin(a),0));side=Vector((-d.y,d.x,0))
            r=rad*rng.uniform(.72,1.16)
            root=trunk(z+ rng.uniform(-.09,.09))
            drop=rng.uniform(.30,.65) if larch else rng.uniform(.15,.40)
            pts=[]
            for j in range(7):
                f=j/6
                p=root+d*(r*f)+side*(math.sin(f*math.pi)*rng.uniform(-.12,.12))
                p.z+=.22*math.sin(f*math.pi)-drop*f*f
                pts.append(p)
                if j:geo.cone(pts[j-1],p,.028*(1-(j-1)/7),.028*(1-j/7),0,5)
            for j in range(1,7):
                f=j/6;p=pts[j]
                for sign in (-1,1):
                    twiglen=r*(1-f*.75)*rng.uniform(.22,.38)
                    td=(d*.42+side*sign).normalized()
                    end=p+td*twiglen+Vector((0,0,-rng.uniform(.10,.28)))
                    geo.cone(p,end,.008,.0018,0,4)
                    # Larch has separate pendant shoots with tiny needle
                    # rosettes and visible woody gaps between the tufts.
                    steps=5 if larch else 8
                    for m in range(1,steps+1):
                        q=p.lerp(end,m/steps)
                        if larch:
                            pendant=rng.uniform(.13,.34)*(1-f*.35)
                            bend=q+Vector((td.x*.035,td.y*.035,-pendant*.55))
                            tip=q+Vector((td.x*.06,td.y*.06,-pendant))
                            geo.cone(q,bend,.003,.002,0,3);geo.cone(bend,tip,.002,.0006,0,3)
                            for t in (.12,.40,.72,1):
                                if rng.random()<.14:continue
                                pos=q.lerp(tip,t)
                                geo.tuft(pos,(td.x*.25,td.y*.25,.9),rng.uniform(.040,.064),.0045,rng.randint(1,3),rng,count=11)
                        else:
                            for sign2 in (-1,1):
                                tip=q+Vector((-td.y,td.x,.15))*sign2*.12+d*.04
                                geo.cone(q,tip,.003,.0005,0,3)
                                for t in (.25,.6,1):geo.tuft(q.lerp(tip,t),(td.x,td.y,.25),.08,.004,rng.randint(1,3),rng,14)
                    if not larch and j in (2,3,4,5) and rng.random()<.8:
                        geo.blob(p.lerp(end,.55)+Vector((0,0,.075)),(twiglen*.5,.15,.075),4,rng)
            if larch:
                for j in range(2,7):geo.tuft(pts[j],(0,0,1),.07,.003,2,rng,12)
                if tier%5==0 and k==0:geo.blob(pts[3]+Vector((0,0,.035)),(.16,.10,.045),4,rng)
    for z in np.linspace(7.8,8.4,12):geo.tuft(trunk(float(z)),(0,0,1),.075 if larch else .12,.003,2,rng,16)

def lighting(s,transparent=False):
    s.render.film_transparent=transparent
    s.world.use_nodes=True
    ns=s.world.node_tree.nodes;ns.clear()
    sky=ns.new('ShaderNodeTexEnvironment')
    sky.image=bpy.data.images.load(str(HDR),check_existing=True)
    bg=ns.new('ShaderNodeBackground');bg.inputs['Strength'].default_value=.65
    out=ns.new('ShaderNodeOutputWorld');s.world.node_tree.links.new(sky.outputs['Color'],bg.inputs['Color']);s.world.node_tree.links.new(bg.outputs[0],out.inputs[0])
    bpy.ops.object.light_add(type='SUN',location=(-8,-2,5))
    sun=bpy.context.object;sun.data.energy=3.6;sun.data.angle=math.radians(4)
    sun.data.color=(1,.94,.86)
    sun.rotation_euler=(Vector((0,0,0))-sun.location).to_track_quat('-Z','Y').to_euler()
    # Broad sunlit cloud reflection produces clear metal highlights while
    # retaining the blue sky reflection on less favourably oriented faces.
    bpy.ops.object.light_add(type='AREA',location=(1,2,5))
    lamp=bpy.context.object;lamp.data.energy=65;lamp.data.size=4
    lamp.rotation_euler=(-lamp.location).to_track_quat('-Z','Y').to_euler()
    s.view_settings.view_transform='AgX';s.view_settings.exposure=0

def camera(location,target,scale):
    bpy.ops.object.camera_add(location=location)
    cam=bpy.context.object;cam.rotation_euler=(Vector(target)-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.type='ORTHO';cam.data.ortho_scale=scale;bpy.context.scene.camera=cam


def tree_card(name):
    print('VENTO_TREE_BEGIN',name,flush=True)
    s=reset();s.cycles.samples=24
    rng=random.Random(1861 if name=='ConiferCard' else 1862);larch=name=='LarchCard'
    mats=[simple_mat('Trunk',(.25,.17,.10))]
    palette=[(.14,.21,.16),(.20,.28,.20),(.25,.32,.23)] if not larch else [(.85,.44,.055),(1,.66,.08),(1,.81,.21)]
    mats += [simple_mat('Needle'+str(i),c) for i,c in enumerate(palette)]
    mats.append(simple_mat('Snow',(.94,.97,.995)))
    if larch:
        geo=MeshBuilder();tree_geometry(geo,rng,True)
        geo.object(mats)
        camera((0,-15,4.3),(0,0,4.3),9.2)
    else:
        bpy.ops.import_scene.gltf(filepath=str(SCAN/'Models/fir_tree_01/fir_tree_01_2k.gltf'))
        ob=next(o for o in s.objects if o.name.startswith('fir_tree_01_b'))
        for other in list(s.objects):
            if other!=ob:other.hide_render=True
        ob.location=(0,0,0)
        mats=list(ob.data.materials)
        for rot,sz in [(2.2,.79),(4.1,.54),(.9,.39)]:
            layer=ob.copy()
            s.collection.objects.link(layer)
            layer.rotation_euler.z+=rot
            layer.scale.z*=sz
            layer.scale.x*=1.07
            layer.scale.y*=1.07
        for m in mats:
            if 'twig' not in m.name:continue
            ns=m.node_tree.nodes
            link=m.node_tree.links.new
            bs=next(n for n in ns if n.type=='BSDF_PRINCIPLED')
            socket=bs.inputs['Base Color']
            blend=ns.new('ShaderNodeMixRGB')
            blend.inputs[1].default_value=(.024,.072,.061,1)
            blend.inputs[2].default_value=(.78,.84,.90,1)
            geo=ns.new('ShaderNodeNewGeometry')
            axis=ns.new('ShaderNodeSeparateXYZ')
            link(geo.outputs['Normal'],axis.inputs[0])
            noise=ns.new('ShaderNodeTexNoise')
            link(geo.outputs['Position'],noise.inputs['Vector'])
            noise.inputs['Scale'].default_value=1.7
            top=ns.new('ShaderNodeMath');top.operation='GREATER_THAN'
            link(axis.outputs[2],top.inputs[0]);link(noise.outputs[0],top.inputs[1])
            link(top.outputs[0],blend.inputs[0]);link(blend.outputs[0],socket)
        camera((0,-25,7),(0,0,7),14.9)
    lighting(s,True)
    s.cycles.samples=5
    if larch:s.view_settings.exposure=1.25
    s.render.resolution_x=1024;s.render.resolution_y=2048;s.render.resolution_percentage=100
    render_png(s,OUT/'previews'/f'{name}_lit.png')
    # Re-render unlit pigment and front-facing geometry normals in card space.
    s.view_settings.view_transform='Standard'
    s.view_settings.exposure=0
    s.render.dither_intensity=0
    for channel in ('BaseColor','Normal'):
        for mat in set(mats):
            nodes=mat.node_tree.nodes
            links=mat.node_tree.links
            bs=next((n for n in nodes if n.type=='BSDF_PRINCIPLED'),None)
            if not bs:continue
            out=next(n for n in nodes if n.type=='OUTPUT_MATERIAL')
            em=nodes.new('ShaderNodeEmission')
            links.new(em.outputs[0],out.inputs[0])
            if channel=='Normal':
                split=nodes.new('ShaderNodeSeparateXYZ')
                links.new(nodes.new('ShaderNodeNewGeometry').outputs['Normal'],split.inputs[0])
                combine=nodes.new('ShaderNodeCombineXYZ')
                for i,axis in enumerate('XZY'):
                    op=nodes.new('ShaderNodeMath');op.operation='MULTIPLY_ADD'
                    links.new(split.outputs[axis],op.inputs[0])
                    op.inputs[1].default_value=.5 if i==0 else -.5
                    op.inputs[2].default_value=.5
                    links.new(op.outputs[0],combine.inputs[i])
                links.new(combine.outputs[0],em.inputs[0])
            else:
                src=bs.inputs['Base Color']
                if src.links:links.new(src.links[0].from_socket,em.inputs[0])
                else:em.inputs[0].default_value=src.default_value
        path=OUT/'previews'/f'{name}_{channel}_pass.png'
        render_png(s,path)
        pixels=read_pixels(path,None,False)
        alpha=pixels[:,:,3]
        rgb=pixels[:,:,:3]
        if channel=='Normal':
            normal=rgb*2-1
            normal[:,:,2]=np.maximum(.35,normal[:,:,2])
            rgb=unit(normal)*.5+.5
            rgb[alpha==0]=(.5,.5,1)
        else:
            write_pixels(name,'Opacity',alpha[:,:,None])
        valid=alpha>0
        for _ in range(6):
            for axis,shift in ((0,1),(0,-1),(1,1),(1,-1)):
                fill=(~valid)&np.roll(valid,shift,axis)
                rgb[fill]=np.roll(rgb,shift,axis)[fill]
                valid|=fill
        write_pixels(name,channel,rgb)
    report(name,'1024x2048')

def texture_node(g,path,uv,noncolor=False):
    n=g.n('ShaderNodeTexImage',Vector=uv);n.image=bpy.data.images.load(str(path),check_existing=False)
    n.image.colorspace_settings.name='Non-Color' if noncolor else 'sRGB'
    n.extension='REPEAT';return n

def tile_preview(name,tiled=True):
    s=reset();s.cycles.samples=10;s.cycles.use_denoising=True
    bpy.ops.mesh.primitive_plane_add(size=2)
    p=bpy.context.object
    if not tiled and name=='Copper':
        # Gentle roof curvature shows reflections/oil canning in a useful
        # architectural viewing angle, with the same baked texture material.
        bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.subdivide(number_cuts=40);bpy.ops.object.mode_set(mode='OBJECT')
        for vert in p.data.vertices:vert.co.z=.14*math.cos(vert.co.x*2.3)+.02*math.sin(vert.co.y*2)
        for poly in p.data.polygons:poly.use_smooth=True
    g=Nodes('Tile_'+name);repeat=2 if tiled else 1;uv=g.comb(g.mul(g.u,repeat),g.mul(g.v,repeat),0)
    bc=texture_node(g,OUT/f'T_{name}_BaseColor.png',uv)
    orm=texture_node(g,OUT/f'T_{name}_ORM.png',uv,True)
    nrm=texture_node(g,OUT/f'T_{name}_Normal.png',uv,True)
    sep=g.n('ShaderNodeSeparateXYZ',Vector=orm.outputs['Color'])
    # Convert DirectX green back to Blender OpenGL for the preview only.
    ns=g.n('ShaderNodeSeparateXYZ',Vector=nrm.outputs['Color'])
    fix=g.comb(ns.outputs['X'],g.sub(1,ns.outputs['Y']),ns.outputs['Z'])
    normal=g.n('ShaderNodeNormalMap',Color=fix)
    multiply=g.n('ShaderNodeMixRGB');multiply.blend_type='MULTIPLY'
    g.put(multiply.inputs[0],1);g.put(multiply.inputs[1],bc.outputs['Color']);g.put(multiply.inputs[2],sep.outputs['X'])
    bs=g.n('ShaderNodeBsdfPrincipled',**{'Base Color':multiply.outputs[0],'Roughness':sep.outputs['Y'],'Metallic':sep.outputs['Z'],'Normal':normal.outputs['Normal']})
    g.put(g.out.inputs['Surface'],bs.outputs[0]);p.data.materials.append(g.mat)
    if name=='RubberMat':
        op=texture_node(g,OUT/f'T_{name}_Opacity.png',uv,True)
        transparent=g.n('ShaderNodeBsdfTransparent');mix=g.n('ShaderNodeMixShader')
        g.put(mix.inputs[0],op.outputs['Color']);g.put(mix.inputs[1],transparent.outputs[0]);g.put(mix.inputs[2],bs.outputs[0]);g.put(g.out.inputs['Surface'],mix.outputs[0])
        bpy.ops.mesh.primitive_plane_add(size=2,location=(0,0,-.006));bpy.context.object.data.materials.append(simple_mat('UnderMat',(.35,.39,.42)))
    # A solid backing gives Embree a nondegenerate 3D scene bound. Blender
    # 5.3's CPU shadow traversal can crash on an exclusively coplanar scene.
    bpy.ops.mesh.primitive_cube_add(size=1,location=(0,0,-.18))
    bpy.context.object.scale=(2,2,.1)
    bpy.context.object.data.materials.append(simple_mat('Backing',(.12,.12,.12)))
    lighting(s)
    s.view_settings.exposure=1.25 if name in ('Snow','Corduroy') else .22
    if name=='Corduroy':
        s.world.node_tree.nodes.get('Background').inputs['Strength'].default_value=.22
        for lamp in s.objects:
            if lamp.type=='LIGHT' and lamp.data.type=='SUN':lamp.data.energy=6
    if name=='Copper' and not tiled:
        bpy.ops.object.light_add(type='AREA',location=(-.65,1.9,4))
        strip=bpy.context.object
        strip.data.shape='RECTANGLE'
        strip.data.size=.6
        strip.data.size_y=5
        strip.data.energy=390
        strip.rotation_euler=(-strip.location).to_track_quat('-Z','Y').to_euler()
    if tiled:camera((0,0,4),(0,0,0),2)
    else:camera((.22,-1.35,2.8),(0,0,0),1.56)
    s.render.resolution_x=640;s.render.resolution_y=640;s.render.resolution_percentage=100
    render_png(s,OUT/'previews'/f'{name}_{"tile" if tiled else "lit"}.png')

def contact_sheet():
    s=reset();s.cycles.samples=1
    names=[x[0] for x in SETS]+['ConiferCard','LarchCard']
    for i,name in enumerate(names):
        bpy.ops.mesh.primitive_plane_add(size=1,location=(i%5+.5,-1.28*(i//5),0))
        p=bpy.context.object;p.scale=(.97,1,1)
        g=Nodes('Contact_'+name);uv=g.comb(g.u,g.v,0)
        source=OUT/'previews'/f'{name}_lit.png'
        bc=texture_node(g,source,uv)
        em=emit_bake(g,bc.outputs['Color'])
        if 'Card' in name:
            op=texture_node(g,OUT/f'T_{name}_Opacity.png',uv,True)
            trans=g.n('ShaderNodeEmission',Color=(.065,.08,.10,1));mix=g.n('ShaderNodeMixShader')
            g.put(mix.inputs[0],op.outputs['Color']);g.put(mix.inputs[1],trans.outputs[0]);g.put(mix.inputs[2],em.outputs[0]);g.put(g.out.inputs['Surface'],mix.outputs[0])
            p.scale.x=.5
        p.data.materials.append(g.mat)
        bpy.ops.object.text_add(location=(i%5+.5,-1.28*(i//5)-.65,.02))
        t=bpy.context.object;t.data.body=name;t.data.align_x='CENTER';t.data.size=.105
        m=simple_mat('Label',(1,1,1));m.node_tree.nodes.clear()
        e=m.node_tree.nodes.new('ShaderNodeEmission');e.inputs['Color'].default_value=(1,1,1,1)
        o=m.node_tree.nodes.new('ShaderNodeOutputMaterial');m.node_tree.links.new(e.outputs[0],o.inputs[0]);t.data.materials.append(m)
    s.world.use_nodes=False;s.world.color=(.018,.018,.018);camera((2.5,-.73,8),(2.5,-.73,0),5.12)
    s.render.resolution_x=2560;s.render.resolution_y=1300;s.render.resolution_percentage=100
    render_png(s,OUT/'vento_textures_contact_sheet.png')

def validate():
    results={}
    for name,res in SETS:
        results[name]={}
        for channel in ['BaseColor','Normal','ORM']+(['Opacity'] if name=='RubberMat' else []):
            im=bpy.data.images.load(str(OUT/f'T_{name}_{channel}.png'),check_existing=False)
            if channel!='BaseColor':im.colorspace_settings.name='Non-Color'
            a=np.empty(res*res*4,np.float32);im.pixels.foreach_get(a);a=a.reshape(res,res,4)[:,:,:3]
            seam=np.concatenate((np.abs(a[:,0]-a[:,-1]).ravel(),np.abs(a[0]-a[-1]).ravel()))
            interior=np.concatenate((np.abs(a[:,1]-a[:,0]).ravel(),np.abs(a[1]-a[0]).ravel()))
            results[name][channel]={'edge_mean':float(seam.mean()),'edge_p99':float(np.quantile(seam,.99)),
                'neighbor_mean':float(interior.mean()),'finite':bool(np.isfinite(a).all()),'width':res,'height':res}
            bpy.data.images.remove(im)
    (OUT/'tiling_validation.json').write_text(json.dumps(results,indent=2))

if args.sheet:
    contact_sheet();validate()
elif args.review:
    for name,_ in SETS:
        if args.sets and name not in args.sets:continue
        if args.force and name in sources:scanned(name,dict(SETS)[name])
        tile_preview(name)
        tile_preview(name,False)
    if not args.sets:
        contact_sheet();validate()
else:
    tasks=SETS+[('ConiferCard','1024x2048'),('LarchCard','1024x2048')]
    for name,res in tasks:
        if args.sets and name not in args.sets:continue
        if (OUT/f'.{name}.complete').exists() and (OUT/f'.{name}.complete').read_text().startswith('scan3') and not args.force:
            report(name,res);continue
        if time.monotonic()-START>190:
            print('VENTO_RESUME time budget; rerun identical command',flush=True);break
        if 'Card' in name:tree_card(name)
        elif name in sources:scanned(name,res)
        else:bake_set(name,res)
        (OUT/f'.{name}.complete').write_text('scan3')
    if not args.sets and all((OUT/f'.{n}.complete').exists() for n,_ in tasks):
        for name,_ in SETS:
            if time.monotonic()-START>200:
                print('VENTO_RESUME preview budget; rerun command or --review',flush=True);break
            tilepath=OUT/'previews'/f'{name}_tile.png';litpath=OUT/'previews'/f'{name}_lit.png'
            if args.force or not tilepath.exists() or tilepath.stat().st_size<100 or tilepath.stat().st_mtime<(OUT/f'.{name}.complete').stat().st_mtime:tile_preview(name)
            if args.force or not litpath.exists() or litpath.stat().st_size<100 or litpath.stat().st_mtime<(OUT/f'.{name}.complete').stat().st_mtime:tile_preview(name,False)
        if all((OUT/'previews'/f'{n}_lit.png').exists() for n,_ in SETS):contact_sheet();validate()
print('VENTO_SECONDS',round(time.monotonic()-START,2),flush=True)


