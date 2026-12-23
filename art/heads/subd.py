# Catmull-Clark as a table: every finer point is a fixed weighted sum of the coarse points, so the
# game can refine any head (and any face movement) with one small loop.
import numpy as np

def edges(q):
    e=np.stack([q,np.roll(q,-1,1)],-1).reshape(-1,2);s=np.sort(e,1)
    u,i=np.unique(s,axis=0,return_inverse=True);return u,i.reshape(-1).reshape(len(q),4)

def step(q,n,corners=None):
    # one round: returns the finer quads and, as a dense-row sparse table, the weights of each new point
    u,ei=edges(q);nf,ne=len(q),len(u);cnt=np.bincount(ei.ravel(),minlength=ne);rim=cnt==1
    rows=[];cols=[];w=[]
    def add(r,c,x):rows.append(r);cols.append(c);w.append(np.broadcast_to(x,r.shape).astype(float))
    face=np.repeat(np.arange(nf),4);vert=q.ravel()
    # face points sit at n+ne+face, edge points at n+edge, old points keep their place
    add(n+ne+face,vert,.25)
    inner=~rim
    for k in (0,1):add(n+np.arange(ne),u[:,k],np.where(rim,.5,.25))
    fe=ei.ravel();ok=inner[fe]
    for k in range(4):add(n+fe[ok],np.repeat(q[:,k],4)[ok],.0625)
    val=np.bincount(vert,minlength=n);bv=np.zeros(n,bool);bv[u[rim].ravel()]=True
    N=np.maximum(val,1)
    # inner points: (faces' mean + 2 edge middles' mean + (n-3) self)/n ; rim points follow the rim only
    i=np.where((~bv)&(val>0))[0];add(i,i,(N[i]-3)/N[i])
    m=~bv[vert]
    for k in range(4):add(vert[m],np.repeat(q[:,k],4)[m],.25/N[vert[m]]**2)
    ends=np.concatenate([u,u[:,::-1]]);m=~bv[ends[:,0]];a=ends[m,0]
    add(a,a,1/N[a]**2);add(a,ends[m,1],1/N[a]**2)
    r=u[rim];r2=np.concatenate([r,r[:,::-1]]);add(r2[:,0],r2[:,1],.125)
    b=np.where(bv)[0];deg=np.bincount(r2[:,0],minlength=n)[b];add(b,b,1-.125*deg)
    lone=np.where(val==0)[0];add(lone,lone,1.)
    a=np.arange(nf);f=n+ne+a;e=n+ei
    fine=np.stack([np.stack([q[:,k],e[:,k],f,e[:,(k+3)%4]],1) for k in range(4)],1).reshape(-1,4)
    return fine,Sparse(np.concatenate(rows),np.concatenate(cols),np.concatenate(w),(n+ne+nf,n))

class Sparse:
    def __init__(s,r,c,w,shape):
        k=r.astype(np.int64)*shape[1]+c;u,i=np.unique(k,return_inverse=True);x=np.bincount(i,w);m=abs(x)>1e-9;u=u[m]
        s.r=u//shape[1];s.c=u%shape[1];s.w=x[m];s.shape=shape
    def __call__(s,p):
        out=np.zeros((s.shape[0],)+p.shape[1:])
        for k in np.ndindex(p.shape[1:]):out[(slice(None),)+k]=np.bincount(s.r,s.w*p[(s.c,)+k],minlength=s.shape[0])
        return out
    def after(s,o):
        # s applied after o
        st=np.searchsorted(o.r,np.arange(o.shape[0]+1));n=(st[1:]-st[:-1])[s.c];R=np.repeat(s.r,n);W=np.repeat(s.w,n)
        i=np.repeat(st[:-1][s.c]-np.concatenate([[0],np.cumsum(n)[:-1]]),n)+np.arange(n.sum())
        return Sparse(R,o.c[i],W*o.w[i],(s.shape[0],o.shape[1]))
    def take(s,rows):
        new=np.full(s.shape[0],-1);new[rows]=np.arange(len(rows));m=new[s.r]>=0;return Sparse(new[s.r[m]],s.c[m],s.w[m],(len(rows),s.shape[1]))

def normals(p,tri):
    n=np.cross(p[tri[:,1]]-p[tri[:,0]],p[tri[:,2]]-p[tri[:,0]]);o=np.zeros_like(p)
    for k in range(3):
        for c in range(3):o[:,c]+=np.bincount(tri[:,k],n[:,c],minlength=len(p))
    return o/np.maximum(np.linalg.norm(o,axis=1,keepdims=True),1e-12)

def tris(q):return np.concatenate([q[:,[0,1,2]],q[:,[0,2,3]]])

if __name__=='__main__':
    # a cube must round to the known limit-like shape, a flat grid must stay flat, and weights must sum to one
    v=np.array([[x,y,z] for x in(-1,1) for y in(-1,1) for z in(-1,1)],float);q=np.array([[0,1,3,2],[4,6,7,5],[0,4,5,1],[2,3,7,6],[0,2,6,4],[1,5,7,3]])
    f,S=step(q,8);p=S(v);assert len(p)==26 and np.allclose(p[:8],v*5/9) and np.allclose(S(np.ones((8,1))),1)
    f2,S2=step(f,26);assert np.allclose(S2.after(S)(v),S2(p))
    g=np.array([[x,y,0] for y in range(4) for x in range(4)],float);gq=np.array([[y*4+x,y*4+x+1,y*4+x+5,y*4+x+4] for y in range(3) for x in range(3)])
    f,S=step(gq,16);assert np.allclose(S(g)[:,2],0) and np.allclose(S(np.ones((16,1))),1);print('subdivision ok')
