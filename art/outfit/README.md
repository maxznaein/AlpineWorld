# The skier's clothes

`src/outfit-mesh.js` and `public/assets/outfit-{a,b,shade,mark}.webp` are made here. Needs Python with numpy, Pillow and Playwright, and Blender 5.3 without a window. `W` is any work folder with `lo/` and `li/` in it, `B` is `blender -b --factory-startup -P`.

    B sew.py -- W 17000; B sew.py -- W/lo 5000; B sew.py -- W/li 2000   jacket, trousers and body as flat-seamed shapes
    python finer.py W                                                    the same with four times the points
    B hard.py -- W                                                       pack, hood, buff (to be draped), helmet, pads, face
    python drape.py W coat coat-h fine=1 sub=80 settle=80 long=.13 wide=.12 sleeve=.14 arm=.12 bend=2.5e-5 yield_=40 mu=.35 shear=150
    python drape.py W coat coat-d bare  (as above, long=.06 wide=.07)    without a pack
    python drape.py W trousers trousers-e fine=1 sub=80 settle=80 long=.10 wide=.17 bend=2.2e-5 yield_=40 mu=.8 hem=0 seed=3 shear=150
    python drape.py W pack pack bend=5e-5 yield_=50 press=14 sub=70 travel=30 settle=80
    python drape.py W hood hood bend=3e-5 yield_=50 press=5 sub=70 travel=30 settle=80
    python drape.py W buff buff bend=4e-6 press=0 sub=70 travel=30 settle=70 stretch=1500 shear=60
    python straps.py W; python glove.py W; python parts.py W
    B cut.py -- W; B bake.py -- W; python paint.py W public/assets; python pack.py W src/outfit-mesh.js

Seams, pockets and badges are in `design.py`, colours in `src/outfit.js`. Poses A (standing) and B (riding) are in `rig.py`; the game mixes the two by how far each joint bends.
