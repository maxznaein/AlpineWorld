# Run by Blender: bakes what the shapes alone do not tell. Writes ao.npy (for every point of the skin: open sky, thinness, shine, how far inside the hairline); relief.py bakes the finest skin.
#   python art/heads/bake.py            writes the head for Blender, starts it, and collects the result
import os,sys,subprocess
HERE=os.path.dirname(os.path.abspath(__file__));TMP=os.path.join(HERE,'../../scratch/bake')
BLENDER='C:/Program Files/Blender Foundation/Blender 5.3/blender.exe'
def inside():
    import bpy,numpy as np
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    d=np.load(TMP+'/head.npz');bpy.ops.wm.read_factory_settings(use_empty=True);s=bpy.context.scene;s.render.engine='CYCLES'
    p=bpy.context.preferences.addons['cycles'].preferences;p.compute_device_type='OPTIX';p.get_devices();[setattr(x,'use',True) for x in p.devices];s.cycles.device='GPU'
    def mesh(name,P,F):
        m=bpy.data.meshes.new(name);m.from_pydata(P.tolist(),[],F.tolist());m.polygons.foreach_set('use_smooth',[True]*len(F));m.update();o=bpy.data.objects.new(name,m);s.collection.objects.link(o);return o
    P,F=d['p'],d['q'];head=mesh('head',P,F);nf=int(d['nf'])
    for e in d['eyes']:bpy.ops.mesh.primitive_uv_sphere_add(segments=48,ring_count=32,radius=e[3],location=e[:3])
    bpy.ops.mesh.primitive_torus_add(location=(0,-.158,-.036),rotation=(1.5708,0,0),major_radius=.076,minor_radius=.012)      # a collar
    w=bpy.data.worlds.new('w');s.world=w
    s.view_layers[0].objects.active=head;[o.select_set(o==head) for o in s.objects]
    # open sky, by point: many rays, near and far things alike
    a=head.data.color_attributes.new('ao','FLOAT_COLOR','POINT');head.data.color_attributes.active_color=a;m=bpy.data.materials.new('m');m.use_nodes=True;head.data.materials.append(m)
    s.cycles.samples=512;w.light_settings.distance=.09;s.render.bake.target='VERTEX_COLORS';bpy.ops.object.bake(type='AO')
    c=np.empty(len(P)*4,'f4');a.data.foreach_get('color',c);ao=c.reshape(-1,4)[:,0]
    # thinness: how far it is through the flesh to the other side
    n=np.empty(len(P)*3,'f4');head.data.vertices.foreach_get('normal',n);n=n.reshape(-1,3);tree=BVHTree.FromPolygons([Vector(v) for v in P],F.tolist());thin=np.ones(len(P))
    for i in range(nf):
        u=Vector(n[i]);o=Vector(P[i])-u*.0004;best=[]
        for k in((0,0,0),(.35,0,0),(-.35,0,0),(0,.35,0),(0,-.35,0)):
            h=tree.ray_cast(o,-(u+Vector(k)).normalized(),.04);best.append(h[3] if h[0] is not None else .04)
        thin[i]=np.mean(best)
    np.savez(TMP+'/out.npz',ao=ao,thin=thin)
def outside():
    import numpy as np
    sys.path.insert(0,HERE)
    import build,mh,subd
    from place import smooth
    os.makedirs(TMP,exist_ok=True);m=build.Mesh();v=mh.shape(age=32,male=.5);to,e=build.place(v);c=build.neck(m.coarse(v,to),m.ids[:m.ns]);k=m.nf+len(m.twin);p=m.table(c);q=np.concatenate([m.quads['skin'],m.quads['mouth']])
    alias=np.arange(m.n);alias[m.nf:k]=m.twin;np.savez(TMP+'/head.npz',p=p,q=alias[q],uv=m.uv,nf=m.nf,eyes=e)
    subprocess.run([BLENDER,'-b','--factory-startup','-P',os.path.abspath(__file__),'--','inside'],check=True,stdout=open(TMP+'/log.txt','w'),stderr=subprocess.STDOUT)
    o=np.load(TMP+'/out.npz');base=m.table(np.concatenate([build.V[m.ids],np.zeros((8,3))]))[:m.nf];x,y,z=abs(base[:,0]),base[:,1],base[:,2]
    from skin import Sheet
    soft=smooth(.013,.003,o['thin'][:m.nf])*np.maximum(smooth(.68,.74,x)*smooth(.75,.6,z)*(y>6.7),smooth(.42,.30,x)*smooth(1.36,1.46,z)*(y>6.76)*(y<7.1))   # ears and the wings of the nose
    np.save(HERE+'/ao.npy',np.stack([o['ao'][:m.nf],soft,np.ones(m.nf),np.clip(Sheet.hairline(x,y,z),-1,1)],1))
    print('ao',np.percentile(o['ao'][:m.nf],[0,5,50,95,100]).round(2),'thin',np.percentile(o['thin'][:m.nf],[1,5,50]).round(4))
if __name__=='__main__':inside() if 'inside' in sys.argv else outside()
