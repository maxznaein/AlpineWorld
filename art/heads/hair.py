# Grooms every hairdo as several hundred locks (cards): each starts on the scalp and grows step by step the way it is combed, over the skull,
# over the locks below it and down onto the shoulders. All in the game's head frame, metres, face toward +z. build.py stores hair.npz in heads.bin.
#   python art/heads/hair.py [names]
import os,sys
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import numpy as np,mh,build,subd
from place import smooth
from skin import Sheet,noise,browhairs,BROW
unit=lambda v:v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9)
V3=lambda x,y,z:np.stack(np.broadcast_arrays(x,y,z),-1).astype(float)
UP=np.array([0,1.,0]);LO=np.array([-.15,-.22,-.19]);CELL=.006;DIM=np.array([51,66,62])
mesh=None
class Skull:
    def __init__(s,name,bald=0,woman=False):
        global mesh
        m=mesh=mesh or build.Mesh();(c,),(s.eyes,)=build.all_shapes(m,[name]);nf=m.nf;s.p=m.table(c)[:nf];al=np.arange(m.n);al[nf:nf+len(m.twin)]=m.twin;s.t=subd.tris(al[m.quads['skin']]);s.n=subd.normals(s.p,s.t)
        up=lambda d:m.table(np.concatenate([d[m.ids],np.zeros((8,)+d.shape[1:])]))[:nf];b=s.b=up(build.V);x,y,z=abs(b[:,0]),b[:,1],b[:,2]
        ear=up(sum(np.linalg.norm(mh.target(k+'-ear-wing-incr'),axis=1) for k in 'lr'));s.ear=ear>.12*ear.max()
        s.line=Sheet.hairline(x,y,z)-bald*(smooth(.2,1.0,z)*(.28+.35*smooth(.05,.35,x)))
        s.scalp=smooth(-.01,.08,s.line)*~s.ear
        if woman:s.scalp*=1-smooth(.36,.46,z)*smooth(7.46,7.30,y);s.line=np.where((y<7.36)&(z>.42),-1,s.line)
        s.out=(b[:,1]>5.6)&~((x<.36)&(z>.2)&(z<1.44)&(y>6.2)&(y<6.98));s.fields={}
    def field(s,ears):
        # in every cell round the head: how high over the skin, and which way is up from it
        if ears not in s.fields:
            q=np.where(s.out&(ears|~s.ear))[0];P=s.p[q].astype('f4');g=(np.stack(np.meshgrid(*[np.arange(d) for d in DIM],indexing='ij'),-1)*CELL+LO).reshape(-1,3).astype('f4');pp=(P*P).sum(1);i=np.concatenate([q[np.argmin(pp-2*(a@P.T),1)] for a in np.array_split(g,60)])
            n=s.n[i];h=((g-s.p[i])*n).sum(1).reshape(DIM);far=np.linalg.norm(g-s.p[i],axis=1).reshape(DIM);n=n.reshape(*DIM,3)
            for _ in range(2):
                for a in range(3):n=(np.roll(n,1,a)+2*n+np.roll(n,-1,a))/4
            s.fields[ears]=np.concatenate([n,h[...,None],far[...,None]],-1)
        return s.fields[ears]
    def near(s,x,ears=False):
        F=s.field(ears);g=((x-LO)/CELL).clip(0,DIM-1.001);i=g.astype(int);u=g-i;o=0
        for k in range(8):
            c=np.array([k&1,k>>1&1,k>>2&1]);j=i+c;o=o+F[j[...,0],j[...,1],j[...,2]]*np.prod(np.where(c,u,1-u),-1)[...,None]
        return unit(o[...,:3]),o[...,3],o[...,4]+np.linalg.norm(x-(x.clip(LO,LO+CELL*(DIM-1))),axis=-1)
    def of(s,p,v):return v[np.argmin(((p[:,None].astype('f4')-s.p[None].astype('f4'))**2).sum(2),1)]   # what the nearest point of the skin knows
    def roots(s,n,rng,where):
        # evenly strewn: many candidates, each kept only where no kept one is near
        a,b,c=[s.p[s.t[:,k]] for k in range(3)];w=where[s.t].mean(1)*np.linalg.norm(np.cross(b-a,c-a),axis=1);i=np.searchsorted(np.cumsum(w),rng.random(n*16)*w.sum()).clip(0,len(w)-1);u,v=rng.random((2,len(i)));f=u+v>1;u,v=np.where(f,1-u,u),np.where(f,1-v,v)
        p=a[i]*(1-u-v)[:,None]+b[i]*u[:,None]+c[i]*v[:,None];r=np.sqrt(w.sum()/2/n)*.95;out=np.empty((n,3));k=0
        while k<n:
            for x in p:
                if k==n:break
                if k==0 or (((out[:k]-x)**2).sum(1)>r*r).all():out[k]=x;k+=1
            r*=.85
        return out
