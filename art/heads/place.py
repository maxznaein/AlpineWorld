# Where every point of a head picture lies on the head: draws the unwrapped mesh into the picture and reads any per-point number there.
import numpy as np
def smooth(a,b,x):t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
class Place:
    def __init__(s,m,n):
        s.m,s.n=m,n;q=m.quads['skin'];q=q[(m.uv[q][:,:,1]<.97).all(1)|(m.uv[q][:,:,0]>.03).all(1)];t=np.concatenate([q[:,[0,1,2]],q[:,[0,2,3]]])
        p=np.stack([m.uv[:,0]*n-.5,(1-m.uv[:,1])*n-.5],1);s.tri=np.full((n,n),-1,'i4');s.bc=np.zeros((n,n,2),'f4');s.t=t
        for i,(a,b,c) in enumerate(p[t]):
            x0,x1=int(np.ceil(max(0,min(a[0],b[0],c[0])-.01))),int(np.floor(min(n-1,max(a[0],b[0],c[0])+.01)));y0,y1=int(np.ceil(max(0,min(a[1],b[1],c[1])-.01))),int(np.floor(min(n-1,max(a[1],b[1],c[1])+.01)))
            if x1<x0 or y1<y0:continue
            e,f=b-a,c-a;d=e[0]*f[1]-e[1]*f[0]
            if abs(d)<1e-9:continue
            X,Y=np.meshgrid(np.arange(x0,x1+1)-a[0],np.arange(y0,y1+1)-a[1]);u=(X*f[1]-Y*f[0])/d;v=(e[0]*Y-e[1]*X)/d;k=(u>-.002)&(v>-.002)&(u+v<1.002)
            s.tri[y0:y1+1,x0:x1+1][k]=i;s.bc[y0:y1+1,x0:x1+1][k]=np.stack([u,v],-1)[k]
        s.on=s.tri>=0
        # points just outside the drawing take what the nearest drawn point has, so nothing bleeds in at the cuts
        idx=np.where(s.on,np.arange(n*n).reshape(n,n),-1);
        for _ in range(n):
            if (idx>=0).all():break
            for ax,d in((0,1),(0,-1),(1,1),(1,-1)):r=np.roll(idx,d,ax);idx=np.where(idx<0,r,idx)
        s.near=idx
    def __call__(s,val):
        # val: one row per point of the skin
        val=np.asarray(val,'f8');flat=val.ndim==1;val=val[:,None] if flat else val;t=s.t[np.maximum(s.tri,0)];u,v=s.bc[...,:1],s.bc[...,1:]
        o=val[t[...,0]]*(1-u-v)+val[t[...,1]]*u+val[t[...,2]]*v;o=o.reshape(-1,val.shape[1])[s.near.ravel()].reshape(s.n,s.n,-1);return o[...,0] if flat else o
def blur(a,r):
    # three box passes: close enough to a bell curve
    if r<.3:return a
    f=2**int(np.log2(max(1,r/3)))
    if f>1 and a.shape[0]%f==0 and a.shape[1]%f==0:
        # a wide blur is done on a small copy and stretched back
        h,w=a.shape[:2];b=blur(np.asarray(a,'f8').reshape(h//f,f,w//f,f,-1).mean((1,3)),r/f);g=lambda n:(np.arange(n*f)+.5)/f-.5
        for ax,n in((0,h//f),(1,w//f)):
            x=g(n);i=np.floor(x).astype(int);t=(x-i).reshape([-1 if k==ax else 1 for k in range(3)]);b=np.take(b,i.clip(0,n-1),ax)*(1-t)+np.take(b,(i+1).clip(0,n-1),ax)*t
        return b.reshape(a.shape)
    w=np.sqrt(12*r*r/3+1);k=int(w)|1;k=max(3,k);h=k//2;a=np.asarray(a,'f8');sh=a.shape;a=a.reshape(sh[0],sh[1],-1)
    for _ in range(3):
        for ax in(0,1):
            p=np.pad(a,[(h+1,h) if i==ax else (0,0) for i in range(3)],'edge');c=np.cumsum(p,ax);n=a.shape[ax]
            a=(np.take(c,np.arange(k,k+n),ax)-np.take(c,np.arange(0,n),ax))/k
    return a.reshape(sh)
def fill(img,hole):
    # paints a hole from its rim inwards: averages that ignore the hole, from coarse to fine
    w=(~hole).astype('f8')[...,None] if img.ndim==3 else (~hole).astype('f8');out=np.zeros_like(img)+(img*w).sum((0,1))/w.sum()
    for r in(64,32,16,8,4,2,1):
        a=blur(img*w,r);b=blur(w,r);f=a/np.maximum(b,1e-6);ok=np.clip(b*6,0,1);out=out*(1-ok)+f*ok
    return np.where(hole[...,None] if img.ndim==3 else hole,out,img)
