# The body under the clothes and the clothes before they hang: smooth unions of tapered limbs on a grid, turned into meshes.
import numpy as np
import rig
def smin(a,b,k):
    h=np.clip(.5+.5*(b-a)/k,0,1);return b*(1-h)+a*h-k*h*(1-h)
def cubic(rows,y):
    """a smooth curve through rows of [y, ...], clamped at its ends"""
    r=np.asarray(rows,float);r=r[np.argsort(r[:,0])];y=np.clip(y,r[0,0],r[-1,0]);i=np.clip(np.searchsorted(r[:,0],y)-1,0,len(r)-2)
    h=r[i+1,0]-r[i,0];t=((y-r[i,0])/h)[...,None];m=np.gradient(r[:,1:],r[:,0],axis=0);h=h[...,None]
    return (2*t**3-3*t**2+1)*r[i,1:]+(t**3-2*t**2+t)*h*m[i]+(3*t**2-2*t**3)*r[i+1,1:]+(t**3-t**2)*h*m[i+1]
def tube(p,frame,origin,rows,p0=2.,lo=None,hi=None):
    """distance to a tube along the y of a frame; rows are [y, half width, half depth, set back, set out]"""
    q=(p-origin)@frame;v=cubic(rows,q[...,1]);rx,rz,cz,cx=v[...,0],v[...,1],v[...,2],v[...,3]
    d=((np.abs((q[...,0]-cx)/rx)**p0+np.abs((q[...,2]-cz)/rz)**p0)**(1/p0)-1)*np.minimum(rx,rz)
    if lo is not None:d=np.maximum(d,lo-q[...,1])
    if hi is not None:d=np.maximum(d,q[...,1]-hi)
    return d
def pad(rows):return [list(r)+[0]*(5-len(r)) for r in rows]
def surface(f,lo,hi,step):
    """surface nets: a mesh of quads where f is zero"""
    lo,hi=np.asarray(lo,float),np.asarray(hi,float);n=np.ceil((hi-lo)/step).astype(int)+1
    ax=[lo[i]+np.arange(n[i])*step for i in range(3)];g=np.empty(n,np.float32)
    for i in range(0,n[0],16):g[i:i+16]=f(np.stack(np.meshgrid(ax[0][i:i+16],ax[1],ax[2],indexing='ij'),-1))
    neg=g<0;cells=np.zeros(n-1,int);tot=np.zeros(tuple(n-1)+(3,));cnt=np.zeros(n-1)
    s=[slice(0,-1),slice(1,None)]
    for a in range(3):
        b,c=[k for k in range(3) if k!=a]
        for ib in (0,1):
            for ic in (0,1):
                i0=[None]*3;i0[b],i0[c]=s[ib],s[ic];i1=list(i0);i0[a],i1[a]=s[0],s[1];g0,g1=g[tuple(i0)],g[tuple(i1)];x=(g0<0)!=(g1<0)
                t=np.where(x,g0/np.where(x,g0-g1,1),0);o=np.zeros(3);o[b],o[c]=ib,ic
                for k in range(3):tot[...,k]+=np.where(x,(t if k==a else o[k]),0)
                cnt+=x
    on=cnt>0;cells[on]=np.arange(on.sum());idx=np.argwhere(on);v=lo+(idx+tot[on]/cnt[on][:,None])*step;quads=[]
    for a in range(3):
        b,c=[(a+1)%3,(a+2)%3];i0=[slice(None)]*3;i1=[slice(None)]*3;i0[a],i1[a]=s[0],s[1]
        x=neg[tuple(i0)]!=neg[tuple(i1)];e=np.argwhere(x);keep=(e[:,b]>0)&(e[:,c]>0)&(e[:,b]<n[b]-1)&(e[:,c]<n[c]-1);e=e[keep];inside=neg[tuple(e.T)]
        def at(db,dc):
            q=e.copy();q[:,b]-=db;q[:,c]-=dc;return cells[tuple(q.T)]
        q=np.stack([at(1,1),at(0,1),at(0,0),at(1,0)],1);q[~inside]=q[~inside][:,::-1];quads.append(q)
    return v,np.concatenate(quads)
