# The finest relief of skin, the same for everybody: pores, the net of lines between them, creases of the lips, lines on the lids.
# Grown in Blender on the average head, in true millimetres, and baked into the picture layout. Writes public/assets/relief.webp (0.5 is flat).
#   python art/heads/relief.py        (after bake.py, which leaves the average head behind)
import os,sys,subprocess
HERE=os.path.dirname(os.path.abspath(__file__));TMP=HERE+'/../../scratch/bake';N=2048
BLENDER='C:/Program Files/Blender Foundation/Blender 5.3/blender.exe'
def inside():
    import bpy,numpy as np
    d=np.load(TMP+'/relief-in.npz');P,F,uv,W=d['p'],d['q'],d['uv'],d['w'];bpy.ops.wm.read_factory_settings(use_empty=True);s=bpy.context.scene;s.render.engine='CYCLES';s.cycles.device='CPU';s.cycles.samples=4
    m=bpy.data.meshes.new('head');m.from_pydata(P.tolist(),[],F.tolist());o=bpy.data.objects.new('head',m);s.collection.objects.link(o);l=np.empty(len(m.loops),'i4');m.loops.foreach_get('vertex_index',l)
    m.uv_layers.new(name='uv').data.foreach_set('uv',uv[l].ravel().astype('f4'));a=m.color_attributes.new('where','FLOAT_COLOR','POINT');a.data.foreach_set('color',W.ravel().astype('f4'))
    k=bpy.data.materials.new('m');k.use_nodes=True;t=k.node_tree;t.nodes.clear();new=t.nodes.new;link=t.links.new;m.materials.append(k)
    def math(op,a,b=0.,c=0.):
        n=new('ShaderNodeMath');n.operation=op
        for i,v in enumerate((a,b,c)):
            if isinstance(v,(int,float)):n.inputs[i].default_value=v
            else:link(v,n.inputs[i])
        return n.outputs[0]
    def step(v,a,b):n=new('ShaderNodeMapRange');n.interpolation_type='SMOOTHSTEP';link(v,n.inputs['Value']);n.inputs['From Min'].default_value=a;n.inputs['From Max'].default_value=b;return n.outputs['Result']
    at=new('ShaderNodeTexCoord').outputs['Object']
    def scaled(x,y,z,bend=0.):
        n=new('ShaderNodeVectorMath');n.operation='MULTIPLY';n.inputs[1].default_value=(x,y,z);src=at
        if bend:
            q=new('ShaderNodeTexNoise');q.inputs['Scale'].default_value=600;link(at,q.inputs['Vector']);u=new('ShaderNodeVectorMath');u.operation='MULTIPLY_ADD';link(q.outputs['Color'],u.inputs[0]);u.inputs[1].default_value=(bend,)*3;link(at,u.inputs[2]);src=u.outputs[0]
        link(src,n.inputs[0]);return n.outputs[0]
    def voronoi(v,feature,r=1.):n=new('ShaderNodeTexVoronoi');n.feature=feature;n.inputs['Scale'].default_value=1;n.inputs['Randomness'].default_value=r;link(v,n.inputs['Vector']);return n.outputs
    def noise(v,detail=2):n=new('ShaderNodeTexNoise');n.inputs['Scale'].default_value=1;n.inputs['Detail'].default_value=detail;link(v,n.inputs['Vector']);return n.outputs[0]
    sep=new('ShaderNodeSeparateColor');ca=new('ShaderNodeVertexColor');ca.layer_name='where';link(ca.outputs['Color'],sep.inputs[0]);pore,lip,lid=sep.outputs
    # pores about a millimetre apart, no two alike; between them a net of fine lines; both over a gently uneven ground
    big=voronoi(scaled(1000,1000,1000,.0007),'F1');size=step(noise(scaled(420,420,420)),.35,.7)
    pit=math('MULTIPLY',step(big['Distance'],.42,.12),math('ADD',.35,math('MULTIPLY',size,.65)));net=step(voronoi(scaled(1750,1750,1750,.0006),'DISTANCE_TO_EDGE')['Distance'],.12,.0);ground=math('SUBTRACT',noise(scaled(700,700,700),3),.5)
    skin=math('ADD',math('MULTIPLY',pore,math('MULTIPLY',pit,-.95)),math('ADD',math('MULTIPLY',net,math('ADD',-.10,math('MULTIPLY',pore,-.10))),math('MULTIPLY',ground,.75)))
    # lips crease across, lids along
    crease=math('SUBTRACT',step(voronoi(scaled(760,90,120,.0012),'DISTANCE_TO_EDGE')['Distance'],.0,.30),.6);folds=math('SUBTRACT',noise(scaled(110,1700,500),3),.5)
    h=math('ADD',math('MULTIPLY',skin,math('SUBTRACT',1.,lip)),math('ADD',math('MULTIPLY',crease,lip),math('MULTIPLY',folds,math('MULTIPLY',lid,1.1))))
    e=new('ShaderNodeEmission');link(math('ADD',math('MULTIPLY',h,.42),.5),e.inputs['Color']);out=new('ShaderNodeOutputMaterial');link(e.outputs[0],out.inputs[0])
    im=bpy.data.images.new('relief',N,N,float_buffer=True,is_data=True);im.generated_color=(.5,.5,.5,1);i=new('ShaderNodeTexImage');i.image=im;t.nodes.active=i;s.view_layers[0].objects.active=o;o.select_set(True)
    s.render.bake.margin=8;bpy.ops.object.bake(type='EMIT',use_clear=False);p=np.empty(N*N*4,'f4');im.pixels.foreach_get(p);np.save(TMP+'/relief.npy',p.reshape(N,N,4)[::-1,:,0])
