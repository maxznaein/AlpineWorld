# Makes the body, the jacket and the trousers as smooth meshes in pose F: blender -b -P sew.py -- work-folder [quads per garment]
import sys,time,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import bl,rig,shape,bpy,bmesh,numpy as np
out=bl.args()[0];n=int(bl.args()[1]) if len(bl.args())>1 else 45000
fr=rig.frames(rig.POSES['F']);T=time.time()
def made(name,f,edge,count,lo,hi,step=.0065):
    bl.clean();v,q=shape.surface(lambda p:f(p,fr),lo,hi,step);o=bl.mesh(name,v,q);bl.whole(o,step*.8,3)
    bl.quads(o,count);v,q=bl.verts(o.data).astype(float),bl.faces(o.data)
    if edge:v,q=trim(v,q,lambda p:edge(p,fr))
    np.savez(f'{out}/{name}.npz',v=v,f=q);print(name,len(v),len(q),round(time.time()-T,1),'s');return o
def trim(v,q,g,rounds=3):
    """cut a mesh of squares along g=0: the nearest points move onto the line, what lies beyond is dropped"""
    for _ in range(rounds):
        e=np.unique(np.sort(np.concatenate([q[:,[0,1]],q[:,[1,2]],q[:,[2,3]],q[:,[3,0]]]),1),axis=0);e=e[e[:,0]!=e[:,1]];s=g(v);x=(s[e[:,0]]>0)!=(s[e[:,1]]>0);a,b=e[x].T;t=s[a]/(s[a]-s[b])
        near=np.where(t<.5,a,b);to=v[a]+(v[b]-v[a])*t[:,None];w=v.copy();n=np.zeros(len(v));tot=np.zeros_like(v);np.add.at(tot,near,to);np.add.at(n,near,1);on=n>0;w[on]=tot[on]/n[on][:,None];on_line=on;v=w
    s=np.where(on_line,0,s);out=s[q]>1e-9;k=out.sum(1);keep=[]
    whole=q[k==0];keep.append(whole)
    for j in range(4):
        r=q[(k==1)&out[:,j]];keep.append(np.stack([r[:,(j+1)%4],r[:,(j+2)%4],r[:,(j+3)%4],r[:,(j+3)%4]],1))
    q=np.concatenate(keep);q=q[(q[:,0]!=q[:,1])&(q[:,1]!=q[:,2])]
    # the largest piece, without the points nothing uses
    lab=np.arange(len(v))
    while True:
        m=lab[q].min(1);new=lab.copy();np.minimum.at(new,q.ravel(),np.repeat(m,4));new=new[new]
        if (new==lab).all():break
        lab=new
    c=np.bincount(lab[q[:,0]]);q=q[lab[q[:,0]]==c.argmax()];used=np.unique(q);m=np.full(len(v),-1);m[used]=np.arange(len(used));v=v[used];q=m[q]
    # and the cut edge drawn smooth
    s0=np.stack([q[:,[0,1]],q[:,[1,2]],q[:,[2,3]],q[:,[3,0]]]).reshape(-1,2);s0=np.sort(s0[s0[:,0]!=s0[:,1]],1);u,c=np.unique(s0,axis=0,return_counts=True);rim=u[c==1]
    for _ in range(12):
        tot=np.zeros_like(v);n=np.zeros(len(v));np.add.at(tot,rim[:,0],v[rim[:,1]]);np.add.at(tot,rim[:,1],v[rim[:,0]]);np.add.at(n,rim.ravel(),1);on=n==2;v[on]=v[on]*.5+.5*tot[on]/2
    return v,q
made('body',shape.body,None,14000,(-.75,-1.12,-.25),(.75,.72,.25),.007)
made('coat',shape.coat,shape.coat_edge,n,(-.78,-.30,-.25),(.78,.68,.25))
made('trousers',shape.trousers,shape.trouser_edge,n,(-.42,-1.05,-.25),(.42,.16,.25))
