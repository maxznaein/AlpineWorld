# Puts folds, seams and dust into the game's pictures: python paint.py work-folder assets-folder
import sys,os,time;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from pathlib import Path
from PIL import Image
import fit,design,stuff
from sheet import Sheet,S,G,noise
def main(work,assets):
    T=time.time();px=dict(np.load(Path(work)/'pixels.npz'));names=[str(n) for n in px['names']];sh=Sheet(px);L=design.Look(sh.n);back=np.empty((sh.n,3,3))
    for k,n in enumerate(names):
        on=np.nonzero(px['part']==k)[0];turn=fit.turns(work,n)
        back[on]=np.linalg.inv((turn[px['low'][on]]*px['w'][on][:,:,None,None]).sum(1))
        part='coat' if n in('bare','sleeves') else n
        if part in design.DRAW:
            # the drawing works on one piece at a time but asks the whole sheet for distances
            one=Part(sh,on);l=design.Look(len(on));design.DRAW[part](l,one,px['P'][on].astype(float),sh.F[on],px['lab'][on])
            for q in ('h','second','trim','print','cave'):getattr(L,q)[on]=getattr(l,q)
    # the cloth remembers being folded: faint creases everywhere
    p=sh.F+.004*np.stack([noise(sh.F*60,j) for j in range(3)],1);crease=((1-np.abs(noise(p*38,5)))**3*.00062+(1-np.abs(noise(p*84,6)))**3*.00022)*(.75+1.1*(1-px['aoA']));soft=np.isin(px['part'],[names.index(n) for n in names if n in('coat','bare','sleeves','trousers','pack','hood')]);L.h+=crease*soft
    a=sh.relief(px['nA'].astype(float),px['A'].astype(float),L.h);b=np.einsum('nij,nj->ni',back,sh.relief(px['nB'].astype(float),px['B'].astype(float),L.h));b/=np.linalg.norm(b,axis=1,keepdims=True)
    save=lambda n,c,q,size=None,fill=.5:write(Path(assets)/f'outfit-{n}.webp',sh.image(c,fill),q,size)
    oA,oB=(np.clip(px[k]*1.0,0,1)*L.cave for k in ('aoA','aoB'));dust=dusty(sh,px,names,L,oA)
    skin=np.isin(px['part'],[names.index(n) for n in names if n=='face']);dust=np.where(skin,cold(sh.F),dust)
    save('a',a*.5+.5,90);save('b',b*.5+.5,90);save('shade',np.stack([oA,oB,dust],1),80,1024,1.);m=lambda d:np.clip(.5+d/.012,0,1);save('mark',np.stack([m(L.second),m(L.trim),m(L.print)],1),86,1024,0.)
    print('painted in',round(time.time()-T,1),'s',{f.name:f.stat().st_size//1024 for f in Path(assets).glob('outfit-*.webp')})
def cold(F):
    """how red the wind has made the face"""
    p=F-stuff.HEAD;x=np.abs(p[:,0]);return np.clip(.15+.7*G(np.hypot(x,p[:,1]+.046),.017)*(p[:,2]<-.09)+.55*G(np.hypot((x-.046)/.026,(p[:,1]+.040)/.020),1)+.1*noise(p*260,1),0,1)
class Part:
    def __init__(self,sh,on):self.sh,self.on=sh,on
    def away(self,phi):
        full=np.zeros(self.sh.n);full[self.on]=phi;return self.sh.away(full)[self.on]
def dusty(sh,px,names,L,ao):
    """where blown snow stays: thrown up from the skis on the lower legs, in folds, on what faces up, always in grains; the game decides how much of it"""
    y=px['A'][:,1];up=np.clip(px['nA'][:,1],0,1);legs=S(-.50,-1.0,y);grain=noise(sh.F*300,3)*.5+noise(sh.F*640,4)*.5;patch=noise(sh.F*[26,17,26],9)*.6+noise(sh.F*70,10)*.4;hard=np.isin(px['part'],[names.index(n) for n in names if n in('helmet','goggles','pads','buff')])
    d=.10+.34*legs+.22*(1-ao)*(1+legs*.3)+.14*up+.20*patch*(.45+legs)+.42*grain*(.35+.65*legs);return np.clip(np.where(hard,d*.55,d),0,1)
def write(file,im,q,size):
    im=Image.fromarray((np.clip(im,0,1)*255+.5).astype(np.uint8))
    if size:im=im.resize((size,size),Image.BOX)
    im.save(file,'WEBP',quality=q,method=6,exact=True,use_sharp_yuv=True)
if __name__=='__main__':main(*sys.argv[1:3])
