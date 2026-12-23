# Writes public/assets/heads.bin: every person's head on one shared mesh, the face movements and the lid, tooth and tongue parts.
import sys,os,json,zlib
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import numpy as np,mh,subd,atlas,cast
from PIL import Image
V,vt,Q,FT,G=mh.base();SYS=mh.SRC+'/faces-human-makehuman_system_assets_cc0/data/';HERE=os.path.dirname(os.path.abspath(__file__));OUT=os.path.join(HERE,'../../public/assets')
UNIT=1e-5                                   # one step of the stored numbers: a hundredth of a millimetre
LR=lambda k,a=1.,b=1.:[(k+'Left',a),(k+'Right',b)]
# our face movements out of the CC0 face units; the two sides differ a little, as in life
MOVES=dict(jaw=[('jawOpen',1.)],smile=LR('mouthSmile',.92,1.)+LR('cheekSquint',.35,.4),pucker=[('mouthPucker',.75),('mouthFunnel',.35)],wide=LR('mouthStretch',.75,.7)+LR('mouthDimple',.3,.3),
 upper=LR('mouthUpperUp'),lower=LR('mouthLowerDown'),press=LR('mouthPress',.5,.5)+[('mouthRollLower',.35),('mouthRollUpper',.25)],frown=LR('mouthFrown',.9,1.),
 inner=[('browInnerUp',1.)],up=LR('browOuterUp',.85,1.)+[('browInnerUp',.5)],knit=LR('browDown',1.,.92),cheek=LR('cheekSquint',.8,.8)+LR('eyeSquint'),shut=LR('eyeBlink'),down=LR('eyeLookDown'),open=LR('eyeWide'))
EYE=np.array([0,.006,.0640])                # where the middle between the two eyeballs sits in the game's head
def smooth(a,b,x):t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
def balls(v):
    out=[]
    for s in 'lr':
        c=v[np.unique(Q[G==f'helper-{s}-eye'])];lo,hi=c.min(0),c.max(0);r=(hi-lo)[:2].mean()/2;m=(lo+hi)/2;m[2]=hi[2]-r*1.07;out.append(np.append(m,r))   # the bulge in front is not part of the ball
    return np.array(out)
def lattice(q):
    # a strip of quads laid out as rows and columns of point numbers: walk from quad to quad over shared edges
    q=[[int(a) for a in f] for f in q];at=dict(zip(q[0],((0,0),(0,1),(1,1),(1,0))));done=[q[0]];left=q[1:]
    while left:
        f,i,g=next((f,i,g) for f in left for i in range(4) for g in done if f[i] in g and f[(i+1)%4] in g)
        a,b=np.array(at[f[i]]),np.array(at[f[(i+1)%4]]);c=np.mean([at[x] for x in g],0);o=np.array([-(b-a)[1],(b-a)[0]])
        if (c-a)@o>0:o=-o
        at[f[(i+2)%4]],at[f[(i+3)%4]]=tuple(b+o),tuple(a+o);done.append(f);left.remove(f)
    c=np.array(list(at.values()));c-=c.min(0);g=np.empty(c.max(0)+1,int);g[c[:,0],c[:,1]]=list(at);return g if g.shape[0]>=g.shape[1] else g.T
def teeth():
    # the visible outside of the two rows, as weights on a small cage that carries each row
    f=SYS+'teeth/teeth_base/teeth_base.mhclo';p,q,uv,t=mh.fit(f,V);n=np.cross(p[q[:,2]]-p[q[:,0]],p[q[:,3]]-p[q[:,1]]);n/=np.linalg.norm(n,axis=1,keepdims=True)+1e-9;c=p[q].mean(1)
    o=c-[0,0,c[:,2].min()];o[:,1]=0;o/=np.linalg.norm(o,axis=1,keepdims=True);k=((n*o).sum(1)>-.1)&(c[:,2]>c[:,2].min()+.12)
    img=np.asarray(Image.open(SYS+'teeth/teeth_base/teeth.png').convert('RGB'),float)/255;q,t=q[k],t[k];u=np.unique(q);new=np.full(len(p),-1);new[u]=np.arange(len(u));col=np.zeros((len(p),3));cnt=np.zeros(len(p))
    w=uv[t].reshape(-1,2);s=img[np.clip(((1-w[:,1])*2047).astype(int),0,2047),np.clip((w[:,0]*2047).astype(int),0,2047)];np.add.at(col,q.ravel(),s);np.add.at(cnt,q.ravel(),1);col=(col/np.maximum(cnt,1)[:,None])[u]
    i=mh.worn(f)[0][u];return u,new[q],col,((i<=15127)&(i>=15060)).all(1)   # last: belongs to the upper row
