# The pack, the hood, the buff, the helmet and the face as distance functions. The pack and hood lie in the chest's frame, the rest in the
# head's (its pivot stands at HEAD in the chest's frame); metres, x right, y up, z back.
import numpy as np
from shape import smin,cubic,tube,coat
import rig
HEAD=np.array([0,.675,-.055]);NECK=np.array([0,0,-.012])
S=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def ball(p,c,r,e=2.):
    q=np.abs((p-np.asarray(c))/np.asarray(r));return ((q**e).sum(-1)**(1/e)-1)*min(r)
def smax(a,b,k):return -smin(-a,-b,k)
def rod(p,a,b,r):
    a,b=np.asarray(a,float),np.asarray(b,float);d=b-a;t=np.clip(((p-a)@d)/(d@d),0,1);return np.linalg.norm(p-a-t[...,None]*d,axis=-1)-r
# ---- a soft day pack: a tapering bag, a pocket on its front and a lid
PACK=dict(back=.114,straps=(.115,.285),lid=.372)
def lumps(p):
    """what is inside presses out here and there"""
    from sheet import noise
    q=p.reshape(-1,3);return (noise(q*[13,9,13]+3,1)*.6+noise(q*[21,16,21],2)*.4).reshape(p.shape[:-1])
def pack(p,less=0.):
    x,y,z=p[...,0],p[...,1],p[...,2];t=np.clip((y-.02)/.43,0,1);w=.131+.010*np.sin(t*2.6)-.016*t**3-less;d=.063-.012*t**2-less*.8;c=PACK['back']+d+less*.8;u=(y-.236)/(.215-less)
    q=(np.abs(x/w)**4.2+np.abs((z-c)/d)**3.6+np.abs(u)**6.5)**(1/4.6);m=(q-1)*.062
    e=np.stack([np.abs(x)-.066,np.abs(y-.168)-.078,np.abs(z-.236)-.012],-1)+less;pocket=np.linalg.norm(np.maximum(e,0),axis=-1)+np.minimum(e.max(-1),0)-.026
    return smin(m,pocket,.018)
def pack_core(p):return pack(p,.007)+.0055+.0065*lumps(p)
def lid_line(v):return v[:,1]-PACK['lid']+.30*(v[:,2]-.16)
def pack_cut(v):
    """base, pattern, what is held"""
    x,y,z=v.T;c=np.array([0,.236,.18]);rest=c+(v-c)*[1.10,1.10,1.10];pin=S(PACK['back']+.016,PACK['back']+.008,z);base=v.copy()
    # straps on the sides pull it in, a seam runs round under the lid
    for h in PACK['straps']:
        k=S(.014,.006,np.abs(y-h-.10*(z-.18)))*S(.080,.112,np.abs(x));base[:,0]-=np.sign(x)*k*.013;base[:,2]-=k*S(.18,.24,z)*.006;pin=np.maximum(pin,k)
    k=S(.007,.002,np.abs(lid_line(v)))*(z>PACK['back']+.02);n=v-np.stack([x*.55,y,np.full(len(v),.165)],1);n[:,1]=0;n/=np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-9);base-=n*(k*.004)[:,None];return base,rest,np.maximum(pin,k)
# ---- the hood, rolled up behind the collar
def hood_ring(p):
    x,z=p[...,0]-NECK[0],p[...,2]-NECK[2];return np.arctan2(x,z),np.hypot(x,z)
def hood(p,less=0.):
    a,r=hood_ring(p);y=p[...,1];k=np.sqrt(np.clip(1-(a/2.15)**2,.0004,1));c=.127+.004*np.cos(a);h=.512-.012*np.cos(a);u=(r-c)*.94+(y-h)*.34;w=-(r-c)*.34+(y-h)*.94;q=((np.abs(u/((.028-less)*k))**2.2+np.abs(w/((.057-less)*k))**2.2)**(1/2.2)-1)*(.028-less)*k
    return np.where(np.abs(a)<2.14,q,.03)
def hood_core(p):
    return np.minimum(hood(p,.007),coat(p,FR))
FR=rig.frames(rig.POSES['F'])
def hood_cut(v):
    a,r=hood_ring(v);c=np.stack([NECK[0]+.127*np.sin(a),np.full(len(v),.50),NECK[2]+.127*np.cos(a)],1);rest=c+(v-c)*[1.16,1.16,1.16];rest[:,0]*=1.07;rest[:,2]*=1.03
    return v.copy(),rest,np.maximum(S(.110,.103,r)*S(.50,.47,v[:,1]),S(1.95,2.08,np.abs(a)))
