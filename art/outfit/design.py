# What is sewn on every piece: takes the pixels' places on the clothes as cut (pose F, metres) and gives height, second colour, dark trim and print.
import numpy as np
import rig,shape,stuff
from sheet import S,G,noise,seam,thread,lies,box
fr=rig.frames(rig.POSES['F'])
class Look:
    def __init__(self,n):self.h=np.zeros(n);self.second=np.full(n,-.02);self.trim=np.full(n,-.02);self.print=np.full(n,-.02);self.cave=np.ones(n)
    def zip(self,d,ends,wide=.0026,garage=True):
        """a taped zip: a dark band with a groove down its middle; ends is above zero between its two ends"""
        k=S(-.002,.002,ends);self.h+=k*(lies(np.abs(d)-.0085,.0007)-.0010*G(d,.0009)+.0005*G(np.abs(d)-wide,.0012));self.trim=np.maximum(self.trim,np.minimum(wide+.0012-np.abs(d),ends));self.cave*=1-.45*k*G(d,.0016)
    def seam(self,d,along,where=1.,stitch=True):
        self.h+=where*(seam(d,along)+(thread(d,along) if stitch else 0));self.cave*=1-.40*where*G(d,.0018)
    def flap(self,d,thick,where=1.,shade=.0035):
        self.h+=where*lies(d,thick);self.cave*=1-.38*where*S(-.0005,.0004,d)*G(np.maximum(d,0),shade)
def mountain(x,y,s):
    """our own badge, as the game draws it: a ridge of two peaks in one bold stroke, s metres wide"""
    p=np.stack([x/s,y/s],-1);d=np.full(len(x),9.);line=np.array([(-.50,-.30),(-.14,.30),(.06,-.02),(.20,.16),(.50,-.30)])
    for a,b in zip(line[:-1],line[1:]):e=b-a;t=np.clip(((p-a)@e)/(e@e),0,1);d=np.minimum(d,np.linalg.norm(p-a-t[:,None]*e,axis=1))
    return (d-.072)*s
