# Everything but the jacket and trousers as meshes: blender -b -P hard.py -- work-folder [part ...]   writes <part>.npz (to be draped), or
# <part>-sim.npz (finished shapes) with low-<part>.npz and lite-<part>.npz for the game
import sys,os,time;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import bl,bpy,numpy as np,shape,stuff
from pathlib import Path
from stuff import HEAD,S
work=Path(bl.args()[0]);only=bl.args()[1:];T=time.time()
def quads(f,lo,hi,step,n,smooth=2):
    bl.clean();v,q=shape.surface(f,lo,hi,step);o=bl.mesh('o',v,q);bl.whole(o,step*.8,smooth);bl.quads(o,n);return bl.verts(o.data).astype(float),bl.faces(o.data)
def trimmed(v,q,g):
    import importlib.util
    return trim(v,q,g)
src=(Path(__file__).parent/'sew.py').read_text();exec(src[src.index('def trim('):src.index("made('body'")])  # the same scissors as for the jacket
def keep(v,q,on):
    q=q[on];u=np.unique(q);m=np.full(len(v),-1);m[u]=np.arange(len(u));return v[u],m[q]
def facing(v,q):
    n=np.cross(v[q[:,1]]-v[q[:,0]],v[q[:,2]]-v[q[:,0]])+np.cross(v[q[:,2]]-v[q[:,0]],v[q[:,3]]-v[q[:,0]]);return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
def boxed(v,q):
    """the side of a box each face belongs to"""
    n=facing(v,q);k=np.abs(n).argmax(1);return k*2+(n[np.arange(len(n)),k]>0)
def write(name,at=0.,**d):
    for k,x in d.items():
        v,q,lab=x;np.savez(work/f'{k}-{name}.npz',v=v+at,f=q,lab=lab,sim=name,scale=SCALE.get(name,1.));print(name,k,len(q),round(time.time()-T,1),'s',flush=True)
SCALE=dict(helmet=1.05,face=1.15)
def whole(name,f,g,lo,hi,step,fine,low,lite,at=0.,sheet=boxed,coarse=None):
    """a finished shape: g is what the game's mesh follows, f has every detail"""
    v,q=shape.surface(f,lo,hi,fine);np.savez(work/f'{name}-sim.npz',F=v+at,f=q,A=v+at,B=v+at);print(name,'fine',len(q),flush=True)
    out={}
    for k,n in (('low',low),('lite',lite)):v,q=quads(g,lo,hi,step,n);out[k]=(v,q,sheet(v,q))
    write(name,at,**out)
def want(n):return not only or n in only
if want('pack'):
    for k,n in (('pack',17000),('lo-pack',1150),('li-pack',330)):v,q=quads(stuff.pack,(-.17,-.02,.10),(.17,.48,.30),.005,n);np.savez(work/f'{k}.npz',v=v,f=q);print(k,len(q))
if want('hood'):
    for k,n in (('hood',13000),('lo-hood',900),('li-hood',260)):v,q=quads(stuff.hood,(-.20,.40,-.20),(.20,.62,.20),.0035,n);np.savez(work/f'{k}.npz',v=v,f=q);print(k,len(q))
if want('buff'):
    for k,n in (('buff',17000),('lo-buff',900),('li-buff',300)):v,q=quads(stuff.buff,(-.13,-.245,-.15),(.13,0,.16),.004,n);v,q=trim(v,q,stuff.buff_edge);np.savez(work/f'{k}.npz',v=v,f=q);print(k,len(q))
if want('helmet'):
    whole('helmet',stuff.helmet,lambda p:stuff.helmet(p,False),(-.14,-.10,-.17),(.14,.16,.17),.005,.0016,1500,420,HEAD,lambda v,q:np.where(facing(v,q)[:,1]<-.75,4,np.where(v[q].mean(1)[:,2]<.012,0,1)+np.where(v[q].mean(1)[:,0]>0,2,0)))
if want('pads'):whole('pads',stuff.pads,stuff.pads,(-.13,-.125,-.06),(.13,.01,.06),.004,.0025,260,110,HEAD,lambda v,q:(v[q].mean(1)[:,0]>0)+2*(facing(v,q)[:,0]>0))
if want('face'):
    # only the strip between goggles and buff ever shows
    lo,hi=(-.11,-.085,-.15),(.11,.02,.02);part=lambda p:np.maximum(np.maximum(stuff.face(p),np.maximum(p[...,1]-.0,p[...,2]-.012)),-.075-p[...,1]);v,q=shape.surface(stuff.face,(-.10,-.085,-.15),(.10,.03,.03),.0015);np.savez(work/'face-sim.npz',F=v+HEAD,f=q,A=v+HEAD,B=v+HEAD);out={}
    for k,n in (('low',1500),('lite',600)):
        v,q=quads(part,lo,hi,.0035,n,1);c=v[q].mean(1);nn=facing(v,q);v,q=keep(v,q,(np.abs(nn[:,1])<.96)&(c[:,2]<.0)&(c[:,1]<-.004)&(c[:,1]>-.0735));out[k]=(v,q,np.zeros(len(q),int))
    write('face',HEAD,**out)