def shoulders(x):
    # hair lies on the collar and the shoulders instead of going through them
    c=np.array([0,-.300,-.040]);r=np.array([.215,.128,.112]);d=(x-c)/r;l=np.linalg.norm(d,axis=-1,keepdims=True);x=np.where(l<1,c+d/np.maximum(l,1e-6)*r,x)
    y=x[...,1];k=smooth(-.10,-.125,y);q=np.hypot(x[...,0],x[...,2]+.036);f=np.where((q>.068)&(q<.086*k),.086*k/np.maximum(q,1e-6),1);return np.stack([x[...,0]*f,y,(x[...,2]+.036)*f-.036],-1)
def soft(X,n):
    for _ in range(n):X=np.concatenate([X[:,:1],(X[:,:-2]+2*X[:,1:-1]+X[:,2:])/4,X[:,-1:]],1)
    return X
def grow(s,p,comb,rng,length=.05,lift=.004,K=6,steps=24,stiff=.55,fall=0.,mess=.1,clump=.3,wave=0.,curl=14,end=None,goal=None,ears=False,u=None):
    # comb(x,root,m,u): the wanted way at x, where m points off the skin and u is the lock's own luck. A lock ends after `length`, at the height `end` or at the point `goal`.
    n=len(p);u=rng.random(n) if u is None else u;m,_,_=s.near(p,ears);x=p-m*.001;root=p.copy();L=np.broadcast_to(length,n)*rng.uniform(.88,1.10,n);H=np.broadcast_to(lift,n).astype(float);ds=(L/steps)[:,None];d=unit(unit(comb(x,root,m,u))+m*.55);path=[x]
    odd=np.stack([noise(root,34,a)+.6*noise(root+a,70,a+5) for a in range(3)],1);odd2=np.stack([noise(root+3,26,a+11) for a in range(3)],1)
    for j in range(steps):
        t=(j+1)/steps;m,h,far=s.near(x,ears);w=unit(comb(x,root,m,u))+mess*(odd+t*odd2);close=smooth(.034,.014,far)[:,None];w=unit(w-m*(w*m).sum(1,keepdims=True)*close)
        want=H*smooth(0,min(.5,.012/L.max()*4),t);w=w+m*np.clip((want-h)[:,None]/(ds*5),-.7,1.1)*close-UP*fall*(.4+t);d=unit(d*stiff+unit(w)*(1-stiff));x=x+d*ds;m,h,far=s.near(x,ears);x=shoulders(x+m*(np.maximum(0,np.minimum(H*.4,.0025)+.0006-h)*(far<.02))[:,None]);path.append(x)
    P=soft(np.stack(path,1),4);m,h,far=s.near(P,ears);P[:,1:]+=(m*np.maximum(0,.0009-h)[...,None]*(far<.02)[...,None])[:,1:]
    # where it ends
    a=np.concatenate([np.zeros((n,1)),np.cumsum(np.linalg.norm(np.diff(P,axis=1),axis=2),1)],1);stop=a[:,-1].copy()
    if end is not None or goal is not None:
        k=P[...,1]<np.broadcast_to(end,n)[:,None] if goal is None else np.linalg.norm(P-goal,axis=2)<.012;k[:,:3]=False;f=np.where(k.any(1),k.argmax(1),steps);stop=a[np.arange(n),f]
        if goal is not None:stop=np.where(k.any(1),stop,a[np.arange(n),np.linalg.norm(P-goal,axis=2).argmin(1)])
    even=np.linspace(0,1,K);e=unit(np.diff(P,axis=1));e=np.concatenate([np.zeros((n,1)),np.arccos(np.clip((e[:,1:]*e[:,:-1]).sum(2),-1,1)),np.zeros((n,1))],1);t=np.empty((n,K))
    for i in range(n):
        c=np.concatenate([[0],np.cumsum(np.diff(a[i])/a[i,-1]+.22*(e[i,1:]+e[i,:-1])/2*(a[i,1:]<=stop[i]+1e-9))]);t[i]=np.interp(np.interp(stop[i],a[i],c)*even,c,a[i])   # points lie closest where a lock bends most
    X=np.stack([[np.interp(t[i],a[i],P[i,:,c]) for c in range(3)] for i in range(n)]).transpose(0,2,1);T=(t/stop[:,None])[...,None]
    if goal is not None:X=X+(goal-X)*(smooth(.8,1,T)*.6)
    if clump:
        # neighbours join into tufts toward their ends
        c=root[rng.permutation(n)[:max(1,n//5)]];g=np.argmin(((root[:,None]-c[None])**2).sum(2),1);mid=np.stack([X[g==k].mean(0) if (g==k).any() else X[0] for k in range(len(c))]);far=np.linalg.norm(X[:,-1]-mid[g][:,-1],axis=1)<.05;X=X+(mid[g]-X)*(clump*far[:,None,None]*smooth(.2,1,T))
    N,_,_=s.near(X,ears)
    if wave:
        a=u*1.5+noise(root,24,3)*4;q=stop[:,None]*T[...,0];side=unit(np.cross(np.gradient(X,axis=1),N));o=wave*np.sin(q*curl*2*np.pi+a[:,None])*smooth(.15,.6,T[...,0]);X=X+side*o[...,None]+N*(o*.5)[...,None]
    X[:,1:]=shoulders(X[:,1:]);return X,N
def lock(X,N,rng,wide,tiles,deep,on=None):
    n=len(X);return X,N,wide*.001*rng.uniform(.8,1.2,n),rng.integers(tiles[0],tiles[1]+1,n),np.broadcast_to(deep,n),np.full(n,65535) if on is None else on
def layers(s,rng,plan,comb,length,lift,where=1.,**k):
    # plan: locks, width in mm, tiles from-to, share of the lift, share of the length, how deep it lies (0 under the others, 1 on top)
    o=[]
    for n,wide,t,up,long,deep in plan:p=s.roots(n,rng,s.scalp*where*(1 if deep>.9 else smooth(.02,.10,s.line)));X,N=grow(s,p,comb,rng,length(p)*long,lift(p)*up,**k);o.append(lock(X,N,rng,wide,t,deep))
    return o
def rim(s,rng,n,comb,long,wide=5,where=1.,tiles=(5,6),**k):
    # the fine short hairs along the edge, so the hair does not start like a wig
    w=smooth(-.05,.0,s.line)*smooth(.14,.05,s.line)*(s.b[:,1]>6.9)*~s.ear*where;p=s.roots(n,rng,w);X,N=grow(s,p,comb,rng,long,.0015,**{'K':5,'mess':.35,'clump':.2,'steps':10,**k});return [lock(X,N,rng,wide,tiles,.8)]
def frizz(s,rng,n,long=.05,lift=.012):
    # a few hairs that go their own way over the others
    p=s.roots(n,rng,s.scalp);w=unit(rng.normal(0,1,(n,3)));X,N=grow(s,p,lambda x,r,m,u:w+V3(0,-.5,-.6),rng,rng.uniform(.5,1.2,n)*long,lift*rng.uniform(.5,1.1,n),K=6,steps=12,mess=.4,clump=0);return [lock(X,N,rng,6,(7,7),1.)]
def bundle(rng,C,R,n,wide,tiles,twist=.0,wave=0.,K=10,deep=None):
    # a tail: locks round a curve C (points), as thick as R (per point)
    t=np.linspace(0,1,K);u=np.linspace(0,1,len(C));C=soft(np.stack([np.interp(np.linspace(0,1,41),u,C[:,k]) for k in range(3)],1)[None],12)[0];R=np.interp(np.linspace(0,1,41),u,R);w=np.linspace(0,1,41);T=unit(np.gradient(C,axis=0));A=unit(np.cross(T,[1,0,.01]));B=np.cross(T,A)
    a=rng.random(n)*2*np.pi;r=np.sqrt(rng.uniform(.10,1,n));tt=t[None]*rng.uniform(.80,1.05,n)[:,None];at=lambda F:np.stack([np.interp(tt.ravel(),w,F[:,k]).reshape(tt.shape) for k in range(F.shape[1])],-1)
    q=a[:,None]+twist*tt+rng.normal(0,.14,(n,1))*tt;rad=r[:,None]*at(R[:,None])[...,0]*(1+rng.normal(0,.10,(n,1)));dirn=np.cos(q)[...,None]*at(A)+np.sin(q)[...,None]*at(B);X=at(C)+dirn*rad[...,None]
    if wave:X=X+wave*np.stack([np.sin(tt*11+a[:,None]*.35),0*tt,np.cos(tt*9+a[:,None]*.35)],-1)*smooth(.1,.5,tt)[...,None]
    return lock(shoulders(X),dirn,rng,wide,tiles,r if deep is None else deep)
def ring(C,axis,R,w=7.):
    a=np.linspace(0,2*np.pi,11);A=unit(np.cross(axis,[1,0,.02]));B=np.cross(unit(np.array(axis,float)),A);d=np.cos(a)[:,None]*A+np.sin(a)[:,None]*B;return [((np.array(C)+d*R)[None],d[None],np.array([w*.001]),np.array([0]),np.array([-1.]),np.array([65535]))]
# ---- the hairdos ----------------------------------------------------------------------------------------------------
def tail(G=(0,.045,-.112),long=.26,sleek=.0035,wave=.0,thick=1.,puff=.004,part=None,wisps=30):
    def f(s,rng):
        g=np.array(G);h=lambda p:sleek+puff*smooth(.02,.09,p[:,1])
        def comb(x,r,m,u):
            w=unit(g-x)
            if part is not None:w=w+V3(np.sign(r[:,0]-part)*1.1,0,0)*(smooth(.05,.09,x[:,1])*smooth(-.03,.03,x[:,2])*smooth(.055,.02,abs(x[:,0])))[:,None]
            # over the top of the ear, not through it
            return w+V3(0,1.3,-.3)*(smooth(.052,.064,abs(x[:,0]))*smooth(.034,.016,x[:,1])*smooth(-.044,-.028,x[:,2]))[:,None]
        k=dict(mess=.05+wave*3,clump=.12,stiff=.4,wave=wave*.3,K=10,steps=34,goal=g);L=lambda p:np.linalg.norm(p-g,axis=1)*1.45+.02
        o=layers(s,rng,[(300,12,(0,1),.55,1.,.25),(380,8.5,(1,2),1.,1.,.6),(210,6.5,(2,3),1.12,1.,1.)],comb,L,h,**k)+rim(s,rng,300,comb,.028,wide=4)
        # loose wisps before the ears and in the nape
        w=smooth(-.02,.03,s.line)*smooth(.14,.04,s.line)*((abs(s.b[:,0])>.55)&(s.b[:,2]>.35)&(s.b[:,1]>7.2)|(s.b[:,1]<7.0));p=s.roots(wisps,rng,w);X,N=grow(s,p,lambda x,r,m,u:V3(np.sign(r[:,0])*.15,-1,-.15),rng,rng.uniform(.03,.09,len(p)),.004,fall=.6,wave=.003,K=7,mess=.3);o.append(lock(X,N,rng,5,(6,7),1.))
        R=.0125*thick**.5;y0=g+unit(g-[0,.02,-.02])*.008;C=np.array([g*[1,1,.93],y0,y0+[0,-.004,-.022],y0+[0,-.045*long/.26,-.036],y0+[0,-.5*long,-.030],y0+[0,-.78*long,-.022],y0+[0,-long,-.020]])
        o.append(bundle(rng,C,np.array([.9,1,1.75,2.2,2.05,1.5,.55])*R,int(190*thick),12,(1,3),wave=wave));o.append(bundle(rng,C,np.array([.9,1.05,2.0,2.6,2.6,2.1,1.0])*R,46,8,(3,6),wave=wave*1.6))
        return o+frizz(s,rng,40,lift=.007)+ring(y0,y0-g+[0,.0,-.003],R*1.3,8.5)
    return f
def loose(part=-.02,end=-.17,wave=.004,sleek=.005,puff=.010,tuck=.7,frame=1.,thick=1.,steps_=.02,z1=-.035,wide=.092):
    # parted hair that falls to the shoulders; tuck: how much of it goes behind the ears, frame: how much falls beside the face
    def f(s,rng):
        def comb(x,r,m,u):
            q=np.where(r[:,0]>part,1.,-1.);a=abs(x[:,0]);top=smooth(.35,.95,m[:,1]);fr=frame*smooth(.036,.060,r[:,2]+.016*noise(r,28,7));top=top+(smooth(.080,.062,a)-top)*smooth(.0,.03,x[:,2]);front=smooth(z1-.03,z1+.02,r[:,2])
            S=V3(q*1.0,.05,-.42+.24*fr);B=V3(x[:,0]*3.0,-1,-.55);D=V3(q*.10*fr*smooth(.02,.05,x[:,2]),-1,-.30+.27*fr);w=(S*front[:,None]+B*(1-front)[:,None])*top[:,None]+D*(1-top)[:,None]
            ear=smooth(.050,.066,a)*smooth(.055,.020,x[:,1])*smooth(-.065,-.03,x[:,1])*smooth(-.044,-.022,x[:,2])*(1-fr)*tuck;w=w+V3(0,.30,-1.9)*ear[:,None]
            # below the ears it hangs, close to the neck
            low=smooth(.015,-.045,x[:,1]);rad=np.hypot(x[:,0],x[:,2]+.030);w=w*(1-.5*low)[:,None]+V3(0,-.9*low,0)-V3(x[:,0],0,x[:,2]+.030)/np.maximum(rad,.01)[:,None]*(np.clip((rad-wide)*20,-.5,.7)*low)[:,None];return w
        L=lambda p:np.full(len(p),.42);h=lambda p:sleek+puff*smooth(.0,.10,p[:,1]);k=dict(fall=.12,wave=wave,curl=9,mess=.05,clump=.28,stiff=.6,K=16,steps=70,ears=tuck<.3);o=[]
        for n,broad,t,up,cut,deep in [(int(250*thick),16,(0,1),.5,.006,.2),(int(320*thick),12,(1,2),1.,0,.6),(int(210*thick),9,(2,3),1.18,.004,1.),(110,8,(1,2),.7,0,.9)]:
            w=s.scalp if n!=110 else s.scalp*smooth(.007,.001,abs(s.p[:,0]-part))*smooth(z1-.02,z1,s.p[:,2])   # the last lot closes the parting
            p=s.roots(n,rng,w);X,N=grow(s,p,comb,rng,L(p),h(p)*up,end=end+cut+steps_*rng.random(n)**2+.012*noise(p,20,2),**k);o.append(lock(X,N,rng,broad,t,deep))
        return o+rim(s,rng,260,comb,.03,wide=4,where=s.b[:,2]>.3)+frizz(s,rng,40,lift=.007)
    return f
def short(top=.045,side=.022,lift=.009,sweep=(.5,-.2,.6),whorl=(.012,.098,-.066),mess=.22,clump=.3,back=0.,curl=0.,front=1.,thick=1.):
    # sweep: the way the top is combed, sideways, up and forward; back: how much everything is combed backwards instead
    def f(s,rng):
        c=np.array(whorl);sw=np.array(sweep,float)
        def comb(x,r,m,u):
            d=x-c;w=unit(d)+.35*np.cross(unit(d),UP)*smooth(.06,.02,np.linalg.norm(d,axis=1))[:,None];k=(smooth(.050,.082,r[:,1])*smooth(-.06,.0,r[:,2]))[:,None];w=w*(1-.75*k)+unit(sw)*k;low=smooth(.075,.03,x[:,1]);w=w*(1-.6*low)[:,None]+V3(0,-1.1*low,-.50*low*smooth(-.09,-.03,x[:,2]))
            if back:w=w*(1-back)+back*V3(np.sign(x[:,0])*.10,-.55*smooth(.08,.03,x[:,1]),-1)
            return w
        hi=lambda p:smooth(.030,.085,p[:,1]);L=lambda p:(side+(top-side)*hi(p)*(1-.35*smooth(-.03,-.09,p[:,2]))*(1+(front-1)*smooth(.03,.07,p[:,2])))*(1-.5*smooth(.30,.02,s.of(p,s.line))*smooth(.075,.045,p[:,1]));h=lambda p:.0018+lift*hi(p)*(.35+.65*smooth(.004,.034,np.linalg.norm(p-c,axis=1)));low=(1+.7*smooth(.085,.045,s.p[:,1]))*np.where(s.b[:,1]>7.6,1,smooth(.05,.17,s.line));k=dict(mess=mess,clump=clump,stiff=.6,wave=curl,curl=22,fall=.08,steps=16);t=thick
        o=layers(s,rng,[(int(800*t),6.5,(4,4),.35,1.,.5),(int(1100*t),5.5,(4,5),.75,1.05,.75),(int(800*t),4.5,(5,5),1.15,1.1,1.)],comb,L,h,where=low,**k)+layers(s,rng,[(90,5,(6,7),1.6,1.15,1.)],comb,L,h,**k)
        return o+rim(s,rng,260,comb,.018,wide=3.2,where=s.b[:,1]>7.6,mess=mess*1.5)+frizz(s,rng,60,long=top*.8,lift=lift*1.5+.003)
    return f
def plaits(s,rng):
    o=[]
    for q in(1,-1):
        g=np.array([q*.070,-.052,-.052]);comb=lambda x,r,m,u:unit(g-x)+V3(q*.9,0,0)*(smooth(.05,.09,x[:,1])*smooth(.045,.01,abs(x[:,0])))[:,None];half=(s.p[:,0]*q>-.001)*1.;L=lambda p:np.linalg.norm(p-g,axis=1)*1.5+.02
        o+=layers(s,rng,[(130,15,(0,1),.55,1.,.25),(150,11,(1,2),1.,1.,.6),(75,8,(2,3),1.35,1.,1.)],comb,L,lambda p:np.full(len(p),.005),where=half,mess=.05,clump=.12,stiff=.4,K=10,steps=34,goal=g)
        # three strands crossing over one another
        n=34;t=np.linspace(0,1,n);C=shoulders(np.stack([q*(.069+.021*np.sin(t*2.2)),-.046-.215*t,-.052+.10*smooth(0,.75,t)],1))
        for k in range(3):
            a=t*2*np.pi*3.6+k*2*np.pi/3;r=.0125*(1-.45*t);P=C+np.stack([np.sin(a)*r,0*a,np.sin(2*a)*r*.55+.004],1)
            for j in range(4):
                i=np.linspace(j*n/4,min(n-1,(j+1)*n/4+1),10).clip(0,n-1);pts=np.stack([np.interp(i,np.arange(n),P[:,c]) for c in range(3)],1);b=bundle(rng,pts,np.interp(i,np.arange(n),r)*.62,13,7,(1,2));o.append(b[:4]+(.55+.45*b[4],b[5]))
        e=C[-1];o.append(bundle(rng,np.array([e,e+[0,-.012,.001],e+[0,-.034,.002]]),np.array([.004,.008,.004]),16,6,(2,5)));o+=ring(e+[0,-.004,0],[0,-1,0.05],.0062,8)
    return o+rim(s,rng,190,lambda x,r,m,u:np.array([0,-.02,-.10])-x,.03)
def whiskers(s,rng,n,long,droop=.5,wide=1.):
    # a moustache; every lock of a face rides on the point of the skin it grows from
    x,y,z=abs(s.b[:,0]),s.b[:,1],s.b[:,2];w=smooth(6.735,6.765,y-.06*x)*smooth(6.90,6.86,y+.38*x)*smooth(.225*wide,.175*wide,x)*(z>1.2)
    p=s.roots(n,rng,w);X,N=grow(s,p,lambda x,r,m,u:V3(np.sign(r[:,0])*(.35+20*abs(r[:,0])),-1-droop*20*abs(r[:,0]),.12),rng,long,.0035,K=5,steps=12,mess=.25,clump=.25,fall=.1)
    return lock(X,N,rng,4.2,(4,5),rng.uniform(.5,1,n))[:5]
def brows(s,rng,name):
    # tufts over the painted hairs, so a brow stands off the skin
    o=[];b=s.b;long,mess=BROW[name][3:]
    for q in(1,-1):
        h=browhairs(name,rng,.12);h=h[h[:,0,0]<BROW[name][0][3][0]-.09*rng.random(len(h))];k=np.where((b[:,0]*q>.0)&(b[:,0]*q<.74)&(b[:,1]>7.2)&(b[:,1]<7.7)&(b[:,2]>.9))[0];B=lambda x,y:np.stack([((x-.35)/.35)**i*((y-7.45)/.25)**j for i in range(6) for j in range(6-i)],-1);M=B(b[k,0]*q,b[k,1]);at=B(h[...,0],h[...,1])
        X=at@np.linalg.lstsq(M,s.p[k],rcond=None)[0];N=unit(at@np.linalg.lstsq(M,s.n[k],rcond=None)[0]);t=np.linspace(0,1,8)[None,:,None];X=X+N*(-.0003+(.0011+.00012*long+.0012*mess*rng.random((len(X),1,1)))*np.sin(np.pi*.62*t));X,N=X[:,::2],N[:,::2];X=np.concatenate([X,X[:,-1:]*2-X[:,-2:-1]],1);N=np.concatenate([N,N[:,-1:]],1)
        o.append(lock(X,N,rng,.34+.04*long,(4,5),rng.uniform(.55,1,len(X)))[:5])
    return o
BEARD=dict(dad=(170,.011),hannes=(230,.017,1.1,1.12),gerard=(170,.012,.3,1.05))
def face(s,name):
    rng=np.random.default_rng(sum(map(ord,name)));o=brows(s,rng,name)+([whiskers(s,rng,*BEARD[name])] if name in BEARD else []);X,N,W,T,D=[np.concatenate(a) for a in zip(*o)];return X,N,W,T,D,np.argmin(((X[:,:1].astype('f4')-s.p[None].astype('f4'))**2).sum(2),1)
STYLE=dict(
 mum=loose(part=-.022,end=-.150,wave=.0040,puff=.010,tuck=.6,frame=.8),corinne=loose(part=.004,end=-.168,wave=.0006,sleek=.0035,puff=.005,tuck=1.,frame=0,steps_=.006),morag=loose(part=.03,end=-.100,wave=.005,puff=.012,tuck=.2,frame=.8,thick=1.1,steps_=.03,wide=.100),
 lena=tail(G=(0,.062,-.106),long=.27,wave=.004,puff=.0025),ilaria=tail(G=(0,.020,-.112),long=.30,sleek=.0028,puff=.002,wave=.002,part=-.018),marta=tail(G=(0,.045,-.112),long=.28,wave=.006,thick=1.25,puff=.003),
 dana=tail(G=(0,.004,-.108),long=.22,wave=.008,thick=1.15,puff=.0045,wisps=50),margit=tail(G=(0,-.012,-.102),long=.17,wave=.003,thick=.8,puff=.006,part=.02),
 dad=short(top=.034,side=.014,lift=.006,sweep=(.55,-.15,.25)),hannes=short(top=.026,side=.015,lift=.004,sweep=(.3,-.1,-.5),mess=.16),
 gerard=short(top=.056,side=.024,lift=.006,back=.85,mess=.10,clump=.4),davide=short(top=.048,side=.016,lift=.009,back=.55,sweep=(.2,.1,-1),mess=.18,curl=.002),
 kenji=short(top=.045,side=.012,lift=.011,sweep=(.45,.05,.55),mess=.20),pip=short(top=.055,side=.030,lift=.012,sweep=(-.35,.05,.75),mess=.42,curl=.004),
 gamper=short(top=.050,side=.024,lift=.010,sweep=(.6,0,.6),mess=.26,front=1.1),hair0=short(top=.048,side=.020,lift=.009,sweep=(.65,.0,.4),mess=.22),
 hair1=tail(G=(0,.048,-.112),long=.27,wave=.003,puff=.0025),hair2=loose(part=.018,end=-.185,wave=.003,puff=.009,tuck=.8,frame=.7),hair3=plaits)
BALD=dict(dad=.35,hannes=.95,gerard=.45,davide=.1,margit=.05)
ON=dict(hair0='boy2',hair1='girl2',hair2='girl2',hair3='girl2',gamper='gamper2')
WOMEN={'mum','corinne','morag','lena','ilaria','marta','dana','margit','hair1','hair2','hair3'}
def shade(s,X,N,W,D):
    # how much of the sky the hair takes from every point of the skin
    A=(np.linalg.norm(np.diff(X,axis=1),axis=2)*W[:,None]*.6*(D>=0)[:,None]).ravel().astype('f4');P=((X[:,1:]+X[:,:-1])/2).reshape(-1,3).astype('f4');o=np.ones(len(s.p));k=np.where(s.b[:,1]>5.75)[0]
    for i in np.array_split(k,max(1,len(k)//400)):
        d=P[None]-s.p[i][:,None].astype('f4');r2=(d*d).sum(2)+6e-6;c=np.maximum(0,(d*s.n[i][:,None].astype('f4')).sum(2))/np.sqrt(r2);o[i]=np.exp(-.85*(A*c/(np.pi*r2)*smooth(.10**2,.05**2,r2)).sum(1))
    return o
def groom(name):
    if name[:5]=='face-':s=Skull(dict(boy='boy2',girl='girl2',gamper='gamper2').get(name[5:],name[5:]));X,N,W,T,D,R=face(s,name[5:]);return X-s.p[R][:,None],N,W,T,D,R,None
    rng=np.random.default_rng(sum(map(ord,name)));s=Skull(ON.get(name,name),BALD.get(name,0),name in WOMEN);L=STYLE[name](s,rng);K=max(X.shape[1] for X,*_ in L);o=[]
    for X,N,W,T,D,R in L:
        n,k=X.shape[:2]
        if k<K:t=np.linspace(0,k-1,K);i=np.minimum(t.astype(int),k-2);f=(t-i)[None,:,None];X=X[:,i]*(1-f)+X[:,i+1]*f;N=unit(N[:,i]*(1-f)+N[:,i+1]*f)
        o.append((X,N,W,T,D,R))
    X,N,W,T,D,R=[np.concatenate(a) for a in zip(*o)];S=shade(s,X,N,W,D)
    if name in BEARD:f=face(s,name);S=S*shade(s,*f[:3],f[4])
    return X,N,W,T,D,R,S
if __name__=='__main__':
    from multiprocessing import Pool
    f=os.path.join(os.path.dirname(os.path.abspath(__file__)),'hair.npz');old=dict(np.load(f)) if os.path.exists(f) and len(sys.argv)>1 else {};old={k:v for k,v in old.items() if k[:5]!='face-' or BROW[k[5:].split('.')[0]][4]>=.3};names=sys.argv[1:] or list(STYLE)+['face-'+k for k in BROW if BROW[k][4]>=.3]   # a tidy brow lies flat: the painted one is enough
    with Pool(min(5,len(names))) as p:
        for n,(X,N,W,T,D,R,S) in zip(names,p.imap(groom,names,1)):
            i=np.argsort(D,kind='stable');info=np.stack([W*5e3,T,np.where(D<0,255,np.clip(D,0,1)*200),np.random.default_rng(1).integers(0,256,len(W))],1)[i]
            old.update({n+'.at':np.round(X[i]*1e5).clip(-32767,32767).astype('<i2'),n+'.n':np.round(N[i]*127).astype('i1'),n+'.i':info.clip(0,255).round().astype('u1'),n+'.r':R[i].astype('<u2')[:,None],**({} if S is None else {n+'.s':np.round(S*255).astype('u1')})});print(n,X.shape,flush=True)
    np.savez_compressed(f,**old);print(os.path.getsize(f)//1024,'KB')
