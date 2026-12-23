"""Build invented Isvel and Karnvoss panoramic heightfields and 2048×768 WebPs.

Use the original polar raymarcher with a temporary, art-only material adapter.
No real elevation data, image inputs, dependencies in the game, or runtime geometry.
Run with the same Python/NumPy/Pillow and g++ OpenMP used by expansion-peaks.py.
"""
import argparse
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SCENES = {
    "isvel": (2560, 1.19, 1790, -28, 32, 6, 21),
    "karnvoss": (2035, 1.22, 2140, 49, 15, 7, 14),
}


def soft(a, b, x):
    u = np.clip((x-a)/(b-a), 0, 1)
    return u*u*(3-2*u)


def ridged(u, v, sz, tx, meters, lean, phase):
    v = v - lean*u - .23*np.sin(.78*u + phase)
    roof = (.93+.11*np.sin(1.39*u+phase)+.066*np.cos(3.24*u-phase))
    return meters*roof*np.exp(-.84*np.abs(u/sz)**2.15-.82*np.abs(v/tx)**1.24)


def heightfield(key):
    size, cell = 1761, 26
    axis = (np.arange(size, dtype=np.float32)-(size-1)/2)*cell/1000.
    x, y = axis[None, :], -axis[:, None]
    u, v = x, y
    if key == "isvel":
        base = 945.
        # Three depth steps: the close fractured transverse icefall, broad dome
        # behind it and a high, backlit far ridge. No screen-layer cutouts.
        relief = np.maximum.reduce([
            ridged(x+6., y-7.7, 6., 1.9, 2250., .53, 3.3),
            ridged(x-6., y-8.3, 7., 2.7, 2450., -.49, 1.4),
            ridged(x-1., y-13.3, 9., 2.8, 3050., .23, 2.5),
            ridged(x+8., y-13.7, 7., 2.5, 2610., -.31, 4.3),
        ])
        u = x+.24*(y-5.2)
        v = y-5.23-.40*np.cos(1.45*u)
        ice = 2420.*np.exp(-.70*np.abs(u/1.72)**2.6-.98*np.abs(v/1.97)**1.36)
        # Uneven diagonal tension fractures cut the stepped glacier tongue
        # and separate real ridges of different heights. The sides are broad.
        seams = 0.
        seracs = 0.
        for j, (cx, w, t, ht) in enumerate([
            (-1.49,.23,-.12,222),(-1.08,.35,.18,438),(-.64,.25,.10,303),
            (-.12,.32,.20,546),(.31,.23,-.10,391),(.74,.34,.04,511),
            (1.13,.24,.01,308),(1.58,.28,-.07,268)]):
            di=u-cx+(.16+.09*np.sin(j*2.1))*v
            dj=v-t+.19*np.sin(2.3*di+j)
            bank=(np.abs(di/w)**3.+np.abs(dj/(.72+.06*(j%4)))**2.35)**(1/2.6)
            seracs+=ht*(1.-soft(.40,1.24,bank))
            seams+=82*np.exp(-.65*((di-w*.73)/.080)**2-.95*(dj/1.14)**2)
        crevasses = 76*max_mix_crevasse(u,v)
        shoulder=ridged(x-.94,y-7.25,2.55,1.65,2710.,.13,2.4)
        point=ice+seracs-seams-crevasses
        relief=np.maximum.reduce([relief,shoulder,point])
    else:
        base = 1000.
        # The closest ridge belongs to a deeply scooped, breached caldera.
        # A lower, open center exposes the opposite rim, with twin shoulders
        # and widely spaced fluted lava ribs that run downhill from the rim.
        cu=x+.13*(y-6.15)
        cv=y-6.15
        ang=np.arctan2(cu/1.78,cv/1.48)
        radius=np.hypot(cu/1.78,cv/1.48)
        r=radius-(.95+.09*np.sin(ang*3.+.8)+.055*np.cos(ang*7.))
        front=soft(.07,.78,-np.cos(ang))
        breach=front*(.38+.62*np.exp(-((cu-.38)/1.05)**2))
        crater=1855*np.exp(-.78*(np.abs(r)/.37)**1.65)
        crater*= (1-.70*breach) * (1.+.17*np.sin(ang*2.+.73)+.085*np.cos(ang*5.+.40))
        rib=0.
        for j, (a, k) in enumerate([(-2.1,217),(-2.55,288),(-3.03,188),
                                    (2.56,310),(2.19,350),(1.69,198),(-1.64,228)]):
            dt=np.arctan2(np.sin(ang-a+.17*r),np.cos(ang-a+.17*r))
            fine=.018*np.sin(5.4*cv+j)+.019*np.cos(3.5*cu-j)
            rib+=k*np.exp(-.63*((dt+fine)/(.075+j%3*.023))**2)*soft(.75,1.24,radius)*(1-soft(1.44,2.32,radius))
        shield=1000*np.exp(-.81*np.abs(cu/3.7)**1.8-.71*np.abs(cv/3.25)**1.63)
        backridge=ridged(x+.26,y-11.,8.0,1.6,2170., .31, 4.2)
        relief=np.maximum.reduce([
            shield+crater+rib, backridge,
            ridged(x+8.4,y-8.7,5.0,2.2,1960.,.41,2.8),
            ridged(x-8.1,y-9.1,4.5,2.1,2130.,-.54,5.0),
            ridged(x-14.,y-12.8,8.2,2.5,2200.,.40,3.2),
        ])
    detail=0.
    size_gain=soft(360,1400,relief)
    for j,k in enumerate([2.1,4.3,8.5,16.3,31.7]):
        wave = np.sin(k*(x*.75+y*.52)+j*1.9) + .57*np.sin(k*(y*.73-x*.44)+.8*j)
        detail+= (26. if key=="isvel" else 37.)*(.58**j)*wave*(.5+.50*size_gain)
    dem=base+relief+detail
    return np.ascontiguousarray(dem, dtype="<f4"),cell


