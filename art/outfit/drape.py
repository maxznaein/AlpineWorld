# Hangs a garment on the body in poses A and B: python drape.py work-folder coat|trousers name [key=value ...] [bare]
# The clothes are cut longer and wider than the body needs; where that cloth goes is worked out on the graphics card (drape.html).
import sys,os,json,time,hashlib,inspect
from multiprocessing import Pool
from pathlib import Path
from threading import Thread
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
HERE=Path(__file__).resolve().parent;sys.path.insert(0,str(HERE))
import numpy as np
import rig,shape,skin,stuff
S=skin.S;F,A,B=(rig.POSES[k] for k in 'FAB');fr=rig.frames(F)
def keys(na=8,nb=12):
    return [rig.between(F,A,i/na) for i in range(na)]+[rig.between(A,B,i/nb) for i in range(nb+1)],na,na+nb
# ---- the pattern: how much longer and wider than its first shape every part is, what is held, what is stiff
def cut(kind,v,W,o):
    x,y,z=v.T;rest=v.copy();pin=np.zeros(len(v));hold=np.zeros(len(v));base=v.copy();w=lambda *b:sum(W[:,rig.BONES.index(k)] for k in b)
    long,wide=o['long'],o['wide']
    near=shape.body(v,fr);e=1e-3;out=rig.unit(np.stack([shape.body(v+np.eye(3)[k]*e,fr)-shape.body(v-np.eye(3)[k]*e,fr) for k in range(3)],1))
    if kind=='coat':
        arm=np.zeros(len(v))
        for n in 'LR':
            a=w('upper'+n,'elbow'+n,'fore'+n)+.5*w('shoulder'+n);root=fr['shoulder'+n][1];ax=rig.unit(fr['fore'+n][0][:,1]+fr['upper'+n][0][:,1]);s=-(v-root)@ax;radial=(v-root)+np.outer(s,ax)
            rest+=(a*np.clip(s,0,None)*o['sleeve'])[:,None]*-ax+(a*o['arm']*S(.02,.12,s))[:,None]*radial;arm=np.maximum(arm,a)
            t=(v-fr['fore'+n][1])@fr['fore'+n][0][:,1];pin=np.where((a>.9)&(t<0),np.maximum(pin,S(-.228,-.240,t)),pin)
        body=1-arm;rest[:,1]-=body*np.clip(.44-y,0,None)*long;g=body*wide*S(.50,.42,y)*(1-.6*S(-.09,-.135,y))*(1-.7*o['pack']*np.exp(-((y-BELT)/.05)**2));rest[:,0]+=x*g;rest[:,2]+=z*g*1.2
        pin=np.maximum(pin,S(.500,.525,y)*body)
        if o['pack']:
            # what the pack presses down, and how far off the body it still stays
            def press(k,gap):
                k=k*S(.505,.475,y);base[:]=base-(out*np.maximum(near-gap,0)[:,None])*k[:,None];pin[:]=np.maximum(pin,k)
            press(S(.026,.014,np.abs(y-BELT))*body*S(-.02,.03,z+.05*0),.016);press(S(.025,.014,np.abs(y-BELT))*body,.018)
            for s in (-1,1):
                line=shape.curve(np.array(shape.STRAP)*[s,1,1.],160);dist=np.sqrt(((v[:,None]-line[None])**2).sum(-1)).min(1);press(S(.034,.018,dist)*S(.4,.1,arm),.009)
            press(S(.05,.09,z)*S(.128,.104,np.abs(x))*S(.03,.06,y)*S(.45,.41,y)*body,.008)
    else:
        for n in 'LR':
            a=w('thigh'+n,'knee'+n,'shin'+n)+.5*w('hip'+n);root=fr['hip'+n][1];ax=rig.unit(fr['thigh'+n][0][:,1]+fr['shin'+n][0][:,1]);s=-(v-root)@ax;radial=(v-root)+np.outer(s,ax)
            rest+=(a*np.clip(s,0,None)*long)[:,None]*-ax+(a*wide*S(0,.12,s))[:,None]*radial
            t=(v-fr['shin'+n][1])@fr['shin'+n][0][:,1];hold=np.where((a>.9)&(t<0),o['hem']*S(-.38,-.45,t),hold)
        g=w('pelvis')*wide*S(.06,0.,y);rest[:,0]+=x*g;rest[:,2]+=z*g;pin=np.maximum(pin,S(.03,.06,y))
    return base,rest,pin,hold
