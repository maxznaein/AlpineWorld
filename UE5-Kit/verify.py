"""Run after export.mjs. Requires Python, NumPy and Pillow."""
import csv
from pathlib import Path
from PIL import Image
import numpy as np
base=Path(__file__).resolve().parent
z=np.fromfile(base/'Suncrest.r16',dtype='<u2').reshape(253,1009)
mask=np.fromfile(base/'Piste.r8',dtype=np.uint8).reshape(z.shape)
assert z.min()>0 and z.max()<65535
for name,arr in [('Suncrest-height16',z),('Piste-mask8',mask)]:
    path=base/(name+'.png')
    Image.fromarray(arr).save(path)
    assert np.array_equal(arr,np.array(Image.open(path)))
def sample(a,x,y):
    i,j=int(x),int(y)
    fx,fy=x-i,y-j
    return (1-fy)*((1-fx)*a[j,i]+fx*a[j,i+1])+fy*((1-fx)*a[j+1,i]+fx*a[j+1,i+1])
errors=[]
for row in csv.DictReader((base/'Suncrest.csv').open()):
    x=(float(row['DownhillM'])+54)/1.125
    y=float(row['RightM'])/1.125+126
    assert sample(mask,x,y)==255
    errors.append(abs((sample(z,x,y)-32768)/128-100-float(row['HeightM'])))
assert len(errors)==1021
print('Centreline points',len(errors),'max elevation error in metres',max(errors),'mean',np.mean(errors))