def max_mix_crevasse(u,v):
    first=np.exp(-((v+.27+.24*u+.09*np.sin(9*u))/.14)**2)
    second=np.exp(-((v+.76-.17*u-.08*np.sin(6*u+.5))/.13)**2)
    return np.maximum(first,second)*np.exp(-.73*(u/1.85)**4)


def adapt_renderer(original):
    # The glacier material reveals translucent blue crevasses at the real
    # slope breaks. The volcano's rock remains near black under warm dawn;
    # an interrupted elevation-dependent lava stratum is part of its material.
    anchor=" C material=mix("
    if original.count(anchor)!=1:
        raise ValueError("base polar raymarcher material anchor changed")
    return original.replace(anchor,""" if(mode==6){
  sky={165,198,228};ambientLight={132,170,211};directLight={152,180,209};density=.0000435f;
  float ice=smooth(2210.f,2610.f,h)*(1-smooth(4620.f,5250.f,h));
  float broken=smooth(.64f,1.24f,cliffs+.10f*noise(x*.005f+y*.009f,h*.017f));
  float azure=smooth(.27f,.79f,.48f+.36f*noise(x*.008f-y*.007f,h*.024f)+.18f*detail);
  rock=mix(C{.20f,.29f,.36f},mix(C{.18f,.65f,.81f},C{.048f,.24f,.52f},azure),ice);
  snow*=1-.88f*ice*broken; wood={.16f,.32f,.32f};
 }
 if(mode==7){
  sky={210,163,168};ambientLight={140,131,161};directLight={236,162,112};density=.000052f;
  float dark=smooth(.19f,.66f,sl+.13f*noise(x*.008f-y*.004f,h*.006f));
  float lens=smooth(.39f,.82f,noise(h*.021f+.008f*x-y*.0023f,.36f)*.5f+.50f);
  rock=mix(C{.28f,.20f,.21f},C{.078f,.074f,.091f},dark*.89f);
  rock=mix(rock,C{.30f,.107f,.094f},lens*.37f*(1-dark*.45f));
  snow*=1-.81f*smooth(.34f,.80f,sl+.14f*levels);wood={.25f,.29f,.25f};
 }
"""+anchor)


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("mountains",nargs="*",choices=None)
    args=ap.parse_args()
    if not set(args.mountains).issubset(SCENES):
        ap.error("choose "+", ".join(SCENES))
    size=4096
    with TemporaryDirectory(prefix="alpine-expansion2-") as work:
        work=Path(work)
        cpp=work/"sky.cpp"
        exe=work/"raymarch"
        cpp.write_text(adapt_renderer((ROOT/"art/sky.cpp").read_text()))
        subprocess.run(["g++","-O3","-ffast-math","-fopenmp","-std=c++17",cpp,"-o",exe],check=True)
        for key in args.mountains or SCENES:
            dem,cell=heightfield(key)
            raw,rgba=work/"terrain.raw",work/"panorama.rgba"
            dem.tofile(raw)
            h,w=dem.shape
            alt,amplify,snow,sun,elev,mode,framing=SCENES[key]
            env={**os.environ,"OMP_NUM_THREADS":os.environ.get("OMP_NUM_THREADS","2")}
            subprocess.run(list(map(str,[exe,raw,h,w,(w-1)/2,(h-1)/2,1/cell,1/cell,
                                           alt,0,amplify,snow,sun,elev,mode,size,rgba])),env=env,check=True)
            im=Image.frombytes("RGBA",(size,size*3//8),rgba.read_bytes())
            final=Image.new("RGBA",im.size)
            final.paste(im,(0,framing*2))
            final.resize((2048,768),Image.Resampling.LANCZOS).save(
                ROOT/"public/assets"/(key+".webp"),quality=92,method=5)
            print(key,flush=True)


if __name__=="__main__":
    main()
