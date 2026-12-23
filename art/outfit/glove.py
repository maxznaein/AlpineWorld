# The gloves: a hand, four fingers and a thumb as tubes along the bones of src/hands.js, half closed. python glove.py work-folder
# writes glove-sim.npz with low-glove.npz and lite-glove.npz; P holds (metres along, -1..1 around, which tube). One glove serves both hands.
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from pathlib import Path
from sheet import S,G
from shape import cubic
from rig import unit
AT=np.array([1.2,0,0]) # beside the skier, so that neither shades the other
# as in src/hands.js: side, height, length, half width of each finger; how far its joints turn, and where they lie
FINGERS=np.array([[.0290,-.050,.072,.0098],[.0098,-.053,.080,.0100],[-.0096,-.049,.074,.0095],[-.0278,-.040,.058,.0085]]);FULL=[1.45,1.70,1.10];JOINT=[0,.48,.77];CLOSED=.30;WRIST=.205
THUMB=np.array([[.004,.036,.017],[.024,.003,.042],[.043,-.018,.043],[.055,-.039,.035]])
#      y, half width, half depth, how far out the middle lies
PALM=[[.106,.0372,.0350,0],[.086,.0355,.0335,0],[.066,.0345,.0318,0],[.050,.0338,.0300,0],[.036,.0350,.0285,0],[.020,.0385,.0272,0],[.000,.0428,.0262,0],[-.020,.0450,.0250,0],[-.040,.0450,.0232,.0005],[-.050,.0432,.0205,.0015],[-.057,.0390,.0150,.0025],[-.0610,.0310,.0060,.0030]]
def bone(i,c=CLOSED,j=None):
    """where the joints of finger i lie and how far each is turned"""
    Q,y,L,_=FINGERS[i];at=np.array([0,y,Q*1.06]);a=0;out=[]
    for k,(f,l) in enumerate(zip(FULL,(.48,.29,.23))):
        a+=c*f;out.append((np.array([[np.cos(a),-np.sin(a),0],[np.sin(a),np.cos(a),0],[0,0,1.]]),at.copy()));at=at+l*L*np.array([np.sin(a),-np.cos(a),0])
    return out
def thumb_bones(c=THUMB):
    out=[]
    for a,b in zip(c[:-1],c[1:]):d=unit(b-a);x=unit(np.array([1.,0,0])-d*d[0]);out.append((np.stack([x,-d,np.cross(x,-d)],1),a.copy()))
    return out
def bones():
    """name -> (turn, place) of the bones of one hand as the glove is made"""
    out={'hand':(np.eye(3),np.zeros(3)),'palm':(np.eye(3),np.zeros(3))}
    for i,n in enumerate(('index','middle','ring','little')):out.update({f'{n}{j}':b for j,b in enumerate(bone(i))})
    out.update({f'thumb{j}':b for j,b in enumerate(thumb_bones())});return {k:(R,p+AT) for k,(R,p) in out.items()}
NAMES=list(bones());TIP=.009 # how much longer than the finger its cover is
def super_(t,e):
    c,s=np.cos(t),np.sin(t);return np.sign(c)*np.abs(c)**(2/e),np.sign(s)*np.abs(s)**(2/e)
def pad(u,cuts,w=.0042):
    """0 at the joints, 1 between them"""
    k=np.ones_like(u)
    for c in cuts:k=k*S(.0012,w,np.abs(u-c))
    return k
def cap(u,L,r):return np.sqrt(np.clip(1-np.clip((u-(L-r))/r,0,1)**2,.0009,1))
def finger(i,u,t,fine):
    """a point on finger i: u metres along it, t round it from the palm's side"""
    Q,y,L,r=FINGERS[i];L=L+TIP;j=[k*FINGERS[i][2] for k in JOINT];sample=np.linspace(-.02,L,400);bend=sum(CLOSED*f*S(-.009,.009,sample-q) for f,q in zip(FULL,j));du=sample[1]-sample[0]
    P=np.concatenate([[0],np.cumsum((np.sin(bend[1:])+np.sin(bend[:-1]))/2*du)]);Y=-np.concatenate([[0],np.cumsum((np.cos(bend[1:])+np.cos(bend[:-1]))/2*du)]);zero=np.interp(0,sample,P),np.interp(0,sample,Y);P,Y=P-zero[0],Y-zero[1]+y
    a,p,h=(np.interp(u,sample,k) for k in (bend,P,Y));c,s=super_(t,2.5);tip=cap(u,L,r*1.25);k=1-.10*u/L;out=S(.1,-.5,np.cos(t));w=r*1.03*k;d=r*1.06*k
    if fine:
        # padding stands out on the back between the joints, the leather creases inside them
        q=pad(u,j[1:]+[-.004]);d=d+out*(.0019*q-.0007*(1-q))+(1-out)*(.0006*q-.0010*G(u-j[1],.0022)-.0010*G(u-j[2],.0022));w=w+.0004*q
    else:d=d+out*.0012
    n=c*d*tip;return np.stack([p+n*np.cos(a),h+n*np.sin(a),np.broadcast_to(Q*1.06+s*w*tip,u.shape)],-1)
