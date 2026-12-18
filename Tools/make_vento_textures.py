"""Vento procedural PBR library. Blender 5.3, Cycles CPU, no image inputs.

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

def reset():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.cycles.samples = 8
    s.cycles.use_denoising = False
    s.render.threads_mode = 'FIXED'
    s.render.threads = 16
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
        panel=g.m('FLOOR',g.mul(u,8))
        streak=g.noise(3,8,1)
        color=g.ramp(g.add(g.mul(broad,.65),g.mul(streak,.35)),[
            (.18,(.29,.15,.105)),(.43,(.56,.30,.22)),(.63,(.78,.49,.36)),(.83,(.89,.65,.49))])
        patina=g.smooth(g.noise(7),.68,.80)
        color=g.mix(g.mul(patina,.3),color,(*linear((.30,.38,.32)),1))
        edge=g.m('MINIMUM',g.m('FRACT',g.mul(u,8)),g.sub(1,g.m('FRACT',g.mul(u,8))))
        seam=g.sub(1,g.smooth(edge,.013,.035))
        h=g.add(g.mul(seam,.009),g.add(g.mul(broad,.0007),g.mul(fine,.00012)))
        rough=g.gray(g.add(g.mul(mid,.7),g.mul(patina,.3)),.26,.48)
        metal=g.sub(.98,g.mul(patina,.20));ao=g.sub(1,g.mul(seam,.18))
    elif name=='Glulam':
        grain=g.noise(3,20,1)
        fiber=g.noise(6,40,1,detail=2)
        lam=g.m('FRACT',g.mul(u,25))
        edge=g.m('MINIMUM',lam,g.sub(1,lam))
        glue=g.sub(1,g.smooth(edge,.007,.024))
        strip=g.n('ShaderNodeTexWhiteNoise'); strip.noise_dimensions='1D'
        g.put(strip.inputs['W'],g.m('FLOOR',g.mul(u,25)))
        tone=g.add(g.mul(grain,.64),g.add(g.mul(strip.outputs['Value'],.16),g.mul(fiber,.2)))
        color=g.ramp(tone,[(.12,(.44,.25,.10)),(.38,(.66,.43,.21)),(.63,(.82,.62,.36)),(.88,(.91,.74,.46))])
        color=g.mix(g.mul(glue,.55),color,(*linear((.30,.19,.09)),1))
        h=g.sub(g.add(g.mul(fiber,.00020),g.mul(grain,.00035)),g.mul(glue,.00035))
        rough=g.gray(fine,.38,.55);ao=g.sub(1,g.mul(glue,.22))
    elif name=='Stone':
        # Unequal course heights; each course contains an integer count of
        # blocks, with cyclic x offsets and periodic edge erosion.
        heights=[.11,.16,.12,.15,.13,.17,.16];counts=[5,6,4,5,6,4,5]
        base=0;mask=0;tone=0
        warp=g.mul(g.sub(g.noise(20),.5),.007)
        for row,(height,count) in enumerate(zip(heights,counts)):
            y=g.sub(v,base);base+=height
            rowmask=g.mul(g.m('GREATER_THAN',y,0),g.m('LESS_THAN',y,height))
            x=g.m('FRACT',g.add(g.mul(u,count),row*.417))
            dx=g.m('DIVIDE',g.m('MINIMUM',x,g.sub(1,x)),count)
            dy=g.m('MINIMUM',y,g.sub(height,y))
            dist=g.add(g.m('MINIMUM',dx,dy),warp)
            block=g.mul(rowmask,g.smooth(dist,.004,.012))
            mask=g.add(mask,block)
            idx=g.m('FLOOR',g.add(g.mul(u,count),row*.417))
            idx=g.m('MODULO',idx,count)
            wn=g.n('ShaderNodeTexWhiteNoise');wn.noise_dimensions='1D'
            g.put(wn.inputs['W'],g.add(idx,row*17))
            tone=g.add(tone,g.mul(rowmask,wn.outputs['Value']))
        rock=g.ramp(g.add(g.mul(tone,.58),g.mul(mid,.42)),[
            (.10,(.37,.36,.33)),(.42,(.54,.53,.48)),(.67,(.66,.64,.58)),(.9,(.73,.70,.63))])
        color=g.mix(mask,(*linear((.31,.30,.27)),1),rock)
        # Voronoi pits use a periodic torus embedding, never unwrapped UV noise.
        xyz,w=g.periodic();vor=g.n('ShaderNodeTexVoronoi',Vector=xyz,Scale=34)
        h=g.add(g.mul(mask,.008),g.add(g.mul(mid,.0013),g.mul(vor.outputs['Distance'],.0006)))
        rough=g.gray(fine,.74,.94);ao=g.gray(mask,.48,1)
    elif name in ('Snow','Corduroy'):
        color=g.ramp(broad,[(.1,(.79,.85,.90)),(.55,(.94,.965,.98)),(.9,(.99,.995,1))])
        h=g.add(g.mul(broad,.0015 if name=='Snow' else .00035),g.mul(fine,.00012))
        if name=='Corduroy':
            wobble=g.mul(g.m('SINE',g.mul(v,math.tau*3)),.0008)
            ridge=g.wave(g.add(u,wobble),40)
            h=g.add(h,g.mul(ridge,.003))
            color=g.mix(g.mul(g.sub(1,ridge),.13),color,(*linear((.68,.76,.83)),1))
            ao=g.gray(ridge,.83,1)
        sparkle=g.smooth(g.noise(150,detail=0),.66,.72)
        rough=g.sub(g.gray(mid,.76,.91),g.mul(sparkle,.35))
    elif name=='RubberMat':
        x=g.sub(g.m('FRACT',g.mul(u,25)),.5)
        y=g.sub(g.m('FRACT',g.mul(v,25)),.5)
        radius=g.m('SQRT',g.add(g.mul(x,x),g.mul(y,y)))
        opacity=g.smooth(radius,.238,.258)
        rim=g.smooth(radius,.25,.30)
        rubber=g.ramp(mid,[(.1,(.021,.025,.028)),(.9,(.068,.073,.078))])
        color=g.mix(opacity,(.0003,.0004,.0005,1),rubber)
        h=g.add(g.mul(rim,.0022),g.mul(fine,.00022))
        rough=g.gray(fine,.67,.85);ao=g.gray(rim,.28,1)
    elif name=='Dolomite':
        joint=g.noise(3,7,1)
        vertical=g.wave(g.add(u,g.mul(g.sub(broad,.5),.016)),18)
        crack=g.sub(1,g.smooth(vertical,.015,.08))
        color=g.ramp(g.add(g.mul(joint,.7),g.mul(broad,.3)),[
            (.12,(.43,.43,.42)),(.38,(.62,.61,.56)),(.65,(.79,.77,.69)),(.88,(.88,.85,.77))])
        color=g.mix(g.mul(crack,.65),color,(*linear((.30,.30,.29)),1))
        h=g.sub(g.add(g.mul(joint,.015),g.mul(mid,.002)),g.mul(crack,.008))
        rough=g.gray(fine,.77,.96);ao=g.sub(1,g.mul(crack,.5))
    else:
        fib=g.noise(4,13,1)
        cleft=g.sub(1,g.smooth(fib,.30,.45))
        color=g.ramp(g.add(g.mul(fib,.7),g.mul(mid,.3)),[
            (.1,(.10,.075,.055)),(.38,(.26,.20,.14)),(.63,(.42,.36,.26)),(.87,(.56,.50,.39))])
        h=g.sub(g.add(g.mul(fib,.006),g.mul(fine,.0006)),g.mul(cleft,.003))
        rough=g.gray(fine,.78,.97);ao=g.sub(1,g.mul(cleft,.45))
    bs=g.n('ShaderNodeBsdfPrincipled')
    for k,val in {'Base Color':color,'Roughness':rough,'Metallic':metal}.items():g.put(bs.inputs[k],val)
    bump=g.n('ShaderNodeBump',Height=h,Strength=1,Distance=1)
    g.put(bs.inputs['Normal'],bump.outputs['Normal'])
    g.put(g.out.inputs['Surface'],bs.outputs[0])
    return g,bs,color,g.comb(ao,rough,metal),opacity

def save_image(img,path):
    img.filepath_raw=str(path);img.file_format='PNG';img.save()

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
        self.v.append(tuple(c+Vector((0,0,sz))))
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

def lighting(s,transparent=False):
    s.render.film_transparent=transparent
    s.world.color=(.45,.45,.45)
    bpy.ops.object.light_add(type='AREA',location=(-3,-4,8))
    lamp=bpy.context.object;lamp.data.energy=550;lamp.data.shape='DISK';lamp.data.size=6
    lamp.rotation_euler=(Vector((0,0,3))-lamp.location).to_track_quat('-Z','Y').to_euler()

def camera(location,target,scale):
    bpy.ops.object.camera_add(location=location)
    cam=bpy.context.object;cam.rotation_euler=(Vector(target)-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.type='ORTHO';cam.data.ortho_scale=scale;bpy.context.scene.camera=cam

def tree_card(name):
    s=reset();s.cycles.samples=12
    rng=random.Random(1861 if name=='ConiferCard' else 1862);larch=name=='LarchCard'
    mats=[simple_mat('Trunk',(.25,.17,.10))]
    palette=[(.14,.21,.16),(.20,.28,.20),(.25,.32,.23)] if not larch else [(.70,.32,.055),(.90,.49,.08),(.96,.65,.16)]
    mats += [simple_mat('Needle'+str(i),c) for i,c in enumerate(palette)]
    mats.append(simple_mat('Snow',(.94,.97,.995)))
    geo=MeshBuilder();height=8.4
    geo.cone((0,0,0),(0,0,height),.15,.015,0,9)
    for tier in range(24):
        z=1.05+tier*.295;radius=(1-z/height)**(.8 if larch else .95)*(2.25 if larch else 2.45)
        for k in range(8):
            angle=k*math.tau/8+tier*1.91+rng.uniform(-.13,.13)
            direction=Vector((math.cos(angle),math.sin(angle),0))
            start=Vector((0,0,z));end=start+direction*radius+Vector((0,0,-.23 if larch else -.33))
            geo.cone(start,end,.025,.005,0,5)
            for step in range(1,6):
                f=step/5;p=start.lerp(end,f)
                for side in (-1,1):
                    sidev=Vector((-direction.y,direction.x,.24))*side
                    tip=p+sidev*radius*(1-f*.7)*.32+direction*.18
                    geo.cone(p,tip,.009,.001,0,4)
                    for t in (.3,.65,1):
                        c=p.lerp(tip,t)+Vector((0,0,.045))
                        size=rng.uniform(.11,.19) if larch else rng.uniform(.15,.23)
                        geo.blob(c,(size,size*.65,size*(1.5 if larch else .95)),rng.randint(1,3),rng)
                if not larch and step in (2,3,4) and rng.random()<.88:
                    geo.blob(p+Vector((0,0,.15)),(.30,.25,.12),4,rng)
                elif larch and step==3 and tier>8 and rng.random()<.22:
                    geo.blob(p+Vector((0,0,.13)),(.17,.13,.07),4,rng)
    geo.blob((0,0,8.1),(.16,.16,.50),2,rng)
    geo.object(mats);lighting(s,True)
    camera((0,-15,4.3),(0,0,4.3),9.2)
    s.render.resolution_x=1024;s.render.resolution_y=2048;s.render.resolution_percentage=100
    renderpath=OUT/'previews'/f'{name}_render.png';s.render.filepath=str(renderpath)
    bpy.ops.render.render(write_still=True)
    img=bpy.data.images.load(str(renderpath),check_existing=False)
    pixels=np.empty(1024*2048*4,dtype=np.float32);img.pixels.foreach_get(pixels);pixels=pixels.reshape(-1,4)
    alpha=pixels[:,3].copy();pixels[:,3]=1
    # Extend RGB beyond alpha boundaries for filtered billboard mip edges.
    rgba=pixels.reshape(2048,1024,4);valid=alpha.reshape(2048,1024)>.01
    for _ in range(12):
        sums=np.zeros_like(rgba[:,:,:3]);counts=np.zeros_like(valid,dtype=np.float32)
        for axis,shift in ((0,1),(0,-1),(1,1),(1,-1)):
            m=np.roll(valid,shift,axis);sums+=np.roll(rgba[:,:,:3],shift,axis)*m[:,:,None];counts+=m
        fill=(~valid)&(counts>0)
        rgba[fill,:3]=sums[fill]/counts[fill,None];valid|=fill
    img.pixels.foreach_set(rgba.ravel());save_image(img,OUT/f'T_{name}_BaseColor.png')
    img.colorspace_settings.name='Non-Color';pixels[:,:3]=alpha[:,None];pixels[:,3]=1
    img.pixels.foreach_set(pixels.ravel());save_image(img,OUT/f'T_{name}_Opacity.png')
    bpy.data.images.remove(img)
    (OUT/f'.{name}.complete').write_text('geometry rendered orthographic alpha card\n')
    report(name,'1024x2048')

def texture_node(g,path,uv,noncolor=False):
    n=g.n('ShaderNodeTexImage',Vector=uv);n.image=bpy.data.images.load(str(path),check_existing=False)
    n.image.colorspace_settings.name='Non-Color' if noncolor else 'sRGB'
    n.extension='REPEAT';return n

def tile_preview(name):
    s=reset();s.cycles.samples=8
    bpy.ops.mesh.primitive_plane_add(size=2)
    p=bpy.context.object;g=Nodes('Tile_'+name);uv=g.comb(g.mul(g.u,2),g.mul(g.v,2),0)
    bc=texture_node(g,OUT/f'T_{name}_BaseColor.png',uv)
    orm=texture_node(g,OUT/f'T_{name}_ORM.png',uv,True)
    nrm=texture_node(g,OUT/f'T_{name}_Normal.png',uv,True)
    sep=g.n('ShaderNodeSeparateXYZ',Vector=orm.outputs['Color'])
    # Convert DirectX green back to Blender OpenGL for the preview only.
    ns=g.n('ShaderNodeSeparateXYZ',Vector=nrm.outputs['Color'])
    fix=g.comb(ns.outputs['X'],g.sub(1,ns.outputs['Y']),ns.outputs['Z'])
    normal=g.n('ShaderNodeNormalMap',Color=fix)
    bs=g.n('ShaderNodeBsdfPrincipled',**{'Base Color':bc.outputs['Color'],'Roughness':sep.outputs['Y'],'Metallic':sep.outputs['Z'],'Normal':normal.outputs['Normal']})
    g.put(g.out.inputs['Surface'],bs.outputs[0]);p.data.materials.append(g.mat)
    if name=='RubberMat':
        op=texture_node(g,OUT/f'T_{name}_Opacity.png',uv,True)
        transparent=g.n('ShaderNodeBsdfTransparent');mix=g.n('ShaderNodeMixShader')
        g.put(mix.inputs[0],op.outputs['Color']);g.put(mix.inputs[1],transparent.outputs[0]);g.put(mix.inputs[2],bs.outputs[0]);g.put(g.out.inputs['Surface'],mix.outputs[0])
        bpy.ops.mesh.primitive_plane_add(size=2,location=(0,0,-.006));bpy.context.object.data.materials.append(simple_mat('UnderMat',(.35,.39,.42)))
    # A solid backing gives Embree a nondegenerate 3D scene bound. Blender
    # 5.3's CPU shadow traversal can crash on an exclusively coplanar scene.
    bpy.ops.mesh.primitive_cube_add(size=1,location=(0,0,-.055))
    bpy.context.object.scale=(2,2,.1)
    bpy.context.object.data.materials.append(simple_mat('Backing',(.12,.12,.12)))
    lighting(s);camera((0,0,4),(0,0,0),2)
    # Extra broad reflection card helps copper read as a roof metal.
    s.render.resolution_x=768;s.render.resolution_y=768;s.render.resolution_percentage=100
    s.render.filepath=str(OUT/'previews'/f'{name}_tile.png');bpy.ops.render.render(write_still=True)

def contact_sheet():
    s=reset();s.cycles.samples=1
    names=[x[0] for x in SETS]+['ConiferCard','LarchCard']
    for i,name in enumerate(names):
        bpy.ops.mesh.primitive_plane_add(size=1,location=(i+.5,0,0))
        p=bpy.context.object;p.scale=(.97,1,1)
        g=Nodes('Contact_'+name);uv=g.comb(g.u,g.v,0)
        bc=texture_node(g,OUT/f'T_{name}_BaseColor.png',uv)
        em=emit_bake(g,bc.outputs['Color'])
        if 'Card' in name:
            op=texture_node(g,OUT/f'T_{name}_Opacity.png',uv,True)
            trans=g.n('ShaderNodeEmission',Color=(.065,.08,.10,1));mix=g.n('ShaderNodeMixShader')
            g.put(mix.inputs[0],op.outputs['Color']);g.put(mix.inputs[1],trans.outputs[0]);g.put(mix.inputs[2],em.outputs[0]);g.put(g.out.inputs['Surface'],mix.outputs[0])
            p.scale.x=.5
        p.data.materials.append(g.mat)
        bpy.ops.object.text_add(location=(i+.5,-.65,.02))
        t=bpy.context.object;t.data.body=name;t.data.align_x='CENTER';t.data.size=.105
        m=simple_mat('Label',(1,1,1));m.node_tree.nodes.clear()
        e=m.node_tree.nodes.new('ShaderNodeEmission');e.inputs['Color'].default_value=(1,1,1,1)
        o=m.node_tree.nodes.new('ShaderNodeOutputMaterial');m.node_tree.links.new(e.outputs[0],o.inputs[0]);t.data.materials.append(m)
    s.world.color=(.018,.018,.018);camera((5,-.08,8),(5,-.08,0),10.1)
    s.render.resolution_x=3200;s.render.resolution_y=450;s.render.resolution_percentage=100
    s.render.filepath=str(OUT/'vento_textures_contact_sheet.png');bpy.ops.render.render(write_still=True)

def validate():
    results={}
    for name,res in SETS:
        results[name]={}
        for channel in ['BaseColor','Normal','ORM']+(['Opacity'] if name=='RubberMat' else []):
            im=bpy.data.images.load(str(OUT/f'T_{name}_{channel}.png'),check_existing=False)
            a=np.empty(res*res*4,np.float32);im.pixels.foreach_get(a);a=a.reshape(res,res,4)[:,:,:3]
            seam=np.concatenate((np.abs(a[:,0]-a[:,-1]).ravel(),np.abs(a[0]-a[-1]).ravel()))
            interior=np.concatenate((np.abs(a[:,1]-a[:,0]).ravel(),np.abs(a[1]-a[0]).ravel()))
            results[name][channel]={'edge_mean':float(seam.mean()),'edge_p99':float(np.quantile(seam,.99)),
                'neighbor_mean':float(interior.mean()),'finite':bool(np.isfinite(a).all()),'width':res,'height':res}
            bpy.data.images.remove(im)
    (OUT/'tiling_validation.json').write_text(json.dumps(results,indent=2))

if args.review:
    for name,_ in SETS:
        if args.sets and name not in args.sets:continue
        tile_preview(name)
    if not args.sets:
        contact_sheet();validate()
else:
    tasks=SETS+[('ConiferCard','1024x2048'),('LarchCard','1024x2048')]
    for name,res in tasks:
        if args.sets and name not in args.sets:continue
        if (OUT/f'.{name}.complete').exists() and not args.force:
            report(name,res);continue
        if time.monotonic()-START>190:
            print('VENTO_RESUME time budget; rerun identical command',flush=True);break
        if 'Card' in name:tree_card(name)
        else:bake_set(name,res)
print('VENTO_SECONDS',round(time.monotonic()-START,2),flush=True)
