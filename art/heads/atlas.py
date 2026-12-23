# The picture layout of a head: MakeHuman's own unwrap, turned upright and stretched so the face gets most of the picture.
import numpy as np,mh
LINING=np.array([.004,.985])   # a spot of the picture that no skin uses
LOW=.088                       # the lowest part of the picture is a strip for the neck, unrolled from the middle of the throat
CUT=5.3   # base points below this height (decimetres, unshaped figure) are chest and are dropped
main=lambda t:(t[...,0]>.63)&(t[...,1]>.14)&(t[...,1]<.83)   # the rest is the mouth's lining and the eye sockets
def _tables():
    V,vt,Q,FT,G=mh.base();k=(G=='body')&(V[Q][:,:,1].min(1)>CUT)&(V[Q][:,:,0].__abs__().max(1)<1.45);t=vt[FT[k]].reshape(-1,2);t=t[main(t)]
    a0,a1,b0,b1=t[:,1].min(),t[:,1].max(),t[:,0].min(),t[:,0].max();A=np.linspace(a0-.004,a1+.004,2001);B=np.linspace(b0-.004,b1+.004,2001)
    mid=.4855;da=.3+1.5*np.exp(-(abs(A-mid)/.1)**2.2);db=.32+1.3*np.exp(-(abs(B-.865)/.088)**2.6)
    f=lambda d:np.concatenate([[0],np.cumsum((d[1:]+d[:-1])/2)])/((d[1:]+d[:-1])/2).sum()
    return k,A,f(da),B,f(db)
KEEP,A,FA,B,FB=_tables()
def to(uv):
    # MakeHuman picture place -> ours: x across the face (his left on the right), y from chin (0) up to the crown (1)
    st=np.stack([np.interp(uv[...,1],A,FA),1-(1-LOW)*np.interp(uv[...,0],B,FB)],-1);return np.where(main(uv)[...,None],st,LINING+uv*.01)
def back(st):return np.stack([np.interp((1-st[...,1])/(1-LOW),FB,B),np.interp(st[...,0],FA,A)],-1)
def neck(p,a):
    # p on the unshaped figure, a its angle round the neck (0 in front)
    return np.stack([.5+a/(2*np.pi)*.93,np.clip((p[...,1]-5.3)/(6.98-5.3),0,1)*(LOW-.012)+.004],-1)
def sample(img,uv):
    # bicubic look-up of a picture (h,w,c floats, first row on top) at MakeHuman places
    h,w=img.shape[:2];x=uv[...,0]*w-.5;y=(1-uv[...,1])*h-.5;xi=np.floor(x).astype(int);yi=np.floor(y).astype(int);fx=x-xi;fy=y-yi
    c=lambda f:(((-.5*f+1)*f-.5)*f,((1.5*f-2.5)*f)*f+1,((-1.5*f+2)*f+.5)*f,((.5*f-.5)*f)*f)
    out=0
    for j,wy in zip(range(-1,3),c(fy)):
        for i,wx in zip(range(-1,3),c(fx)):out=out+(wy*wx)[...,None]*img[np.clip(yi+j,0,h-1),np.clip(xi+i,0,w-1)]
    return out
def grid(n):
    y,x=np.mgrid[0:n,0:n];return np.stack([(x+.5)/n,1-(y+.5)/n],-1)   # our place of every picture point, first row on top
if __name__=='__main__':
    import sys
    from PIL import Image,ImageDraw
    p=np.random.rand(500,2)*[1,.9]+[0,.09];q=back(p);m=main(q);assert m.any() and np.allclose(to(q)[m],p[m],atol=1e-3)
    a=np.asarray(Image.open(sys.argv[1]).convert('RGB'),float);o=sample(a,back(grid(1024)));im=Image.fromarray(np.clip(o,0,255).astype('u1'));d=ImageDraw.Draw(im)
    for k in range(0,1024,64):
        d.line([(k,0),(k,1024)],fill=(0,0,0) if k%128 else (0,0,255));d.line([(0,k),(1024,k)],fill=(0,0,0) if k%128 else (0,0,255))
        if k%128==0:d.text((k+2,2),str(k),fill=(255,0,0));d.text((2,k+2),str(k),fill=(255,0,0))
    im.save(sys.argv[2],quality=92);print(KEEP.sum(),'quads',A[[0,-1]],B[[0,-1]])