# ---- head: face, nose and neck, for the buff to lie on and for the strip of face that shows
def face(p):
    x,y,z=np.abs(p[...,0]),p[...,1],p[...,2];q=np.stack([x,y,z],-1)
    d=ball(q,(0,.010,.006),(.077,.106,.096),2.2);d=smin(d,ball(q,(0,-.066,-.034),(.050,.046,.058),2.2),.03);d=smin(d,ball(q,(.040,-.030,-.058),(.028,.024,.026)),.022)
    n=np.stack([p[...,0],y,z],-1);d=smin(d,rod(n,(0,-.004,-.092),(0,-.043,-.112),.0085),.012);d=smin(d,ball(q,(.0085,-.047,-.104),(.0075,.0065,.010)),.006);d=smin(d,ball(q,(0,-.046,-.112),(.0105,.0095,.0105)),.006)
    d=smax(d,-ball(q,(.0052,-.0535,-.107),(.0032,.0028,.0050)),.002);d=smin(d,ball(q,(0,-.076,-.092),(.024,.008,.012)),.010);return smin(d,rod(p,(0,-.08,.018),(0,-.25,.045),.056),.03)
def buff(p,less=0.):
    x,y,z=p[...,0],p[...,1],p[...,2];r=cubic([[-.235,.068,.064,.046],[-.18,.066,.062,.042],[-.145,.068,.067,.034],[-.120,.070,.077,.019],[-.095,.073,.093,.003],[-.060,.079,.101,-.002],[-.02,.082,.102,0]],y);rx,rz,c=r[...,0],r[...,1],r[...,2]
    d=((np.abs(x/rx)**2.2+np.abs((z-c)/rz)**2.2)**(1/2.2)-1)*np.minimum(rx,rz);nose=ball(p,(0,-.060,-.084),(.030,.028,.024));return np.maximum(np.maximum(smin(d,nose,.02),y+.02),-.235-y)
def buff_edge(p):
    """above zero is cut away: over the nose tip in front, lower at the cheeks, high again behind the ears; and open below"""
    x,y,z=p[...,0],p[...,1],p[...,2];a=np.abs(np.arctan2(x,-z));top=-.0585-.004*np.exp(-(a/.25)**2)+.016*S(.35,1.2,a);return np.maximum(y-top,-.172-y)
def buff_cut(v):
    x,y,z=v.T;rest=v.copy();rest[:,1]=-.06+(y+.06)*1.40;g=1.03+.10*S(-.07,-.13,y);rest[:,0]*=g;rest[:,2]=(z-.01)*g+.01;return v.copy(),rest,np.maximum(S(-.006,-.0025,buff_edge(v))*(y>-.1),S(-.155,-.168,y))
# ---- the helmet: a shell in two layers with a rim, vents and ear pads
def opening(p):
    """above zero is open: the face, and everything under the rim"""
    y,z=p[...,1],p[...,2]
    face_=np.minimum(-(z+.026+.35*np.clip(-(y+.015),0,.06)),.062-.012*(p[...,0]/.1)**2-y);low=-.060-.020*S(.0,.10,z)-y;return smax(face_,low,.012)
def dome(p,less=0.):return ball(p,(0,.020,.012),(.1165-less,.1200-less,.1400-less),2.25)
def helmet(p,fine=True):
    x,y,z=np.abs(p[...,0]),p[...,1],p[...,2];q=np.stack([x,y,z],-1);d=dome(q)
    if fine:
        # the upper shell stands 2.5 mm over the lower one, its edge running from the brow to the back
        e=y-.034-.38*(z+.02)*S(-.10,.10,z)+.10*(z+.02)*S(.02,-.1,z);d=d-.0026*S(-.0011,.0011,e);ridge=x-.030-.10*np.clip(.10-np.abs(z-.01),0,.1);d=d-.0016*S(.0012,-.0012,ridge)*S(.030,.036,e)
    d=smax(d,opening(q),.007 if fine else .010)
    if fine:
        for a,b,r in (((.049,.125,-.075),(.052,.150,-.035),.0052),((.050,.150,-.010),(.050,.146,.032),.0052),((.047,.140,.060),(.042,.108,.104),.0052),((.082,.090,-.060),(.090,.098,-.022),.0048),((.090,.098,.010),(.084,.088,.052),.0048),((.016,.040,.152),(.040,.040,.146),.0050),((.014,.062,.149),(.036,.062,.143),.0045)):
            # a slot cut in along the way from the middle of the head
            m=np.array([0,.02,.012]);A,B=(m+(np.array(e)-m)/(ball(np.array(e)[None],m,(.1165,.12,.14),2.25)[0]/.1165+1)*1.018 for e in (a,b));k=rod(q,A,B,r);inn=rod(q,m+(A-m)*.86,m+(B-m)*.86,r);d=smax(d,-np.minimum(k,inn),.0022)
    return d
def pads(p):
    x,y,z=np.abs(p[...,0]),p[...,1],p[...,2];q=np.stack([x,y,z],-1);return smin(ball(q,(.092,-.052,.004),(.019,.040,.042),2.6),rod(q,(.090,-.075,-.004),(.074,-.100,-.030),.0075),.012)
