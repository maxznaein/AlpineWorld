"""Bake Ildervale, Sereclast and the Ildervale birch atlas reproducibly.

All terrain is fictional and generated below. Uses the repo's existing polar
renderer, augmented only in a temporary copy with two new art-only palettes.
Run `python art/expansion-n1b.py` from any directory. Existing deps: NumPy,
Pillow and g++ with OpenMP. Pass `--preview` for smaller diagnostic images.
"""
import argparse
import math
import os
from pathlib import Path
import random
import subprocess
import tempfile

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
SETTINGS = {
    # Viewer altitude, optical relief, snowline, sun direction/altitude, palette
    'ildervale': (1740, 1.06, 1510, -46, 22, 6),
    'sereclast': (1980, 1.08, 2620, 39, 32, 7),
}


def terrain(key):
    n, cell = 1761, 26
    a = (np.arange(n, dtype=np.float32)-(n-1)/2)*cell/1000
    x,y=a[None,:],-a[:,None]
    rng=np.random.default_rng(4921 if key=='ildervale' else 5813)
    plain=920 if key=='ildervale' else 1520
    ground=np.full((n,n),plain,dtype=np.float32)
    relief=np.zeros_like(ground)
    hills=(
        [(-10,9,.46,7.1,2.1,1290),(-4,11,-.44,6.8,2.25,1180),
         (4,12,.33,7,2.5,1360),(11,8,-.48,6.2,2.65,1080),(2,17,-.27,8,2.9,1620)]
        if key=='ildervale' else
        [(-11,7,.61,6.4,2.3,1130),(-5,12,-.54,6.7,1.9,1240),
         (4,11,.31,6.4,2.3,1120),(11,8,-.68,5.2,2.15,1190),(1,16,.13,9,2.95,1220)]
    )
    for xx,yy,az,along,across,high in hills:
        c,s=np.cos(az),np.sin(az)
        u=(x-xx)*c+(y-yy)*s;v=(y-yy)*c-(x-xx)*s
        p,h=rng.uniform(-math.pi,math.pi,2)
        bend=v-.39*np.sin(.65*u+p)-.20*np.sin(1.48*u+h)
        chopped=1-.14*np.exp(-(np.sin(2.15*u+p)/.20)**2)+.075*np.cos(3.19*u+h)
        ridge=high*np.exp(-.65*np.abs(u/along)**2.35-.87*np.abs(bend/across)**1.35)*chopped
        np.maximum(relief,ridge,out=relief)
    for freq,amp in [(1.24,39),(2.98,23),(6.15,12),(12.4,6.4),(27.8,2.85)]:
        p,h,k=rng.uniform(-math.pi,math.pi,3)
        fuzz=.54*np.sin(freq*(.73*x+.69*y)+p)+.46*np.sin(freq*(.28*x-.96*y)+h)
        ground+=amp*(.44-np.abs(fuzz+.31*np.sin(freq*(.95*x-.31*y)+k)))
    elevation=ground+relief
    if key=='ildervale':
        # One granite horn: a sharp break on the west face, a long stepped
        # shoulder to the east, and two much lower, foreground foot spurs.
        X=x+.95;Y=y-6.40
        u=X+.30*Y;v=Y-.26*X
        curve=.16*u*np.tanh(v+.64)-.12*np.sin(2.65*v)
        U=(u+curve)/np.where(u<0,1.74,2.44)
        V=v/np.where(v<0,2.78,2.46)
        q=.65*np.maximum(np.abs(U),np.abs(V))+.35*np.sqrt(.79*U*U+V*V)
        toe=np.clip(1-q/1.85,0,1)
        high=2440*np.maximum(0,1-q)**1.36+466*toe**1.45
        # Finite crooked gullies; not evenly spaced radial spokes from the tip.
        face=np.clip((1.08-q)*1.38,0,1)*(
            45*np.sin(4.1*u+3.5*v+.41*np.sin(3.4*v))*np.cos(2.41*v-2.08*u)
            +20*np.cos(11.6*u+7.2*v)*np.sin(8.88*v-7.4*u+.55*np.sin(u*2.5)))
        for offset,curve,spread,length,depth in [
            (-.48,-.38,.17,(.38,1.49),137),(.44,.61,.18,(.81,1.27),108),
            (1.19,.29,.23,(1.12,1.40),115),
        ]:
            channel=u-offset-curve*np.tanh(v+.66)+.094*np.sin(4.6*v+offset*3)
            high-=depth*np.exp(-(channel/spread)**2-((v+length[0])/length[1])**4)

        def buttress(xx,yy,az,width,depth,height,chip):
            rx=x-xx;ry=y-yy
            bx=rx*np.cos(az)+ry*np.sin(az)
            by=ry*np.cos(az)-rx*np.sin(az)
            bx+=.16*np.tanh(by*2.3)+.078*np.sin(by*3+chip)
            r=(np.abs(bx/width)**1.5+np.abs(by/depth)**1.7)**.65
            facet=1+.05*np.tanh(14*(bx-.24*by))+ .055*np.sin(6.1*bx-2.3*by+chip)*np.sin(4*by)
            return height*np.clip(1-r**1.34,0,1)**1.26*facet

        def join(a,b,k):
            outer=np.maximum(a,b)
            return outer+(.25*k)*np.clip(1-np.abs(a-b)/k,0,1)**2*np.clip((outer-220)/430,0,1)

        shoulder=buttress(.07,6.44,-.44,2.95,2.42,1980,.42)
        shoulder=join(shoulder,buttress(1.32,5.84,-.36,2.06,2.47,1530,2.11),170)
        flank=np.maximum(buttress(-2.15,5.67,.47,1.46,2.10,1370,4.3),
                         buttress(1.97,5.08,-.53,1.34,2.21,1225,.95))
        peak=ground+join(join(high,shoulder,240),flank,145)+face
        np.maximum(elevation,peak,out=elevation)
    else:
        # Wind-cut sandstone fins: broader caprock, three separated upright
        # sails, then low cliff wings. Their base is a continuous scree apron.
        X=x+.20;Y=y-5.45
        foot=260*np.exp(-.68*(np.abs(X/2.93)**1.65+np.abs(Y/1.8)**1.65))
        elevation+=foot
        def fin(xx,yy,width,depth,height,lean,bevel,grain):
            u=x-xx-lean*(y-yy);v=y-yy
            profile=((np.abs(u/width))**2.83+(np.abs(v/depth))**2.05)**(1/2.56)
            chip=.071*np.sin(17*u+8*v+grain)+.052*np.sin(38*v-27*u)+.034*np.sin(28*u+35*v)
            a=np.clip((1-(profile+chip))/bevel,0,1)
            cut=1-.24*np.exp(-((u+.10*v-.16*width)/(.115+width*.15))**2)*np.sin(v*3.6+.62)**2
            dip=47*u-31*v+26*np.sin(v*14+1.45*grain)
            return (height+dip)*a**.73*cut+150*np.clip(1-profile/1.67,0,1)**.95
        written=[(-1.49,5.53,.46,.91,1120,-.22,.53,1),(-.34,5.31,.37,.70,1470,.26,.57,2.2),
                 (.72,5.60,.42,.91,1225,-.26,.65,3.9),(1.85,5.81,.56,1.06,900,.13,.61,4),
                 (-3.15,6.70,1.72,.96,766,.38,.39,4.4),(3.65,6.55,1.57,1.17,750,-.31,.45,4.9)]
        for e in written:
            cliff=ground+foot+fin(*e)
            np.maximum(elevation,cliff,out=elevation)
    return np.ascontiguousarray(elevation,dtype='<f4'),cell