class Mesh:
    # the shared mesh: coarse points (ids of the base figure, then two tooth cages), the table to the fine points, picture places and parts
    def __init__(s):
        q0,t0=Q[atlas.KEEP],FT[atlas.KEEP];uv0=vt[t0].mean(1);socket=uv0[:,0]<.16;q0,t0=q0[~socket],t0[~socket]
        skin=np.unique(q0);lash=np.arange(14742,14992);tongue=np.arange(13380,13606);s.ids=np.concatenate([skin,lash,tongue]);s.ns=len(skin);nc=len(s.ids)+8;new=np.full(len(V),-1);new[s.ids]=np.arange(len(s.ids))
        # places in the picture: the head as MakeHuman unwraps it, the neck as a strip of its own; the old place is kept for reading the photos
        c0=vt[t0].mean(1);tube=(c0[:,0]<.56)&(c0[:,1]>.8);a=np.arctan2(V[q0][...,0],V[q0][...,2]-.235);a=np.where((a<0)&(np.ptp(a,axis=1)>np.pi)[:,None],a+2*np.pi,a)
        corner=np.concatenate([vt[t0],atlas.neck(V[q0],a),np.repeat(tube[:,None,None],4,1)*1.],2).reshape(-1,5);key=np.unique(np.concatenate([corner,q0.reshape(-1,1)],1).round(6),axis=0,return_inverse=True)
        q,S=subd.step(new[q0],s.ns);tq,St=subd.step(key[1].reshape(q0.shape),len(key[0]));at=St(key[0][:,:5]);uv=np.where(at[:,4:]>.5,at[:,2:4],atlas.to(at[:,:2]))
        un,inv=np.unique(np.stack([q.ravel(),tq.ravel()],1),axis=0,return_inverse=True);inv=inv.reshape(q.shape)
        # fine points first, in their own order; a point on a cut of the picture gets a twin
        _,one=np.unique(un[:,0],return_index=True);twin=np.setdiff1d(np.arange(len(un)),one);order=np.concatenate([one,twin]);back=np.empty(len(un),int);back[order]=np.arange(len(un));s.nf=S.shape[0];assert len(one)==s.nf
        P=[(S,0)];rows=[S.r];cols=[S.c];w=[S.w];n=s.nf
        def rest(T,c0):
            nonlocal n;rows.append(T.r+n);cols.append(T.c+c0);w.append(T.w);n+=T.shape[0];return n-T.shape[0]
        src=un[twin,0];o=np.argsort(S.r,kind='stable');st=np.searchsorted(S.r[o],np.arange(s.nf+1))
        for k,a in enumerate(src):j=o[st[a]:st[a+1]];rows.append(np.full(len(j),n+k));cols.append(S.c[j]);w.append(S.w[j])
        n+=len(twin);s.twin=src;s.old=at[un[order,1],:2];s.uv=[uv[un[order,1]]];s.quads=dict(skin=back[inv]);s.zone=[np.zeros((n,4))]
        # the tongue, once refined
        f=mh.worn(SYS+'tongue/tongue01/tongue01.mhclo');tg,T=subd.step(new[np.arange(13380,13606)][f[5]]-new[13380],226);a=rest(T,new[13380]);s.quads['mouth']=[tg+a];s.uv.append(np.zeros((T.shape[0],2)));s.zone.append(np.tile([.62,.30,.27,0],(T.shape[0],1)))
        # the teeth hang on their cages
        s.tooth,tq,col,s.upper=teeth();p=mh.fit(SYS+'teeth/teeth_base/teeth_base.mhclo',V)[0][s.tooth];s.cage=[]
        r=[];c=[];x=[]
        for h,m in((0,s.upper),(1,~s.upper)):
            i=np.where(m)[0];lo=p[i].min(0);d=np.ptp(p[i],axis=0);b=(p[i]-lo)/d;W=np.concatenate([1-b.sum(1,keepdims=True),b],1);s.cage.append((i,W));r.append(np.repeat(i,4));c.append(np.tile(len(s.ids)+h*4+np.arange(4),len(i)));x.append(W.ravel())
        T=subd.Sparse(np.concatenate(r),np.concatenate(c),np.concatenate(x),(len(p),nc));a=rest(T,0);s.quads['mouth'].append(tq+a);s.quads['mouth']=np.concatenate(s.quads['mouth']);s.uv.append(np.zeros((len(p),2)));s.zone.append(np.concatenate([col,np.ones((len(p),1))],1))
        # lashes (refined once) and, from their roots, a soft shadow the lids throw on the eyeball
        lf=mh.worn(SYS+'eyelashes/eyelashes01/eyelashes01.mhclo');lq,lt,luv=lf[5],lf[6],lf[4];par=np.arange(250)
        for _ in range(60):
            for k in range(4):par[lq[:,k]]=np.minimum(par[lq[:,k]],par[lq].min(1))
        ball=balls(V);s.quads['lash']=[]
        for piece in np.unique(par):
            g=lattice(lq[par[lq[:,0]]==piece]);mid=V[14742+g];side=0 if mid[...,0].mean()>0 else 1;d=np.linalg.norm(mid-ball[side,:3],axis=2)
            if d[:,0].mean()>d[:,-1].mean():g=g[:,::-1]
            if abs(V[14742+g[0,0],0])>abs(V[14742+g[-1,0],0]):g=g[::-1]        # from the nose outwards, root first
            top=V[14742+g[:,-1],1].mean()>V[14742+g[:,0],1].mean()
            R,C=g.shape;gq=np.array([[i*C+j,i*C+j+1,(i+1)*C+j+1,(i+1)*C+j] for i in range(R-1) for j in range(C-1)]);fq,T=subd.step(gq,R*C);flat=g.ravel();T2=subd.Sparse(T.r,flat[T.c],T.w,(T.shape[0],250));pos=T2(V[14742:14992])
            a=rest(T2,new[14742]);s.quads['lash'].append(fq+a);ij=np.array([(i,j) for i in range(R) for j in range(C)]);v=T(ij[:,1]/(C-1))*.94+.02;s.uv.append(np.stack([T(ij[:,0]/(R-1)),(v+(0 if top else 1))/2],1));s.zone.append(np.tile([side,0,0,0],(T.shape[0],1)))
            # its root line: the coarse roots and the edge points between them
            w0=np.zeros(R*C);w0[ij[:,1]==0]=1;root=np.where(T(w0)>1-1e-6)[0];root=root[np.argsort(T(ij[:,0].astype(float))[root])];nr=len(root)
            steps=[(-.0009,.62),(.0010,.50),(.0024,.22),(.0050,0)] if top else [(-.0006,.42),(.0005,.30),(.0018,0)]
            base=T2.take(root);first=n
            for dy,al in steps:rest(base,new[14742]);s.uv.append(np.zeros((nr,2)));s.zone.append(np.tile([side,-dy if top else dy,al,1],(nr,1)))
            sq=np.array([[first+k*nr+i,first+k*nr+i+1,first+(k+1)*nr+i+1,first+(k+1)*nr+i] for k in range(len(steps)-1) for i in range(nr-1)]);s.quads['lash'].append(sq)
        s.quads['lash']=np.concatenate(s.quads['lash']);s.n=n;s.table=subd.Sparse(np.concatenate(rows),np.concatenate(cols),np.concatenate(w),(n,nc));s.uv=np.concatenate(s.uv);s.zone=np.concatenate(s.zone)
    def coarse(s,v,to):
        # the figure's points in the game's head, and the cages fitted to where its teeth are
        p=to(v[s.ids]);t=to(mh.fit(SYS+'teeth/teeth_base/teeth_base.mhclo',v)[0][s.tooth]);return np.concatenate([p]+[np.linalg.lstsq(W,t[i],rcond=None)[0]-[0,d,0] for (i,W),d in zip(s.cage,(.0013,.0034))])   # the upper row shows when people talk, the lower hardly
