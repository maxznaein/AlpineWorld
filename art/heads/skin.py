# Paints every person's skin: CC0 photo skins of the MakeHuman community, laid out anew, freed of their painted light, eyes, lashes and hair,
# mixed, and given their own tone, redness, freckles, moles, beard shadow and lips. Writes head-<name>.webp (colour) and lines-<name>.webp (relief).
import sys,os,functools
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import numpy as np,mh,build,atlas,cast
from place import Place,smooth,blur,fill
from PIL import Image
N=1024;S=mh.SRC+'/faces-human-makehuman_system_assets_cc0/data/skins/'
SRC=dict(ym='young_caucasian_male2/young_lightskinned_male_diffuse2',mm='middleage_caucasian_male/middleage_lightskinned_male_diffuse',om='old_caucasian_male/old_lightskinned_male_diffuse',
 yf='young_caucasian_female2/young_lightskinned_female_diffuse2',mf='middleage_caucasian_female/middleage_lightskinned_female_diffuse',of='old_caucasian_female/old_lightskinned_female_diffuse')
lin=lambda c:np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4);srgb=lambda c:np.where(c<=.0031308,c*12.92,1.055*np.maximum(c,1e-9)**(1/2.4)-.055)
hexa=lambda h:lin(np.array([int(h[i:i+2],16)/255 for i in(1,3,5)]))
LUM=np.array([.2126,.7152,.0722])
def noise(p,f,seed=0):
    q=p*f+seed*17.31;i=np.floor(q).astype(np.int64);u=q-i;u=u*u*(3-2*u);o=0
    for k in range(8):
        c=np.array([k&1,k>>1&1,k>>2&1]);h=(i+c)@np.array([73856093,19349663,83492791])&0xffffffff;h=(h^(h>>13))*1274126177&0xffffffff;h=((h^(h>>16))&0xffffff)/0xffffff
        o=o+h*np.prod(np.where(c,u,1-u),-1)
    return o*2-1
fbm=lambda p,f,seed=0,n=3:sum(noise(p,f*2**k,seed+k)*.55**k for k in range(n))/sum(.55**k for k in range(n))
class Sheet:
    # places and regions of the picture, the same for everybody; X is the place on the unshaped figure in decimetres
    def __init__(s):
        m=s.m=build.Mesh();P=s.P=Place(m,N);V=build.V;k=m.nf+len(m.twin);up=lambda d:m.table(np.concatenate([d[m.ids],np.zeros((8,)+d.shape[1:])]))[:k]
        s.pos=up(V);X=s.X=P(s.pos);s.old=P(m.old);x,y,z=abs(X[...,0]),X[...,1],X[...,2];s.up=up
        ball=build.balls(V);s.ball=np.minimum(*[np.linalg.norm(X-b[:3],axis=2)/b[3] for b in ball])
        # millimetres of the head per point of the picture, for marks of a true size
        gx=np.linalg.norm(np.gradient(X,axis=1),axis=2)*100;gy=np.linalg.norm(np.gradient(X,axis=0),axis=2)*100;s.mm=np.clip(np.sqrt(np.clip(gx*gy,1e-4,9)),.12,1.2)
        # the inside of the lids: behind the line where the lashes grow
        root=[np.where((m.zone[:,3]==1)&(m.zone[:,0]==side))[0] for side in(0,1)]
        yy,xx=np.mgrid[0:N,0:N];s.xy=(xx,yy);s.face=(x<.6)&(y>6.4)&(y<7.9)&(z>.9)&P.on
        lip=np.zeros((N,N))
        for n in SRC:
            a=lin(photo(s,n));r=np.log(np.maximum(a[...,0],.02)/np.maximum(a[...,1],.02));b=(y>6.72)&(y<7.0)&(x>.3)&(x<.6);r=(r-np.median(r[b]))/r[b].std();lip+=np.clip(r/6,0,1)/len(SRC)
        lip=(lip+lip[:,::-1])/2;near=smooth(.42,.32,x)*smooth(6.38,6.46,y)*smooth(6.9,6.8,y)*(z>1.2);s.lip=smooth(.25,.5,blur(lip*near,4))
        s.scalp=smooth(-.05,.05,s.hairline(x,y,z))
        # beard: moustache, chin, jaw and the front of the neck
        jaw=smooth(7.02,6.86,y-.10*smooth(.45,.75,x))*smooth(5.95,6.2,y);cheek=smooth(.0,.09,.5*x+6.62-y+.12);must=smooth(6.93,6.85,y)*smooth(.42,.3,x)
        s.beard=np.clip(jaw*np.maximum(cheek,must)+smooth(.66,.74,x)*smooth(.95,.6,z)*smooth(7.35,7.2,y)*smooth(6.5,6.7,y)*(z>.45),0,1)*(1-s.lip)*smooth(-.35,.1,z-.45*0)
    @staticmethod
    def hairline(x,y,z):
        # above zero on the hairy part of the skull: over the brow, in at the temples, down before the ears, round them, to the nape
        front=y-(8.02-.10*np.clip(x/.35,0,1)**2);temple=np.where(z>.55,.62-z+.35*np.clip(y-7.35,0,.7)+.35*np.clip(8.0-y,-.4,.4)*0,1)
        side=np.minimum(.80-z+.42*np.clip(y-7.3,0,.8),y-7.12);back=np.where(z<.12,y-(6.72+.5*np.clip(z+.1,0,.3)),side)
        return np.maximum(np.minimum(front,2),np.where(y>6.6,np.minimum(back,side+np.where(z<.12,2,0)),-1))