def thumb(u,t,fine):
    k=np.linspace(0,1,200);n=np.minimum(k*3,2.999);z=n.astype(int);c=THUMB[z]+(THUMB[z+1]-THUMB[z])*(n-z)[:,None]
    for _ in range(14):c[1:-1]=(c[:-2]+2*c[1:-1]+c[2:])/4
    long=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(c,axis=0),axis=1))]);c=np.concatenate([c,c[-1:]+unit(c[-1]-c[-2])[None]*.006]);long=np.append(long,long[-1]+.006);L=long[-1];d=unit(np.gradient(c,long,axis=0));C=np.stack([np.interp(u,long,c[:,q]) for q in range(3)],-1);D=unit(np.stack([np.interp(u,long,d[:,q]) for q in range(3)],-1))
    x=unit(np.array([1.,0,0])-D*D[...,:1]);b=np.cross(D,x);co,s=super_(t,2.4);r=.0142-.028*u*.8+.0004;r=np.maximum(r,.0112);tip=cap(u,L,.0135);j=[.046,.075];out=S(.1,-.5,np.cos(t))*0+S(-.2,.6,np.sin(t))
    if fine:q=pad(u,j);r=r+out*.0016*q-.0009*(1-out)*(G(u-j[0],.0024)+G(u-j[1],.0024))
    else:r=r+out*.0010
    return C+x*(co*r*tip)[...,None]+b*(s*r*tip)[...,None],L
def palm(y,t,fine):
    w,d,m=np.moveaxis(cubic(sorted(PALM),y),-1,0);c,s=super_(t,2.7);C,Sn=np.cos(t),np.sin(t);x=c*d+m;z=s*w
    x=x+np.maximum(0,C)*(.0075*np.exp(-((y-.018)/.026)**2-((Sn-.62)/.45)**2)+.0035*np.exp(-((y-.008)/.035)**2-((Sn+.8)/.35)**2)-.0030*np.exp(-((y+.014)/.025)**2-(Sn/.4)**2))
    if fine:
        back=S(-.15,-.45,C)
        # a guard over the knuckles, cloth that gathers at the wrist
        g=S(.0035,-.0035,np.maximum(np.abs(y+.040)-.0165,np.abs(z)-.036));x=x-back*g*.0030;fold=np.exp(-((y-.058)/.013)**2);x=x+c*fold*.0011*np.sin(y*820+np.sin(t*3)*1.3);z=z+s*fold*.0011*np.sin(y*820+np.sin(t*3)*1.3)
    return np.stack([x,y,z],-1)
class Tubes:
    def __init__(self):self.v=[];self.q=[];self.P=[];self.lab=[];self.n=0
    def add(self,f,long,m,kind,turn=0.,open_=False):
        """rings of m points at the places `long`; a cap at the end"""
        long=np.asarray(long,float);u,t=np.meshgrid(long,(np.arange(m+1)/m*2-1)*np.pi+turn,indexing='ij');p=f(u,t);k=len(long);j=np.arange(k*(m+1)).reshape(k,m+1);q=np.stack([j[:-1,:-1],j[:-1,1:],j[1:,1:],j[1:,:-1]],-1).reshape(-1,4)
        lab=2*kind+(0 if open_ else 1)*(np.abs((np.arange(m)+.5)/m*2-1)<.5).astype(int);self.v.append(p.reshape(-1,3));self.P.append(np.stack([u,(t-turn)/np.pi,np.full(u.shape,kind*1.)],-1).reshape(-1,3));self.q.append(q+self.n);self.lab.append(np.tile(lab,k-1));self.n+=p.size//3
    def done(self):
        """one point where a tube closes on itself"""
        v,q,P,lab=(np.concatenate(x) for x in (self.v,self.q,self.P,self.lab));return v+AT,q,P,lab
