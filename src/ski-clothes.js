// Ski clothes seen close, on High and Ultra: jacket, sleeves and trousers sewn from the same rows as the indoor clothes
// (cabin-clothing.js), with everything on them lying on the cloth itself. rider.js calls this for the near figure.
import * as T from 'three'
import {clamp,mix,smooth} from './trails.js'
import {rowsOf,pleat,sewn,ride} from './cabin-clothing.js'

const {sin,cos,abs,max,min,hypot,PI}=Math
const bell=(d,w)=>Math.exp(-d*d/(w*w)),tint=(c,k)=>new T.Color(c).multiplyScalar(k)
const dark='#101925',black='#090f1a',gray='#677286',silver='#b9c7d2'
// A place on a garment is a height and a turn: 0 in front, PI at the back, minus to the left.
const angle=turn=>turn-PI/2
// The cloth as it is drawn, n points round and flat between them and its rows, so that nothing sewn on sinks in.
function surface(rows,n,fold,square=2,skin=null){
  const up=rows.slice(rows.reduce((k,r,i)=>r[0]<rows[k][0]?i:k,0)),top=up.reduce((k,r,i)=>r[0]>up[k][0]?i:k,0),round=q=>Math.sign(q)*abs(q)**(2/square)
  const corner=([y,rx,rz,cz,cx],a,out)=>{const f=fold(y,a)+out;return new T.Vector3(cx+round(cos(a))*(rx+f),y,cz+round(sin(a))*(rz+f))}
  const at=(y,turn,out=0)=>{
    let i=1;while(i<top&&up[i][0]<y)i++
    const p=up[i-1],q=up[i],k=clamp((y-p[0])/(q[0]-p[0])),j=angle(turn)/2/PI*n,a=Math.floor(j)/n*2*PI,b=a+2*PI/n,u=j-Math.floor(j)
    return corner(p,a,out).lerp(corner(p,b,out),u).lerp(corner(q,a,out).lerp(corner(q,b,out),u),k)
  }
  return {at,skin}
}
function finish(s,pos,idx,ys){
  const g=new T.BufferGeometry().setIndex(idx).setAttribute('position',new T.Float32BufferAttribute(pos,3));g.computeVertexNormals()
  if(s.skin){const i=[],w=[];for(const y of ys){const [b,m]=s.skin(y);i.push(...b,0,0);w.push(1-m,m,0,0)}
    g.setAttribute('skinIndex',new T.Uint16BufferAttribute(i,4)).setAttribute('skinWeight',new T.Float32BufferAttribute(w,4))}
  return g
}
// The points of a path of [height, turn], eased through the ones given.
const along=(path,n)=>{const c=new T.CatmullRomCurve3(path.map(([y,t])=>new T.Vector3(t,y,0)),false,'centripetal');return c.getPoints(n).map(p=>[p.y,p.x])}
// Webbing or a flap, w wide and h thick, lying on the cloth along a path.
function strip(s,path,n,w,h){
  const pts=along(path,n),pos=[],idx=[],ys=[]
  pts.forEach(([y,t],i)=>{
    const [y0,t0]=pts[max(0,i-1)],[y1,t1]=pts[min(n,i+1)],go=s.at(y1,t1).sub(s.at(y0,t0)).normalize(),e=.02,round=s.at(y,t+e).sub(s.at(y,t-e)).divideScalar(2*e),rise=s.at(y+.004,t).sub(s.at(y-.004,t)).divideScalar(.008)
    const side=go.clone().cross(round.clone().cross(rise).normalize()),r2=round.lengthSq(),u2=rise.lengthSq()
    ;[[-1,-.002],[-.8,h],[.8,h],[1,-.002]].forEach(([k,out])=>{const v=s.at(y+side.dot(rise)/u2*w/2*k,t+side.dot(round)/r2*w/2*k,out);pos.push(v.x,v.y,v.z);ys.push(v.y)})
    if(i)for(let j=0;j<3;j++){const a=i*4+j;idx.push(a-4,a,a-3,a-3,a,a+1)}
  })
  return finish(s,pos,idx,ys)
}
// A patch pocket or a tab: a piece of cloth sewn on round its edge and full in the middle.
function patch(s,[y0,y1],[t0,t1],h,n=5,m=5){
  const pos=[],idx=[],ys=[]
  for(let i=0;i<=n;i++)for(let j=0;j<=m;j++){
    const u=i/n,v=j/m,edge=smooth(0,.16,min(u,1-u))*smooth(0,.16,min(v,1-v)),p=s.at(mix(y0,y1,u),mix(t0,t1,v),mix(-.002,h,edge));pos.push(p.x,p.y,p.z);ys.push(p.y)
    if(i&&j){const a=i*(m+1)+j,flip=t1>t0;idx.push(...(flip?[a-m-2,a-1,a-m-1,a-m-1,a-1,a]:[a-m-2,a-m-1,a-1,a-m-1,a,a-1]))}
  }
  return finish(s,pos,idx,ys)
}

