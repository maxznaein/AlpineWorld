# Drawing on the clothes pixel by pixel: lines a given number of metres wide, stitches, relief on top of the draped folds.
import numpy as np
S=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
G=lambda x,w:np.exp(-(x/w)**2)
class Sheet:
    def __init__(self,px):
        self.N=N=int(px['size']);self.i=px['i'];self.F=px['F'].astype(np.float64);isle=px['part'].astype(int)*64+px['lab'];self.n=n=len(self.i);w=np.full(N*N,-1);w[self.i]=np.arange(n)
        x=self.i%N
        def by(step,ok):
            j=np.where(ok,w[np.clip(self.i+step,0,N*N-1)],-1);return np.where((j>=0)&(isle[j]==isle),j,np.arange(n))
        self.u=by(1,x<N-1),by(-1,x>0);self.v=by(-N,self.i>=N),by(N,self.i<N*N-N);me=np.arange(n);self.cu=np.maximum((self.u[0]!=me).astype(int)+(self.u[1]!=me),1);self.cv=np.maximum((self.v[0]!=me).astype(int)+(self.v[1]!=me),1)
        self.isle=isle;self.m=self.metric(self.F)
    def slope(self,x):
        """change per pixel to the right and up"""
        c=lambda k:k[:,None] if x.ndim>1 else k
        return (x[self.u[0]]-x[self.u[1]])/c(self.cu),(x[self.v[0]]-x[self.v[1]])/c(self.cv)
    def metric(self,P):
        a,b=self.slope(P);e,f,g=(a*a).sum(1),(a*b).sum(1),(b*b).sum(1);d=np.maximum(e*g-f*f,1e-18);return a,b,g/d,-f/d,e/d
    def away(self,phi):
        """metres to the line where phi is zero, signed"""
        a,b=self.slope(phi);_,_,p,q,r=self.m;return phi/np.sqrt(np.maximum(p*a*a+2*q*a*b+r*b*b,1e-12))
    def relief(self,n,P,h):
        """the surface's direction after it is raised by h metres"""
        tu,tv,p,q,r=self.metric(P);a,b=self.slope(h);x,y=p*a+q*b,q*a+r*b;g=tu*x[:,None]+tv*y[:,None];l=np.linalg.norm(g,axis=1,keepdims=True);g*=np.minimum(1,1.6/np.maximum(l,1e-9));out=n-g;return out/np.linalg.norm(out,axis=1,keepdims=True)
    def soft(self,x,n=1):
        for _ in range(n):x=(2*x+x[self.u[0]]+x[self.u[1]]+x[self.v[0]]+x[self.v[1]])/6
        return x
    def image(self,cols,fill,grow=24):
        """the pixels as a picture, their edges carried on into the gaps"""
        N=self.N;im=np.zeros((N*N,cols.shape[1]),np.float32);on=np.zeros(N*N,bool);im[self.i]=cols;on[self.i]=True;im=im.reshape(N,N,-1);on=on.reshape(N,N)
        for _ in range(grow):
            s=np.zeros_like(im);c=np.zeros((N,N),np.float32)
            for ax,k in ((0,1),(0,-1),(1,1),(1,-1)):o=np.roll(on,k,ax);s+=np.roll(im,k,ax)*o[...,None];c+=o
            new=~on&(c>0);im[new]=s[new]/c[new][:,None];on|=new
        im[~on]=fill;return im
def noise(p,seed=0):
    """soft random numbers in space, about -1 to 1"""
    i=np.floor(p).astype(np.int64);f=p-i;f=f*f*(3-2*f);out=0
    for a in (0,1):
        for b in (0,1):
            for c in (0,1):
                h=(i[:,0]+a)*374761393+(i[:,1]+b)*668265263+(i[:,2]+c)*2147483647+seed*982451653;h=(h^(h>>13))*1274126177&0xffffffff;h=(h^(h>>16))&0xffff
                out=out+h/32767.5*(f[:,0] if a else 1-f[:,0])*(f[:,1] if b else 1-f[:,1])*(f[:,2] if c else 1-f[:,2])
    return out-1
# ---- things sewn on or into cloth, as a height in metres over the distance d from their line
def seam(d,along,pucker=1.):
    """two edges sewn together: a groove, a little swelling beside it and the cloth drawn up along it"""
    return -.0009*G(d,.0013)+.0005*G(np.abs(d)-.0042,.0026)+.00016*pucker*G(d,.008)*np.sin(along*690+np.sin(along*90)*2)
def thread(d,along,at=.0046):
    """stitches beside a line"""
    return G(np.abs(np.abs(d)-at) if at else d,.00065)*S(-.25,.25,np.sin(along*1500))*.00055
def lies(d,h,edge=.0012):
    """something h thick lying on the cloth where d is below zero"""
    return h*S(edge,-edge,d)
def box(x,y,w,h,r=.008):
    """distance to a rectangle with round corners"""
    a,b=np.abs(x)-w+r,np.abs(y)-h+r;return np.hypot(np.maximum(a,0),np.maximum(b,0))+np.minimum(np.maximum(a,b),0)-r
