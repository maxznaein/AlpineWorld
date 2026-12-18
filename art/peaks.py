"""Render the distant skyline, from open Copernicus 30m elevation samples.
Raw data are cached outside the web build. Run from the project directory.
"""
from pathlib import Path
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import os, math, subprocess, sys, urllib.request, time
root = Path(__file__).resolve().parents[1]
cache = Path(os.environ.get('AW_DEM', root.parent/'scratch/dem'))
cache.mkdir(exist_ok=True,parents=True)
# Lat, lon, virtual camera altitude, bearing, elevation scale, snow line,
# azimuth of sun and height above horizon, atmosphere preset.
scenes = {
 'vento':     (46.510, 12.102, 1730, -31, 1.22, 1550,  76, 22, 0),
 'arolla':    (46.036, 7.465, 2500, 102, 1.24, 2100,  56, 31, 1),
 'kestrel':   (51.425,-116.203,1850, 228, 1.38, 1750,  51, 20, 2),
 'asahi':     (36.702, 137.826,1640, 239, 1.12, 1610, -40, 23, 3),
 'lumiere':   (45.954, 6.878, 1810, 113, 1.16, 1700,  73, 18, 4),
 'boreal':    (69.611, 20.331, 485, 248, 1.19,  340, -45, 27, 5),
 'tasman':    (-43.735, 170.095, 1700, 0, 1.2, 1250, 60, 16, 4),
 'cairn':     (57.085, -3.730, 820, 200, 2.0, 400, -40, 14, 3),
 'condor':    (-33.370, -70.290, 3500, 55, 1.15, 2900, 70, 13, 2)
}
def fetch(ll):
    lat,lon=ll
    tgt=cache/f'{lat}_{lon}.tif'
    name=f'Copernicus_DSM_COG_10_{"N" if lat>=0 else "S"}{abs(lat):02}_00_{"E" if lon>=0 else "W"}{abs(lon):03}_00_DEM'
    if not tgt.exists():
        print('Downloading',name,flush=True)
        for attempt in range(3):
            try:
                urllib.request.urlretrieve(f'https://copernicus-dem-30m.s3.amazonaws.com/{name}/{name}.tif',tgt.with_suffix('.tmp'))
                with Image.open(tgt.with_suffix('.tmp')) as im: im.load()
                tgt.with_suffix('.tmp').replace(tgt)
                break
            except Exception:
                if attempt==2:raise
                time.sleep(2)
    return np.array(Image.open(tgt))
def project(key,params):
    lat,lon,alt,bearing,amplify,snow,sun,elev,mode=params
    xkm=111.32*math.cos(lat*math.pi/180)
    # Mosaic just the region surrounding the observer.
    extent=23
    west,east=math.floor(lon-extent/xkm),math.floor(lon+extent/xkm)
    south,north=math.floor(lat-extent/111),math.floor(lat+extent/111)
    cells=[(i,j) for i in range(north,south-1,-1) for j in range(west,east+1)]
    with ThreadPoolExecutor(3) as pool:
        tiles=list(pool.map(fetch,cells))
    width=max(t.shape[1] for t in tiles)
    tiles=[np.array(Image.fromarray(t).resize((width,3600),Image.Resampling.BICUBIC)) if t.shape[1]!=width else t for t in tiles]
    mat=np.block([tiles[r:r+east-west+1] for r in range(0,len(tiles),east-west+1)])
    cx,cy=(lon-west)*width,(north+1-lat)*3600
    xmin,xmax=max(0,int(cx-extent*width/xkm)),min(mat.shape[1],int(cx+extent*width/xkm))
    ymin,ymax=max(0,int(cy-extent*3600/111)),min(mat.shape[0],int(cy+extent*3600/111))
    mat=mat[ymin:ymax,xmin:xmax]
    dest=cache/f'{key}.raw'
    mat.astype(np.float32).tofile(dest)
    return (dest,*mat.shape,cx-xmin,cy-ymin,width/(1000*xkm),3600/111132,*params[2:])
def render(key,res,params):
    args=project(key,params)
    out=cache/f'{key}-{res}.rgba'
    subprocess.run([str(cache/'sky'),*map(str,args),str(res),str(out)],check=True)
    im=Image.frombytes('RGBA',(res,res*3//8),out.read_bytes())
    if res>=4096:
        im=im.resize((res//2,3*res//16),Image.Resampling.LANCZOS)
        im.save(root/f'public/assets/{key}.webp',quality=92,method=5)
    im.resize((1680,630)).save(cache/f'{key}-test.png')
    out.unlink()
if __name__=='__main__':
    subprocess.run(['g++','-O3','-ffast-math','-fopenmp','-std=c++17',str(root/'art/sky.cpp'),'-o',str(cache/'sky')],check=True)
    res=int(sys.argv[1])
    for key in (sys.argv[2:] or list(scenes)):
        render(key,res,scenes[key])