# ---- the cloth as threads, diagonals and hinges, in groups that can be worked out side by side
def colours(c,n,rng):
    left=np.arange(len(c));out=[]
    while len(left):
        got=[];cand=left;used=np.zeros(n,bool)
        while len(cand):
            pr=rng.permutation(len(cand));low=np.full(n,len(cand));k=c[cand]
            for j in range(c.shape[1]):np.minimum.at(low,k[:,j],pr)
            ok=(low[k]==pr[:,None]).all(1);got.append(cand[ok]);used[k[ok].ravel()]=True;cand=cand[~ok];cand=cand[~used[c[cand]].any(1)]
        got=np.concatenate(got);out.append(got);m=np.zeros(len(c),bool);m[got]=True;left=left[~m[left]]
    return out
def cot(a,b):return (a*b).sum(1)/np.maximum(np.linalg.norm(np.cross(a,b),axis=1),1e-12)
def threads(X,X0,q,o,rng,seam=None):
    n=len(X);e=skin.edges(q);full=q[q[:,2]!=q[:,3]];d=np.concatenate([full[:,[0,2]],full[:,[1,3]]])
    le,ld=(np.linalg.norm(X[k[:,0]]-X[k[:,1]],axis=1) for k in (e,d))
    if seam is not None:le=le*(1-o['pucker']*seam[e].min(1))
    c2=np.concatenate([e,d]);l2=np.concatenate([le,ld]);l0=np.linalg.norm(X0[c2[:,0]]-X0[c2[:,1]],axis=1);a2=np.concatenate([np.full(len(e),1/o['stretch']),np.full(len(d),-1/o['shear'])])
    s=np.linalg.norm(X[q[:,0]]-X[q[:,2]],axis=1)<=np.linalg.norm(X[q[:,1]]-X[q[:,3]],axis=1);t=np.concatenate([q[s][:,[0,1,2]],q[s][:,[0,2,3]],q[~s][:,[0,1,3]],q[~s][:,[1,2,3]]]);t=t[(t[:,0]!=t[:,1])&(t[:,1]!=t[:,2])&(t[:,0]!=t[:,2])]
    area=np.linalg.norm(np.cross(X[t[:,1]]-X[t[:,0]],X[t[:,2]]-X[t[:,0]]),axis=1)/2;mass=np.bincount(t.ravel(),np.repeat(area/3,3),n)
    he=np.concatenate([t[:,[0,1,2]],t[:,[1,2,0]],t[:,[2,0,1]]]);ha=np.tile(area,3);k=np.sort(he[:,:2],1);order=np.lexsort((k[:,1],k[:,0]));k,he,ha=k[order],he[order],ha[order];same=(k[1:]==k[:-1]).all(1);i=np.nonzero(same)[0]
    h=np.stack([k[i,0],k[i,1],he[i,2],he[i+1,2]],1);A0=ha[i]+ha[i+1];x0,x1,x2,x3=(X[h[:,j]] for j in range(4));e0,e1,e2,e3,e4=x1-x0,x2-x0,x3-x0,x2-x1,x3-x1
    c01,c02,c03,c04=cot(e0,e1),cot(e0,e2),cot(-e0,e3),cot(-e0,e4);K=np.stack([c03+c04,c01+c02,-c01-c03,-c02-c04],1);K=np.clip(K,-6,6);stiff=3*o['bend']/A0
    if seam is not None:stiff=stiff*(1+o['tape']*seam[h[:,:2]].min(1))
    g2=colours(c2,n,rng);g4=colours(h,n,rng);o2=np.concatenate(g2);o4=np.concatenate(g4)
    b2=np.zeros(len(c2),[('i','<u4',2),('f','<f4',4)]);b2['i']=c2[o2];b2['f']=np.stack([l2[o2],a2[o2],l0[o2],0*a2[o2]],1)
    b4=np.zeros(len(h),[('i','<u4',4),('k','<f4',4),('s','<f4',4)]);b4['i']=h[o4];b4['k']=K[o4];b4['s'][:,0]=stiff[o4];b4['s'][:,1]=1/A0[o4]
    run=lambda g:[[int(a),int(b)] for a,b in zip(np.cumsum([0]+[len(x) for x in g[:-1]]),[len(x) for x in g])]
    return b2,b4,run(g2),run(g4),mass