def coat(L,sh,at,F,lab):
    x,y,z=F.T;torso=lab<2;arm=~torso;front=lab==0;right=x>0;s=np.where(right,1.,-1.);A=sh.away
    edge=-shape.coat_edge(F,fr) # metres in from the hem, the cuffs and the collar's rim
    da=shape.limbs(F,fr,shape.SLEEVE,'fore','upper',.0001,None,.37);dt=shape.tube(F,np.eye(3),np.zeros(3),shape.COAT,2.2)
    t=np.empty(len(F));c=np.empty((len(F),3)) # along the sleeve from the elbow, and across it
    for n,on in (('L',~right),('R',right)):
        R0,o,_=fr['fore'+n];R1=fr['upper'+n][0];a,b=(F[on]-o)@R0,(F[on]-o)@R1;k=S(-.05,.05,a[:,1])[:,None];c[on]=a*(1-k)+b*k;t[on]=c[on][:,1]
    out=c[:,0]*s # towards the outside of the arm
    # shoulders in the second colour, over the front, the back and the head of the sleeve
    yoke=y-(.398-.10*np.clip(np.abs(x)-.07,0,.10)+.03*S(.02,.0,np.abs(x))*0)-np.where(front|(arm&(c[:,2]<0)),0,.012);yoke=np.where(y>.5,np.minimum(yoke,.505-y),yoke);dy=A(yoke);L.second=np.maximum(L.second,dy);L.seam(dy,x+z)
    # sleeves set in, sides, back panels
    L.seam(A(da-dt),x*0+np.arctan2(z,y-.40)*.12,1.*(np.abs(x)>.10));side=A(z-shape.cubic(shape.COAT,y)[:,2]);L.seam(side,y,torso*(np.abs(x)>.1)*S(.37,.35,y))
    L.seam(A(np.abs(x)-.098-.018*np.sin(y*5+1)),y,(lab==1)*S(.395,.385,y)*1.)
    # front zip under its own small flap, up to the chin
    L.flap(np.abs(x)-.0135,.0011,front*1.);L.h+=front*thread(np.abs(x)-.0115,y,0);L.zip(x,np.where(front,.592-y,-1))
    # chest pocket on the heart side, its zip slanting outwards, and the badge
    px=(x+.058)*np.cos(.22)+(y-.255)*np.sin(.22);py=-(x+.058)*np.sin(.22)+(y-.255)*np.cos(.22);L.zip(np.where(front,px,1),.070-np.abs(py));L.h+=front*thread(box(px,py,.0125,.077,.004),px+py,0)
    m=mountain(x-.066,y-.318,.046);L.print=np.maximum(L.print,np.where(front,-m,-.02));L.h+=front*lies(m,.0004,.0008)
    # hand pockets low on the front, each under a flap
    ux=(np.abs(x)-.118)*np.cos(.20)+(y+.030)*np.sin(.20);uy=-(np.abs(x)-.118)*np.sin(.20)+(y+.030)*np.cos(.20);k=front*1.
    d=box(ux,uy+.040,.066,.062,.012);L.h+=k*(lies(d,.0010)+thread(d+.004,ux+uy,0));d=box(ux,uy-.006,.071,.024,.007);L.flap(d,.0024,k,.006);L.h+=k*(thread(d+.0045,ux+uy,0)+.0006*G(ux,.02)*S(.0,-.02,uy))
    # hem, collar and cuffs: turned in and stitched; a tab that pulls the cuff tight
    low=torso&(y<.1);L.h+=low*(thread(edge-.024,x+z,0)+.0006*G(edge-.012,.010)*1.)-low*.0006*G(edge-.0245,.0012);top=torso&(y>.44);L.seam(A(y-.503-.012*z),x+z,top*1.);L.h+=top*thread(edge-.008,x+z,0)
    cuff=arm&(t<-.15);L.seam(edge-.034,out*3,cuff*1.);L.h+=cuff*thread(edge-.005,out*2,0)
    ang=np.arctan2(-c[:,2],out);d=box((ang-.35)*.050,edge-.0165,.036,.0105,.005);k=cuff*(np.abs(ang-.35)<1.4);L.flap(d,.0022,k,.004);L.trim=np.maximum(L.trim,np.where(k,np.minimum(-d,.02),-.02));L.h+=k*thread(d+.003,ang*.05,0)
    # the elbow is cut in three pieces so that it stays bent, and a pass pocket sits on the left forearm
    back=S(-.012,.008,c[:,2]*.75+out*.5)*arm;L.seam(A(t-.052-.45*np.clip(.03-c[:,2],0,.06)),out,back);L.seam(A(t+.062+.45*np.clip(.03-c[:,2],0,.06)),out,back)
    k=arm&~right&(out>.0);L.zip(np.where(k,A(t+.120-.5*c[:,2]),1),.030-np.abs(c[:,2]+.002))
    # under the arm a long zip lets the heat out
    k=arm&(out<0)&(t>.05);L.zip(np.where(k,A(c[:,2]-.006),1),.105-np.abs(t-.215))
