# The game's few-sided meshes of the draped pieces, without what is never seen, and how each is cut up to lie flat: python parts.py work-folder
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from pathlib import Path
import rig,shape,skin,stuff
work=Path(sys.argv[1]);fr=rig.frames(rig.POSES['F'])
def facing(v,q):
    n=np.cross(v[q[:,1]]-v[q[:,0]],v[q[:,2]]-v[q[:,0]])+np.cross(v[q[:,2]]-v[q[:,0]],v[q[:,3]]-v[q[:,0]]);return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
def halves(c,low,up):
    """in front of (0) or behind (1) the middle of a limb"""
    out=np.zeros(len(c),int)
    for s,n in ((0,'L'),(1,'R')):
        on=(c[:,0]>0)==s;R0,o,_=fr[low+n];R1=fr[up+n][0];a=(c-o)@R0;b=(c-o)@R1;out[on]=(np.where(a[:,1]<0,a[:,2],b[:,2])>0)[on]
    return out
def coat(v,q):
    c=v[q].mean(1);side=c[:,0]>0;arm=shape.limbs(c,fr,shape.SLEEVE,'fore','upper',.0001,None,.37)<shape.tube(c,np.eye(3),np.zeros(3),shape.COAT,2.2);return np.where(arm,2+2*side+halves(c,'fore','upper'),c[:,2]>shape.cubic(shape.COAT,c[:,1])[:,2]),c
def write(name,kind,v,q,lab,sim,scale=1.):
    u=np.unique(q);m=np.full(len(v),-1);m[u]=np.arange(len(u));np.savez(work/f'{kind}-{name}.npz',v=v[u],f=m[q],lab=lab.astype(int),sim=sim,scale=scale);print(kind,name,len(q))
for folder,pre,kind in (('lo','lo-','low'),('li','li-','lite')):
    d=np.load(work/folder/'coat.npz');v,q=d['v'],d['f'];lab,c=coat(v,q);hid=(lab==1)&(np.abs(c[:,0])<.090)&(c[:,1]>.075)&(c[:,1]<.385);body=lab<2;write('coat',kind,v,q[body&~hid],lab[body&~hid],'coat-h');write('sleeves',kind,v,q[~body],lab[~body],'coat-h');write('bare',kind,v,q[body],lab[body],'coat-bare')
    d=np.load(work/folder/'trousers.npz');v,q=d['v'],d['f'];c=v[q].mean(1);on=c[:,1]<-.075;c=c[on];lab=2*(c[:,0]>0)+np.where(c[:,1]>-.12,c[:,2]>.018,halves(c,'shin','thigh'));write('trousers',kind,v,q[on],lab,'trousers-in')
    d=np.load(work/f'{pre}pack.npz');v,q=d['v'],d['f'];n=facing(v,q);on=n[:,2]>-.80;n=n[on];k=np.abs(n*[1,1,1.25]).argmax(1);write('pack',kind,v,q[on],k*2+(n[np.arange(len(n)),k]>0),'pack')
    d=np.load(work/f'{pre}hood.npz');v,q=d['v'],d['f'];n=facing(v,q);c=v[q].mean(1);a,r=stuff.hood_ring(c);out=(n[:,0]*np.sin(a)+n[:,2]*np.cos(a))*.94+n[:,1]*.34>0;write('hood',kind,v,q,2*(c[:,0]>0)+out,'hood')
    d=np.load(work/f'{pre}buff.npz');v,q=d['v'],d['f'];write('buff',kind,v+stuff.HEAD,q,v[q].mean(1)[:,2]>.012,'buff',1.1)
# without a pack the back and chest hang free; the sleeves stay as they are, so near them the two jackets are one
a,b=(np.load(work/f'coat-{k}-sim.npz') for k in ('h','d'));v,q=b['F'],b['f'];lab,_=coat(v,q);near=np.zeros(len(v));near[np.unique(q[lab>1])]=1;e=skin.edges(q);w=np.clip(2.2*skin.spread(near,e,220)[:,0],0,1);w=np.maximum(w,near);w=(w*w*(3-2*w))[:,None]
np.savez(work/'coat-bare-sim.npz',f=q,F=v,**{k:b[k]*(1-w)+a[k]*w for k in 'AB'});print('bare jacket')
def normals(v,q):
    n=np.zeros_like(v);c=np.cross(v[q[:,2]]-v[q[:,0]],v[q[:,3]]-v[q[:,1]])
    for k in range(4):np.add.at(n,q[:,k],c)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
def tuck(t,coats,gap=.017):
    """moves what stands out through a jacket's skirt to under it"""
    e=skin.edges(t['f']);on=np.nonzero(t['F'][:,1]>-.27)[0];out={}
    for pose in 'AB':
        p=t[pose].copy()
        for _ in range(3):
            for c in coats:
                k=np.nonzero(c['F'][:,1]<.17)[0];cv=c[pose][k];n=normals(c[pose],c['f'])[k];move=np.zeros_like(p)
                for i in np.array_split(on,60):
                    near=((p[i][:,None]-cv[None])**2).sum(-1).argmin(1);v=p[i]-cv[near];s=(v*n[near]).sum(1);side=np.sqrt(np.maximum((v*v).sum(1)-s*s,0));move[i]=-n[near]*(np.clip(s+gap,0,.05)*skin.S(.034,.010,side))[:,None]
                p+=np.maximum(np.abs(move),np.abs(skin.spread(move,e,14)))*np.sign(np.where(move==0,skin.spread(move,e,14),move))
        out[pose]=p;print('tucked',pose,round(float(np.abs(p-t[pose]).max()),3))
    return out
t=dict(np.load(work/'trousers-e-sim.npz'));t.update(tuck(t,[np.load(work/f'coat-{k}-sim.npz') for k in ('h','bare')]));np.savez(work/'trousers-in-sim.npz',**t)
