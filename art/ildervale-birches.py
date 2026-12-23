"""Bake Ildervale's two bare winter birch cards into their existing atlas cells.

Paint tapered, shaded paper-bark stems and angular, uneven lenticels.
Open asymmetrical branches split into brown, downturned, occasional frosted
shoots. No leaves and no repeating rings. The six existing fir cells are
copied from the input atlas. Run with the project's Pillow and NumPy.
"""
from pathlib import Path
import argparse
import math
import random

import numpy as np
from PIL import Image, ImageDraw

ROOT=Path(__file__).resolve().parents[1]
W,H,S=512,1024,2
WHITE=(229,226,216)
TWIG=(90,59,45)


def birch(seed, twin):
    rng=random.Random(seed)
    layers=Image.new("RGBA",(W*S,H*S))
    draw=ImageDraw.Draw(layers)
    veils=[]
    def xy(x,y):
        return (x*S,(H-y)*S)
    def tint(c,k):
        return tuple(max(0,min(255,round(v*k))) for v in c)+(255,)
    def line(points,colour,r):
        draw.line([xy(*x) for x in points],fill=colour,width=max(1,round(2*r*S)),joint="curve")
    def main(points, start, stop, silver, shade, mist):
        # Small connected taps give a continuous taper, with the bark curl
        # oriented along the tree rather than across the image.
        for j in range(len(points)-1):
            a,b=points[j],points[j+1]
            t=j/(len(points)-1)
            r=start*(1-t)+stop*t
            dx,dy=b[0]-a[0],b[1]-a[1]
            norm=math.hypot(dx,dy) or 1
            ux,uy=dy/norm,-dx/norm
            col=WHITE if silver else TWIG
            base=shade*(.96+.08*rng.random())
            line([a,b],tint(col,.65*base),r)
            line([(a[0]-.23*r*ux,a[1]-.23*r*uy),(b[0]-.23*r*ux,b[1]-.23*r*uy)],tint(col,base),.68*r)
            if silver and r>2.15:
                # Soft paper highlight and dark rim; broken black marks have
                # irregular offsets and terminate on the cylinder.
                line([(a[0]-.47*r*ux,a[1]-.47*r*uy),(b[0]-.47*r*ux,b[1]-.47*r*uy)],tint(WHITE,min(1.12,1.10*base)),.29*r)
                if rng.random()<.49:
                    q=.70*rng.uniform(-1,1)
                    z=r*rng.uniform(.13,.50)
                    u=rng.uniform(.15,.79)
                    px=a[0]+dx*u+q*r*ux;py=a[1]+dy*u+q*r*uy
                    wide=z*rng.uniform(1,1.62)
                    low=z*rng.uniform(.20,.78)
                    draw.polygon([xy(px-wide*ux,py-wide*uy),xy(px-z*.28*ux-dx/norm*low,py-z*.28*uy-dy/norm*low),
                                  xy(px+wide*ux,py+wide*uy),xy(px+z*.23*ux+dx/norm*low,py+z*.23*uy+dy/norm*low)],
                                 fill=tint((43,38,35),rng.uniform(.78,1.55)))
                elif rng.random()<.53:
                    # Smaller, lower contrast papery strips amongst scars.
                    q=rng.uniform(-.62,.58)*r
                    px=a[0]+dx*.68+q*ux;py=a[1]+dy*.68+q*uy
                    k=rng.uniform(.11,.29)*r
                    line([(px-k*ux,py-k*uy),(px+k*ux,py+k*uy)],tint((124,116,104),rng.uniform(.77,1.43)),rng.uniform(.28,.61))
            if j<.94*(len(points)-1) and rng.random()<mist:
                # Tiny pale frost riding one exposed side only, never a
                # solid white stripe; the brown tips remain more delicate.
                k=rng.uniform(-.20,.02)*r
                v=rng.uniform(.1,.78)
                q=rng.uniform(.14,.59)
                A=(a[0]+dx*v+k*ux,a[1]+dy*v+k*uy)
                B=(A[0]+dx*q,A[1]+dy*q)
                veils.append((A,B,tint((212,222,228),rng.uniform(.70,.94)),min(.47,max(.23,r*.38))))
    def branch(origin,dx,dy,dip,count=None):
        px,py=origin
        length=math.hypot(dx,dy)
        count=max(5,round(length/9)) if count is None else count
        bend=rng.uniform(-14,14)
        return [(px+dx*t+bend*(math.sin(math.pi*t))**1.2,py+dy*t-dip*t*t*(.56+.44*t)+.22*dip*math.sin(t*math.pi))
                for i in range(count+1) for t in (i/count,)]
    def shoots(p, sign, width, height, main_width):
        for i,q in enumerate(np.linspace(.31,.92,rng.choice([4,5,6]))):
            k=min(len(p)-2,round(q*(len(p)-1)))
            x,y=p[k]
            if i%2:
                dx=sign*width*rng.uniform(.20,.60)
                dy=height*rng.uniform(.23,.68)
            else:
                dx=sign*width*rng.uniform(.14,.45)+rng.uniform(-12,12)
                dy=-height*rng.uniform(.51,.89)
            drop=height*rng.uniform(.12,.73)
            tw=branch((x,y),dx,dy,drop)
            main(tw,main_width*rng.uniform(.13,.35),.25,False,rng.uniform(.62,1.06),.38)
            # One or two finer pendants hang from an upper brown offshoot.
            for f in (.42,.66):
                if rng.random()<.22:continue
                j=min(len(tw)-1,round(f*len(tw)))
                t=branch(tw[j],sign*rng.uniform(-8,17),-rng.uniform(6,29),rng.uniform(0,15),5)
                main(t,.41,.15,False,rng.uniform(.65,1.08),.35)
    leaders=[]
    if twin:
        # Unequal branches of a pair fork low; the rear leader is slimmer.
        leaders=[(254,291,965,10.8,.94),(251,190,843,7.1,.90)]
    else:
        leaders=[(250,274,986,11.6,1.)]
    for m,(base,top,height,r,shade) in enumerate(reversed(leaders)):
        sw=rng.uniform(12,20)
        path=[(base+(top-base)*t**1.27+sw*math.sin(t*math.pi*1.42)*t,12+height*t)
              for j in range(96) for t in (j/95,)]
        peaks=(.29,.405,.48,.545,.585,.70,.758,.823,.875,.917,.95) if not twin or r>8 else (.51,.628,.69,.801,.862,.924)
        for i,t in enumerate(peaks):
            j=round(t*(len(path)-1));sign=(1 if i%2==0 else -1)*(1 if m==0 else -1)
            shoulder=1.04-.56*abs(t-.57)/.40
            length=max(20,min(195,rng.uniform(125,201)*shoulder*(1 if r>8 else .76)))
            if t>.85:length*=.74
            if t<.34:length*=.53
            if sign<0:length=min(length,path[j][0]-34)
            else:length=min(length,W-37-path[j][0])
            lift=rng.uniform(75,149)*(1-t*.43)
            dip=rng.uniform(21,70)*(1.26-t*.64)
            b=branch(path[j],sign*length,lift,dip)
            thick=r*rng.uniform(.24,.44)*(1-.58*t)
            shoots(b,sign,length*.86,lift*.80,max(thick,1.26))
            main(b,max(thick,1.18),.21,t<.73,rng.uniform(.70,.97),.48)
        main(path,r,.34,True,shade,.23)

    # Brown stippled fibres and long thin dry strips through neutral bark.
    # Grain respects only painted opaque areas and the direction of growth.
    for A,B,col,r in veils:line([A,B],col,r)
    a=np.array(layers)
    g=np.random.default_rng(seed+25).normal(0,1.35,a.shape[:2])
    for ch in range(3):a[:,:,ch]=np.clip(a[:,:,ch].astype(np.float32)+g,0,255)
    out=np.array(Image.fromarray(a,"RGBA").resize((W,H),Image.Resampling.LANCZOS))
    # Transparent neighbors carry the near bark colour, so shrinking a
    # narrow branch in the existing mip chain does not add a dark fringe.
    mask=out[:,:,3]>0
    for _ in range(3):
        edge=mask.copy()
        for dx,dy in [(0,-1),(1,0),(0,1),(-1,0)]:
            near=np.roll(mask,(dy,dx),(0,1))
            at=near & ~edge
            out[at,:3]=np.roll(out[:,:,:3],(dy,dx),(0,1))[at]
            edge|=at
        mask=edge
    return Image.fromarray(out,"RGBA")


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--base",type=Path,default=ROOT/"public/assets/ildervale-grove.webp")
    ap.add_argument("--output",type=Path,default=ROOT/"public/assets/ildervale-grove.webp")
    ns=ap.parse_args()
    atlas=Image.open(ns.base).convert("RGBA")
    assert atlas.size==(2048,2048),atlas.size
    for slot,seed,twin in [(3,530419,False),(7,531527,True)]:
        atlas.paste(birch(seed,twin),((slot%4)*W,(slot//4)*H))
    atlas.save(ns.output,format="WEBP",lossless=True,exact=True,method=5)
    # Keep the expanded WebP header consumed by 2.10's atlas checks.
    # The VP8L image payload remains lossless and entirely unchanged.
    bits=ns.output.read_bytes()
    if bits[12:16]==b"VP8L":
        dims=b"".join((n-1).to_bytes(3,"little") for n in atlas.size)
        payload=b"\x10\0\0\0"+dims
        chunk=b"VP8X"+len(payload).to_bytes(4,"little")+payload
        ns.output.write_bytes(bits[:4]+(len(bits)+len(chunk)-8).to_bytes(4,"little")+bits[8:12]+chunk+bits[12:])


if __name__=="__main__":
    main()
