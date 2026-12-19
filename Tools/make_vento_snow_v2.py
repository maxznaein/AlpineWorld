"""Bake periodic 8 metre snow tiles with Blender's image reader and NumPy."""
from pathlib import Path
import struct
import zlib

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[1] / 'SourceArt/Vento'
OUT = ROOT / 'SnowV2'
(OUT / 'previews').mkdir(parents=True, exist_ok=True)
N = 2048
rng = np.random.default_rng(180126)
x = np.arange(N, dtype='f')
y = x[:, None]


def scan(role):
    path = ROOT / f'Scanned/Textures/snow_02/snow_02_{role}_4k.jpg'
    im = bpy.data.images.load(str(path), check_existing=False)
    im.colorspace_settings.name = 'Non-Color'
    im.scale(N, N)
    a = np.empty(N*N*4, 'f')
    im.pixels.foreach_get(a)
    bpy.data.images.remove(im)
    return a.reshape(N, N, 4)[::-1, :, :3].copy()


def png(path, rgb):
    # Raw numeric channels, top row first. Avoid view transforms on data maps.
    def chunk(tag, b):
        return struct.pack('>I', len(b)) + tag + b + struct.pack('>I', zlib.crc32(tag+b))
    data = np.rint(rgb.clip(0, 1)*255).astype('uint8')
    h, w, c = data.shape
    header = struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)
    raw = b''.join(b'\0'+row.tobytes() for row in data)
    path.write_bytes(b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR', header)
                     +chunk(b'IDAT', zlib.compress(raw, 3))+chunk(b'IEND', b''))


def noise(cols, rows=None):
    # Periodic Catmull-Rom interpolation in each dimension.
    grid = rng.standard_normal((rows or cols, cols), dtype='f')
    for _ in range(2):
        t = x*len(grid)/N
        i = t.astype('i')
        f = (t-i).astype('f')[:, None]
        a, b, c, d = [grid[(i+j) % len(grid)] for j in (-1, 0, 1, 2)]
        grid = (b + .5*f*(c-a+f*(2*a-5*b+4*c-d+f*(3*(b-c)+d-a)))).T
    return (grid-grid.mean())/grid.std()


def piste(chips):
    wear = (.45+.32*noise(15, 6)+.17*noise(70, 22)).clip(0, 1)
    ribs = np.cos(2*np.pi*226*x/N + .35*noise(5))
    h = .75*noise(46, 9)+.24*noise(97, 34)+.16*ribs*wear
    cuts = np.zeros_like(h)
    # Stroke in unwrapped coordinates, then scatter back onto the torus.
    for _ in range(23):
        length = rng.integers(930, N)
        t = np.arange(length, dtype='f')[:, None]-length/2
        row = (t.astype('i')+rng.integers(N)) % N
        slope = rng.uniform(-1.35, 1.35)
        bend = rng.uniform(-.00043, .00043)
        center = rng.uniform(0, N)+slope*t+bend*t*t
        scale = np.sqrt(1+(slope+2*bend*t)**2)
        pressure = np.minimum(1, (length/2-abs(t))/230)*rng.uniform(.52, 1.45)
        for offset in (0, rng.uniform(35, 95)):
            line = center+scale*offset
            col = (line.astype('i')+np.arange(-80, 81)) % N
            d = ((col-line+N/2) % N-N/2)/scale
            width = rng.uniform(2, 9)+.48*chips[row,col]+.95*np.sin(t/103)
            inside = ((width-abs(d))*.55+.5).clip(0, 1)
            lip = np.exp(-((d-width-3)/3.5)**2)
            depth = pressure*rng.uniform(.42, 1.18)*(.83+.26*np.sin(t/127))
            h[row,col] = (h[row,col]*(1-.63*inside*pressure)
                          + depth*(lip*(.64+.52*chips[row,col])-inside*.88
                                   -.63*np.exp(-((d+width)/1.6)**2)))
            cuts[row,col] = np.maximum(cuts[row,col], inside*depth)
    return h, cuts.clip(0, 1)