@functools.lru_cache(None)
def photo(s,n):return np.clip(atlas.sample(np.asarray(Image.open(S+SRC[n]+'.png').convert('RGB'),float)/255,s.old),0,1)
@functools.lru_cache(None)
def clean(n):
    # one photo skin without its lids, lashes, hair, lip shine and broad light: (soft colour, fine detail as a ratio)
    s=sheet();X=s.X;a=lin(photo(s,n)).copy();L=a@LUM;xx,yy=s.xy
    nose=smooth(1.15,.75,np.hypot(np.minimum(abs(xx-471),abs(xx-536))/11,(yy-581)/13.7))[...,None];a=a*(1-nose)+np.array([.085,.030,.024])*nose     # one of them has red spots in there
    hole=(s.scalp>.03)|(s.ball<1.42)|~s.P.on|((n not in('mm','om','of'))&(((abs(X[...,0])-.325)/.265)**2+((X[...,1]-7.275)/.16)**2<1)&(X[...,2]>.7));shine=(s.lip>.05)&(L>blur(L,9)*1.10);shine=blur(shine.astype(float),2.2)>.12
    a=fill(fill(a,shine),hole);skin=fill(a,hole|(s.lip>.02));L=blur(skin@LUM,34);k=np.clip(np.median(L[s.face])/L,.6,1.7)**.7;a=a*k[...,None]
    low=blur(a,5);return low,np.clip(a/np.maximum(low,1e-4),.35,2.5)
@functools.lru_cache(None)
def sheet():return Sheet()
def dots(s,rng,n,where,r,strength,hard=.35):
    # round spots of a true size (radius in millimetres) scattered over a region; returns how much of each point they cover
    out=np.zeros((N,N));w=(where*s.mm**2*s.P.on).ravel();c=np.cumsum(w);at=np.searchsorted(c,rng.random(n)*c[-1])
    for i,rad,st in zip(at,r(rng,n),strength(rng,n)):
        y,x=divmod(int(i),N);k=rad/s.mm[y,x];h=int(k*1.6)+2;y0,y1,x0,x1=max(0,y-h),min(N,y+h+1),max(0,x-h),min(N,x+h+1);Y,X=np.mgrid[y0:y1,x0:x1]
        d=np.hypot((X-x-rng.random()+.5)/k,(Y-y-rng.random()+.5)/k)*(1+.16*min(1,k/4)*np.sin(2*np.arctan2(Y-y,X-x)+rng.random()*6));e=max(hard,.7/k);v=st*smooth(1+e,1-e,d)*min(1,k*1.2);o=out[y0:y1,x0:x1];np.maximum(o,v,out=o)
    return out