// ---- the jacket ---------------------------------------------------------------------------------------------------
// Rows of [height, half width, half depth, set back]: the seat that closes the hem from below, the hem turned in, the body
// hanging straight from the chest, a shoulder that reaches over the top of the sleeve, a standing collar and its lining.
const HEM=3,RIM=.594
const coat=rowsOf([[-.172,.090,.075,.020],[-.164,.150,.115,.016],[-.146,.196,.141,.008],[-.128,.203,.147,.005],[-.140,.213,.156,.004],[-.129,.219,.161,.003],[-.103,.214,.156,.003],[-.082,.219,.160,.002],
  [-.030,.216,.156,.001],[.030,.213,.155,.001],[.060,.210,.151,.002],[.100,.208,.150,.002],[.180,.203,.147,.002],[.260,.207,.148,.001],[.330,.214,.148,.001],[.385,.226,.146,.003],[.420,.235,.140,.005],
  [.447,.231,.130,.006],[.469,.208,.118,.005],[.487,.168,.107,.002],[.503,.132,.099,-.001],[.516,.104,.093,-.005],[.526,.090,.088,-.009],[.548,.088,.087,-.015],[.578,.092,.092,-.023],[RIM,.090,.090,-.027],[.592,.084,.084,-.027],[.570,.077,.077,-.021],[.535,.070,.071,-.012],[.500,.062,.063,-.006]],.0300)