def field(job):
    kind,pose,lo,n,step=job;ax=[lo[i]+(np.arange(n[i])+.5)*step for i in range(3)];out=np.empty((n[2],n[1],n[0]),np.float32);f=None if kind in SOFT else rig.frames(pose,fr)
    for i in range(0,n[2],20):
        z,y,x=np.meshgrid(ax[2][i:i+20],ax[1],ax[0],indexing='ij');q=np.stack([x,y,z],-1)
        if kind in SOFT:out[i:i+20]=SOFT[kind][0](q);continue
        d=shape.body(q,f);out[i:i+20]=np.minimum(d,shape.under(q,f)) if kind=='coat' else d
    return out
def fields(kind,poses,work,step=.0095):
    """distance to the body on a grid, for every key pose; kept on disk"""
    what=[inspect.getsource(getattr(shape,k)) for k in ('smin','cubic','tube','limbs','body','under')]+[repr(getattr(shape,k)) for k in ('CHEST','ARM','LEG','BOOT','SEAT','TROUSER')]+[repr(p) for p in poses]
    lo,hi=(np.array(x) for x in ([-.80,-1.10,-.66],[.80,.74,.34]))
    if kind in SOFT:lo,hi=SOFT[kind][2];what=[Path(stuff.__file__).read_text()];step=.005
    n=np.ceil((hi-lo)/step).astype(int);file=work/f'field-{kind}-{hashlib.md5((kind+"".join(what)+str(step)).encode()).hexdigest()[:10]}.npy'
    if not file.exists():
        for old in work.glob(f'field-{kind}-*.npy'):old.unlink()
        with Pool(8) as p:np.save(file,np.stack(p.map(field,[(kind,q,lo,n,step) for q in poses],1)))
    return np.load(file),lo,n*step,n
def solve(files,job):
    """the page does the work; the seat keeps to three windows of all agents together"""
    from playwright.sync_api import sync_playwright
    sys.path.insert(0,str(HERE.parents[2]));import look
    kept={}
    class H(BaseHTTPRequestHandler):
        def log_message(self,*a):pass
        def do_GET(self):
            n=self.path.split('/')[-1].split('?')[0];b=(HERE/'drape.html').read_bytes() if not n else files.get(n,b'');self.send_response(200);self.send_header('Content-Type','text/html' if not n else 'application/octet-stream');self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b)
        def do_POST(self):kept[self.path.split('/')[-1]]=self.rfile.read(int(self.headers['Content-Length']));self.send_response(200);self.end_headers()
    s=ThreadingHTTPServer(('127.0.0.1',0),H);Thread(target=s.serve_forever,daemon=True).start();files['job.json']=json.dumps(job).encode();seat=look.seat()
    with sync_playwright() as pw:
        b=pw.chromium.launch(channel='chromium',headless=True,args=['--enable-unsafe-webgpu','--ignore-gpu-blocklist','--disable-background-timer-throttling']);p=b.new_page();p.set_default_timeout(900000);p.on('console',lambda m:print('page:',m.text[:500]));p.on('pageerror',lambda e:print('error:',str(e)[:500]));p.goto(f'http://127.0.0.1:{s.server_port}/');p.wait_for_function('!!window.run');print(p.evaluate('run()'));b.close()
    s.shutdown();seat.close();return {k:np.frombuffer(d,'<f4').reshape(-1,4)[:,:3].astype(float) for k,d in kept.items()}
# things of one shape only: what they lie on, their pattern, the room they take, the way down for them
SOFT=dict(pack=(stuff.pack_core,stuff.pack_cut,(np.array([-.20,-.05,.06]),np.array([.20,.52,.34]))),hood=(stuff.hood_core,stuff.hood_cut,(np.array([-.26,.36,-.24]),np.array([.26,.66,.26]))),
    buff=(stuff.face,stuff.buff_cut,(np.array([-.14,-.28,-.18]),np.array([.14,.04,.18]))))