# ---- the body with a fleece on: what the shell lies against
CHEST=pad([[-.165,.03,.03,.022],[-.15,.075,.060,.022],[-.11,.140,.100,.020],[-.06,.168,.116,.016],[-.01,.166,.114,.012],[.07,.153,.108,.006],[.16,.156,.112,.002],[.26,.170,.120,0],[.34,.181,.119,.003],[.40,.182,.106,.007],[.440,.150,.086,.009],[.475,.092,.071,.004],[.515,.066,.067,-.004],[.60,.061,.065,-.022],[.68,.060,.064,-.040]])
ARM=pad([[-.32,.029,.031],[-.27,.031,.034],[-.20,.038,.041],[-.09,.045,.047],[0,.043,.046,.003],[.06,.046,.048],[.16,.051,.053],[.24,.054,.056],[.295,.052,.054],[.33,.042,.044],[.352,.026,.027],[.362,.008,.008]])
LEG=pad([[-.50,.050,.055],[-.428,.045,.050],[-.34,.045,.050,.006],[-.22,.053,.058,.014],[-.12,.055,.060,.012],[0,.057,.064,-.002],[.08,.063,.069],[.20,.076,.083,.002],[.32,.088,.094,.006],[.40,.089,.096,.010],[.45,.074,.084,.012],[.485,.045,.055,.012],[.50,.012,.015,.012]])
BOOT=pad([[-.60,.050,.070,-.010],[-.46,.056,.078,-.004],[-.40,.059,.074,.002],[-.33,.061,.070,.006],[-.318,.058,.066,.006]]) # its shaft, seen from the shin
def limbs(p,fr,rows,low,up,k,lo,hi):
    """both sides of an arm or a leg, one tube turning into the other round its joint"""
    d=None
    for n in 'LR':
        r=np.array(rows)
        if n=='L':r[:,4]*=-1
        R0,o,_=fr[low+n];R1=fr[up+n][0];a=tube(p,R0,o,r,2.,lo);b=tube(p,R1,o,r,2.,None,hi);t=np.clip(((p-o)@(R0[:,1]+R1[:,1])*.5+.06)/.12,0,1);t=t*t*(3-2*t);e=a*(1-t)+b*t;d=e if d is None else smin(d,e,k)
    return d
def body(p,fr):
    d=tube(p,np.eye(3),np.zeros(3),CHEST,2.35,-.164,.68)
    d=smin(d,limbs(p,fr,ARM,'fore','upper',.02,-.33,.36),.045)
    legs=limbs(p,fr,LEG,'shin','thigh',.02,-.50,.498)
    d=smin(d,legs,.03)
    for n in 'LR':
        R,o,_=fr['shin'+n];q=(p-o)@R;d=np.minimum(d,tube(p,R,o,BOOT,2.3,-.60,-.318))
        # the foot in front of the shaft, that the hem lies on
        f=np.stack([q[...,0]/.052,(q[...,1]+.505)/.062,(q[...,2]+.055)/.165],-1);d=smin(d,((np.abs(f)**2.6).sum(-1)**(1/2.6)-1)*.052,.03)
    return d
# ---- the clothes, cut close to their final size: cloth.py gives them more length and width than the body needs
COAT=pad([[-.26,.212,.166,.015],[-.14,.209,.162,.013],[-.05,.203,.155,.010],[.06,.195,.145,.005],[.18,.196,.141,.002],[.28,.202,.144,.001],[.35,.209,.142,.002],[.41,.207,.131,.006],[.445,.188,.114,.007],[.472,.150,.101,.004],[.497,.113,.094,-.002],[.52,.094,.090,-.008],[.55,.090,.089,-.015],[.58,.094,.094,-.023],[.63,.098,.098,-.034]])
SLEEVE=pad([[-.31,.045,.046],[-.262,.046,.047],[-.235,.050,.051],[-.18,.056,.058],[-.10,.060,.062,.002],[0,.062,.065,.006],[.06,.062,.066,.003],[.14,.066,.070],[.22,.070,.075],[.28,.068,.073],[.325,.056,.061],[.355,.036,.040],[.372,.010,.012]])
SEAT=pad([[.12,.160,.116,.006],[.04,.174,.124,.011],[-.04,.184,.132,.016],[-.10,.184,.136,.019],[-.15,.162,.122,.022],[-.19,.115,.095,.022],[-.215,.05,.045,.022]])
TROUSER=pad([[-.52,.080,.096,-.006],[-.47,.081,.097,-.005],[-.43,.081,.096,-.004],[-.39,.078,.090,0],[-.32,.072,.080,.006],[-.22,.070,.078,.010],[-.12,.071,.076,.006],[0,.076,.082,-.006],[.08,.079,.086,-.002],[.18,.088,.095,.002],[.28,.095,.102,.004],[.36,.096,.103,.006],[.42,.088,.096,.008],[.46,.070,.080,.010],[.49,.040,.050,.010],[.505,.012,.015,.010]])
def coat(p,fr):
    d=tube(p,np.eye(3),np.zeros(3),COAT,2.2,-.26,.63);return smin(d,limbs(p,fr,SLEEVE,'fore','upper',.02,-.31,.37),.05)