def bristles(s,rng,per,where,long,down=True):
    # short hairs of a shaved beard as anti-aliased strokes; per = hairs a square centimetre
    out=np.zeros((N,N));w=(where*s.mm**2*s.P.on).ravel();c=np.cumsum(w);n=int(per*c[-1]/100);at=np.searchsorted(c,rng.random(n)*c[-1]);y,x=np.divmod(at,N);k=1/s.mm[y,x]
    ang=np.pi/2+rng.normal(0,.45,n)+(x-N/2)/N*.9;l=long*k*rng.uniform(.5,1.3,n);x=x+rng.random(n);y=y+rng.random(n);wd=.075*k
    for t in np.linspace(0,1,9):
        px,py=x+np.cos(ang)*l*t,y+np.sin(ang)*l*t;i,j=np.floor(px-.5).astype(int),np.floor(py-.5).astype(int);fx,fy=px-.5-i,py-.5-j
        for a,b,q in((0,0,(1-fx)*(1-fy)),(1,0,fx*(1-fy)),(0,1,(1-fx)*fy),(1,1,fx*fy)):np.add.at(out,(np.clip(j+b,0,N-1),np.clip(i+a,0,N-1)),q*np.minimum(1,wd*1.3)*np.clip(l/9,.12,1)*(1-.35*t))
    return np.clip(out,0,1)
spot=lambda s,p,r:np.exp(-(((abs(s.X[...,0])-p[0])/r[0])**2+((s.X[...,1]-p[1])/r[1])**2+((s.X[...,2]-p[2])/r[2])**2))
# Eyebrows: four points from the nose outwards (x,y on the unshaped figure), half as thick as, hairs, their length in millimetres, how unruly.
BROW=dict(
 mum=(((.12,7.415),(.26,7.447),(.42,7.456),(.575,7.395)),.026,260,6.5,.20),dad=(((.10,7.400),(.25,7.427),(.42,7.434),(.58,7.380)),.038,340,8.5,.5),
 lena=(((.115,7.425),(.26,7.454),(.42,7.464),(.565,7.408)),.024,250,6,.15),hannes=(((.09,7.392),(.25,7.425),(.43,7.427),(.60,7.362)),.042,340,11,.9),
 ilaria=(((.115,7.412),(.26,7.454),(.41,7.478),(.585,7.398)),.027,330,7,.12),margit=(((.125,7.415),(.26,7.447),(.41,7.450),(.555,7.397)),.024,170,6.5,.35),
 davide=(((.085,7.392),(.25,7.417),(.43,7.430),(.60,7.383)),.040,470,8.5,.3),gerard=(((.10,7.397),(.25,7.427),(.43,7.447),(.59,7.388)),.036,340,9.5,.7),
 marta=(((.105,7.412),(.26,7.447),(.42,7.464),(.585,7.402)),.032,390,7,.15),pip=(((.125,7.430),(.27,7.467),(.42,7.470),(.56,7.412)),.028,230,6.5,.3),
 morag=(((.12,7.420),(.27,7.457),(.43,7.464),(.575,7.402)),.025,250,6.5,.2),kenji=(((.105,7.412),(.26,7.437),(.43,7.457),(.58,7.422)),.034,370,7,.2),
 dana=(((.11,7.417),(.26,7.452),(.42,7.467),(.58,7.407)),.032,350,7,.2),corinne=(((.13,7.427),(.28,7.464),(.43,7.484),(.585,7.407)),.017,230,5.5,.05),
 gamper=(((.115,7.415),(.26,7.442),(.42,7.450),(.57,7.402)),.028,270,6.5,.25),kid=(((.125,7.420),(.27,7.447),(.41,7.449),(.55,7.402)),.020,180,5,.2),
 boy=(((.10,7.410),(.255,7.440),(.425,7.452),(.58,7.402)),.033,370,7.5,.25),girl=(((.115,7.415),(.26,7.452),(.42,7.470),(.58,7.402)),.026,310,6.5,.15))
def browhairs(name,rng,share=1.):
    # every hair of one brow as a short bent line: up at the nose, then more and more outwards; the upper ones lie down over the lower
    at,thick,n,long,mess=BROW[name];at=np.array(at);n=int(n*share*(1.35 if share==1 else 1));u=rng.beta(1.35,1.55,n);v=rng.uniform(-1,1,n);f=np.polyfit(np.linspace(0,1,4),at,3);on=lambda u:np.stack([np.polyval(f[:,k],u) for k in(0,1)],-1)
    c=on(u);t=on(u+.02)-on(u-.02);t/=np.linalg.norm(t,axis=1,keepdims=True);w=thick*(.62+.38*smooth(0,.16,u))*(1-.80*smooth(.45,1.,u));p=c+np.stack([-t[:,1],t[:,0]],1)*(v*w)[:,None]
    a=np.arctan2(t[:,1],t[:,0])+np.interp(u,[0,.12,.35,.7,1],[1.30,.95,.52,.20,.05])-v*.50*smooth(.05,.45,u)+rng.normal(0,.10+.35*mess,n);l=.01*long*(.62+.45*np.sin(np.pi*np.clip(u*1.05,0,1)))*rng.uniform(.65,1.15,n)
    s=np.linspace(0,1,8)[None];b=a[:,None]-(.45+.5*mess*rng.normal(0,1,(n,1)))*s;step=l[:,None]/7;X=p[:,None]+np.stack([np.cumsum(np.cos(b)*step,1),np.cumsum(np.sin(b)*step,1)],-1);return np.concatenate([p[:,None],X[:,:-1]],1)