CHIN=np.where((abs(V[:,0])<.12)&(V[:,1]>6.05)&(V[:,1]<6.4)&(V[:,2]>1.2)&(np.arange(len(V))<13380))[0]
def place(v,tall=.226):
    # into the game's head: eyes where helmets and goggles expect them, chin to crown as tall as asked
    b=balls(v);mid=b[:,:3].mean(0);k=tall/(v[:13380,1].max()-v[CHIN,1].min());to=lambda p:(p-mid)*k+EYE;return to,np.concatenate([to(b[:,:3]),b[:,3:]*k],1)
def neck(p,ids):
    # the foot of the neck becomes a plain tube that goes down inside the collar, whatever the shoulders of the figure do
    b=V[ids];n=len(ids);q=p[:n];ring=(b[:,1]>6.05)&(b[:,1]<6.35)&(b[:,2]<.75);w=abs(q[ring,0]).max();z0,z1=q[ring,2].min(),q[ring,2].max()
    a=np.arctan2(b[:,0],b[:,2]-.235);t=smooth(6.2,5.78,b[:,1])[:,None];tube=np.stack([np.sin(a)*min(w*1.06,.061),-.108-(6.1-b[:,1])*.11,-.037+np.cos(a)*min((z1-z0)/2*1.04,.059)],1)
    p=p.copy();p[:n]=q*(1-t)+tube*t;return p
