# Reads the MakeHuman base figure and its shape targets (CC0 data; none of the program's code) and
# builds one head from a recipe of weights. All lengths in metres, eyes looking along +z.
import os,glob,functools
import numpy as np
SRC=os.environ.get('HEAD_SOURCES') or os.path.abspath(os.path.join(os.path.dirname(__file__),'../../../sources'))
DATA=SRC+'/makehuman/makehuman/data'

@functools.lru_cache(None)
def base():
    v,vt,f,ft,g,name=[],[],[],[],[],None
    for l in open(DATA+'/3dobjs/base.obj'):
        p=l.split()
        if not p:continue
        if p[0]=='v':v.append(p[1:4])
        elif p[0]=='vt':vt.append(p[1:3])
        elif p[0]=='g':name=p[1]
        elif p[0]=='f':
            q=[a.split('/') for a in p[1:]];f.append([int(a[0])-1 for a in q]);ft.append([int(a[1])-1 for a in q]);g.append(name)
    return np.array(v,float),np.array(vt,float),np.array(f),np.array(ft),np.array(g)

@functools.lru_cache(None)
def index():
    # every target by its plain name; the downloaded packs may add names but never replace one
    out={}
    for p in sorted(glob.glob(DATA+'/targets/**/*.target',recursive=True)):
        k=os.path.basename(p)[:-7];r=os.path.relpath(p,DATA+'/targets').replace(os.sep,'/')
        if r.startswith('expression/units/'):k=r.split('/')[2]+':'+k
        if r.startswith(('macrodetails/height','macrodetails/proportions')):continue
        out.setdefault(k,p)
    for p in sorted(glob.glob(SRC+'/faces-human-*/data/targets/*/*.target')):out.setdefault(os.path.basename(p)[:-7],p)
    return out

@functools.lru_cache(None)
def target(name):
    d=np.zeros((len(base()[0]),3))
    rows=[l.split() for l in open(index()[name]) if l.strip() and l[0]!='#']
    if rows:
        a=np.array(rows,float);d[a[:,0].astype(int)]=a[:,1:4]
    return d

def ages(y):
    # the figure's own milestones: 1 year, 10, 25 and 90
    k=np.interp(y,[1,10,25,90],[0,1,2,3]);w=np.maximum(0,1-abs(k-np.arange(4)));return dict(zip(('baby','child','young','old'),w))

PAIRS=(('incr','decr'),('up','down'),('forward','backward'),('out','in'),('convex','concave'),('uncompress','compress'))
@functools.lru_cache(None)
def named(k,w):
    # nose_hump=-.4 finds nose-hump-decr at .4; a name that exists for l- and r- moves both
    if not w:return []
    names=index();d=k.replace('_','-')
    for n in (d,k):
        if n in names:return [(n,w)]
    if 'l-'+d in names:return [('l-'+d,w),('r-'+d,w)]
    for hi,lo in PAIRS:
        e=d+'-'+(hi if w>0 else lo)
        if e in names:return [(e,abs(w))]
        if 'l-'+e in names:return [('l-'+e,abs(w)),('r-'+e,abs(w))]
    raise KeyError(k)

def shape(age=25,male=.5,race=(1,0,0),weight=.5,muscle=.5,**detail):
    # race: caucasian, asian, african. detail: target names with _ for -, see named()
    v=base()[0].copy();A=ages(age);G={'male':male,'female':1-male}
    R=dict(zip(('caucasian','asian','african'),np.array(race,float)/sum(race)))
    tri=lambda t,n:dict(zip(('min'+n,'average'+n,'max'+n),(max(0,1-2*t),1-abs(2*t-1),max(0,2*t-1))))
    M,W=tri(muscle,'muscle'),tri(weight,'weight')
    for g,a in G.items():
        for y,b in A.items():
            if a*b<=0:continue
            for r,c in R.items():
                if c>0:v+=a*b*c*target(f'{r}-{g}-{y}')
            for m,c in M.items():
                for w,d in W.items():
                    if c*d>0:v+=a*b*c*d*target(f'universal-{g}-{y}-{m}-{w}')
    for k,w in detail.items():
        for n,x in named(k,w):v+=x*target(n)
    return v

@functools.lru_cache(None)
def worn(path):
    # a thing fitted to the figure: each point hangs on three points of the base plus an offset that scales with the figure
    obj,scale,rows,on=None,{},[],False
    for l in open(path):
        p=l.split()
        if not p or p[0][0]=='#':continue
        if p[0]=='obj_file':obj=p[1]
        elif p[0] in('x_scale','y_scale','z_scale'):scale['xyz'.index(p[0][0])]=(int(p[1]),int(p[2]),float(p[3]))
        elif p[0]=='verts':on=True
        elif on:
            if not p[0].lstrip('-').isdigit():continue
            rows.append([int(p[0])]*3+[1,0,0,0,0,0] if len(p)==1 else [float(a) for a in p[:9]])
    v,vt,f=[],[],[]
    for l in open(os.path.join(os.path.dirname(path),obj)):
        p=l.split()
        if not p:continue
        if p[0]=='v':v.append(p[1:4])
        elif p[0]=='vt':vt.append(p[1:3])
        elif p[0]=='f':
            q=[a.split('/') for a in p[1:]]
            if len(q)==3:q.append(q[2])
            f.append([[int(a[0])-1,int(a[1])-1] for a in q[:4]])
    f=np.array(f);r=np.array(rows);return r[:,:3].astype(int),r[:,3:6],r[:,6:9],scale,np.array(vt,float),f[:,:,0],f[:,:,1]
def fit(path,v):
    i,w,d,s,vt,q,t=worn(path);k=np.array([abs(v[s[a][0],a]-v[s[a][1],a])/s[a][2] if a in s else 1 for a in range(3)])
    return (v[i]*w[...,None]).sum(1)+d*k,q,vt,t