def make(level):
    fine=level=='fine';T=Tubes();n=dict(fine=(230,176),low=(0,18),lite=(0,10))[level]
    ys=np.linspace(.106,-.0610,230) if fine else dict(low=[.104,.084,.066,.052,.036,.018,-.002,-.022,-.040,-.050,-.057,-.0610],lite=[.100,.060,.036,.006,-.030,-.051,-.0605])[level]
    T.add(lambda u,t:palm(u,t,fine),ys,n[1],0)
    for i in range(4):
        L=FINGERS[i][2];j=[.48*L,.77*L];end=L+TIP;us=np.linspace(-.012,end,120) if fine else dict(low=[-.012,-.001,.010,j[0]-.0075,j[0],j[0]+.0075,j[1]-.0065,j[1],j[1]+.0065,end-.0075,end-.0028,end],lite=[-.010,.006,j[0]-.007,j[0]+.007,j[1],end-.007,end])[level]
        T.add(lambda u,t,i=i:finger(i,u,t,fine),us,dict(fine=72,low=8,lite=6)[level],i+1,turn=0 if level!='low' else np.pi/8)
    L=thumb(np.zeros((1,1)),np.zeros((1,1)),fine)[1];us=np.linspace(0,L,130) if fine else dict(low=[0,.016,.032,.042,.050,.060,.070,.079,L-.010,L-.004,L],lite=[.004,.036,.050,.070,L-.009,L])[level]
    T.add(lambda u,t:thumb(u,t,fine)[0],us,dict(fine=80,low=9,lite=6)[level],5)
    # a strap round the wrist, and its end that sticks to the back of the hand
    def band(lo,hi,half,thick,lift):
        def f(u,t):
            q=u/WRIST;k=np.interp((t/np.pi+1)/2,[0,.06,.12,.30,.5,.70,.88,.94,1],[-1,-1,-.93,-.4,0,.4,.93,1,1]);h=np.interp((t/np.pi+1)/2,[0,.08,.14,.30,.70,.86,.92,1],[-.4,.55,1,1.1,1.1,1,.55,-.4])*thick+lift;a=lo+(hi-lo)*q;p=palm(.041+half*k,a,False);m=palm(np.full_like(k,.041),a,False);n=unit((p-[0,1,0]*p)*[1/.0285**2,0,1/.036**2]);return p+n*h[...,None]
        return f
    m=dict(fine=40,low=5,lite=3)[level];T.add(band(-np.pi,np.pi,.0125,.0024,.0002),np.linspace(0,WRIST,dict(fine=240,low=19,lite=11)[level]),m,6,open_=True);T.add(band(np.pi*.72,np.pi*1.30,.0100,.0022,.0026),np.linspace(0,WRIST,dict(fine=90,low=7,lite=4)[level]),m,7,open_=True);return T.done()
def weights(F,P):
    """which bones of one hand carry the points: P as above"""
    u,_,kind=P.T;kind=np.round(kind).astype(int);W=np.zeros((len(F),len(NAMES)));y=F[:,1]-AT[1];h=S(-.015,.055,y);on=(kind==0)|(kind>5);W[on,0]=h[on];W[on,1]=1-h[on]
    for i in range(4):
        on=kind==i+1;L=FINGERS[i][2];k=[S(-.0075,.0075,u-q*L) for q in JOINT];b=2+3*i
        for j,w in enumerate((1-k[0],k[0]*(1-k[1]),k[1]*(1-k[2]),k[2])):W[on,(1 if j==0 else b+j-1)]+=w[on]
    on=kind==5;k=[S(-.010,.010,u-q) for q in (.046,.075)]
    for j,w in enumerate((1-k[0],k[0]*(1-k[1]),k[1])):W[on,14+j]=w[on]
    # its root stays with the hand
    r=S(.020,.0,u)*on;W[:,1]+=r;W[on,14]-=r[on];return W
if __name__=='__main__':
    work=Path(sys.argv[1])
    for k in ('fine','low','lite'):
        v,q,P,lab=make(k)
        if k=='fine':np.savez(work/'glove-sim.npz',F=v,f=q,A=v,B=v,P=P)
        else:np.savez(work/f'{k}-glove.npz',v=v,f=q,lab=lab,sim='glove',scale=1.45,P=P,paint=np.where(lab//2>5,3,-1))
        print('glove',k,len(q))