BELT=.045 # height of the pack's hip belt
DEFAULT=dict(coat=dict(long=.07,wide=.05,sleeve=.10,arm=.07),trousers=dict(long=.09,wide=.055,sleeve=0,arm=0))
def main(work,kind,name,*opts):
    work=Path(work);o=dict(stretch=3000.,shear=250.,bend=6e-5,density=.25,gap=.004,pucker=0.,tape=0.,mu=.35,yield_=1e9,sub=40,press=0.,travel=36,settle=60,damp=5.,hem=4.,seed=1,pack='bare' not in opts,**DEFAULT.get(kind,{}))
    for a in opts:
        if '=' in a:
            k,b=a.split('=');o[k]=float(b)
    t=time.time();d=np.load(work/f'{kind}{"2" if o.get("fine") else ""}.npz');v,q=d['v'],d['f'];rng=np.random.default_rng(int(o['seed']))
    if kind in SOFT:W=np.zeros((len(v),len(rig.BONES)));W[:,0]=1;base,rest,pin=SOFT[kind][1](v);held=0;poses,a,b=[rig.POSES['A']]*2,1,1;moved=[base,base]
    else:W=skin.weights(v,q,kind,fr);base,rest,pin,held=cut(kind,v,W,o);poses,a,b=keys();moved=[skin.moved(base,W,rig.move(fr,rig.frames(p,fr))) for p in poses]
    b2,b4,g2,g4,mass=threads(rest,base,q,o,rng);h=np.median(np.linalg.norm(rest[q[:,0]]-rest[q[:,1]],axis=1));w=np.where(pin>.93,0,1/(np.maximum(mass,np.median(mass)*.3)*o['density']));hold=np.where((pin>.02)&(pin<=.93),pin**2*600,held)
    sdf,lo,size,n=fields(kind,poses,work)
    V4=lambda p,w:np.concatenate([p,np.broadcast_to(np.asarray(w,float).reshape(-1,1),(len(p),1))],1).astype('<f4').tobytes()
    files={'x.bin':V4(moved[0]+rng.normal(0,.0004,v.shape)*(w>0)[:,None],w),'rest.bin':V4(rest,mass),'c2.bin':b2.tobytes(),'c4.bin':b4.tobytes(),'pins.bin':b''.join(V4(m,hold) for m in moved)}
    for k in range(len(poses)):files[f'sdf{k}.bin']=sdf[k].astype('<f4').tobytes()
    allv=np.concatenate(moved);clo=allv.min(0)-.12;cell=min(.0065,h*1.1);cells=np.ceil((allv.max(0)+.12-clo)/cell).astype(int);grav=[(rig.world(p).T@[0,-9.81,0]).tolist() for p in poses]
    st=dict(sub=int(o['sub']),mu=o['mu'],press=o['press'],damp=o['damp'],**{'yield':o['yield_']});T,R=int(o['travel']),int(o['settle'])
    job=dict(points=len(v),c2=g2,c4=g4,keys=len(poses),grid=[int(x) for x in n],lo=lo.tolist(),size=size.tolist(),thick=.004,gap=o['gap'],cells=[int(x) for x in cells],clo=clo.tolist(),cell=float(cell),self=float(cell),gravity=grav,
        stages=[dict(st,frames=T,grow=[0,1],**{'from':0,'to':a}),dict(st,frames=R,keep='A',**{'from':a,'to':a}),dict(st,frames=0 if kind in SOFT else T,**{'from':a,'to':b}),dict(st,frames=0 if kind in SOFT else R,keep='B',**{'from':b,'to':b})])
    print(kind,len(v),'points, edge',round(h*1000,1),'mm,',len(g2),'+',len(g4),'groups, ready in',round(time.time()-t,1),'s',flush=True)
    r=solve(files,job);at=stuff.HEAD if kind=='buff' else 0;r={k:x+at for k,x in r.items()};np.savez(work/f'{name}-sim.npz',f=q,F=v+at,base=base,rest=rest,W=W,pin=pin,**r);print('written',round(time.time()-t,1),'s')
if __name__=='__main__':main(*sys.argv[1:])