def debris():
    dirt = np.zeros((N, N), 'f')
    for i in range(220):
        px, py = rng.uniform(0, N, 2)
        angle = rng.uniform(0, 6.28)
        size = rng.uniform(10, 43) if i < 26 else rng.uniform(.4, 2)
        for j in range(2 if i < 16 else 1):
            t = np.linspace(0, size, int(size*3)+3)
            u = px+t*np.cos(angle)+.003*t*t
            v = py+t*np.sin(angle)
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    ix, iy = np.rint(u)+dx, np.rint(v)+dy
                    density = np.exp(-((ix-u)**2+(iy-v)**2))*(1-.5*t/size)
                    np.maximum.at(dirt, (iy.astype(int)%N, ix.astype(int)%N), density)
            px, py = u[len(t)//2], v[len(t)//2]
            angle += .64
            size *= .48
    return dirt


def preview(name, color, normal):
    # Perspective crop crossing both repeat seams. Sun elevation ~20 degrees.
    z = 1/(.32+np.arange(720)[:, None]/850)
    u = N+(np.arange(1200)-600)*z
    v = N+860*(z-1.35)
    light = np.maximum(0, normal @ np.array([-.87, -.35, .345], 'f'))
    lit = color**2.2 * ([.225, .32, .49]+light[..., None]*[1.94, 1.68, 1.27])
    def sample(a, b):
        return lit[b.astype(int)%N, a.astype(int)%N]
    result = sum(sample(u+du*z, v+dv*z*z) for du in (-.25, .25)
                 for dv in (-.375, -.125, .125, .375))/8
    png(OUT/'previews'/f'{name}.png', result**(1/2.2))


def bake(name):
    groom = name == 'Piste'
    chips = noise(480)
    grain = rng.standard_normal((N, N), dtype='f')
    patches = (.48+.35*noise(18)+.19*noise(72)).clip(0, 1)
    if groom:
        h, cuts = piste(chips)
        dirt = 0
        detail = (.27+.94*patches)*(1-.79*cuts)
    else:
        warp = noise(7, 5)*.85+.23*noise(23, 10)
        ripple = np.sin(2*np.pi*(x*26+y*5)/N+warp*2.1)
        h = (10*noise(6, 5)+3.2*noise(17, 12)+1.1*noise(40, 19)
             +1.45*ripple*patches+.36*noise(115, 49))
        dirt = debris()
        h += dirt
        cuts = 0
        detail = .22+.71*patches
    h += detail*(.34*chips+.30*noise(193)+.074*grain)
    normal = scan('nor_dx')*2-1
    for k, axis in enumerate((1, 0)):
        # DirectX: positive V points down in the saved image.
        normal[..., k] = (.43*detail*normal[..., k]
                          +.5*(np.roll(h, 1, axis)-np.roll(h, -1, axis)))
    normal[..., 2] = 1
    normal /= np.linalg.norm(normal, axis=2, keepdims=True)
    diff = scan('diff')
    color = (.895+.48*(diff-diff.mean((0, 1)))+
             (.011*grain*detail+.008*chips*detail-.028*cuts-.79*dirt)[..., None]
             +np.array([0, .008, .018], 'f')).clip(0, 1)
    rough = scan('rough').mean(2)
    rough = (.71 if groom else .78)+.15*(rough-rough.mean())+.014*patches-.067*cuts
    for role, data in [('BaseColor', color), ('Normal', normal*.5+.5),
                       ('Roughness', np.repeat(rough[..., None], 3, 2))]:
        png(OUT/f'T_{name}V2_{role}.png', data)
    preview(name, color, normal)


for layer in ('Piste', 'Powder'):
    bake(layer)
print('VENTO_SNOW_TEXTURES_OK')