const first=coat.findIndex(r=>r[0]===-.140),rim=coat.findIndex(r=>r[0]===RIM)
// Where the pack's straps lie, right side: over the shoulder and round under the arm; the belt; the strap across the chest.
const strap=[[.420,2.92],[.488,2.58],[.510,2.12],[.516,1.57],[.508,1.12],[.487,.80],[.450,.60],[.380,.60],[.300,.70],[.225,.93],[.165,1.36],[.132,1.80],[.118,2.35],[.118,2.90]],belt=[[.076,2.95],[.066,2.35],[.062,1.5],[.058,.7],[.056,0]],chest=[[.372,.62],[.368,0],[.372,-.62]]
const pressed=[...along(strap,40).map(p=>[...p,.017]),...along(belt,24).map(p=>[...p,.021])]
const free=y=>smooth(-.100,-.075,y)*(1-smooth(.455,.500,y))
function drape(pack){
  return (y,a)=>{
    if(y<-.139)return 0
    const x=abs(cos(a)),front=max(0,-sin(a)),rear=max(0,sin(a)),side=Math.sign(cos(a))||1,open=free(y)
    // Cloth settles over the belt or the drawcord, is dragged from the armpit across the chest and hangs in long shallow pipes.
    let r=open*(.0125*bell(y-(pack?.098:.010),.050)*pleat(y*78+1.5*sin(2*a+.5)+1.2*sin(5*a+1))*(.35+.65*x)
      +.0105*bell(y-.330,.085)*bell(x-.80,.22)*pleat((y+.50*x)*58+side*.9+(rear?1.7:0))
      +.0070*bell(y-.170,.110)*pleat(5*a+y*16+side)*(.4+.6*x)
      +.0065*bell(y+.045,.045)*pleat(7*a+y*40+1.3*sin(3*a)))
    r+=.0050*bell(y+.103,.030)*pleat(24*a)*(y<-.1395?0:1) // gathered on the cord in the hem
    r+=(.006*bell(y-.335,.07)*bell(x-.42,.3))*front+.006*bell(y-.36,.07)*bell(x-.45,.25)*rear
    // The collar stands away from the chin and its front corners fall open.
    if(y>.52)r+=smooth(.535,.590,y)*(.013*bell(cos(a),.42)*(sin(a)<0?1:0)+.0016*sin(9*a+y*60))
    if(pack){
      let press=0,turn=abs(((a+PI/2+3*PI)%(2*PI))-PI)
      for(const [py,pt,w] of pressed){const d=hypot(y-py,(turn-pt)*.17);if(d<.07)press=max(press,bell(d,w));}
      r=r*(1-.8*press)-.0085*press
    }
    return r
  }
}
const loose=drape(false),laden=drape(true)
// The hem is cut level over the thighs and drops to a tail behind; the collar is highest at the nape and stays below the mouth from
// there round, also of a head that looks over its shoulder.
const cut=(y,a)=>.075*(1-max(0,sin(a))**1.5)*(1-smooth(-.115,.030,y))-(.036*smooth(.55,-.35,sin(a))+.014*max(0,-sin(a))**7)*smooth(.530,RIM,y)+.020*smooth(.545,RIM,y)*max(0,sin(a))
const AROUND=34,bodies=[surface(coat,AROUND,loose,2.2),surface(coat,AROUND,laden,2.2)]
const packed=c=>c.pack!=='#ffffff'
// A point on the jacket at a height and a distance from the spine, front or back, as rider.js's own on().
export function onJacket(y,x,back=0,out=.007){
  let turn=0;for(let k=0;k<4;k++)turn+=(abs(x)-bodies[0].at(y,turn).x)/.17
  const p=bodies[0].at(y,(back?PI-turn:turn)*(x<0?-1:1),out);return [p.x,p.y,p.z]
}
export function skiJacket(b,c,cloth){
  const shell=new T.Color(c.jacket),pants=new T.Color(c.pants),pack=packed(c),s=bodies[+pack],n=AROUND
  const g=sewn(coat,n,(col,y,a,i)=>{
    if(i<first)col.copy(pants).multiplyScalar(i<HEM?.9:.5)
    else if(i>rim+1)col.copy(shell).multiplyScalar(.26)
    else col.copy(shell).multiplyScalar(1-.22*bell(y+.103,.006)-.25*bell(y-.523,.005))
  },(y,a,i)=>i<first||i>rim+1?0:(pack?laden:loose)(y,a),(y,a)=>cut(y,a),null,2.2)
  // Room behind for either hip: standing on one leg pushed the thigh through the cloth.
  const p=g.attributes.position
  for(let k=2*n;k<p.count;k++){const a=k%n/n*2*PI;if(sin(a)>0)p.setZ(k,p.getZ(k)+.034*sin(2*a)**2*clamp((.06-p.getY(k))/.12))}
  g.computeVertexNormals()
  const bone=b.bone
  b.on(bone,cloth).add(g,null)
  // A soft hood lies folded round the back of the collar.
  b.on(bone,0).add(hood(),tint(shell,.95))
  // Storm flap beside the zip, the zip and its puller, two hand pockets and a chest pocket under their flaps.
  b.on(bone,cloth).add(strip(s,[[-.052,.035],[.1,.035],[.3,.035],[.5,.045],[.535,.055]],16,.026,.0035),tint(shell,.90)).on(bone,.5).add(strip(s,[[-.056,-.045],[.1,-.045],[.3,-.045],[.5,-.06],[.535,-.075]],20,.007,.0045),dark).block(silver,...onAt(s,.520,-.07,.007),.008,.026,.005,0,-.5)
  for(const k of [-1,1]){
    b.on(bone,0).add(strip(s,[[-.020,k*.50],[.035,k*.62],[.105,k*.82]],6,.024,.0042),tint(shell,.86))
     .add(strip(s,[[-.022,k*.44],[.033,k*.56],[.103,k*.76]],6,.005,.0018),dark)
     .block(black,...onAt(s,-.045,k*1.0,.008),.012,.022,.010)
  }
  b.add(strip(s,[[.292,-.43],[.335,-.41],[.388,-.40]],5,.020,.0042),tint(shell,.86)).add(strip(s,[[.292,-.36],[.335,-.345],[.388,-.335]],5,.005,.0018),dark)
  if(pack){
    b.on(bone,.12)
    for(const k of [-1,1]){
      const over=strap.map(([y,t])=>[y,t*k])
      b.add(strip(s,over.slice(0,10),14,.050,.0085),dark).add(strip(s,over.slice(9),6,.022,.0035),black)
       .add(strip(s,over.slice(6,9),6,.018,.0110),black).block(gray,...onAt(s,.225,k*.93,.011),.034,.016,.008,.003,0,-k*.7,k*.6,1)
       .add(strip(s,belt.map(([y,t])=>[y,t*k]),12,.036,.0065),black)
    }
    b.add(strip(s,chest,10,.016,.0035),black).block(gray,...onAt(s,.368,.12,.008),.028,.022,.009,.003,0,0,0,1).block(gray,...onAt(s,.056,0,.009),.052,.034,.011,.004,0,0,0,1)
  }
  b.on(bone,0)
}
const onAt=(s,y,t,out)=>s.at(y,t,out).toArray()
function hood(){
  const m=14,n=8,pos=[],idx=[]
  for(let i=0;i<=m;i++){
    const u=i/m*2-1,t=u*1.95,mid=max(0,1-abs(u)**2.6),r=.001+.039*mid,X=sin(t),Z=cos(t),wrinkle=.0045*mid*pleat(9*u+1)
    for(let j=0;j<n;j++){
      // Round the collar, hanging lower and further out behind.
      const v=j/n*2*PI,out=.084+.036*mid+cos(v)*(r*.95+wrinkle),y=.528-.034*mid-.010*abs(u)+sin(v)*(r*1.35+wrinkle)+.006*mid*sin(5*u+v)
      pos.push(X*out,y,-.010+Z*(out+.006*mid))
      if(i){const a=i*n+j,q=i*n+(j+1)%n;idx.push(a-n,a,q-n,q-n,a,q)}
    }
  }
  const g=new T.BufferGeometry().setIndex(idx).setAttribute('position',new T.Float32BufferAttribute(pos,3));g.computeVertexNormals();return g
}