def brow(s,name,rng):
    # the hairs drawn eight times as fine as the picture, on both sides
    from PIL import ImageDraw
    X=s.X;out=np.zeros((N,N));K=8
    for q in(1,-1):
        yy,xx=np.where((X[...,0]*q>.02)&(X[...,0]*q<.72)&(X[...,1]>7.22)&(X[...,1]<7.68)&(X[...,2]>.9)&s.P.on);x,y=X[yy,xx,0]*q,X[yy,xx,1];B=lambda x,y:np.stack([((x-.35)/.35)**i*((y-7.45)/.25)**j for i in range(7) for j in range(7-i)],-1)
        M=B(x,y);f=np.linalg.lstsq(M,np.stack([xx,yy],1).astype(float),rcond=None)[0];x0,y0,x1,y1=xx.min()-4,yy.min()-4,xx.max()+5,yy.max()+5;im=Image.new('L',((x1-x0)*K,(y1-y0)*K));d=ImageDraw.Draw(im)
        for h in browhairs(name,rng):
            p=B(h[:,0],h[:,1])@f;p=[tuple(e) for e in (p-[x0,y0]+.5)*K];d.line(p[:5],fill=255,width=3);d.line(p[3:],fill=255,width=2)
        out[y0:y1,x0:x1]=np.maximum(out[y0:y1,x0:x1],np.asarray(im,float).reshape(y1-y0,K,x1-x0,K).mean((1,3))/255)
    # the finest hairs between the drawn ones are only a tint
    return np.maximum(out,np.clip(blur(out,2.2)*1.15,0,.62))
# mix: photo skins; lines: whose fine detail and how strong; red, tired, freckle, mole, stubble 0..1; lips: their own colour
LOOK=dict(
 mum=dict(mix=dict(yf=.55,mf=.45),lines=dict(mf=1.1,yf=.4),red=.55,tired=.35,freckle=.05,lips='#b9776b',lipk=.5),
 dad=dict(mix=dict(mm=.7,om=.3),lines=dict(mm=.7,om=.75),red=.75,tired=.4,stubble=.55,hair='#6d665c',lips='#a9705f',lipk=.45),
 lena=dict(mix=dict(yf=.8,ym=.2),lines=dict(yf=1.),red=.7,tired=.1,freckle=.55,lips='#c07f74',lipk=.45),
 hannes=dict(mix=dict(mm=.35,om=.65),lines=dict(om=1.35),red=1.,tired=.6,stubble=.9,hair='#8b8279',lips='#a06a5b',lipk=.45,spots=.6),
 ilaria=dict(mix=dict(yf=.6,mf=.4),lines=dict(yf=.8,mf=.5),red=.35,tired=.35,lips='#ad5f55',lipk=.7),
 margit=dict(mix=dict(mf=.5,of=.5),lines=dict(of=1.1,mf=.3),red=.7,tired=.5,freckle=.1,lips='#ab7468',lipk=.4,spots=.7),
 davide=dict(mix=dict(ym=.4,mm=.6),lines=dict(mm=1.1,ym=.4),red=.5,tired=.4,stubble=1.,hair='#1d1613',lips='#a4685a',lipk=.45),
 gerard=dict(mix=dict(mm=.55,om=.45),lines=dict(om=1.,mm=.5),red=.8,tired=.6,stubble=.8,hair='#4a433e',lips='#9c6758',lipk=.45,spots=.3),
 marta=dict(mix=dict(yf=.7,mf=.3),lines=dict(yf=1.),red=.3,tired=.25,lips='#a9594f',lipk=.65),
 pip=dict(mix=dict(ym=.8,mm=.2),lines=dict(ym=1.1),red=.95,tired=.15,freckle=1.,stubble=.4,hair='#a5683a',lips='#c1857a',lipk=.45),
 morag=dict(mix=dict(yf=.6,mf=.4),lines=dict(mf=.9,yf=.4),red=.95,tired=.25,freckle=1.,lips='#bd7a70',lipk=.45),
 kenji=dict(mix=dict(ym=.7,mm=.3),lines=dict(ym=1.,mm=.2),red=.3,tired=.3,stubble=.35,hair='#1a1614',lips='#a96a5e',lipk=.45),
 dana=dict(mix=dict(yf=.6,ym=.4),lines=dict(yf=1.),red=.35,tired=.15,freckle=.25,lips='#9a5249',lipk=.6),
 corinne=dict(mix=dict(yf=.5,mf=.5),lines=dict(mf=1.,yf=.3),red=.3,tired=.3,lips='#a84a48',lipk=.85),
 gamper=dict(mix=dict(ym=1.),lines=dict(ym=1.),red=.8,tired=.1,freckle=.25,lips='#bf8276',lipk=.4),
 kid=dict(mix=dict(yf=.6,ym=.4),lines=dict(yf=.7),red=.85,tired=0,freckle=.3,lips='#c9857b',lipk=.45,tone='#e3b396'),
 boy=dict(mix=dict(ym=.9,mm=.1),lines=dict(ym=1.),red=.6,tired=.15,freckle=.1,stubble=.3,hair='#2c211b',lips='#b57a6d',lipk=.4,tone='#d9a27f'),
 girl=dict(mix=dict(yf=.9,ym=.1),lines=dict(yf=1.),red=.55,tired=.1,freckle=.15,lips='#bb7468',lipk=.5,tone='#d9a27f'))
