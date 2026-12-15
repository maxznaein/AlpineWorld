"""Make a tileable three-channel wind, microrelief and crystal texture."""
from PIL import Image
import numpy as np
from scipy.ndimage import gaussian_filter,zoom
gen=np.random.default_rng(365)
n=512
def field(octaves):
    out=np.zeros((n,n))
    for scale,amp in octaves:
        src=gen.normal(size=(scale,scale))
        out+=zoom(src,n/scale,mode='grid-wrap',grid_mode=True,order=3)*amp
    return out/out.std()
rough=field([(8,.7),(16,.45),(32,.23),(64,.15),(128,.09),(256,.05),(512,.04)])
wind=field([(12,.66),(24,.37),(48,.25),(128,.09),(256,.07),(512,.04)])
crystals=gen.random(size=(n,n))
data=np.stack([rough*.153+.49,wind*.162+.5,crystals],axis=-1).clip(0,1)
Image.fromarray((data*255).astype('uint8')).save('public/assets/frost.webp',quality=92,method=6)
# Small wind-carved sastrugi. Channels store two gradients and height for
# contact shading, so the snow shader only has to sample one map per octave.
yy,xx=np.meshgrid(np.arange(n)/n,np.arange(n)/n,indexing='ij')
from scipy.ndimage import map_coordinates
def streak(h,w,l):
    data=gen.standard_normal((h,w))
    return map_coordinates(data,[(yy+l)*h,(xx+.021*rough)*w],order=3,mode='grid-wrap')
warped=yy+xx*.5
flow=.055*wind+.046*np.sin((2*yy+xx)*2*np.pi)
drifts=streak(12,7,flow)*.6+streak(26,13,flow*.47)*.29+streak(64,35,flow*.28)*.11
relief=gaussian_filter(rough*.46+drifts*.73+wind*.15,.86,mode='wrap')
relief+=.075*field([(80,.47),(162,.24),(256,.15),(512,.14)])
grads=[(np.roll(relief,-1,axis=k)-np.roll(relief,1,axis=k))*.5 for k in (1,0)]
layer=np.stack([a/a.std()*.15+.5 for a in grads+[relief]],axis=-1).clip(0,1)
Image.fromarray((layer*255).astype('uint8')).save('public/assets/sastrugi.webp',quality=90,method=6)