def renderer_source():
    s=(ROOT/'art/sky.cpp').read_text()
    # The stock renderer's 1D, elevation-indexed tone feeds into every part of
    # the snow threshold. In Ildervale granite use a 2D broken mineral field so
    # long slopes don't acquire regularly repeated altitude stripes. Leave all
    # other palettes (including the sandstone bake) byte-equivalent.
    level_anchor=' float levels=noise(h*.103f+.009f*x+y*.012f,0);'
    assert s.count(level_anchor)==1
    s=s.replace(level_anchor,level_anchor+'''
 if(mode==6){
  float u=.78f*x+.63f*y,v=.78f*y-.63f*x;
  levels=.58f*noise(u*.0091f+.7f*noise(x*.0041f,y*.0064f),v*.0077f)
        +.27f*noise(v*.041f+.6f*noise(y*.015f,x*.009f),u*.029f)
        +.15f*noise(x*.143f,y*.113f);
 }
''')
    anchor=' C material=mix(mix(rock*tone,C{.984,1,1},snow),wood*(tone+.33f*detail),forest);'
    paint=''' if(mode==6){
  sky={180,215,228};ambientLight={157,188,214};directLight={222,182,124};density=.000062f;
  rock=mix(C{.165f,.210f,.240f},C{.335f,.380f,.399f},smooth(-.58f,.58f,levels+.17f*detail));
  wood={.172f,.268f,.256f};
  float crust=noise(.0062f*x+.0049f*y,.0062f*y-.0049f*x)+.30f*levels+.16f*detail;
  float fell=.60f*smooth(snowline+285,snowline+1710,h)*(1-.68f*smooth(.60f,1.70f,sl));
  snow=max(snow,fell*(.30f+.70f*smooth(-.39f,.57f,crust)));
 }
 if(mode==7){
  sky={199,205,224};ambientLight={145,159,197};directLight={224,168,110};density=.000059f;
  float layer=.55f+.28f*sin(h*.028f+.0016f*x-.0021f*y)+.13f*sin(h*.057f+.005f*y);
  rock=mix(C{.432f,.149f,.088f},C{.708f,.325f,.165f},smooth(.23f,.83f,layer));
  snow*=.14f+.65f*smooth(snowline-420,snowline+225,h);
  snow*=1-smooth(.37f,.92f,sl+.08f*levels)*.93f;
  forest=0.f;
 }
 C material=mix(mix(rock*tone,C{.984,1,1},snow),wood*(tone+.33f*detail),forest);'''
    assert s.count(anchor)==1
    return s.replace(anchor,paint)