// ---- sleeves and trousers: the elbow or the knee at the origin --------------------------------------------------------
const arms=[-1,1].map(s=>rowsOf([[-.250,.0310,.0310],[-.264,.0370,.0370],[-.262,.0425,.0430],[-.228,.0430,.0435],[-.213,.0470,.0480],[-.203,.0580,.0590],[-.184,.0615,.0625],[-.150,.0590,.0605],[-.100,.0585,.0600],[-.050,.0595,.0620,.003],
  [.000,.0610,.0645,.008],[.050,.0615,.0650,.004],[.110,.0650,.0685],[.180,.0690,.0735],[.235,.0680,.0725,0,-s*.005],[.275,.0600,.0640,0,-s*.012],[.305,.0465,.0500,0,-s*.019],[.325,.0320,.0350,0,-s*.023],[.336,.0170,.0180,0,-s*.024],[.338,.0004,.0004,0,-s*.024]],.0195,[[-.215,-.12],[-.055,.055],[.13,.27]]))
const sleeveFold=s=>(y,a)=>{
  const crook=.5-.5*sin(a),out=.5+.5*cos(a)*s,open=smooth(-.212,-.196,y)*(1-smooth(.265,.31,y))
  return open*(.0105*bell(y+.170,.040)*pleat(y*112+1.9*sin(a+s)+.9*sin(3*a)) // pushed up over the cuff of the glove
    +.0150*bell(y-.002,.060)*crook**2*pleat(y*112+2.6*cos(a))
    +.0060*bell(y+.02,.070)*(1-crook)**2*pleat(y*44+3.0*cos(a)*s+1)
    +.0080*bell(y+.090,.060)*pleat(y*42-2*a*s)
    +.0100*bell(y-.195,.080)*pleat(y*62-2.2*cos(a-.6*s)*(1.2-out)+1)
    +.0070*bell(y-.095,.055)*pleat(y*38+2*a*s))
}
export function skiSleeve(b,c,s,bones,cloth){
  const shell=new T.Color(c.jacket),k=(s+1)/2,fold=sleeveFold(s),skin=ride(bones,.085)
  b.on(0,cloth).add(sewn(arms[k],14,(col,y,a,i)=>i<3?col.set(black):col.copy(shell).multiplyScalar(cos(a)*s<-.6&&y>.1?.86:1),(y,a,i)=>i<4?0:fold(y,a),null,skin),null)
  // The ski pass lives in a pocket on the left forearm.
  if(s<0){const on=surface(arms[k],14,fold,2,skin);b.on(0,0).add(patch(on,[-.165,-.085],[-1.95,-1.05],.0055),tint(shell,.84)).add(strip(on,[[-.092,-1.90],[-.092,-1.10]],5,.006,.0075),dark)}
}
const legs=rowsOf([[-.385,.0480,.0540,.002],[-.422,.0580,.0660,.002],[-.452,.0730,.0900,-.004],[-.459,.0815,.0980,-.005],[-.450,.0870,.1030,-.005],[-.415,.0840,.0990,-.004],[-.370,.0770,.0880,.000],[-.300,.0695,.0785,.008],[-.220,.0680,.0770,.011],[-.150,.0695,.0755,.009],
  [-.080,.0725,.0760,.001],[.000,.0775,.0815,-.012],[.060,.0785,.0845,-.006],[.120,.0825,.0880,.000],[.200,.0915,.0965,.003],[.280,.0985,.1035,.004],[.340,.0995,.1045,.004],[.385,.0940,.0990,.002],[.420,.0840,.0880],[.444,.0740,.0780],[.466,.0540,.0570],[.480,.0260,.0280]],.0260,[[-.41,-.28],[-.085,.085],[.23,.42]])
