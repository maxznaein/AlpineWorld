# Writes the game's module of the clothes' meshes: python pack.py work-folder src/outfit-mesh.js
import sys,os,json,zlib,base64;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from pathlib import Path
import fit,rig,glove
STEP=.00005
def corners(m,k):
    """one point for every place and uv"""
    t,uv=m[k+'/t'],np.round(np.clip(m[k+'/uv'],0,1)*65535).astype(int);key=np.concatenate([t.reshape(-1,1),uv.reshape(-1,2)],1);u,inv=np.unique(key,axis=0,return_inverse=True);inv=inv.reshape(-1)
    # in the order the triangles use them, which packs well
    first=np.full(len(u),len(inv));np.minimum.at(first,inv,np.arange(len(inv)));order=np.argsort(first);back=np.empty(len(u),int);back[order]=np.arange(len(u));u=u[order];return u[:,0],u[:,1:],back[inv].reshape(-1,3)
def nearby(t):
    """triangles in an order that walks over the mesh"""
    return t
def main(work,out):
    m=np.load(Path(work)/'mesh.npz');levels={}
    for kind in ('low','lite'):
        parts=sorted({k.split('/')[1] for k in m.files if k.startswith(kind+'/')});A=[];ranges={};index=[];base=0;start=0
        for n in [p for p in parts if p!='glove']+['gloveL','gloveR']:
            k=f'{kind}/'+(n[:5] if n[:5]=='glove' else n);F,pA,pB,nA=(m[f'{k}/{q}'].astype(float) for q in 'FABn');bone,w=fit.weights(n,work,F,kind);d=fit.lean(pA,pB,bone,w);v,uv,t=corners(m,k);t=t[:,::-1] if n=='gloveL' else t # its bones mirror it
            paint=np.full(len(v),PAINT.get(n,0));own=np.repeat(m[k+'/paint'],3);paint[t.ravel()]=np.where(own>=0,own,paint[t.ravel()]);A.append((np.round(pA[v]/STEP),np.round(d[v]/STEP),np.round(nA[v]*127),paint,uv,bone[v],w[v]));index.append(t+base);ranges[n]=[start,t.size];base+=len(v);start+=t.size
            print(kind,n,len(v),'points',len(t),'triangles, leans up to',np.abs(d).max().round(3),'m')
        cols=[np.concatenate(x) for x in zip(*A)];flat=lambda x,ty:np.diff(x.astype(np.int64),axis=0,prepend=0).astype(ty).T.tobytes() # differences between neighbours, one coordinate after the other
        raw=b''.join([flat(cols[0],'<i2'),flat(cols[1],'<i2'),flat(cols[4],'<u2'),np.diff(np.concatenate(index).ravel().astype(np.int64),prepend=0).astype('<u2').tobytes(),cols[2].astype(np.int8).T.tobytes(),cols[3].astype(np.uint8).tobytes(),cols[5].astype(np.uint8).T.tobytes(),cols[6].astype(np.uint8).T.tobytes()])
        levels[kind]=dict(points=base,corners=start,ranges=ranges,data=base64.b64encode(zlib.compress(raw,9)).decode());print(kind,base,'points',start//3,'triangles',len(raw)//1024,'KB ->',len(levels[kind]['data'])//1024,'KB')
    rest=[]
    for b in rig.BONES:R,p,g=fit.FR['A'][b];rest.append([round(float(x),5) for x in np.concatenate([(R*[g,1,g]).T.ravel(),p])])
    rest+=[[1,0,0,0,1,0,0,0,1,0,.675,-.055]]*2+[[round(float(x),5) for x in np.concatenate([R.T.ravel(),p])] for R,p in glove.bones().values()]*2;turn=lambda a,b:round(float(np.arccos(np.clip(a@b,-1,1))),4);bend={}
    for j,(a,b) in dict(knee=('shinR','thighR'),hip=('body','thighR'),elbow=('foreR','upperR'),shoulder=('body','upperR')).items():bend[j]=[turn(fit.FR[p][a][0][:,1],fit.FR[p][b][0][:,1]) for p in 'AB']
    tie={j+s:quat(fit.FR['F'][l+s][0].T@fit.FR['F'][t][0]) for j,l,t in (('hip','thigh','pelvis'),('shoulder','upper','body')) for s in 'LR'}
    Path(out).write_text('// The clothes of art/outfit (draped, baked and packed by its scripts; see art/outfit/README.md): do not edit by hand.\nexport const OUTFIT='+json.dumps(dict(step=STEP,bones=fit.NAMES,rest=rest,bend=bend,tie=tie,**levels),separators=(',',':'))+'\n');print(out,os.path.getsize(out)//1024,'KB',bend)
def quat(R):
    w=np.sqrt(max(0,1+R[0,0]+R[1,1]+R[2,2]))/2;assert w>.05;return [round(float(x),5) for x in ((R[2,1]-R[1,2])/(4*w),(R[0,2]-R[2,0])/(4*w),(R[1,0]-R[0,1])/(4*w),w)]
PAINT=dict(coat=0,bare=0,sleeves=0,hood=0,trousers=1,pack=2,harness=3,helmet=4,goggles=5,buff=7,face=8,pads=9,gloveL=10,gloveR=10) # as in src/outfit.js
if __name__=='__main__':main(*sys.argv[1:3])