def outside():
    import numpy as np
    sys.path.insert(0,HERE)
    import build
    from place import smooth
    from skin import Sheet,sheet
    from PIL import Image
    d=np.load(TMP+'/head.npz');m=build.Mesh();k=m.nf+len(m.twin);s=sheet();X=s.up(build.V)[:k];x,y,z=abs(X[:,0]),X[:,1],X[:,2];ball=np.minimum(*[np.linalg.norm(X-b[:3],axis=1)/b[3] for b in build.balls(build.V)])
    uv=m.uv[:k];lip=s.lip[np.clip(((1-uv[:,1])*1024).astype(int),0,1023),np.clip((uv[:,0]*1024).astype(int),0,1023)]
    b=lambda p,r:np.exp(-(((x-p[0])/r[0])**2+((y-p[1])/r[1])**2+((z-p[2])/r[2])**2))
    pore=np.clip(1.1*b((0,6.95,1.6),(.18,.22,.3))+.9*b((.32,6.95,1.3),(.2,.22,.4))+.55*b((0,7.65,1.4),(.45,.25,.5))+.5*b((0,6.35,1.4),(.25,.15,.3))+.22,0,1)*smooth(1.12,1.4,ball)*(1-.6*smooth(-.05,.05,Sheet.hairline(x,y,z)))*(z>-.2)
    lid=smooth(1.0,1.04,ball)*smooth(1.42,1.15,ball);q=m.quads['skin'];np.savez(TMP+'/relief-in.npz',p=d['p'][:k],q=q,uv=uv,w=np.stack([pore,lip,lid,np.ones(k)],1))
    subprocess.run([BLENDER,'-b','--factory-startup','-P',os.path.abspath(__file__),'--','inside'],check=True,stdout=open(TMP+'/relief.txt','w'),stderr=subprocess.STDOUT)
    r=np.load(TMP+'/relief.npy');f=HERE+'/../../public/assets/relief.webp';Image.fromarray((np.clip(r,0,1)*255+.5).astype('u1')).save(f,quality=72,method=6);print(os.path.getsize(f)//1024,'KB',np.percentile(r,[1,10,50,90,99]).round(2))
if __name__=='__main__':inside() if 'inside' in sys.argv else outside()
