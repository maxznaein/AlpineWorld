# What every pixel of the square shows of the draped clothes: blender -b -P bake.py -- work-folder [size]
# reads low-*.npz (and lite-*.npz, the same clothes in fewer pieces), atlas.npz and the simulations; writes pixels.npz (place, normal and hiddenness of
# the fine surface in poses A and B) and mesh.npz (where the few points of the game's meshes lie in both poses, and their uv)
import sys,os,time;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import bl,bpy,rig,skin,numpy as np
from pathlib import Path
from mathutils.bvhtree import BVHTree
work=Path(bl.args()[0]);N=int(bl.args()[1]) if len(bl.args())>1 else 2048;T=time.time();FR={k:rig.frames(p,rig.frames(rig.POSES['F'])) for k,p in rig.POSES.items()}
def split(q):
    """two triangles a square, and none for the half a triangle does not have"""
    t=np.concatenate([q[:,[0,1,2]],q[:,[0,2,3]]]);who=np.concatenate([np.arange(len(q))]*2);half=np.repeat([0,1],len(q));ok=t[:,1]!=t[:,2];return t[ok],who[ok],half[ok]
def normals(v,t):
    n=np.zeros_like(v);c=np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]])
    for k in range(3):np.add.at(n,t[:,k],c)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
def cover(uv,size):
    """the pixels each flat triangle covers, with their place in it"""
    px=uv*size;px[...,1]=size-px[...,1];I,W0,W1,K=[],[],[],[]
    for k,(a,b,c) in enumerate(px):
        lo=np.maximum(np.floor(np.minimum(np.minimum(a,b),c)-.5),0).astype(int);hi=np.minimum(np.ceil(np.maximum(np.maximum(a,b),c)+.5),size-1).astype(int)
        x,y=np.meshgrid(np.arange(lo[0],hi[0]+1)+.5,np.arange(lo[1],hi[1]+1)+.5);D=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1])
        if abs(D)<1e-9:continue
        w1=((x-a[0])*(c[1]-a[1])-(c[0]-a[0])*(y-a[1]))/D;w2=((b[0]-a[0])*(y-a[1])-(x-a[0])*(b[1]-a[1]))/D;on=(w1>-1e-6)&(w2>-1e-6)&(w1+w2<1+1e-6)
        if not on.any():continue
        I.append((y[on]-.5).astype(int)*size+(x[on]-.5).astype(int));W0.append(w1[on]);W1.append(w2[on]);K.append(np.full(on.sum(),k))
    return [np.concatenate(z) for z in (I,W0,W1,K)]
def hidden(scene,targets,reach=.28,samples=256):
    """how much sky each point of the fine meshes is cut off from by the others"""
    bl.clean();s=bpy.context.scene;s.render.engine='CYCLES';s.cycles.samples=samples;w=bpy.data.worlds.new('w');s.world=w;w.light_settings.distance=reach
    try:
        p=bpy.context.preferences.addons['cycles'].preferences;p.compute_device_type='OPTIX';p.get_devices()
        for d in p.devices:d.use=d.type=='OPTIX'
        s.cycles.device='GPU'
    except Exception as e:print('no gpu',e)
    obs={n:bl.mesh(n,v,f) for n,(v,f) in scene.items()};out={}
    for o in obs.values():bl.soft(o);o.data.materials.append(bl.clay((.8,.8,.8)))
    s.render.bake.target='VERTEX_COLORS';s.render.bake.margin=0
    for n in targets:
        o=obs[n];a=o.data.color_attributes.new(name='ao',type='FLOAT_COLOR',domain='POINT');o.data.color_attributes.active_color=a;bl.active(o);bpy.ops.object.bake(type='AO');c=np.empty(len(o.data.vertices)*4,np.float32);a.data.foreach_get('color',c);out[n]=c.reshape(-1,4)[:,0].copy()
    return out
CLOTH=dict(coat='coat',sleeves='coat',bare='coat',trousers='trousers');atlas=np.load(work/'atlas.npz');low={p.stem[4:]:dict(np.load(p,allow_pickle=True)) for p in sorted(work.glob('low-*.npz'))};high={}
for n,d in low.items():
    s=np.load(work/f"{str(d['sim'])}-sim.npz");high[n]=dict(P=(s['P'] if 'P' in s else s['F']).astype(float),F=s['F'].astype(float),f=s['f'],A=s['A'].astype(float),B=s['B'].astype(float))
for pose in 'AB':
    # the two jackets (with a pack and without) never hang in the same room
    for room in ({n for n in low if n not in('bare','sleeves','buff')},{n for n in low if n not in('coat','sleeves','pack','harness','buff')},{n for n in low if n not in('bare','sleeves')}): # a scene can take the buff off, so it shades nothing
        todo=[n for n in room if 'ao'+pose not in high[n]]
        if not todo:continue
        r=hidden({n:(high[n][pose],high[n]['f']) for n in room},todo)
        for n in todo:high[n]['ao'+pose]=skin.spread(r[n],skin.edges(high[n]['f']),4)[:,0]
def place(P,F,H,tree,*to):
    """the same spots of the cloth in other poses"""
    near=np.empty(len(P),int);at=np.empty_like(P)
    for j,p in enumerate(P.tolist()):
        loc,_,q,_=tree.find_nearest(p);near[j]=q;at[j]=loc
    w=inside(at,*(F[H[near][:,j]] for j in range(3)));w=np.clip(w,0,1);w/=w.sum(1,keepdims=True);t=H[near];return [(x[t]*(w[...,None] if x.ndim>1 else w)).sum(1) for x in to]