def paint(name):
    s=sheet();L=LOOK[name];rng=np.random.default_rng(sum(map(ord,name))*7);X=s.X;z=X[...,2];w=np.array(list(L['mix'].values()));w=w/w.sum()
    a=sum(k*clean(n)[0] for n,k in zip(L['mix'],w));fine=1
    for n,k in L['lines'].items():fine=fine*clean(n)[1]**k
    lum=fine@LUM;fine=lum[...,None]**.8*(fine/lum[...,None])**1.1
    cheek=(spot(s,(.42,6.98,1.2),(.2,.25,.4))+spot(s,(.1,7.9,1.3),(.4,.2,.4)))*(s.scalp<.1)*(s.lip<.01);mean=(a*cheek[...,None]).sum((0,1))/cheek.sum()
    tone=hexa(L.get('tone') or cast.SKIN.get(name,'#e7b08e'));a=a/mean;a=np.exp(np.log(np.maximum(a,.03))*np.where(s.lip>.05,.6,.75)[...,None])   # calmer than the photo, then the broad colours of a living face
    red=L['red'];blood=(.9*spot(s,(.0,6.93,1.62),(.16,.16,.2))+.75*spot(s,(.40,6.92,1.25),(.22,.2,.4))+.5*spot(s,(0,6.33,1.45),(.2,.12,.3))+.9*smooth(.74,.80,abs(X[...,0]))*smooth(6.75,6.9,X[...,1])*smooth(7.65,7.5,X[...,1])*(z<.62)*(z>.0)+.35*spot(s,(.0,7.55,1.45),(.3,.1,.3)))
    blood=blood*(1+.55*fbm(X,7,3))+.10*fbm(X,11,5);a=a*np.exp(red*blood[...,None]*np.array([.10,-.24,-.20]))
    a=a*np.exp(.35*spot(s,(.0,7.85,1.35),(.6,.25,.5))[...,None]*np.array([.06,.05,-.04]))                                 # the forehead is paler and more yellow
    under=spot(s,(.27,7.10,1.35),(.17,.085,.3));a=a*np.exp(-(.10+.32*L['tired'])*under[...,None]*np.array([.75,1.0,.72]))
    lid=smooth(1.34,1.05,s.ball);a=a*np.exp(-lid[...,None]*np.array([.10,.24,.20]))
    a=a*np.exp(fbm(X,16,1)[...,None]*np.array([.030,.052,.050])+fbm(X,55,2)[...,None]*np.array([.028,.040,.042]))         # blotches of a few millimetres
    if s.lip.any():
        c=hexa(L['lips']);own=a/np.maximum((a*s.lip[...,None]).sum((0,1))/s.lip.sum(),1e-3);k=L['lipk'];lp=c*np.exp(np.log(np.maximum(own,.2))*.55)/1.
        mouth=lp*np.exp(-.22*smooth(6.60,6.70,X[...,1])[...,None]);a=a*tone;a=a*(1-s.lip[...,None]*(.45+.55*k))+mouth*(s.lip[...,None]*(.45+.55*k))
    a=a*fine
    if L.get('freckle'):
        f=L['freckle'];where=(spot(s,(.25,7.02,1.4),(.42,.30,.5))+.35*spot(s,(0,7.7,1.3),(.6,.45,.6)))*(s.scalp<.2)*(s.ball>1.25)*(1-s.lip)
        d=dots(s,rng,int(1500*f),where,lambda g,n:g.gamma(4,.11,n).clip(.18,1.1),lambda g,n:g.uniform(.15,.75,n)*(.55+.45*f));a=a*np.exp(-d[...,None]*np.array([.42,.80,1.05]))
    if L.get('spots'):d=dots(s,rng,int(60*L['spots']),(s.scalp<.5)*(s.ball>1.3)*(1-s.lip),lambda g,n:g.uniform(.8,2.6,n),lambda g,n:g.uniform(.1,.38,n),.5);a=a*np.exp(-d[...,None]*np.array([.5,.8,1.]))
    d=dots(s,rng,8,(s.scalp<.2)*(s.ball>1.5)*(1-s.lip)*(z>.2)*smooth(.12,.22,abs(X[...,0])),lambda g,n:g.uniform(.35,.85,n),lambda g,n:g.uniform(.5,1,n),.3);a=a*np.exp(-d[...,None]*np.array([.9,1.4,1.6]))
    if L.get('stubble'):
        k=L['stubble'];h=hexa(L['hair']);b=s.beard*(1-lid);a=a*np.exp(-.30*k*(1-.75*smooth(.02,.25,h@LUM))*b[...,None]*np.array([1.05,.85,.62]));d=bristles(s,rng,70+110*k,b*(.45+.55*smooth(-.5,.4,fbm(X,5,9))),.35+.55*k)*min(1,.35+.65*k);a=a*(1-d[...,None])+h*d[...,None]
    marks=brow(s,name,rng);a=a*np.exp(-.16*blur(marks,4)[...,None])
    edge=smooth(1.045,1.0,s.ball)[...,None];a=a*(1-.75*edge)+np.array([.55,.20,.16])*.75*edge                            # the wet rim and the inside of the lids
    a[~s.P.on]=a[s.P.on].mean(0)
    return a,fine,marks
