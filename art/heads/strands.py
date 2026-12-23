# Draws the locks every hairdo is made of: eight tiles side by side, root at the top, from thick to a few loose hairs.
# Left half of the picture: how much hair covers a point. Right half: how light that hair is (its own tone, its roundness, the shade under the hairs above it).
import os
import numpy as np
from PIL import Image
W,H=128,1024;OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../public/assets/strands.webp')
smooth=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
#      hairs, tufts, how far a tuft closes, wave, shortest hair, thickness in points, frayed root
TILES=[(150,7,.45,.018,.86,1.5,.02),(130,6,.60,.022,.80,1.5,.05),(110,5,.70,.028,.72,1.4,.08),(60,4,.78,.045,.55,1.3,.14),(88,9,.35,.030,.45,2.5,.48),(54,7,.45,.050,.40,2.4,.50),(30,3,.65,.070,.35,1.15,.22),(10,2,.35,.110,.30,1.05,.3)]
def tile(n,tufts,close,wave,short,thick,fray,rng):
    A,L=np.zeros((H,W)),np.zeros((H,W));y=np.arange(H);v=(y+.5)/H;cx=np.sort(rng.uniform(.12,.88,tufts));cd=rng.uniform(-.06,.06,tufts);X=np.arange(W)
    order=rng.permutation(n);tuft=rng.normal(0,.13,tufts)
    for k,i in enumerate(order):
        x0=.5+(rng.random()-.5)*.90;t=np.argmin(abs(cx-x0)+rng.random(tufts)*.12);stray=rng.random()<.10;c=close*rng.uniform(.6,1.15)*(0 if stray else 1);depth=k/n
        ph,ph2=rng.random(2)*6.28;x=x0+(cx[t]+cd[t]*v-x0)*c*smooth(.05,1,v)+wave*(np.sin(v*rng.uniform(2.5,5)+ph)*v+.45*np.sin(v*rng.uniform(7,13)+ph2)*v**1.3)*(2 if stray else 1)
        end=rng.uniform(short,1.02);start=rng.random()*fray;w=thick*rng.uniform(.75,1.2)*smooth(end+.001,end*.62,v)**.8*smooth(start-.012,start+.02,v);w=np.where((v>start)&(v<end),w,0)
        px=x*W-.5;j=np.round(px).astype(int);tone=tuft[t]+rng.normal(0,.10);light=(.50+.38*depth+tone)
        for d in range(-3,4):
            q=j+d;ok=(q>=0)&(q<W);off=(q-px);cov=np.clip(w/2+.5-abs(off),0,1)*np.minimum(1,w*1.4);qi=np.clip(q,0,W-1)
            under=np.clip(1.6-abs(off)/2.2,0,1)*.16*(w>0);L[y[ok],qi[ok]]*=(1-under[ok]*(1-cov[ok]))
            s=light*(1.06-.30*(off/(w/2+.6))**2);L[y[ok],qi[ok]]=L[y[ok],qi[ok]]*(1-cov[ok])+(s*cov)[ok];A[y[ok],qi[ok]]=1-(1-A[y[ok],qi[ok]])*(1-cov[ok])
    L=np.where(A>.02,L/np.maximum(A,.02),0)
    # behind the edge of a hair the tone goes on, so nothing dark bleeds in when the picture is seen small
    f,m=L.copy(),(A>.02)*1.
    for r in(1,2,4,8,16):
        for ax,d in((1,r),(1,-r)):s=np.roll(f*m,d,ax);n2=np.roll(m,d,ax);g=(m<.5)&(n2>.5);f[g]=s[g];m[g]=1
    f[m<.5]=.6;return A,f
if __name__=='__main__':
    rng=np.random.default_rng(5);t=[tile(*a,rng) for a in TILES];im=np.concatenate([np.concatenate([a for a,_ in t],1),np.concatenate([l for _,l in t],1)],1)
    Image.fromarray((np.clip(im,0,1)*255+.5).astype('u1')).save(OUT,quality=80,method=6);print(os.path.getsize(OUT)//1024,'KB',[round(a.mean(),2) for a,_ in t])
