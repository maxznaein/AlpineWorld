# Which bones carry each point of a garment, and how a garment in pose F is moved to another pose by them.
import numpy as np
import rig,shape
S=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def edges(q):
    e=np.sort(np.concatenate([q[:,[0,1]],q[:,[1,2]],q[:,[2,3]],q[:,[3,0]]]),1);return np.unique(e[e[:,0]!=e[:,1]],axis=0)
def spread(w,e,n,lam=.5):
    """let numbers on the points run into their neighbours, n times"""
    a,b=e.T;deg=np.bincount(e.ravel(),minlength=len(w)).astype(float)[:,None];w=w.reshape(len(w),-1).astype(float)
    for _ in range(n):
        s=np.stack([np.bincount(a,w[b,k],len(w))+np.bincount(b,w[a,k],len(w)) for k in range(w.shape[1])],1);w=w+(s/deg-w)*lam
    return w
def turning(y,reach):
    m=S(0,1,1-np.abs(y)/reach);return np.where(y<0,1-m,0),m,np.where(y<0,0,1-m)
def weights(v,q,kind,fr,soft=.032):
    """rows of weights over rig.BONES for a mesh in pose F"""
    I={b:i for i,b in enumerate(rig.BONES)};W=np.zeros((len(v),len(I)));e=edges(q);h=np.linalg.norm(v[e[:,0]]-v[e[:,1]],axis=1).mean();n=max(1,int(4*(soft/h)**2))
    trunk=shape.tube(v,np.eye(3),np.zeros(3),{'body':shape.CHEST,'coat':shape.COAT,'trousers':shape.SEAT}[kind],2.3);on=np.zeros((len(v),4))
    if kind!='trousers':
        rows=shape.SLEEVE if kind=='coat' else shape.ARM
        for k,s in enumerate('LR'):on[:,k]=(shape.limbs(v,fr,rows,'fore','upper',.0001,None,.37)<trunk)&((v[:,0]>0)==(s=='R'))
    if kind!='coat':
        rows=shape.TROUSER if kind=='trousers' else shape.LEG
        for k,s in enumerate('LR'):on[:,2+k]=((shape.limbs(v,fr,rows,'shin','thigh',.0001,None,.5)<trunk)|(v[:,1]<-.2))&((v[:,0]>0)==(s=='R'))&(v[:,1]<.02)
    # where trunk and limb share a point, the bone between them that turns half as far carries it
    on=np.clip(spread(on,e,n),0,1);share=np.minimum(on,1-on);rest=np.maximum(0,1-on.sum(1)-share.sum(1))
    if kind=='trousers':W[:,I['pelvis']]=rest
    else:
        # the seat of the body and the skirt of the jacket go with the pelvis, the front of the skirt partly with the thighs under it
        low=S(.10,-.06,v[:,1]);W[:,I['body']]=rest*(1-low);W[:,I['pelvis']]=rest*low
        if kind=='coat':
            front=.5-.5*np.sin(np.arctan2(v[:,2]-.01,v[:,0]));lift=.85*S(.01,-.16,v[:,1])*S(.18,.75,front)*W[:,I['pelvis']];right=S(-.07,.07,v[:,0])
            W[:,I['hipR']]+=lift*right;W[:,I['hipL']]+=lift*(1-right);W[:,I['pelvis']]-=lift
    for k,(joint,up,mid,low,reach) in enumerate((('shoulderL','upperL','elbowL','foreL',.095),('shoulderR','upperR','elbowR','foreR',.095),('hipL','thighL','kneeL','shinL',.13),('hipR','thighR','kneeR','shinR',.13))):
        limb=np.maximum(0,2*on[:,k]-1);a,b,c=turning((v-fr[up][1])@(fr[up][0][:,1]+fr[low][0][:,1])*.5,reach)
        W[:,I[joint]]+=2*share[:,k];W[:,I[low]]+=limb*a;W[:,I[mid]]+=limb*b;W[:,I[up]]+=limb*c
    return W/W.sum(1,keepdims=True)
def moved(v,W,M):
    out=np.zeros_like(v,float)
    for k,b in enumerate(rig.BONES):
        on=W[:,k]>0
        if on.any():R,t=M[b];out[on]+=W[on,k][:,None]*(v[on]@R.T+t)
    return out