def trousers(L,sh,at,F,lab):
    x,y,z=F.T;right=x>0;s=np.where(right,1.,-1.);A=sh.away;t=np.empty(len(F));c=np.empty((len(F),3));edge=-shape.trouser_edge(F,fr)
    for n,on in (('L',~right),('R',right)):
        R0,o,_=fr['shin'+n];R1=fr['thigh'+n][0];a,b=(F[on]-o)@R0,(F[on]-o)@R1;k=S(-.05,.05,a[:,1])[:,None];c[on]=a*(1-k)+b*k;t[on]=c[on][:,1]
    out=c[:,0]*s;zz=c[:,2];outer=out>0;side=A(zz-.004);L.seam(side,t,outer*1.);L.seam(A(zz-.010),t,(~outer)*1.)
    # a vent down the outside of the thigh, ending over the pocket
    L.zip(np.where(outer,A(zz+.020),1),.085-np.abs(t-.345))
    # pocket on the thigh: bellows, two stitched pleats and a flap with a pull tab
    arc=np.where(outer,np.arctan2(zz-.014,out)*.092,1);d=box(arc,t-.160,.060,.072,.010);L.flap(d,.0040,1.,.007);L.h+=thread(d+.005,arc+t,0)-.0012*G(np.abs(arc)-.022,.0016)*S(.0,-.004,d)*S(.215,.205,t)
    d=box(arc,t-.222,.066,.027,.008);L.flap(d,.0034,1.,.008);L.h+=thread(d+.0045,arc+t,0);d=box(arc,t-.192,.011,.011,.003);L.flap(d,.0014);L.trim=np.maximum(L.trim,-d)
    # bent knees: a panel over the front with darts at its ends
    f=S(.010,-.012,zz);L.seam(A(t-.072-.9*np.clip(zz+.052,0,.05)*1.0),out,f);L.seam(A(t+.088+.9*np.clip(zz+.052,0,.05)),out,f)
    for q in (.022,-.034):L.seam(A(t-q+.25*(zz+.02)),zz,G(np.maximum(np.abs(zz+.012)-.020,0),.006)*1.,False)
    # tough cloth on the inside of the ankles where the ski edges touch, a stitched hem, a zip at the outside
    d=np.maximum(np.maximum(t+.318-.04*np.cos(np.arctan2(zz,-out)*1.5),-1),.050*np.abs(np.arctan2(zz+.004,-out))-.062);d=np.where(outer,.05,d);L.trim=np.maximum(L.trim,-A(d));L.flap(d,.0009,(~outer)*1.);L.h+=(~outer)*(thread(d+.004,t+zz,0)+thread(d+.008,t+zz,0))
    L.h+=thread(edge-.021,out+zz,0)-.0006*G(edge-.0215,.0012)+.0005*G(edge-.010,.009);L.zip(np.where(outer,A(zz-.022),1),.075-np.abs(t+.375))
def pack(L,sh,at,F,lab):
    x,y,z=F.T;A=sh.away;out=z>stuff.PACK['back']+.02;ax=np.abs(x);front=z>.195
    # tough bottom, piping down the edges, the lid over the bag with its zip under the edge
    d=A(y-.078-.10*(z-.18));L.second=np.maximum(L.second,-d);L.seam(d,x+z,out*1.);e=A(ax-.112);k=out*S(.165,.18,z);L.h+=k*(.0017*G(e,.0017)-.0008*G(np.abs(e)-.0036,.0013));L.cave*=1-.3*k*G(np.abs(e)-.0036,.0013)
    lid=A(stuff.lid_line(F));L.flap(-lid,.0036,out*1.,.009);L.h+=out*thread(lid-.006,x+z,0);L.zip(np.where(out,lid+.016,1),.100-ax)
    # the pocket on the front opens with a zip round its top
    p=box(x,y-.172,.080,.094,.034);L.seam(A(p-.010),x+y,front*1.);L.zip(np.where(front,A(p),1),y-.115)
    # straps that pull the bag flat, with a buckle each, and two loops for skis at the bottom
    for h in stuff.PACK['straps']:
        d=np.maximum(np.abs(A(y-h-.10*(z-.18)))-.0095,np.where(out,-1,1));d=np.maximum(d,.074-ax);L.flap(d,.0021,1.,.005);L.trim=np.maximum(L.trim,-d);L.h+=.00035*np.sin((y-h)*2600)*S(0,-.002,d)
        b=box(z-.205,y-h-.10*(z-.18),.013,.0135,.004);b=np.where(ax>.09,b,1);L.flap(b,.0045,1.,.006);L.trim=np.maximum(L.trim,-b)
    m=mountain(x,y-.212,.082);L.print=np.maximum(L.print,np.where(front,-m,-.02));L.h+=front*lies(m,.0006,.0009)