def lines(name,fine,brows):
    # the relief that belongs to one person: age lines out of the photo, creases of lips and lids; 0.5 is flat, one step of 1/255 is 4 micrometres
    s=sheet();X=s.X;l=np.log(np.maximum(fine@LUM,.2));l=l-blur(l,7);h=np.clip(l,-.5,.25)*.55*(1-s.lip)*(s.ball>1.12)*(1-.9*s.scalp)*(.3+.7*smooth(.3,.8,X[...,2]))
    u=np.arctan2(X[...,0],.35)*150+2.2*noise(X,9,8);crease=(np.abs(np.sin(u*.5+1.7*noise(X,22,4)))**.6-.7)*(.6+.4*noise(X,30,6));h=h+.10*s.lip*crease
    fold=smooth(1.0,1.03,s.ball)*smooth(1.25,1.1,s.ball);h=h+.035*fold*np.sin(s.ball*230+6*noise(X,10,9))
    h=h+.05*brows;h[~s.P.on]=0
    return np.clip(.5+h,0,1)
def write(n):
    out=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../public/assets/');a,f,b=paint(n);im=Image.fromarray(np.clip(srgb(np.clip(a,0,1))*255+.5,0,255).astype('u1'));im.save(out+f'head-{n}.webp',quality=86,method=6)
    # the brows ride along as the see-through part of the relief: the game gives them the colour of the hair
    l=(lines(n,f,b)*255+.5).astype('u1');Image.fromarray(np.dstack([l,l,l,((1-.95*b)*255+.5).astype('u1')])).save(out+f'lines-{n}.webp',quality=82,alpha_quality=80,exact=True,method=6);print(n,os.path.getsize(out+f'head-{n}.webp')//1024,os.path.getsize(out+f'lines-{n}.webp')//1024,'KB',flush=True)
if __name__=='__main__':
    from multiprocessing import Pool
    names=sys.argv[1:] or list(LOOK)
    with Pool(min(4,len(names))) as p:p.map(write,names,1)