def trousers(p,fr):
    d=tube(p,np.eye(3),np.zeros(3),SEAT,2.3,-.214,.12);return smin(d,limbs(p,fr,TROUSER,'shin','thigh',.02,-.52,.503),.035)
def coat_edge(p,fr):
    """above zero is cut away: below the hem, past the cuffs, over the collar"""
    x,y,z=p[...,0],p[...,1],p[...,2];back=.5+.5*np.sin(np.arctan2(z,np.abs(x)));hem=-(y-(-.140-.055*back**1.5))
    turn=np.clip(-(z+.02)/np.hypot(x,z+.02).clip(1e-3),-1,1);rim=y-(.598-.012*np.clip(turn,0,1)**3-.010*np.clip(turn+.3,0,1))
    hem=np.where(y<.1,hem,-9);rim=np.where(y>.4,rim,-9);cuff=np.full(x.shape,-9.)
    for n in 'LR':
        q=(p-fr['fore'+n][1])@fr['fore'+n][0];cuff=np.maximum(cuff,np.where((np.hypot(q[...,0],q[...,2])<.12)&(q[...,1]<0),-(q[...,1]+.262),-9))
    return np.maximum(np.maximum(hem,rim),cuff)
def trouser_edge(p,fr):
    out=np.where(p[...,1]>0,p[...,1]-.085,-9)
    for n in 'LR':
        q=(p-fr['shin'+n][1])@fr['shin'+n][0];f=np.clip(-np.sin(np.arctan2(q[...,2],q[...,0])),0,1);out=np.maximum(out,np.where((np.hypot(q[...,0],q[...,2])<.16)&(q[...,1]<0),-(q[...,1]+.470-.020*f**2),-9))
    return out
# Where a strap of the pack lies, right side: from the top of the pack over the shoulder and down to under the arm.
STRAP=[(.088,.440,.135),(.105,.500,.070),(.112,.512,.0),(.110,.480,-.085),(.108,.40,-.135),(.115,.32,-.145),(.135,.24,-.142),(.170,.175,-.105),(.200,.135,-.02),(.185,.115,.075),(.135,.105,.135)]
def curve(points,n):
    """n points of a smooth line through the given ones"""
    p=np.asarray(points,float);d=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]);m=np.gradient(p,d,axis=0);t=np.linspace(0,d[-1],n);i=np.clip(np.searchsorted(d,t,'right')-1,0,len(p)-2);h=(d[i+1]-d[i])[:,None];u=((t-d[i])[:,None])/h
    return (2*u**3-3*u**2+1)*p[i]+(u**3-2*u**2+u)*h*m[i]+(3*u**2-2*u**3)*p[i+1]+(u**3-u**2)*h*m[i+1]
def under(p,fr):
    """the trousers as the jacket feels them"""
    return smin(tube(p,np.eye(3),np.zeros(3),[[y,a-.004,b-.004,*r] for y,a,b,*r in SEAT],2.3,-.214,.09),limbs(p,fr,[[y,a-.002,b-.002,*r] for y,a,b,*r in TROUSER],'shin','thigh',.02,-.52,.503),.03)
