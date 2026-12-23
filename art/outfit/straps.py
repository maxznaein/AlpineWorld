# The pack's harness and the goggles with their strap: bands and frames swept along lines. python straps.py work-folder
# writes harness-sim.npz and goggles-sim.npz with their low- and lite- meshes; P holds (metres along, -1..1 across, which band)
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from pathlib import Path
import rig,shape,stuff
from shape import curve
from stuff import HEAD,S
fr=rig.frames(rig.POSES['A'],rig.frames(rig.POSES['F']));unit=rig.unit
WEB,PAD,BUCKLE,FRAME,BAND,CLIP=range(6)
FLAT=[(-1,-.6),(-1,.75),(-.94,1),(0,1.12),(.94,1),(1,.75),(1,-.6)]
def gradient(f,p,e=1e-3):return np.stack([f(p+np.eye(3)[k]*e)-f(p-np.eye(3)[k]*e) for k in range(3)],-1)/(2*e)
def onto(f,p,d,steps=12):
    """the point nearest to p where f is d"""
    for _ in range(steps):g=gradient(f,p);p=p-g*((f(p)-d)/np.maximum((g*g).sum(-1),.2))[...,None]
    return p
class Bands:
    """collects swept pieces in three finenesses"""
    def __init__(self):self.out={k:[[],[],[],[],[]] for k in ('fine','low','lite')};self.n={k:0 for k in self.out};self.lab=0
    def sweep(self,line,normal,width,thick,kind,paint,steps,profile=FLAT,closed=False,caps=True,cut=1):
        """line, normal: functions of 0..1; width and thick (half width, thickness): numbers or functions; steps: pieces along for low and lite"""
        w=width if callable(width) else (lambda t:np.full(len(t),width));h=thick if callable(thick) else (lambda t:np.full(len(t),thick));pr=np.array(profile,float);key=np.linspace(0,1,len(pr))
        for level,(n,m) in dict(fine=(max(120,steps[0]*8),25),low=(steps[0],5),lite=(steps[1],4 if steps[1]<steps[0] else 5)).items():
            if n==0:continue
            t=np.linspace(0,1,n+1);c=line(t);T=unit(np.gradient(line(np.linspace(0,1,2001)),axis=0)[np.round(t*2000).astype(int)]);N=normal(t,c);N=unit(N-T*(N*T).sum(1)[:,None]);B=np.cross(T,N)
            # the few points across keep the corners of the band
            k=np.linspace(0,1,m) if m>5 else np.array([0,.27,.5,.73,1.]) if m==5 else np.array([0,.27,.73,1.]);pk=np.stack([np.interp(k,key,pr[:,0]),np.interp(k,key,pr[:,1])],1)
            v=c[:,None]+B[:,None]*(pk[None,:,:1]*w(t)[:,None,None])+N[:,None]*(pk[None,:,1:]*h(t)[:,None,None]);long=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(c,axis=0),axis=1))]);P=np.stack(np.broadcast_arrays(long[:,None],pk[None,:,0],np.full((1,1),kind*1.)),-1)
            i=np.arange(n)[:,None]*m+np.arange(m-1)[None];q=np.stack([i,i+m,i+m+1,i+1],-1).reshape(-1,4)[:,::-1];lab=self.lab+(np.arange(n)*cut//n).repeat(m-1);v=v.reshape(-1,3);P=P.reshape(-1,3)
            if caps and not closed:
                for end,row in ((0,np.arange(m)),(1,np.arange(m)+n*m)):
                    # a flat end, folded down from the last row
                    a=len(v);v=np.concatenate([v,v[row]-N[end*n]*h(t)[end*n]*1.2+(T[end*n]*(.4 if end else -.4)*h(t)[end*n])]);P=np.concatenate([P,P[row]]);j=np.arange(m-1);e=np.stack([row[j],row[j+1],a+j+1,a+j],1);q=np.concatenate([q,e if end else e[:,::-1]]);lab=np.concatenate([lab,np.full(m-1,lab[-1] if end else lab[0])])
            o=self.out[level];b=self.n[level];o[0].append(v);o[1].append(q+b);o[2].append(P);o[3].append(lab);o[4].append(np.full(len(q),paint));self.n[level]+=len(v)
        self.lab+=cut
    def write(self,work,name,at=0.,scale=1.):
        for level,(v,q,P,lab,paint) in self.out.items():
            v,q,P,lab,paint=(np.concatenate(x) for x in (v,q,P,lab,paint));v=v+at
            if level=='fine':np.savez(work/f'{name}-sim.npz',F=v,f=q,A=v,B=v,P=P)
            else:np.savez(work/f'{level}-{name}.npz',v=v,f=q,lab=lab,sim=name,scale=scale,paint=paint)
            print(name,level,len(q))
def block(b,at,along,up,size,kind,steps=(3,2)):
    """a small rounded box: half length, half width, height"""
    at,along,up=(np.asarray(x,float) for x in (at,along,up));a=unit(along);l,w,h=size;line=lambda t:at+a*((t*2-1)*l)[:,None];b.sweep(line,lambda t,c:np.tile(up,(len(t),1)),w,h,kind,BLACK,steps)
BLACK,DARK=3,3 # numbers of the paints in src/outfit.js
def harness(work):
    b=Bands();body=lambda p:shape.body(p,fr);out=lambda t,c:gradient(body,c)
    for s in (-1,1):
        c=curve(np.array(shape.STRAP)*[s,1,1.],400);long=np.linspace(0,1,400);d=body(c);need=np.where(long<.16,d+(.0085-d)*S(0,.16,long),.0085);c=onto(body,c,need);c=np.stack([np.convolve(np.pad(c[:,k],12,'edge'),np.ones(25)/25,'valid') for k in range(3)],1);total=np.linalg.norm(np.diff(c,axis=0),axis=1).sum();k=lambda t,c=c:np.stack([np.interp(t,long,c[:,j]) for j in range(3)],1)
        end=.50;pad=lambda t:.0265-.0085*S(.72,1.,t)-.002*S(.2,0,t);b.sweep(lambda t,k=k:k(t*end),out,pad,lambda t:.0095-.003*S(.85,1,t),PAD,BLACK,(26,10),cut=2);b.sweep(lambda t,k=k:k(end-.03+t*(1.03-end)*.97),out,.0095,.0030,WEB,BLACK,(16,6))
        at=k(np.array([end+.005]));n=out(None,at);block(b,at[0]+unit(n[0])*.002,(k(np.array([end+.02]))-at)[0],n[0],(.016,.0150,.0075),BUCKLE)
        print('strap',round(total,2),'m')
    # the belt, wide at the hips and a web in front
    def ring(t):
        a=np.radians(-128+256*t);y=.045;d=np.stack([np.sin(a),np.zeros_like(a),-np.cos(a)],1);lo,hi=np.full(len(t),.05),np.full(len(t),.30);o=np.array([0,y,.012])
        for _ in range(26):m=(lo+hi)/2;f=body(o+d*m[:,None])<.0205;lo,hi=np.where(f,m,lo),np.where(f,hi,m)
        return o+d*((lo+hi)/2)[:,None]
    b.sweep(ring,out,lambda t:.0130+.0205*S(.80,.95,np.abs(t*2-1)),lambda t:.0032+.0045*S(.80,.92,np.abs(t*2-1)),WEB,BLACK,(36,16),cut=2);f=ring(np.array([.5]));block(b,f[0]+[0,0,-.001],(1,0,0),(0,.05,-1),(.029,.0185,.0105),BUCKLE)
    # the strap across the chest lies on the cloth, whichever way that hangs
    co=np.load(work/'coat-h-sim.npz');xs=np.linspace(-.118,.118,60);y=.352;z=[]
    for x in xs:
        near=[q[(np.abs(q[:,0]-x)<.010)&(np.abs(q[:,1]-y)<.011)&(q[:,2]<0)][:,2].min() for q in (co['A'],co['B'])];z.append(min(near))
    z=np.array(z);z=np.minimum(z,np.interp(xs,[-.118,0,.118],[z[0],z.min()+.004,z[-1]]));z=np.convolve(np.pad(z,6,'edge'),np.ones(13)/13,'valid');line=lambda t:np.stack([np.interp(t,np.linspace(0,1,60),xs),np.full(len(t),y)-.004*np.sin(t*np.pi),np.interp(t,np.linspace(0,1,60),z)],1)
    b.sweep(line,lambda t,c:np.tile([0,.08,-1.],(len(t),1)),.0088,.0024,WEB,BLACK,(12,6));f=line(np.array([.56]));block(b,f[0],(1,0,.0),(0,.08,-1),(.0165,.0125,.0075),BUCKLE)
    b.write(work,'harness',0.,.95)
def goggles(work):
    b=Bands();dome=stuff.dome
    # the lens as src/rider.js shield() shapes it, and its outline
    def lens(t,v):
        r=np.abs(t);edge=np.where(r>.84,np.sqrt(np.maximum(.02,1-((r-.84)/.16)**2)),1);return np.stack([.103*np.sin(t*1.16),.009+.039*edge*(2*v-1)+.016*(1-v)*np.exp(-t*t*19),-.109*np.cos(t*1.014)-.018+(.009*v*v-.006*v)-.005*np.sin(v*np.pi)],-1)
    t=np.linspace(-1,1,160);c=np.concatenate([lens(t,np.ones(160)),lens(np.ones(8),np.linspace(1,0,8)),lens(t[::-1],np.zeros(160)),lens(-np.ones(8),np.linspace(0,1,8))]);l=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(np.concatenate([c,c[:1]]),axis=0),axis=1))]);u=np.linspace(0,l[-1],401)[:-1];c=np.stack([np.interp(u,l,np.append(c[:,k],c[0,k])) for k in range(3)],1)
    for _ in range(60):c=(c*2+np.roll(c,1,0)+np.roll(c,-1,0))/4
    c=np.concatenate([c,c[:1]]);long=np.linspace(0,1,401);line=lambda t:np.stack([np.interp(t%1.0000001,long,c[:,k]) for k in range(3)],1)
    def forward(t,p):
        n=p-np.array([0,.009,.010]);n[:,1]*=.15;return n
    rim=[(-.0050,-.0010),(-.0050,.0024),(-.0032,.0042),(.0010,.0050),(.0052,.0040),(.0080,.0004),(.0090,-.0060),(.0088,-.0150),(.0070,-.0280)];sign=-1
    RIM=[(x/.009*sign,y/.005) for x,y in rim]
    b.sweep(line,forward,.009,.005,FRAME,GOGGLE,(64,30),RIM,closed=True,cut=2)
    # the strap round the helmet
    a0=np.radians(-34)
    def around(t):
        a=a0+(np.pi-2*a0)*t;y=.009+.016*np.sin(np.clip(a,0,np.pi))**1.5;d=np.stack([np.cos(a),np.zeros_like(a),np.sin(a)],1);o=np.stack([np.zeros_like(a),y,np.full_like(a,.012)],1);r=np.full(len(t),.12)
        for _ in range(20):r=r-(dome(o+d*r[:,None])-.0030)*.9
        p=o+d*r[:,None];ends=S(.10,.0,np.minimum(t,1-t));p[:,0]-=np.sign(p[:,0])*ends*.006;return p
    b.sweep(around,lambda t,c:gradient(dome,c),lambda t:.0195-.006*S(.05,.0,np.minimum(t,1-t)),.0022,BAND,STRAP,(40,18),cut=2)
    for t,size in ((.5,(.013,.024,.0062)),(.27,(.0045,.0215,.0045)),(.73,(.0045,.0215,.0045))):p=around(np.array([t]));q=around(np.array([t+.004]));block(b,p[0],(q-p)[0],gradient(dome,p)[0],size,CLIP)
    # arms from the frame to the strap, and the strap under the chin
    for s in (-1,1):p=np.array([s*.0985,.0085,-.0690]);block(b,p,(0,0,1),(s,0,-.25),(.0135,.0150,.0055),CLIP,(4,2))
    chin=curve([(-.088,-.070,-.006),(-.078,-.094,-.020),(-.050,-.114,-.047),(0,-.121,-.067),(.050,-.114,-.047),(.078,-.094,-.020),(.088,-.070,-.006)],200);long2=np.linspace(0,1,200)
    b.sweep(lambda t:np.stack([np.interp(t,long2,chin[:,k]) for k in range(3)],1),lambda t,c:c-np.array([0,-.03,0]),.0075,.0022,WEB,BLACK,(18,8))
    b.write(work,'goggles',HEAD,1.15)
GOGGLE,STRAP=5,6
if __name__=='__main__':
    w=Path(sys.argv[1]);harness(w);goggles(w)