def hood(L,sh,at,F,lab):
    a,r=stuff.hood_ring(F);A=sh.away
    for q in (-.60,.60):L.seam(A(a-q),r+F[:,1])
    u=(r-.127)*.94+(F[:,1]-.5)*.34;w=-(r-.127)*.34+(F[:,1]-.5)*.94;t=np.arctan2(w,u);L.seam(A(t-1.25),a*.13);L.h+=thread(A(t-1.25)-.014,a*.13,0)+.0006*G(A(t-1.25)-.008,.005)
def bands(L,P):
    """webbing, pads, buckles and plastic by what they are"""
    long,q,kind=P.T;is_=lambda *k:np.isin(np.round(kind),k).astype(float);w=is_(0);L.h+=w*(.00030*np.sin(q*22)+.00022*np.sin(long*2100)*np.sin(q*22+1.5))
    p=is_(1);L.h+=p*(.0011*S(.80,.86,np.abs(q))-.0010*G(np.abs(q)-.80,.05)+.0005*np.sin(long*1250)*np.sin(q*26)*S(.74,.66,np.abs(q)));L.h+=p*thread((np.abs(q)-.70)*.026,long,0)
    d=(np.abs(q)-.33)*.026;L.h+=p*lies(d,.0020)-p*.0012*G((long*1000%38-19)/1000,.0014)*S(.0,-.001,d);L.cave*=1-.45*p*S(-.0005,.0004,d)*G(np.maximum(d,0),.003);L.second=np.maximum(L.second,np.where(p>0,np.minimum(-d,.0065-np.abs((long*1000%114-57)/1000)),-.02))
    b=is_(2);L.h+=b*(-.0012*G(np.abs(q)-.52,.05)+.0006*np.sin(long*2200)*S(.5,.4,np.abs(q)));L.trim=np.maximum(L.trim,np.where(b>0,.02,-.02))
    return long,q,kind
def harness(L,sh,at,F,lab):bands(L,at)
def goggles(L,sh,at,F,lab):
    long,q,kind=bands(L,at);k=np.round(kind);L.second=np.maximum(L.second,np.where(k==3,(-.45-q)*.03,-.02)) # the foam behind the frame
    s=k==4;y=q*.0195;mid=np.abs(long-long[s].max()/2 if s.any() else long);L.h+=s*(.00030*np.sin(y*3600)-.0007*G(np.abs(q)-.90,.05));zig=np.abs((long*1000%30)-15)/1000;d=np.maximum(np.abs(np.abs(y)-.002-zig*.55)-.0020,np.abs(y)-.0135);d=np.where(mid>.022,d,1);L.second=np.maximum(L.second,np.where(s,-d,-.02));L.h+=s*lies(d,.0004,.0008)
def helmet(L,sh,at,F,lab):
    p=F-stuff.HEAD;x,y,z=p.T;rim=-stuff.opening(p);L.second=np.maximum(L.second,.0065-rim);L.h+=-.0008*G(rim-.0072,.0011);deep=stuff.helmet(p,False);L.second=np.maximum(L.second,-deep-.0032);L.cave*=1-.75*S(-.0015,-.006,deep)
    m=mountain(x,y-.094,.046);L.print=np.maximum(L.print,np.where(z<-.05,-m,-.02))
    # two thin lines painted back from the temple
    for k in (0,1):d=np.maximum(np.abs(sh.away(y-.052-.007*k-.36*(z+.02)*(z>-.02)))-.0012,np.maximum(-.034+.012*k-z,z-.075-.02*k));L.print=np.maximum(L.print,np.where(np.abs(x)>.05,-d,-.02)-.0002)