def birch_tile(seed,shape):
    """An actual branched birch silhouette, rendered at twice native sample rate."""
    r=random.Random(seed);w,h=1024,2048
    img=Image.new('RGBA',(w,h),(0,0,0,0));d=ImageDraw.Draw(img)
    X,Y=512,1990
    stems=[(X,Y,8.0,-91,1660)] if not shape else [(X-15,Y,6.1,-96,1775),(X+12,Y-10,4.3,-72,1420),(X-30,Y-3,2.7,-111,1290)]
    def limb(x,y,width,angle,length,depth):
        # Long upright branch segments with real taper, graphite scars, an
        # icy side and some snow collected on low horizontal forks.
        dx,dy=math.cos(math.radians(angle)),math.sin(math.radians(angle));n=8 if depth>=3 else (5 if depth else 3)
        points=[(x,y)]; turn=r.uniform(-.16,.16)
        for j in range(1,n+1):
            u=j/n;along=length*u;wave=length*(.024*math.sin(u*math.pi)*r.uniform(.35,1.2)+u*u*turn)
            points.append((x+dx*along-dy*wave,y+dy*along+dx*wave))
        branches=[]
        for j,(a,b) in enumerate(zip(points,points[1:])):
            t=(j+.21)/n;sz=max(1.35,width*(1-t*.81)*7.3)
            color=(184+r.randrange(24),184+r.randrange(25),169+r.randrange(29),255) if depth>=2 else (139+r.randrange(42),142+r.randrange(42),132+r.randrange(44),255)
            d.line([a,b],color,width=max(2,round(sz)))
            if sz>=9:
                d.line([(a[0]-.18*sz,a[1]),(b[0]-.18*sz,b[1])],(218,225,220,245),width=max(1,round(.28*sz)))
                for _ in range(1+(j+depth)%3):
                    t=r.random();xx=a[0]*(1-t)+b[0]*t;yy=a[1]*(1-t)+b[1]*t
                    l=r.uniform(.10,.29)*sz;c=(48+r.randrange(36),53+r.randrange(31),49+r.randrange(29),245)
                    d.line([(xx-.42*sz,yy-l*.22),(xx+.29*sz,yy+l*.20)],c,width=max(2,round(l*.44)))
            if depth and j>=max(1,n//4) and j<n-1:
                # Several mixed long and short boughs and winter twigs.
                sign=-1 if (j+depth+shape)%2 else 1
                ang=max(-162,min(-18,angle+sign*r.uniform(34,63)))
                if depth>=3:
                    L=length*(.33-.18*t)*r.uniform(.70,1.22)
                    ang=max(-147,min(-33,ang))
                else:L=length*(.35-.12*t)*r.uniform(.72,1.14)
                branches.append((b[0],b[1],width*r.uniform(.26,.39),ang,L,depth-1))
                if depth<=2 and (j+shape)%2==1:
                    branches.append((b[0],b[1],width*.20,angle-sign*r.uniform(20,52),L*.77,depth-1))
        if depth>=2:
            for j in [int(n*.37),int(n*.63)]:
                a,b=points[j],points[j+1];sz=width*(1-(j/n)*.62)*3.7
                if r.random()<.72:d.line([(a[0],a[1]-sz*.55),(b[0],b[1]-sz*.45)],(218,233,239,238),width=max(2,int(sz*.50)))
        for b in branches:limb(*b)
    for x,y,W,A,L in stems:limb(x,y,W,A,L,3)
    return img.resize((512,1024),Image.Resampling.LANCZOS)


def birch(output):
    original=Image.open(ROOT/'public/assets/spruce.webp').convert('RGBA')
    assert original.size==(2048,2048)
    for i,k in enumerate([4921,6373]):original.paste(birch_tile(k,i),(1536,i*1024))
    original.save(output/'ildervale-grove.webp',quality=90,method=5)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('names',nargs='*',metavar='NAME')
    p.add_argument('--preview',type=Path,help='write small proof textures outside the game')
    p.add_argument('--threads',type=int,default=2)
    a=p.parse_args();which=a.names or [*SETTINGS,'grove']
    if set(which)-{*SETTINGS,'grove'}:p.error('valid names: ildervale, sereclast, grove')
    out=a.preview or ROOT/'public/assets';out.mkdir(parents=True,exist_ok=True)
    if 'grove' in which:birch(out);print('ildervale-grove.webp',flush=True)
    if not any(k in SETTINGS for k in which):return
    size=1616 if a.preview else 4096
    env=os.environ|{'OMP_NUM_THREADS':str(a.threads)}
    with tempfile.TemporaryDirectory(prefix='alpine-n1b-') as d:
        work=Path(d);cpp=work/'sky.cpp';cpp.write_text(renderer_source());tool=work/'sky'
        subprocess.run(['g++','-O3','-ffast-math','-fopenmp','-std=c++17',str(cpp),'-o',str(tool)],check=True)
        for key in which:
            if key=='grove':continue
            dem,cell=terrain(key);raw=work/'terrain.raw';dest=work/'range.rgba';dem.tofile(raw)
            H,W=dem.shape
            alt,z,snow,sun,el,mode=SETTINGS[key]
            cmd=[tool,raw,H,W,(W-1)/2,(H-1)/2,1/cell,1/cell,alt,0,z,snow,sun,el,mode,size,dest]
            subprocess.run(list(map(str,cmd)),check=True,env=env)
            frame=Image.frombytes('RGBA',(size,size*3//8),dest.read_bytes())
            shifted=Image.new('RGBA',frame.size)
            shifted.paste(frame,(0,round(size*(.014 if key=='ildervale' else .009))))
            shifted.resize((size//2,size*3//16),Image.Resampling.LANCZOS).save(out/(key+'.webp'),quality=92,method=5)
            print(key+'.webp',flush=True)


if __name__=='__main__':main()