def all_shapes(m,names=None):
    P,E=[],[]
    for k in names or cast.CAST:
        v=mh.shape(**cast.CAST[k]);to,e=place(v,cast.TALL.get(k,.233 if cast.CAST[k]['male']>.5 else .222));P.append(neck(m.coarse(v,to),m.ids[:m.ns]));E.append(e)
    return np.array(P),np.array(E)
def moves(m):
    # the movements are the same for everybody; they are measured on an average grown-up
    v=mh.shape(age=32,male=.5);to,_=place(v);p=m.coarse(v,to);out=[]
    for k,units in MOVES.items():
        w=v+sum(a*mh.target(u) for u,a in units);d=m.coarse(w,to)-p;t=1-smooth(-.09,-.13,p[:,1]);out.append(d*t[:,None])
    return p,np.array(out)
def pack(head,arrays):
    # length of the header, the header, then the arrays one after another
    at=0;L=[];blob=[]
    for k,a in arrays.items():b=a.tobytes();b+=b'\0'*(-len(b)%4);L.append([k,a.dtype.str[1:],list(a.shape),at]);at+=len(b);blob.append(b)
    h=json.dumps(dict(head,arrays=L),separators=(',',':')).encode();h+=b' '*(-len(h)%4);return len(h).to_bytes(4,'little')+h+b''.join(blob)
if __name__=='__main__':
    m=Mesh();P,E=all_shapes(m);avg,D=moves(m);mean=P.mean(0);i2=lambda a:np.round(a/UNIT).clip(-32767,32767).astype('<i2')
    T=m.table;o=np.lexsort((T.c,T.r));cnt=np.bincount(T.r,minlength=m.n)
    tri=lambda q:np.concatenate([q[:,[0,1,2]],q[:,[0,2,3]]],1).reshape(-1,3);parts={k:tri(v) for k,v in m.quads.items()};start=0;groups=[]
    for k in('skin','mouth','lash'):groups.append([k,start*3,len(parts[k])*3]);start+=len(parts[k])
    zone=m.zone.copy();ao=HERE+'/ao.npy'      # what each skin point knows: open sky, thinness, gloss, scalp (written by bake.py)
    if os.path.exists(ao):z=np.load(ao);up=lambda d:m.table(np.concatenate([d[m.ids],np.zeros(8)]))[:m.nf];ear=up(sum(np.linalg.norm(mh.target(k+'-ear-wing-incr'),axis=1) for k in 'lr'));z[:,3]=np.where(ear>.12*ear.max(),-1,z[:,3]);zone[:m.nf]=z;zone[m.nf:m.nf+len(m.twin)]=z[m.twin]   # no hair on the ears
    arrays=dict(mean=i2(mean),shapes=i2(P-mean),moves=i2(D),eyes=np.round(E/UNIT).astype('<i2'),count=cnt.astype('u1'),cols=T.c[o].astype('<u2'),weights=np.round(T.w[o]*8192).clip(-32767,32767).astype('<i2'),
      uv=np.round(m.uv.clip(0,1)*65535).astype('<u2'),zone=np.round(zone*10000).astype('<i2'),twin=np.asarray(m.twin).astype('<u2'),index=np.concatenate([parts[k] for k in('skin','mouth','lash')]).astype('<u2'))
    f=HERE+'/hair.npz';hairs=[];H=dict(np.load(f)) if os.path.exists(f) else {};L=[[],[],[],[],[]];a=b=0
    for k in sorted([k[:-3] for k in H if k.endswith('.at')],key=lambda k:(k[:5]=='face-',k)):
        X=H[k+'.at'];hairs.append([k,X.shape[1],len(X),a,b]);a+=X.shape[0]*X.shape[1];b+=len(X)
        for l,e in zip(L,('.at','.n','.i','.r')):l.append(H[k+e].reshape(-1,H[k+e].shape[-1]))
        if k+'.s' in H:L[4].append(H[k+'.s'][None])   # faces come last: they shade nothing
    if hairs:arrays.update({k:np.concatenate(l) for k,l in zip(('hairAt','hairUp','hairIs','hairOn','hairShade'),L)})
    raw=pack(dict(hairs=hairs,names=list(cast.CAST),moves=list(MOVES),skin=m.nf,groups=groups,unit=UNIT),arrays);z=zlib.compressobj(9,zlib.DEFLATED,-15);b=z.compress(raw)+z.flush();open(OUT+'/heads.bin','wb').write(b)
    print({k:(a.shape,a.nbytes) for k,a in arrays.items()});print('raw',len(raw),'packed',len(b),groups)