def buff(L,sh,at,F,lab):
    p=F-stuff.HEAD;e=-stuff.buff_edge(p);a=np.arctan2(p[:,0],-p[:,2]);L.h+=thread(e-.011,a*.09,0)+.0006*G(e-.0055,.005)-.0005*G(e-.0125,.001)+.00028*np.sin(a*150)*np.sin(p[:,1]*1500);q=np.stack([a*2.2,p[:,1]*30+np.abs(a)*2.4,np.zeros(len(a))],1);L.h+=.0042*S(-.070,-.100,p[:,1])*(1-np.abs(noise(q,3)))**2+.0016*S(-.066,-.090,p[:,1])*noise(q*[2.4,2.3,1],4)
    # a line drawing of a ridge runs round it
    r=.010*np.abs(np.mod(a*1.9,2)-1)+.006*np.abs(np.mod(a*4.3+.6,2)-1)
    for k in range(3):L.second=np.maximum(L.second,.0011-np.abs(sh.away(p[:,1]+.098+.0085*k-r*(1-.25*k))))
def face(L,sh,at,F,lab):
    p=F-stuff.HEAD;L.h+=.00012*noise(p*900,2)
def pads(L,sh,at,F,lab):
    p=F-stuff.HEAD;L.h+=.0004*noise(p*420,4)
    d=sh.away(np.hypot((p[:,1]+.052)/.040,(p[:,2]-.004)/.042)-.74);L.seam(d,np.arctan2(p[:,1]+.05,p[:,2])*.03,(np.abs(p[:,0])>.095)*1.)
def glove(L,sh,at,F,lab):
    long,q,kind=at.T;k=np.round(kind);A=sh.away;a=np.abs(q);hand=k==0;tube=(k>0)&(k<6);x,y,z=(F-GLOVE).T
    # leather inside the hand and round the finger tips, soft shell on the back
    inside_=A(np.where(hand,.46-a+.10*S(.0,.05,long),.40-a));tip=A(long-np.where(tube,np.where(k==5,.074,np.array([0,.060,.068,.062,.046,0,0,0])[np.clip(k,0,7).astype(int)]),9));leather=np.where(k<6,np.where(hand,np.minimum(inside_,.050-long),np.maximum(inside_,np.where(tube,tip,-1))),-.02);L.trim=np.maximum(L.trim,leather)
    L.h+=(k<6)*(lies(-leather,.0007,.0008)+thread(leather-.0030,long+q*.03,0));L.cave*=1-.35*(k<6)*G(leather,.0014);L.h+=S(0,.001,leather)*.00022*noise(F*620,3)
    # the guard over the knuckles and three padded ribs behind it
    g=np.where(hand&(a>.5),box(z,y+.040,.036,.0165,.007),1);L.second=np.maximum(L.second,-g);L.h+=thread(g+.0030,z+y,0)+.0009*lies(g,1,.001)*np.sin(z*330)*S(0,-.004,g);L.cave*=1-.3*G(g,.0016)
    for j in (0,1,2):d=np.where(hand&(a>.5),A(y+.010-.0105*j+.18*np.abs(z)),1);L.h+=-.0010*G(d,.0012)*S(.036,.030,np.abs(z));L.cave*=1-.25*G(d,.0012)*S(.036,.030,np.abs(z))
    m=mountain(z,y-.0185,.021);L.print=np.maximum(L.print,np.where(hand&(a>.6),-m,-.02))
    # quilting across the back of the fingers, ribs on the cuff that goes up the sleeve
    for u in (.0195,.0495):d=np.where(tube&(a>.45),long-u,1);L.h+=-.0006*G(d,.0010)
    rib=hand*S(.060,.066,long);L.h+=rib*.0005*np.sin(q*np.pi*46);L.second=np.maximum(L.second,np.where(rib>0,-.02,L.second))
    # webbing of the strap, its end in the colour of the skis
    s=(k==6)*1.;L.h+=s*.00025*np.sin(long*1900);L.second=np.maximum(L.second,np.where(k==7,.02,np.where(k>5,-.02,L.second)));L.h+=(k==7)*(.0005*np.sin(long*900)*S(.75,.6,a))
GLOVE=np.array([1.2,0,0])
DRAW=dict(coat=coat,trousers=trousers,pack=pack,hood=hood,harness=harness,goggles=goggles,helmet=helmet,buff=buff,face=face,pads=pads,glove=glove)
