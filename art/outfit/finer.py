# Cuts every square of a garment in four and lays the new points on the smooth shape: python finer.py work-folder coat|trousers
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import rig,shape
def split(v,q):
    """each square into four, each triangle into three; also what every new point is made of"""
    s=np.stack([q[:,[0,1]],q[:,[1,2]],q[:,[2,3]],q[:,[3,0]]],1);k=np.sort(s.reshape(-1,2),1);u,inv=np.unique(k,axis=0,return_inverse=True);inv=inv.reshape(-1,4);n=len(v);real=u[:,0]!=u[:,1]
    tri=q[:,2]==q[:,3];mid=v[u].mean(1);cen=np.where(tri[:,None],v[q[:,:3]].mean(1),v[q].mean(1));new=np.concatenate([v,mid,cen]);E=n+inv;C=n+len(u)+np.arange(len(q));out=[]
    for j in range(4):
        r=np.stack([q[:,j],E[:,j],C,E[:,(j+3)%4]],1)
        if j==3:r=r[~tri]
        elif j==2:r[tri,1]=E[tri,3];  # a triangle's last corner stands twice
        out.append(r)
    f=np.concatenate(out);t0=np.nonzero(tri)[0]
    used=np.unique(f);m=np.full(len(new),-1);m[used]=np.arange(len(used));return new[used],m[f]
def lay(v,f,steps=3,e=1e-3):
    for _ in range(steps):
        d=f(v);g=np.stack([f(v+np.eye(3)[k]*e)-f(v-np.eye(3)[k]*e) for k in range(3)],1)/(2*e);v=v-g*(d/np.maximum((g*g).sum(1),.2))[:,None]
    return v
if __name__=='__main__':
    work,kind=sys.argv[1:3];d=np.load(f'{work}/{kind}.npz');fr=rig.frames(rig.POSES['F']);v,q=split(d['v'],d['f']);f={'coat':shape.coat,'trousers':shape.trousers}[kind]
    v=lay(v,lambda p:f(p,fr));np.savez(f'{work}/{kind}2.npz',v=v,f=q);e=np.linalg.norm(v[q[:,0]]-v[q[:,1]],axis=1);print(kind,len(v),len(q),'edge',np.median(e).round(4),e.min().round(5),e.max().round(4))
