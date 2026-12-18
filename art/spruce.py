"""Bake procedural evergreen limbs, needles and snow in a C++ depth buffer."""
from PIL import Image
from pathlib import Path
import subprocess,tempfile
with tempfile.TemporaryDirectory() as tmp:
    exe=Path(tmp)/'spruce'
    fb=Path(tmp)/'image'
    subprocess.run(['g++','-O3','-ffast-math','art/spruce.cpp','-o',exe],check=True)
    atlas=Image.new('RGBA',(2048,2048))
    # Slot 3 is a winter larch and slot 7 a dead snag (kind 1 and 2); the rest are spruce.
    for i,(*params,kind) in enumerate([(322,1.23,1,.16,0),(838,1.05,.72,.25,0),(72,.54,1.06,.18,0),(4410,.9,1.1,.14,1),
                               (911,1.49,1.02,.205,0),(175,.73,.81,.33,0),(516,1.61,1.16,.098,0),(613,.4,1,.2,2)]):
        subprocess.run([exe,*map(str,params),fb,'0',str(kind)],check=True)
        image=Image.frombytes('RGBA',(1536,3072),fb.read_bytes())
        atlas.paste(image.resize((512,1024),Image.Resampling.LANCZOS),((i%4)*512,(i//4)*1024))
    atlas.save('public/assets/spruce.webp',method=5,quality=90)
    tw,th=384,256
    limbs=Image.new('RGBA',(tw*4,th*2))
    for i,snow in enumerate([.43,.88,1.24,1.71]):
        for face in (1,2):
            params=(921+i*247,snow,1,.15)
            subprocess.run([exe,*map(str,params),fb,str(face)],check=True)
            img=Image.frombytes('RGBA',(1536,3072),fb.read_bytes())
            limbs.paste(img.crop((0,0,1536,1024)).resize((tw,th),Image.Resampling.LANCZOS),(tw*i,th*(face-1)))
    limbs.save('public/assets/boughs.webp',method=5,quality=94)
