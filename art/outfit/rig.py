# The skier's bones as src/rider.js poses them, in metres, y up, facing -z, and the three poses the clothes are made in:
# F laid out for sewing (arms and legs apart), A standing as in the menu, B riding with bent knees, hips and elbows.
import numpy as np
UPPER,FORE,THIGH,SHIN=.325,.32,.444,.428
def unit(v):
    v=np.asarray(v,float);return v/np.linalg.norm(v,axis=-1,keepdims=True)
def limb(root,d1,l1,d2,l2):
    root=np.asarray(root,float);mid=root+unit(d1)*l1;return root,mid,mid+unit(d2)*l2
# right side; the left is its mirror image
POSES={
 'F':dict(pitch=0.,leg=limb((.098,-.004,.027),(.17,-.975,-.10),THIGH,(.10,-.985,.02),SHIN),arm=limb((.19,.443,.011),(.70,-.70,-.10),UPPER,(.66,-.70,-.26),FORE)),
 'A':dict(pitch=9.,leg=limb((.098,-.004,.027),(.117,-.937,-.327),THIGH,(.084,-.988,.131),SHIN),arm=limb((.19,.443,.011),(.415,-.852,-.317),UPPER,(.131,-.469,-.869),FORE)),
 'B':dict(pitch=28.,leg=limb((.098,-.022,.042),(.158,-.376,-.913),THIGH,(.09,-.9957,.0),SHIN),arm=limb((.19,.443,.011),(.42,-.47,-.777),UPPER,(-.47,.684,-.557),FORE)),
}
def basis(up,right):
    # rider.js turn(): the bone's y runs up the limb, its x is as near `right` as that lets it be
    v=unit(up);w=unit(np.cross(right,v));u=np.cross(v,w);return np.stack([u,v,w],1)
def slerp(Ra,Rb,t):
    # turn a part t of the way from one rotation to the other
    D=Rb@Ra.T;a=np.arccos(np.clip((np.trace(D)-1)/2,-1,1))
    if a<1e-6:return Ra
    k=np.array([D[2,1]-D[1,2],D[0,2]-D[2,0],D[1,0]-D[0,1]])/(2*np.sin(a));K=np.array([[0,-k[2],k[1]],[k[2],0,-k[0]],[-k[1],k[0],0]]);s=a*t
    return (np.eye(3)+np.sin(s)*K+(1-np.cos(s))*K@K)@Ra
BONES=['body','pelvis','hipL','thighL','kneeL','shinL','hipR','thighR','kneeR','shinR','shoulderL','upperL','elbowL','foreL','shoulderR','upperR','elbowR','foreR']
def frames(pose,rest=None):
    """name -> (rotation, origin, girth) of every bone, in the frame of the chest"""
    X=np.array([1.,0,0]);out={'body':(np.eye(3),np.zeros(3),1.)};thighs=[]
    for s,n in ((-1,'L'),(1,'R')):
        flip=np.array([s,1,1.]);hip,knee,ankle=[p*flip for p in pose['leg']];sh,el,palm=[p*flip for p in pose['arm']]
        for a,k,b,low,mid,up in ((ankle,knee,hip,'shin','knee','thigh'),(palm,el,sh,'fore','elbow','upper')):
            v1,v2=unit(k-a),unit(b-k);g=1+.35*(1/np.sqrt(.5+.5*np.sqrt(max(0,.5+.5*v1@v2)))-1)
            out[low+n]=(basis(v1,X),k,1.);out[up+n]=(basis(v2,X),k,1.);out[mid+n]=(basis(v1+v2,X),k,g)
        thighs.append(unit(hip-knee))
    up=unit(np.array([0,1.,0])*.75+.25*unit(thighs[0]+thighs[1]));mid=(pose['leg'][0]*np.array([0,1,1.]))
    out['pelvis']=(basis(up,X),mid,1.)
    for s,n in ((-1,'L'),(1,'R')):
        flip=np.array([s,1,1.])
        # half way between the trunk and the limb, about the joint: `rest` tells how the two lay to each other when sewn
        for joint,trunk,lim,root in (('hip','pelvis','thigh',pose['leg'][0]*flip),('shoulder','body','upper',pose['arm'][0]*flip)):
            Rt,Rl=out[trunk][0],out[lim+n][0]
            if rest is None:out[joint+n]=(Rt,root,1.)
            else:
                Q=Rl@rest[lim+n][0].T@rest[trunk][0];out[joint+n]=(slerp(Rt,Q,.5),root,1.)
    return out
def move(rest,now):
    """name -> 4x4 that carries a point of the rest pose to the new one"""
    out={}
    for b in BONES:
        R0,p0,_=rest[b];R1,p1,g=now[b];S=np.diag([g,1,g]);M=R1@S@R0.T;out[b]=(M,p1-M@p0)
    return out
def between(a,b,t):
    """a pose part of the way: directions turn, lengths stay"""
    out=dict(pitch=a['pitch']+(b['pitch']-a['pitch'])*t)
    for k,(l1,l2) in dict(leg=(THIGH,SHIN),arm=(UPPER,FORE)).items():
        p,q=a[k],b[k];root=p[0]+(q[0]-p[0])*t;d=[]
        for i in (0,1):
            u,v=unit(p[i+1]-p[i]),unit(q[i+1]-q[i]);w=np.arccos(np.clip(u@v,-1,1));d.append(u if w<1e-6 else (np.sin((1-t)*w)*u+np.sin(t*w)*v)/np.sin(w))
        out[k]=limb(root,d[0],l1,d[1],l2)
    return out
def world(pose):
    """turn the chest's frame upright, as seen from the slope"""
    a=np.radians(-pose['pitch']);c,s=np.cos(a),np.sin(a);return np.array([[1,0,0],[0,c,-s],[0,s,c]])
