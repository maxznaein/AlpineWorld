# Which bones carry the points of the game's meshes (four each), and how far each point leans from where they would take it in pose B.
import numpy as np
from pathlib import Path
import rig,skin,glove
FR={k:rig.frames(p,rig.frames(rig.POSES['F'])) for k,p in rig.POSES.items()};NAMES=rig.BONES+['head','brow']+[n+s for s in 'LR' for n in glove.NAMES] # brow carries the goggles, which a scene pushes up
KIND=('coat','sleeves','bare','trousers')
HEADED=('helmet','goggles','pads','face','buff')
def carried():
    """bone -> how it turns and moves what it carries from pose A to pose B"""
    out=[]
    for b in rig.BONES:
        R0,p0,g0=FR['A'][b];R1,p1,g1=FR['B'][b];M=R1@np.diag([g1/g0,1,g1/g0])@R0.T;out.append((M,p1-M@p0))
    return out+[(np.eye(3),np.zeros(3))]*(len(NAMES)-len(out))
def four(W):
    k=np.argsort(-W,1)[:,:4];w=np.take_along_axis(W,k,1);w=np.where(w<.02,0,w);w/=w.sum(1,keepdims=True);q=np.floor(w*255+.5).astype(int);q[:,0]+=255-q.sum(1);return np.where(q>0,k,0),q
def weights(name,work,F,kind='low'):
    """bones and weights in 255ths"""
    if name.startswith('glove'):
        W=glove.weights(F,np.load(Path(work)/'mesh.npz')[f'{kind}/glove/P']);n=NAMES.index('handR' if name.endswith('R') else 'handL');return four(np.pad(W,((0,0),(n,len(NAMES)-n-W.shape[1]))))
    if name not in KIND:
        on=lambda b:np.eye(len(NAMES))[NAMES.index(b)];W=np.tile(on('head' if name in HEADED else 'body'),(len(F),1));t=None
        # the buff ends inside the collar, which stays with the chest; the strap of the goggles stays round the helmet
        if name=='buff':t,b=skin.S(.555,.525,F[:,1]),'body'
        if name=='goggles':t,b=skin.S(-.045,-.095,F[:,2])*(F[:,1]>.61),'brow'
        # the hip belt goes with the cloth it presses on
        if name=='harness':t,b=skin.S(.10,-.06,F[:,1]),'pelvis'
        if t is not None:W=W*(1-t)[:,None]+on(b)*t[:,None]
        return four(W)
    return four(np.pad(np.load(Path(work)/'mesh.npz')[f'{kind}/{name}/W'],((0,0),(0,len(NAMES)-len(rig.BONES)))))
def turns(work,name,kind='low'):
    F=np.load(Path(work)/f'{kind}-{name}.npz')['v'];k,w=weights(name,work,F,kind);M=np.stack([m for m,_ in carried()]);return (M[k]*(w/255.)[...,None,None]).sum(1)
def lean(A,B,k,w):
    """what to add in pose A so that the bones take the point to its place in pose B"""
    c=carried();M=np.stack([m for m,_ in c]);t=np.stack([p for _,p in c]);w=w/255.;m=(M[k]*w[...,None,None]).sum(1);p=(t[k]*w[...,None]).sum(1);return np.linalg.solve(m,(B-p)[...,None])[...,0]-A