const legFold=s=>(y,a)=>{
  const back=.5+.5*sin(a),front=1-back,inner=.5-.5*cos(a)*s,open=smooth(-.440,-.408,y)*(1-smooth(.36,.42,y))
  return open*(.0110*bell(y+.355,.045)*(.35+.65*front)*pleat(y*112+1.5*sin(a)+.7*sin(3*a)) // breaks over the boot
    +.0160*bell(y-.002,.065)*back**1.5*pleat(y*118+1.7*cos(a))
    +.0060*bell(y-.115,.055)*front*pleat((y+.05*cos(a))*78)
    +.0070*bell(y+.17,.10)*back*pleat(y*52+2*cos(a))
    +.0060*bell(y+.13,.08)*front*pleat(y*46-1.4*cos(a)*s+2)
    +.0090*bell(y-.300,.085)*inner*pleat(y*56+4.2*front+1)
    +.0035*pleat(3*a+y*14)*bell(y+.12,.2))
}
export function skiTrouser(b,c,s,bones,cloth){
  const pants=new T.Color(c.pants),fold=legFold(s),skin=ride(bones,.14),on=surface(legs,15,fold,2.2,skin)
  // The inside of the ankle is patched against the edges of the skis.
  b.on(0,cloth).add(sewn(legs,15,(col,y,a,i)=>i<3?col.set(black):col.copy(pants).multiplyScalar((y<-.30&&cos(a)*s<-.35?.62:1)*(cos(a)*s<-.5&&y>.2?.82:1)*(1-.3*bell(y+.440,.004))),(y,a,i)=>i<4?0:fold(y,a),(y,a)=>y<-.40?.022*max(0,-sin(a))**2*smooth(-.40,-.45,y):0,skin,2.2),null) // shorter in front, over the buckles
  // A cargo pocket with its flap on the outside of the thigh.
  b.on(0,0).add(patch(on,[.085,.205],[s*1.10,s*2.00],.0095),tint(pants,1.06)).add(patch(on,[.178,.222],[s*1.05,s*2.05],.0135,4,5),tint(pants,.92))
}
