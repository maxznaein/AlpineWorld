# Small pictures every head shares, out of the CC0 MakeHuman assets: one eyeball (white in colour, iris in grey) and two sets of lashes.
import os
import numpy as np,mh
from PIL import Image
D=mh.SRC+'/faces-human-makehuman_system_assets_cc0/data/';OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../public/assets/')
a=Image.open(D+'eyes/materials/lightblue_eye.png').convert('RGB');W=a.size[0]/500
# the ball sits at (147,351) of 500; the picture kept is a square of 9.6 mm round the pupil (the iris reaches 5.9 mm, 57 of those points)
r=57*9.6/5.9;p=np.asarray(a.crop([int(k*W) for k in(147-r,351-r,147+r,351+r)]).resize((512,512),Image.LANCZOS),float)
y,x=np.mgrid[0:512,0:512];q=np.hypot(x-255.5,y-255.5)/256*9.6;g=p.mean(2,keepdims=True);k=np.clip((6.75-q)/.55,0,1)[...,None]
inside=(q>2.2)&(q<5.4);g=g/g[inside].mean()*120;out=p*(1-k)+np.clip(g,0,255)*k
Image.fromarray(np.clip(out,0,255).astype('u1')).save(OUT+'eye.webp',quality=86,method=6)
# Lashes, drawn: four bands of a strip as long as the lid (upper and lower of the full set, upper and lower of the short one), roots at the top edge.
rng=np.random.default_rng(3);K=4;w,h=512,128;band=[]
for n,long,low in((120,.95,0),(62,.80,1),(84,.62,0),(38,.50,1)):
    a=np.zeros((h*K,w*K));c=np.sort(rng.random(n//3));X=np.arange(w*K)
    for i in range(n):
        u0=(i+rng.uniform(.1,.9))/n;u=.03+.94*u0;L=long*rng.uniform(.62,1.05)*(.55+.45*np.sin(np.pi*min(1,.18+.86*u0)));t=c[np.argmin(abs(c-u0))];lean=(.004+.055*u0**1.6)*(1 if low else 1.2)+(.03+.94*t-u)*rng.uniform(.15,.6)
        y=np.arange(int(L*h*K));v=y/len(y);x=(u+lean*v**1.5+.002*np.sin(v*5+i))*w*K;r=K*(.95*(1-v)**.75+.12)*rng.uniform(.75,1.1)*(.8 if low else 1);d=abs(X[None]-x[:,None]);a[y]=np.maximum(a[y],np.clip(r[:,None]-d+.5,0,1))
    band.append(a.reshape(h,K,w,K).mean((1,3)))
Image.fromarray((np.concatenate(band)*255).round().astype('u1')).save(OUT+'lash.webp',quality=84,method=6);print(os.path.getsize(OUT+'eye.webp'),os.path.getsize(OUT+'lash.webp'))