def by_tube(P,kind,h,H,tree,*to):
    """the same, but every tube of a glove only finds itself"""
    if kind is None:return place(P,h['F'],H,tree,*to)
    out=None;own=np.round(h['P'][H[:,0],2])
    for k in np.unique(kind):
        on=kind==k;T=H[own==k];r=place(P[on],h['F'],T,BVHTree.FromPolygons(h['F'].tolist(),T.tolist()),*to);out=out or [np.zeros((len(P),*x.shape[1:])) for x in r]
        for x,y in zip(out,r):x[on]=y
    return out
def inside(p,a,b,c):
    e1,e2,e0=b-a,c-a,p-a;d11,d12,d22,d01,d02=((x*y).sum(1) for x,y in ((e1,e1),(e1,e2),(e2,e2),(e0,e1),(e0,e2)));den=np.maximum(d11*d22-d12*d12,1e-20);v=(d22*d01-d12*d02)/den;u=(d11*d02-d12*d01)/den;return np.stack([1-v-u,v,u],1)
carried={}
for n in low:
    # weights are worked out on the whole garment, so that its pieces agree where they meet
    if n in CLOTH and CLOTH[n] not in carried:carried[CLOTH[n]]=skin.weights(high[n]['F'],high[n]['f'],CLOTH[n],FR['F'])
high['sleeves'].update({k:high['coat'][k] for k in ('aoA','aoB')}) # the same mesh, of which each piece shows a part
print('hiddenness',round(time.time()-T,1),'s',flush=True);keep={k:[] for k in ('i','part','lab','low','w','F','P','A','B','nA','nB','aoA','aoB')};names=sorted(low);mesh={}
for pid,n in enumerate(names):
    d,h=low[n],high[n];uv=atlas[n];t,who,half=split(d['f']);c=np.where(half[:,None]==0,[[0,1,2]],[[0,2,3]]);i,w1,w2,k=cover(uv[who[:,None],c].copy(),N);w=np.stack([1-w1-w2,w1,w2],1);corner=t[k];P=(d['v'][corner]*w[...,None]).sum(1)
    H,_,_=split(h['f']);tree=BVHTree.FromPolygons(h['F'].tolist(),H.tolist());e=skin.edges(h['f']);F_,P_,A_,B_,nA_,nB_,aoA_,aoB_=by_tube(P,np.round(d['P'][d['f'][who[k],0],2]) if 'P' in d else None,h,H,tree,h['F'],h['P'],h['A'],h['B'],normals(h['A'],H),normals(h['B'],H),h['aoA'],h['aoB'])
    for kind,m,calm in ('low',d,3),('lite',dict(np.load(work/f'lite-{n}.npz')) if (work/f'lite-{n}.npz').exists() else None,14):
        if m is None:continue
        t2,who2,half2=split(m['f']);soft=[skin.spread(h[q],e,calm) for q in 'AB'];soft+=[normals(soft[0],H)]+([carried[CLOTH[n]]] if n in CLOTH else []);pA,pB,nA,*W=by_tube(m['v'],np.round(m['P'][:,2]) if 'P' in m else None,h,H,tree,*soft)
        if W:mesh[f'{kind}/{n}/W']=W[0]
        if 'P' in m:mesh[f'{kind}/{n}/P']=m['P'];pA=pB=m['v']
        if kind=='low':u=uv[who2[:,None],np.where(half2[:,None]==0,[[0,1,2]],[[0,2,3]])]
        else:
            # every triangle takes its place on the square from the piece its middle lies on, stretched on a little past that piece's edge
            u=np.empty((len(t2),3,2),np.float32);own=d['lab'][who];chart=m['lab'][who2]
            for g in np.unique(chart):
                k2=np.nonzero(own==g)[0];tr=BVHTree.FromPolygons(d['v'].tolist(),t[k2].tolist());uvs=uv[who[k2][:,None],np.where(half[k2][:,None]==0,[[0,1,2]],[[0,2,3]])]
                for j in np.nonzero(chart==g)[0]:
                    for z in range(3):
                        q=m['v'][t2[j,z]];_,_,hit,_=tr.find_nearest(q.tolist());tri=t[k2[hit]];u[j,z]=inside(q[None],*(d['v'][tri[x]][None] for x in range(3)))[0]@uvs[hit]
        mesh.update({f'{kind}/{n}/{key}':val for key,val in dict(paint=m['paint'][who2] if 'paint' in m else np.full(len(t2),-1),F=m['v'],A=pA,B=pB,n=nA,t=t2,uv=u).items()})
    mixed=dict(F=F_,P=P_,A=A_,B=B_,nA=nA_,nB=nB_,aoA=aoA_,aoB=aoB_)
    for key,val in dict(i=i,part=np.full(len(i),pid),lab=d['lab'][who[k]],low=corner,w=w,**mixed).items():keep[key].append(val.astype(np.int32 if key in('i','part','lab','low') else np.float32))
    print(n,len(i),'pixels',round(time.time()-T,1),'s',flush=True)
np.savez(work/'mesh.npz',**mesh);np.savez(work/'pixels.npz',names=names,size=N,**{k:np.concatenate(v) for k,v in keep.items()})
