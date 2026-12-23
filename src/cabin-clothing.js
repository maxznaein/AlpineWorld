// Close gondola portraits, made from curved cloth sections and sewn
// accessories. The exterior fleet never calls this builder. Everything
// shares the existing cabin's once-built vertex-colour mesh and lighting.
import * as T from 'three'
import {Parts} from './mesh.js'

const TAU=2*Math.PI
const rgb=c=>c?.isColor?c:new T.Color(c)
const dark=(c,k)=>rgb(c).clone().multiplyScalar(k)
const mix=(a,b,t)=>rgb(a).clone().lerp(rgb(b),t)
const v=(x,y,z)=>new T.Vector3(x,y,z)

// Padded strips follow a bent arbitrary spine. Rings narrow toward
// cuffs and meet at curved elbows; the side axis stays stable down a tube
// so its seam doesn't twist as the sleeve changes direction.
function fabric(b,paint,rings,n=10,{warp,top=false,bottom=false,level=false}={}){
  const spine=rings.map(([x,y,z])=>v(x,y,z)),pos=[],index=[],colors=[]
  for(let i=0;i<rings.length;i++){
    const [x,y,z,w,d,tint=1]=rings[i],dir=level?v(0,1,0):spine[Math.min(i+1,rings.length-1)].clone().sub(spine[Math.max(i-1,0)]).normalize()
    const right=Math.abs(dir.x)>.95?v(0,0,1):v(1,0,0)
    right.addScaledVector(dir,-right.dot(dir)).normalize()
    const front=right.clone().cross(dir)
    for(let j=0;j<n;j++){
      const a=j/n*TAU,C=Math.cos(a),S=Math.sin(a),p=v(x,y,z).addScaledVector(right,w*C).addScaledVector(front,d*S)
      const c=dark(paint,tint*(.99+.06*S+.028*Math.cos(2*a+i*.6)))
      if(warp)warp(p,c,Math.max(0,S),i)
      pos.push(p.x,p.y,p.z);colors.push(c.r,c.g,c.b)
      if(i){
        const p=(i-1)*n+j,q=(i-1)*n+(j+1)%n
        index.push(p,p+n,q,q,p+n,q+n)
      }
    }
  }
  const end=(i,flip)=>{
    const at=spine[i],c=dark(paint,rings[i][5]??1),mid=pos.length/3
    pos.push(at.x,at.y,at.z);colors.push(c.r,c.g,c.b)
    for(let j=0;j<n;j++){
      const a=i*n+j,b=i*n+(j+1)%n
      if(flip)index.push(mid,b,a);else index.push(mid,a,b)
    }
  }
  if(bottom)end(0,false)
  if(top)end(rings.length-1,true)
  const g=new T.BufferGeometry().setIndex(index)
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.computeVertexNormals();b.add(g,null)
}
// Thin relief for details only seen from the cabin aisle: model the
// raised front surface instead of submitting an unseen back hemisphere.
function dome(b,c,x,y,z,w,h,d,rz=0,n=8,ry=0,round=false){
  const pos=[],index=[],rings=round?2:1
  for(let r=0;r<rings;r++){
    const k=r===0?1:.68,step=r===0?0:.73
    for(let k0=0;k0<n;k0++){
      const t=k0/n*TAU
      pos.push(k*w*Math.cos(t),k*h*Math.sin(t),d*step)
      if(r>0){
        const a=(r-1)*n+k0,b=(r-1)*n+(k0+1)%n
        index.push(a,b,a+n,b,b+n,a+n)
      }
    }
  }
  const c0=pos.length/3;pos.push(0,0,d)
  for(let j=0;j<n;j++)index.push(c0,c0-n+j,c0-n+(j+1)%n)
  b.add(new T.BufferGeometry().setIndex(index).setAttribute('position',new T.Float32BufferAttribute(pos,3)),c,x,y,z,0,ry,rz)
}
function stitch(b,c,w,...points){
  const pos=[],idx=[]
  for(let i=0;i<points.length;i++){
    const [x,y,z]=points[i],previous=points[Math.max(0,i-1)],next=points[Math.min(points.length-1,i+1)]
    const dx=next[0]-previous[0],dy=next[1]-previous[1],l=Math.hypot(dx,dy)||1
    pos.push(x+w*dy/l,y-w*dx/l,z,x-w*dy/l,y+w*dx/l,z)
    if(i){const k=i*2;idx.push(k-2,k,k-1,k-1,k,k+1)}
  }
  b.add(new T.BufferGeometry().setIndex(idx).setAttribute('position',new T.Float32BufferAttribute(pos,3)),c)
}

// Rings eased through the ones given, three for each, so a face close up has no flat bands.
export const ease=(rings,n=3)=>rings.flatMap((b,i)=>i===rings.length-1?[b]:Array.from({length:n},(_,k)=>k/n).map(t=>b.map((q,j)=>{
  const c=rings[i+1],a=rings[Math.max(0,i-1)],d=rings[Math.min(rings.length-1,i+2)],n=k=>k[j]??1
  return n(b)+.5*t*(n(c)-n(a)+t*(2*n(a)-5*n(b)+4*n(c)-n(d)+t*(3*(n(b)-n(c))+n(d)-n(a))))
})))
const bell=(d,w)=>Math.exp(-d*d/(w*w))
// How far a point lies from the line a to b, seen from the front.
function fromLine(x,y,ax,ay,bx,by){
  const t=clamp01(((x-ax)*(bx-ax)+(y-ay)*(by-ay))/((bx-ax)**2+(by-ay)**2))
  return Math.hypot(x-ax-t*(bx-ax),y-ay-t*(by-ay))
}
const clamp01=n=>Math.max(0,Math.min(1,n)),smooth=(a,b,n)=>{const t=clamp01((n-a)/(b-a));return t*t*(3-2*t)}
const irises=['#46676e','#694b39','#8a8861','#3f514d','#67452e','#667b76']

// ---- a story person's head ---------------------------------------------------------------------------------------
// Seen close and moved by story-acting.js, looking along +z: one skin with the nose, sockets, cheekbones, lips' bed and jaw
// drawn out of it, eyeballs behind it, ears, and hair, brows and moustache in separate strands.
// Every part says what it is for the shader that moves it.
export const ACT={SKIN:0,HAIR:1,IRIS:2,GLINT:3,LID:5,UNDER:6,STILL:9,WHITE:10,NECK:11}
// The eyeball: middle, and half its width, height and depth. The lids and the skin round them lie on it.
// It faces a little outward, as the face curves away: `turn` metres back for each metre toward the temple (dx).
export const eye={x:.0325,y:.006,z:.0650,a:.0205,b:.0165,c:.0125,turn:.24}
const ball=(dx,dy,up=0)=>eye.z-eye.turn*dx+(eye.c+up)*Math.sqrt(Math.max(0,1-(dx/(eye.a+up))**2-(dy/(eye.b+up))**2))
// Rows of [height, half width, front, back] up the head, for a man and for a woman.
const heads=[
  [[-.107,.015,.050,.020],[-.1015,.030,.073,.018],[-.095,.0395,.083,.005],[-.087,.0480,.0855,-.015],[-.078,.0545,.0820,-.035],[-.066,.0598,.0850,-.055],[-.052,.0640,.0860,-.070],[-.036,.0675,.0830,-.084],
    [-.018,.0715,.0805,-.094],[.004,.0735,.0800,-.101],[.022,.0745,.0860,-.105],[.036,.0755,.0870,-.107],[.055,.0750,.0835,-.106],[.075,.0700,.0745,-.099],[.095,.0590,.0600,-.086],[.112,.0430,.0410,-.066],[.124,.0230,.0160,-.044],[.128,.0080,-.002,-.028]],
  [[-.104,.014,.052,.022],[-.0985,.0265,.071,.020],[-.092,.0355,.0795,.008],[-.085,.0430,.0820,-.012],[-.077,.0495,.0795,-.032],[-.066,.0557,.0835,-.052],[-.052,.0612,.0845,-.068],[-.036,.0668,.0820,-.082],
    [-.018,.0690,.0800,-.092],[.004,.0705,.0795,-.099],[.022,.0710,.0835,-.103],[.036,.0720,.0850,-.105],[.055,.0720,.0825,-.104],[.075,.0680,.0745,-.097],[.095,.0580,.0605,-.085],[.112,.0425,.0415,-.065],[.124,.0230,.0165,-.044],[.128,.0080,-.002,-.028]]
]
// A smooth curve through those rows.
function rowAt(rows,y){
  let i=0;while(i<rows.length-2&&rows[i+1][0]<y)i++
  const a=rows[Math.max(0,i-1)],b=rows[i],c=rows[i+1],d=rows[Math.min(rows.length-1,i+2)],h=c[0]-b[0],t=clamp01((y-b[0])/h)
  return [1,2,3].map(k=>{const m=(c[k]-a[k])/(c[0]-a[0])*h,n=(d[k]-b[k])/(d[0]-b[0])*h,t2=t*t,t3=t2*t;return (2*t3-3*t2+1)*b[k]+(t3-2*t2+t)*m+(3*t2-2*t3)*c[k]+(t3-t2)*n})
}
// The rows of points: close together where the mouth, the nose and the eyes are.
const rowHeights=(()=>{
  const out=[];for(let y=-.107;y<.128;){out.push(y);y+=y<-.078?.0042:y<-.052?.00155:y<-.027?.0020:y<-.008?.0034:y<.021?.00185:y<.074?.0030:.0078}
  out.push(.128);return out
})()
const front=72,back=24 // points across the face and round the back of the head
const turns=[...Array(front+1)].map((_,i)=>{const u=i/front*2-1;return Math.PI/2*(.52*u+.48*u*u*u)}).concat([...Array(back-1)].map((_,i)=>Math.PI/2+Math.PI*(i+1)/back))
// The skin is worked out on all of these points, and drawn on fewer: what lies between them is two small pictures, its colour
// and which way it faces (story-acting.js Face).
const fewRows=rowHeights.map((_,j)=>j).filter(j=>j%2===0||j===rowHeights.length-1),fewTurns=turns.map((_,i)=>i).filter(i=>i<=front?i%2===0:(i-front)%3===0).concat(turns.length)
const defaults={wide:1,jaw:1,nose:1,age:0,stubble:0,fem:.5,cheek:1,hollow:0,brow:1,plump:0,chin:1,tilt:0,hook:0,snub:0,freckle:0}
function storyHead(p,style,own){
  const [,,,skin,,accent]=p,h=new Parts(),f={...defaults,...own.tail&&{fem:1},...own.cut!=null&&{fem:own.cut?.85:.25,cheek:1.15,snub:.35,plump:.25},...own.face},hair=own.hair||'#4a3227',flesh=rgb(skin),blush=mix(skin,'#a84f41',.34),raw=mix(skin,'#c23a30',.42)
  const cold=own.indoor?0:1 // out in the frost the blood shows
  const {wide,jaw,nose,age,fem,cheek,hollow,brow,plump}=f,man=1-fem,tag=(g,act)=>{g.userData.act=act;h.add(g,null);return g}
  // Where the skin lies in front of the face at (x, y), before the head's own curve; also what shades it.
  const relief=(x0,y)=>{
    const x=Math.abs(x0),dx=x-eye.x,dy=y-eye.y-f.tilt*.05*dx
    let z=0
    // Brow ridge, the hollow of the socket under it and beside the nose, the cheekbone and the hollow below.
    z+=(.0010+.0042*man)*brow*bell(x-.026,.017)*bell(y-.0235,.0085)
    z-=.0085*bell(x-.029,.017)*bell(y-.0075,.0125)+.0030*bell(x-.0175,.008)*bell(y-.004,.010)
    z+=(.0052*cheek+.0030*plump)*bell(x-.047,.0150)*bell(y+.0190,.0115)+.0050*plump*bell(x-.040,.017)*bell(y+.044,.018)
    z-=(.0042*hollow+.0012*fem)*bell(x-.046,.011)*bell(y+.0500,.014)
    // Nose: the ridge, the ball of the tip, the wings with the groove behind them, the nostrils.
    const wide=nose*(.86+.18*man),up=smooth(-.0525+.0028*f.snub,-.0310+.0025*fem+.0030*f.snub,y)
    const ridge=.0232*nose*(1-.10*fem)*(1-smooth(-.040,.0225,y)**.84)+(.0012*man+.0030*f.hook)*bell(y+.004,.009)-(.0014*fem+.0022*f.snub)*bell(y+.012,.012)
    const across=(.0062+.0036*smooth(.012,-.032,y))*wide
    z+=ridge*up*Math.exp(-((x/across)**2))+.0046*nose*bell(x,.0104*wide)*bell(y+.0378,.0088)+.0034*(ridge*up/.0245)*bell(x-.0085*wide,.0060)*smooth(.010,-.030,y)*(1-.45*fem)
    z+=(.0092-.0024*fem)*bell(x-.0140*wide,.0060)*bell(y+.0402,.0070)
    z-=.0026*bell(x-.0205*wide,.0024)*bell(y+.0385,.0068)+.0040*bell(x-.0068*wide,.0034)*bell(y+.0462,.0022)
    // The bed of the lips, the groove over them, the crease over the chin, the chin.
    z+=.0042*bell(x,.021)*bell(y+.0635,.0125)-.0012*bell(x,.0026)*bell(y+.0530,.0045)-.0018*bell(x-.0262,.0040)*bell(y+.0650,.0045)
    z-=.0026*bell(x,.015)*bell(y+.0785,.0040)
    z+=(.0016+.0026*man*f.chin)*bell(x-.006*man,.0115)*bell(y+.0885,.0080)
    // Years: from the nose to the mouth, from the mouth down, bags, a line under them, the brow, jowls.
    const fold=(.18+.95*age)*bell(fromLine(x,y,.0200,-.0385,.0315,-.0640),.0030)*smooth(-.070,-.060,y),down=age*bell(fromLine(x,y,.0275,-.0680,.0300,-.0820),.0026)
    const bag=age*bell(fromLine(x,y,.021,-.0085,.044,-.0080),.0036),under=age*bell(fromLine(x,y,.0195,-.0120,.0420,-.0145),.0024)
    const rows=age*bell(((y-.0400-9*x*x)%.0105+.0105)%.0105-.00525,.0019)*bell(x,.036)*smooth(.036,.044,y)*(1-smooth(.066,.074,y))
    z+=.0020*(.3+age)*bell(fromLine(x,y,.0265,-.0370,.0385,-.0610),.0058)+.0034*bag+.0052*age*bell(x-.042,.010)*bell(y+.0755,.0095)-.0045*age*bell(x-.052,.012)*bell(y+.042,.013)
    const crow=age*bell(((y-.006+.35*(x-.056))%.0066+.0099)%.0066-.0033,.0012)*smooth(.0515,.0550,x)*(1-smooth(.063,.068,x))*bell(y-.004,.012)
    z-=.0010*crow+.0030*fold+.0024*down+.0022*under+.0013*rows+.0016*age*bell(x-.0060,.0014)*bell(y-.0240,.0065)
    const lines=Math.min(1,.85*fold+.9*down+.8*under+.7*rows+.6*crow)
    return {z,x,y,dx,dy,lines}
  }
  const rows=y=>{const a=rowAt(heads[0],y),b=rowAt(heads[1],y);return a.map((n,k)=>n*man+b[k]*fem)}
  // A point of the skin by height and turn, 0 to the front.
  const at=(y,turn)=>{
    let [w,fr,bk]=rows(y);const low=smooth(-.045,-.075,y)
    w*=wide*(1-low)+(wide*.35+jaw*.65)*low+.03*plump*smooth(.01,-.05,y)
    const mid=.034*smooth(-.070,-.108,y)-.006,S=Math.sin(turn),C=Math.cos(turn),n=2.35-.25*low
    const x=w*Math.sign(S)*Math.abs(S)**(2/n),ahead=C>0
    let z=mid+(ahead?fr-mid:bk-mid)*(ahead?1:1)*(ahead?Math.abs(C)**(2/n):Math.abs(C)**(2/2.1))
    return [x,z,ahead?smooth(0,.35,C):0]
  }
  // The skin's own shape at a height and a turn; the edge of the jaw climbs to the ear.
  const skinAt=(y,turn)=>{
    const [x,z0,ahead]=at(y,turn),r=relief(x,y),e=Math.hypot(r.dx/.0185,r.dy/.0112)
    let z=z0+r.z*ahead
    if(ahead){
      // Round the eye the skin rests on the ball, and behind the lids it falls away.
      const rest=ball(r.dx,r.dy,.0013)
      z+=(rest-z)*(1-smooth(.98,1.95,e))
      z-=.0090*(1-smooth(.80,.99,e))-.0011*bell(e-1.18,.09)*(r.dy>0?-1:-.35*age)
    }
    return {p:v(x,y+.026*smooth(.060,-.020,z0)*smooth(-.050,-.110,y),z),r,ahead,e}
  }
  // Brows are darker than fair hair and as dark as dark hair; between them the skin is shaded, so they are never a few lines.
  const {l:light,s:vivid}=rgb(hair).getHSL({}),browed=dark(mix(hair,'#8a6248',.75*smooth(.14,.32,light)*smooth(.2,.45,vivid)),mix1(.95,.50,smooth(.10,.45,light))),browAt=(x,y)=>{
    const t=(x-.0125)/.0385,rise=.0262+.0036*fem*(1-(2*t-1.15)**2)-.0030*man-.0060*smooth(.62,1,t);return smooth(-.06,.06,t)*(1-smooth(.85,1.08,t))*bell(y-rise,(.0040+.0016*man)*(brow*.4+.6)*(1-.55*smooth(.45,1,t)))
  }
  const combed=own.tail===2||own.cut===2?'loose':own.tail||own.cut?'tied':'short'
  const pos=[],col=[],idx=[],n=turns.length
  rowHeights.forEach((y,j)=>turns.forEach((turn,i)=>{
    const {p,r,ahead,e}=skinAt(y,turn),c=flesh.clone(),x=r.x
    // Blood under the skin: cheeks, nose, ears' side, chin; thinner and bluer under the eyes.
    const red=ahead*Math.min(1,.62*bell(x-.045,.016)*bell(y+.030,.017)+.34*bell(x,.013)*bell(y+.038,.010)+.22*bell(x,.012)*bell(y+.092,.010)+.30*bell(e-1,.35))
    c.lerp(blush,red*(.75+.35*fem))
    if(cold)c.lerp(raw,ahead*Math.min(.62,.46*bell(x-.044,.018)*bell(y+.026,.019)+.60*bell(x,.0145)*bell(y+.036,.0105)+.16*bell(x,.012)*bell(y+.092,.010)))
    c.lerp(dark(flesh,.70),ahead*.30*bell(x-.026,.013)*bell(y+.0075,.0060)*(.5+age))
    // Less light reaches the socket, beside the wings, under the nose, under the lip and under the jaw.
    let shade=1-.20*ahead*bell(x-.020,.008)*bell(y-.010,.009)-(.24-.10*fem)*ahead*bell(x-.0205*nose,.0026)*bell(y+.0395,.0065)-.20*ahead*bell(x,.016)*bell(y+.0495,.0032)-.16*ahead*bell(x,.016)*bell(y+.0785,.0035)-.30*smooth(-.094,-.110,y)
    shade*=1-.62*ahead*bell(x-.0068*nose,.0036)*bell(y+.0470,.0022)
    c.multiplyScalar(shade).lerp(dark(flesh,.42),.70*r.lines*ahead)
    // Skin that has seen many winters is uneven.
    c.multiplyScalar(1-age*(.05+.03*Math.sin(x*310+y*170)*Math.sin(y*260-x*90)))
    // The shadow of a beard follows the jaw and the lip.
    const beard=f.stubble*ahead*Math.max(smooth(-.050,-.070,y+.55*Math.max(0,x-.030)-.012*smooth(.05,.07,x)),bell(x,.024)*bell(y+.0535,.0048))*(1-bell(x,.020)*bell(y+.0655,.0065))
    c.lerp(rgb(hair),.34*beard).lerp(browed,(.48+.14*man)*ahead*browAt(x,y))
    if(f.freckle){const s=Math.sin(x*4217+Math.round(y*900)*12.9+(p.x>0?3:0))*43758.5;if(s-Math.floor(s)>.86)c.multiplyScalar(1-.20*f.freckle*ahead*bell(x-.022,.030)*bell(y+.022,.016))}
    // The scalp darkens before the first hairs, so there is no edge where they start.
    if(own.bare){const low=hairline(Math.atan2(p.x,p.z-skull.z),combed,age);c.lerp(dark(hair,.6),.62*smooth(low-.005,low+.010,p.y))}
    pos.push(p.x,p.y,p.z);col.push(c.r,c.g,c.b)
    if(j){const a=(j-1)*n+i,b=(j-1)*n+(i+1)%n;idx.push(a,b,a+n,b,b+n,a+n)}
  }))
  const fine=mesh3(pos,col,idx).attributes,few={pos:[],nor:[],col:[],uv:[],idx:[]},m=fewTurns.length,map=a=>{
    const d=new Uint16Array(n*rowHeights.length*4);for(let i=0;i<a.count;i++)for(let k=0;k<4;k++)d[4*i+k]=T.DataUtils.toHalfFloat(k<3?a.getComponent(i,k):1)
    const t=new T.DataTexture(d,n,rowHeights.length,T.RGBAFormat,T.HalfFloatType);t.wrapS=T.RepeatWrapping;t.magFilter=t.minFilter=T.LinearFilter;t.needsUpdate=true;return t
  }
  fewRows.forEach((j,y)=>fewTurns.forEach((i,x)=>{
    const from=j*n+i%n;for(const [to,a] of [[few.pos,fine.position],[few.nor,fine.normal],[few.col,fine.color]])to.push(a.getX(from),a.getY(from),a.getZ(from));few.uv.push((i+.5)/n,(j+.5)/rowHeights.length)
    // Under a helmet only the face shows, else what the hair and a hat leave bare.
    if(y&&x&&(own.bare?rowHeights[fewRows[y-1]]<Math.min(own.hat?.056:9,.018+Math.max(...[i,fewTurns[x-1]].flatMap(k=>[-.2,0,.2].map(d=>hairline(turns[k%n]+d,combed,1))))):rowHeights[j]<.092&&Math.abs(turns[fewTurns[x-1]%n])<1.95)){const a=(y-1)*m+x-1,b=a+m;few.idx.push(a,a+1,b,a+1,b+1,b)}
  }))
  const face=tag(mesh3(few.pos,few.col,few.idx).setAttribute('normal',new T.Float32BufferAttribute(few.nor,3)),ACT.SKIN)
  Object.assign(face.userData,{skin:true,ring:m,detail:{uv:few.uv,colour:map(fine.color),normal:map(fine.normal)}})
  // Neck: a man's is thicker and shows his throat; two cords run from behind the ears to the collarbones.
  const thick=.0455+.0100*man+.002*plump
  fabric(h,skin,ease([...own.indoor?[[0,-.205,-.070,thick*.70,thick*.52,.70],[0,-.172,-.054,thick*.90,thick*.76,.84]]:[[0,-.183,-.030,thick,thick,.86]],
    [0,-.140,-.037,thick*.96,thick*.90,.92],[0,-.100,-.026,thick*.98,thick,.80],[0,-.060,-.022,thick,thick*1.04,.8]]),20,{warp(q,c,side){
    const x=Math.abs(q.x),cord=bell(x-.020-.20*(q.y+.19),.0065)*side*smooth(-.075,-.11,q.y)
    q.z+=.0040*cord*(.6+.5*man)+.0050*man*bell(q.x,.0085)*bell(q.y+.135,.011)*side
    c.multiplyScalar(1+.05*cord-.10*side*bell(q.x,.012)*bell(q.y+.185,.012))
  }})
  h.parts.at(-1).userData.act=ACT.NECK
  // Under an open collar a thin neck warmer, close to the throat.
  if(!own.indoor)fabric(h,dark(accent,.8),ease([[0,-.200,-.028,thick+.012,thick+.013,.8],[0,-.160,-.034,thick+.007,thick+.008,1.05],[0,-.126,-.032,thick+.006,thick+.008,1.1],[0,-.120,-.031,thick+.001,thick+.002,.6]],2),18,{warp(q){q.y-=.10*Math.max(0,q.z)}}),h.parts.at(-1).userData.act=ACT.NECK
  const spot=(x,y)=>{ // the skin in front at (x, y): where a brow or a moustache grows
    let lo=-Math.PI/2,hi=Math.PI/2;for(let i=0;i<22;i++){const m=(lo+hi)/2;if(at(y,m)[0]<x)lo=m;else hi=m}
    return skinAt(y,(lo+hi)/2).p
  }
  for(const s of [-1,1]){
    eyeball(tag,s,irises[style],age)
    if(own.bare)ear(h,skin,cold?raw:blush,s,wide*rows(-.012)[0],1+.10*age+.05*man)
    // Brows, hair by hair: up at the inner end, lying along the arch, thin at the outer one.
    const list=[],count=95+Math.round(20*man),chance=dice(style*9+s+5)
    for(let i=0;i<count;i++){
      const t=(i+chance())/count,rise=.0262+.0036*fem*(1-(2*t-1.15)**2)-.0030*man-.0060*smooth(.62,1,t),x=.0125+.0385*t
      const thickly=(.0029+.0024*man)*(brow*.4+.6)*(1-.70*smooth(.45,1,t))*(.7+.3*smooth(0,.12,t)),y=rise+(chance()*2-1)*thickly
      const a=mix1(1.15,-.28,smooth(0,.35,t))+.35*(chance()-.5),l=.0050+.0026*chance()
      list.push({path:[0,.5,1].map(k=>{const q=spot(s*(x+l*k*Math.cos(a)),y+l*k*Math.sin(a)-.0012*k*k);q.z+=.0004+.0012*Math.sin(Math.PI*(.2+.6*k))+.0004*man;return q}),w:.00046+.00014*man,shade:.75+.50*chance()})
    }
    tag(blades(browed,list),ACT.HAIR)
  }
  if(own.moustache){
    const list=[],chance=dice(style+40)
    for(let i=0;i<100;i++){
      const t=(i+chance())/50-1,x=t*.0245,s=Math.sign(t)||1,y=-.0495-.0035*chance()-.0040*Math.abs(t)**1.6,l=.0085+.0045*chance(),a=-(1.25-.85*Math.abs(t))
      list.push({path:[0,.5,1].map(k=>{const q=spot(x+s*l*k*Math.cos(a)*.9,y+l*k*Math.sin(a)*.72);q.z+=.0008+.0036*Math.sin(Math.PI*Math.min(1,.16+.72*k))*(1-.45*Math.abs(t));return q}),w:.0032,n:9,tilt:0,out:()=>v(0,0,1)})
    }
    tag(locks(list,chance),ACT.HAIR)
  }
  h.hair=hair
  if(own.bare)crown(h,own.hat,style%2?-1:1,combed,age,1-smooth(.2,.6,age))
  else sides(h,own.tail||own.cut?1:0)
  return h
}
const mix1=(a,b,t)=>a+(b-a)*t
const dice=seed=>{let s=seed*7919+17;return()=>{s=(s*16807)%2147483647;return s/2147483647}}
function mesh3(pos,col,idx){
  const g=new T.BufferGeometry().setIndex(idx)
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3)).setAttribute('color',new T.Float32BufferAttribute(col,3))
  g.computeVertexNormals();return g
}
// Flat tapering hairs or locks along their paths: {path, w, shade, out} with `out` the way they face, or straight ahead.
function blades(paint,list,tip=0){
  const base=rgb(paint),pos=[],col=[],idx=[],side=v(),along=v()
  for(const {path,w,shade,out} of list){
    const at=pos.length/3,m=path.length-1
    path.forEach((q,j)=>{
      const t=j/m,o=out?out(q):v(0,0,1);along.copy(path[Math.min(m,j+1)]).sub(path[Math.max(0,j-1)]);side.crossVectors(along,o).normalize()
      const k=w*Math.min(1,.18+3*t)*(1-(1-tip)*t**2.6),c=shade*.97*(.82+.28*t),end=j===m&&!tip
      for(const s of end?[0]:[-1,1]){pos.push(q.x+side.x*k*s,q.y+side.y*k*s,q.z+side.z*k*s);col.push(base.r*c,base.g*c,base.b*c)}
      if(j){const a=at+2*(j-1);idx.push(a,a+1,a+2);if(!end)idx.push(a+1,a+3,a+2)}
    })
  }
  return mesh3(pos,col,idx)
}
// Locks of single hairs, drawn by faceMaterial in rider.js: {path, w, n, out}, n hairs side by side on a strip w to either side.
// Colour carries what the shader needs instead of a colour: 2 + how far across, how far along, and n + which lock.
export const strandAt=(u,v,n,seed)=>[2+u,v,n+.04+.9*seed]
export function locks(list,chance){
  const pos=[],nor=[],col=[],idx=[],side=v(),along=v()
  for(const {path,w,n=20,out,tilt=.5} of list){
    const at=pos.length/3,m=path.length-1,seed=chance(),lean=tilt*(chance()-.5)
    path.forEach((q,j)=>{
      const t=q.t??j/m
      const o=out(q);along.copy(path[Math.min(m,j+1)]).sub(path[Math.max(0,j-1)]);side.crossVectors(along,o).normalize().addScaledVector(o,lean).normalize()
      const k=w*(1-.35*t*t)
      for(const s of [-1,1]){pos.push(q.x+side.x*k*s,q.y+side.y*k*s,q.z+side.z*k*s);nor.push(o.x,o.y,o.z);col.push(...strandAt((s+1)/2,t,n,seed))}
      if(j){const a=at+2*j;idx.push(a-2,a-1,a,a-1,a+1,a)}
    })
  }
  return mesh3(pos,col,idx).setAttribute('normal',new T.Float32BufferAttribute(nor,3))
}
// White with its lid's shadow and the pink corner, an iris with a dark rim and spokes, a point of light.
function eyeball(tag,s,iris,age){
  const pos=[],col=[],idx=[],W=10,H=8,put=(col,c,k)=>col.push(c.r*k,c.g*k,c.b*k)
  for(let j=0;j<=H;j++)for(let i=0;i<=W;i++){
    const dx=(i/W*2-1)*.0180,dy=(j/H*2-1)*.0105;pos.push(s*eye.x+dx,eye.y+dy,ball(s*dx,dy)-.0035*smooth(.76,.96,Math.hypot(dx/.0185,dy/.0112)))
    // Its rim lies behind the lids, or it shows below them.
    put(col,mix(mix('#a59d95','#b3917f',.35*age+.5*smooth(.009,.017,Math.abs(dx))),'#b0584e',.75*smooth(-.0112,-.0142,dx*s)),1-.15*smooth(-.002,-.006,dy))
    if(i&&j){const k=j*(W+1)+i;idx.push(k-W-2,k-W-1,k,k-W-2,k,k-1)}
  }
  tag(mesh3(pos,col,idx),ACT.WHITE)
  const disc=(rings,x,y,act,n=20)=>{
    const pos=[],col=[],idx=[]
    rings.forEach(([r,c,up],j)=>{for(let i=0;i<n;i++){
      const a=i/n*TAU,dx=x+r*Math.cos(a),dy=y+r*Math.sin(a);pos.push(s*eye.x+dx,eye.y+dy,ball(s*dx,dy)+up)
      put(col,rgb(c),(j>1&&j<4?1+.30*Math.sin(i*2.4+j)*Math.sin(i*5.1):1)*(act===ACT.IRIS?1:1))
      if(j){const p=(j-1)*n+i,q=(j-1)*n+(i+1)%n;idx.push(p,q,p+n,q,q+n,p+n)}
    }})
    tag(mesh3(pos,col,idx),act)
  }
  disc([[.0069,'#2b3034',.00025],[.0062,'#23282c',.0005],[.0055,dark(iris,.95),.0006],[.0038,dark(iris,1.5),.0006],[.0024,dark(iris,.9),.0006],[.0022,'#08090a',.0006],[.0001,'#08090a',.0006]],0,0,ACT.IRIS)
  disc([[.0011,'#ffffff',.0011],[.0001,'#ffffff',.0011]],-.0019,.0021,ACT.GLINT,12)
}
// An ear: the rolled rim, the ridge inside it, the bowl, the lobe and the flap in front of the bowl.
function ear(h,skin,blush,s,wide,size){
  const pos=[],col=[],idx=[],n=18,rings=[1.02,1,.93,.82,.70,.54,.30,0]
  const turn=.50,flesh=rgb(skin)
  rings.forEach((r,j)=>{for(let i=0;i<n;i++){
    const a=i/n*TAU,C=Math.cos(a),S=Math.sin(a) // C toward the face, S up
    let u=r*C*(.0165+.0020*S)-.003*S*r,q=r*S*.0290-(S<0?.001:0)
    const rim=smooth(-1.15,-.55,-Math.abs(a-Math.PI*.80)/1.0+.55),bowl=bell((u-.0035)/.0085,1)*bell((q+.0025)/.0125,1),lobe=smooth(-.012,-.021,q)
    let up=.0065*bell(r-.93,.085)*(1-.75*lobe)*(.35+.65*rim)+.0042*bell(r-.62,.12)*smooth(.35,-.55,C)*(1-lobe)-.0046*bowl+.0040*lobe*(1-r*r)+.0045*bell(u-.0120,.0030)*bell(q+.0040,.0050)
    if(j===0)up=-.0065
    // Set back against the head, leaning out behind.
    const x=wide-.0008+up*Math.cos(turn)+(.0165-u)*Math.sin(turn)*.78-(j===0?.004:0),z=-.0085+u*Math.cos(turn)*1.02+up*Math.sin(turn)*.3
    pos.push(s*x,-.0125+q*size-.0015,z-.10*q)
    const c=flesh.clone().lerp(rgb(blush),.55+.3*bell(r-1,.2)).multiplyScalar(1-.55*bowl-.18*bell(r-.80,.06)*(1-lobe));col.push(c.r,c.g,c.b)
    if(j){const p=(j-1)*n+i,q1=(j-1)*n+(i+1)%n;idx.push(...s>0?[p,p+n,q1,q1,p+n,q1+n]:[p,q1,p+n,q1,q1+n,p+n])}
  }})
  h.add(mesh3(pos,col,idx),null)
}

// Hair lies on a skull a little larger than the head: a dark cap with a hairline, and locks laid over it along their own way.
const skull={y:.030,z:-.012,a:.0805,b:.1035,c:.0995}
const onSkull=(d,up=0)=>{const k=1/((Math.abs(d.x)/(skull.a+up))**2.35+(Math.abs(d.y)/(skull.b+up))**2.35+(Math.abs(d.z)/(skull.c+up))**2.35)**(1/2.35);return v(d.x*k,skull.y+d.y*k,skull.z+d.z*k)}
const away=q=>v(q.x/skull.a**2,(q.y-skull.y)/skull.b**2,(q.z-skull.z)/skull.c**2).normalize()
// How low hair grows, by the turn round the head from the front: brow, temple, in front of the ear, over it, the nape.
const hairline=(turn,kind,age)=>{
  const t=Math.abs(turn),back=age*(kind==='short'?1:.2),pts=[[0,.079+.004*back],[.32,.078+.009*back],[.62,.070+.016*back],[.88,.048+.008*back],[1.02,kind==='short'?-.008:.012],[1.17,kind==='short'?-.010:.002],[1.29,.016],[1.52,.021],[1.80,.021],[1.98,.004],[2.15,-.030],[2.5,-.058],[Math.PI,-.064]]
  let i=0;while(i<pts.length-2&&pts[i+1][0]<t)i++
  return mix1(pts[i][1],pts[i+1][1],smooth(pts[i][0],pts[i+1][0],t))
}
function crown(h,hat,part,kind,age,fringe){
  if(hat)knit(h,hat)
  const chance=dice(part+7),list=[],turnOf=q=>Math.atan2(q.x,q.z-skull.z),top=hat?.048:9
  // The cap: from the hairline up, hairs of its own, so skin never shows between the locks.
  const pos=[],nor=[],col=[],idx=[],cols=46,rows=6
  for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
    const turn=i/cols*TAU-Math.PI,low=hairline(turn,kind,age)-.003,a0=Math.asin(clamp01((low-skull.y)/skull.b*.5+.5)*2-1),a=mix1(a0,Math.PI/2,(j/rows)**.9)
    const q=onSkull(v(Math.sin(turn)*Math.cos(a)*skull.a,Math.sin(a)*skull.b,Math.cos(turn)*Math.cos(a)*skull.c),j?.0012:.0002),o=away(q)
    pos.push(q.x,q.y,q.z);nor.push(o.x,o.y,o.z);col.push(...strandAt(i/cols,j/rows,420,.5))
    if(j&&i&&(!hat||pos.at(-2-3*cols-3)<.050)){const p=j*(cols+1)+i,q=p-cols-1;idx.push(q-1,q,p-1,q,p,p-1)}
  }
  h.add(mesh3(pos,col,idx).setAttribute('normal',new T.Float32BufferAttribute(nor,3)),null)
  const add=(points,w,lift,steps=4,up=.0012,n=40,tilt=.35)=>{
    const path=[],curve=new T.CatmullRomCurve3(points),bow=chance()-.5,shift=.8*(chance()-.5)
    for(let j=0;j<=steps;j++){
      // Every lock bends in places of its own, or the bends of all of them make steps in the light.
      const t=(j+(j&&j<steps?shift:0))/steps,q=curve.getPoint(t);q.t=t
      q.x+=.004*bow*Math.sin(t*5)
      // The straight way between two points runs through the head; below its widest the hair hangs free.
      const on=onSkull(q.clone().sub(v(0,skull.y,skull.z)));q.lerp(on,smooth(-.005,.035,q.y))
      const o=away(q);path.push(q.addScaledVector(o,up+lift*Math.sin(Math.PI*Math.min(1,.10+.86*t))))
    }
    list.push({path,w,n,tilt,out:away})
  }
  const dir=(turn,y)=>{const s=Math.max(-.98,Math.min(.98,(y-skull.y)/skull.b)),c=Math.sqrt(1-s*s);return v(Math.sin(turn)*c*skull.a,s*skull.b,Math.cos(turn)*c*skull.c)}
  const place=(turn,y)=>onSkull(dir(turn,y))
  if(kind==='tied'){
    // Combed back from the hairline to where it is tied, over a second layer that starts higher up.
    const knot=v(0,-.052,-.098)
    for(let i=0;i<300;i++){
      const loose=i%11===0,turn=(i/300*2-1)*Math.PI*.985+.02*(chance()-.5),low=hairline(turn,kind,age),from=mix1(low-.002+.005*chance(),.125,chance()**2.2*(i%3?1:.10)),a=place(turn,from)
      const over=.10*Math.exp(-turn*turn/.8),b=onSkull(a.clone().lerp(knot,.36).sub(v(0,skull.y,skull.z)).add(v(0,over,0)),.001),c=onSkull(a.clone().lerp(knot,.72).sub(v(0,skull.y,skull.z)).add(v(0,over*.4,0)),.001)
      const k=onSkull(knot.clone().sub(v(0,skull.y,skull.z)).add(v(.010*Math.sign(turn)*chance(),.012*(chance()-.5),0)),.004)
      add([a,b,c,k],loose?.004:.0075+.0042*chance(),loose?.004+.006*chance():.0008+.0030*chance(),5,.0012,loose?3:35)
    }
  }else if(kind==='loose'){
    // Parted, falling over the ears to the shoulders; the first ones leave the forehead and sweep aside.
    for(let i=0;i<60;i++){
      const s=i%2?1:-1,t=chance(),turn=s*t*.95,end=s*mix1(1.05,1.45,chance()),w=skull.a+.012
      add([place(turn,hairline(turn,kind,age)-.001+.004*chance()),place(turn*1.25+s*.32,mix1(.092,.066,t)),place(end*.86,.045),v(Math.sin(end)*w,.0,skull.z+Math.cos(end)*w),v(Math.sin(end)*(w-.004),mix1(-.09,-.14,chance()),skull.z-.010+Math.cos(end)*w*.8)],.0070+.0040*chance(),.0010+.0022*chance(),9)
    }
    for(let i=0;i<218;i++){
      const s=i%2?1:-1,t=chance(),loose=i%12<1,along=mix1(1.05,-.35,t),x=part*.020*smooth(.2,.9,along)
      const a=onSkull(v(x-s*(.002+.003*chance()), /* a little across the parting, or the smooth scalp shines through */Math.cos(along-.35)*skull.b,Math.sin(along-.1)*skull.c),.0015)
      // Round to the middle of the nape and a little past it, or the neck shows between the two sides.
      const end=mix1(1.02,3.22,t)+.16*(chance()-.5),low=mix1(-.095,-.150,chance()),mid=place(s*mix1(.72,3.25,t),mix1(.070,.060,t)+.045*(chance()-.5)*smooth(.3,.6,t)),ear=v(Math.sin(end)*(skull.a+.012),.004,skull.z+Math.cos(end)*(skull.c+.008))
      const tip=v(Math.sin(end)*(skull.a+.004)*.98,low,skull.z-.004+Math.cos(end)*(skull.c-.004));ear.x*=s;tip.x*=s
      const wave=.006*Math.sin(end*9),bend=v(s*Math.sin(end)*(skull.a+.017),mix1(ear.y,low,.55),skull.z+Math.cos(end)*(skull.c+.010)+wave);tip.z-=.014*Math.cos(end)-wave;tip.x-=s*.012*(1-Math.abs(Math.cos(end)))
      add([a,mid,ear,bend,tip],loose?.004:.0105+.0055*chance(),loose?.008+.006*chance():.0030+.0045*chance(),7,.0012,loose?3:41)
    }
  }else for(let i=0;i<650;i++){
    // Short: from the crown forward over the top and to one side, down and back at the sides, close at the nape.
    const y01=1-(i+.5)/650*1.62,ring=Math.sqrt(Math.max(0,1-y01*y01)),turn=((i*2.39996+chance()*.3+Math.PI)%TAU)-Math.PI,low=hairline(turn,kind,age),y=skull.y+y01*skull.b
    if(y<low+.002||y>top)continue
    const loose=i%14===0,hang=.019*fringe*(.4+chance()),a=place(turn,y),high=smooth(.075,.110,y),ahead=smooth(-.055,.045,a.z)
    // Which way it is combed here.
    const way=v(-part*(.95-.35*fringe)*high*(.35+.65*ahead),-.95*(1-high),(1-high)*-.16+high*(ahead>.30?.35+.75*fringe:-.7)),l=mix1(.046,.060,high)*(.8+.45*chance())
    const at=k=>onSkull(a.clone().sub(v(0,skull.y,skull.z)).addScaledVector(way,l*k)),low1=q=>hairline(turnOf(q),kind,age)-(.004+.004*chance())-hang*(1-smooth(.4,1,Math.abs(turnOf(q))))
    let k=1;while(k>.2&&at(k).y<low1(at(k)))k-=.1 // cut where the hair ends
    if(k<=.3)continue
    add([0,k*.34,k*.68,k].map(at),loose?.004:mix1(.0050,.0080,high)+.0025*chance(),mix1(.0002,.0075,high*(.5+.5*ahead))+.0020*chance()*(high+.2),hat?3:4,.0012,loose?4:28)
  }
  // Fine short hairs along the edge, thinner than the rest and each its own way.
  if(!hat)for(let i=0;i<90;i++){
    const turn=(i/90*2-1)*1.35+.03*chance(),low=hairline(turn,kind,age),back=kind==='short'?-.5:1,a=place(turn,low-.004*chance()),l=.010+.012*chance(),s=Math.sign(turn)||1
    const b=onSkull(a.clone().sub(v(0,skull.y,skull.z)).add(v(s*l*(.35+.7*chance()),l*back*(1-.8*Math.min(1,Math.abs(turn))),-l*.4)))
    add([a,b],.0035,.0010,1,.0006,5,.1)
  }
  h.add(locks(list,chance),null)
}
// What shows of the hair under a rider's helmet: in front of the ears, and down the neck when it is long.
function sides(h,long){
  const list=[],chance=dice(3)
  for(const s of [-1,1])for(let i=0;i<(long?26:14);i++){
    const t=chance(),x=.0725+.004*chance(),z=.026-.060*t,y=.020,l=long?.048+.02*chance():.030+.014*chance()
    list.push({path:[0,.5,1].map(k=>v(s*(x+.004*Math.sin(3*k)),y-l*k,z-.010*k*k-(long?.014*k:0))),w:.0060+.003*chance(),n:14,tilt:.2,out:()=>v(s,0,.25).normalize()})
  }
  h.add(locks(list,chance),null)
}
// A knitted hat pulled over the ears: a ribbed brim turned up, a soft crown, a bobble.
export function knit(h,hat){
  fabric(h,hat,ease([[0,.022,-.014,.0890,.1040,.60],[0,.026,-.014,.0935,.1085,.98],[0,.064,-.014,.0925,.1080,.98],[0,.069,-.014,.0875,.1030,.62],
    [0,.078,-.015,.0890,.1040,.94],[0,.100,-.017,.0850,.0992,1.01],[0,.120,-.020,.0762,.0890,1.03],[0,.138,-.022,.0625,.0730,1.05],[0,.152,-.025,.0440,.0510,1.02],[0,.161,-.026,.0220,.0255,.96],[0,.164,-.026,.0050,.0055,.9]],1),56,{top:true,warp(q,c){
    const turn=Math.atan2(q.x,q.z),rib=Math.sin(turn*28),brim=1-smooth(.066,.074,q.y)
    q.y+=(.016*Math.cos(turn)+.006*Math.cos(2*turn))*smooth(.13,.05,q.y)
    q.x*=1+.010*rib*(.4+.6*brim);q.z*=1+.010*rib*(.4+.6*brim);c.multiplyScalar(1+.13*rib*(.45+.55*brim))
  }})
  const list=[],chance=dice(11);for(let i=0;i<115;i++){const a=chance()*TAU,u=chance()*2-1,r=Math.sqrt(1-u*u),d=v(r*Math.cos(a),u,r*Math.sin(a)),o=v(0,.181,-.026);list.push({path:[.35,.8,1.06].map(k=>o.clone().addScaledVector(d,.024*k)),w:.0043,shade:.65+.55*chance(),out:q=>v(d.z,.2,-d.x)})}
  h.add(blades(hat,list,.7),null)
}
export function faceParts(p,style,look=0,own=null){
  if(own)return storyHead(p,style,own)
  const [coat,pants,hat,skin,lens,accent]=p
  const h=new Parts(),short=style%3===1,broad=[1,.91,1.06,1,.95,1.025][style],flesh=rgb(skin)
  const hair=['#4a3227','#342728','#735a43','#272731','#674439','#504441'][style]
  const blush=mix(skin,'#a84f41',.29),lower=style%2?.015:.0
  fabric(h,skin,[
    [0,-.183,-.014,.056,.061,.86],[0,-.102,-.019,.058,.057,.94],[0,-.071,-.021,.058,.055,.96],[0,-.027,-.013,.063,.066,1]
  ],8)
  // A retroussé chin, wider cheekbones and narrower temples. Chin and
  // forehead curve away in profile; the face isn't a plate on the helmet.
  fabric(h,skin,[
    [0,-.103,.021,.029*broad,.042, .88],[0,-.085,.015,.053*broad,.066,.94],
    [0,-.058,.005,.071*broad,.083,1.01],[0,-.025,.002,.088*broad,.087,1.02],
    [0,.016,-.004,.088*broad,.081,1.0],[0,.053,-.008,.083*broad,.076,1.02],
    [0,.089,-.010,.073*broad,.066,1.0],[0,.111,-.012,.042*broad,.043,.98]
  ],12,{warp(point,c,side){
    const cheek=Math.exp(-((Math.abs(point.x)-.051)**2/.00065+(point.y+.035+lower)**2/.00087))*side
    const eyeSocket=Math.exp(-((Math.abs(point.x)-.036)**2/.00085+(point.y-.005)**2/.000105))*side
    point.z+=.013*cheek-.008*eyeSocket
    c.lerp(blush,.69*cheek).lerp(dark(flesh,.74),.18*eyeSocket)
    if(point.y<-.066)c.multiplyScalar(.96)
  }})
  // Model the bridge, tip and under-wing as one tapered curved nose.
  fabric(h,skin,[
    [0,-.049,.083,.010,.015,.83],[0,-.038,.085,.019,.023,.98],
    [0,-.024,.096,.014,.017,1.08],[0,.000,.086,.012,.014,1.01],
    [0,.029,.071,.007,.009,1.02]
  ],8)
  for(const s of [-1,1]){
    dome(h,mix(skin,'#64384a',.37),s*.012,-.042,.104,.0058,.0032,.0038,0,6)
    dome(h,skin,s*.078,-.022,-.004,.020,.026,.016,s*.11,8,s*.95,true)
    dome(h,blush,s*.087,-.024,.006,.008,.014,.005,s*.11,6,s*.82)
    dome(h,'#d9cfbd',s*.033,.006,.079,.017,.006,.006,s*.05,9,s*.17)
    dome(h,irises[style],s*.033+look*.013,.006,.086,.0058,.0050,.0024,0,8,s*.11)
    dome(h,'#242731',s*.033+look*.012,.006,.088,.0028,.0035,.0018,0,6)
    dome(h,'#efe8da',s*.033+look*.012-.0017,.008,.089,.0016,.00155,.001,0,6)
    dome(h,dark(skin,.84),s*.034,.014,.082,.020,.0042,.006,s*.06,8,s*.13)
    stitch(h,hair,.0037,[s*.017,.023,.082],[s*.033,.025,.085],[s*.050,.024,.080])
    dome(h,accent,s*.096,-.008,-.024,.029,.041,.020,s*.13,9,s*1.3,true)
  }
  const lip=mix(skin,'#91564c',.48),smile=style%3===0?.008:.004
  stitch(h,dark(lip,.76),.0028,[-.023,-.065+smile,.080],[-.010,-.064,.097],[.003,-.065,.100],[.016,-.063,.094],[.022,-.064+smile,.082])
  dome(h,lip,.001,-.070,.090,.016,.0034,.006,0,8)
  h.hair=hair
  // Soft helmet shell, shell edge and lining; lifted amber/blue goggles
  // sit above the brows and have real depth, straps and a catch of light.
  fabric(h,hat,[
    [0,.039,-.018,.088,.086,.67],
    [0,.052,-.017,.098,.099,.92],
    [0,.080,-.019,.104,.108,1.03],
    [0,.123,-.024,.095,.103,1.04],
    [0,.158,-.027,.074,.085,1.015],
    [0,.181,-.031,.045,.056,.98],
    [0,.187,-.034,.012,.018,.96]
  ],14,{top:true,warp(point,c,side){
    if(point.y<.09)point.y+=.018*side
    if(point.y>.11&&Math.abs(point.x)<.025)c.lerp(dark(hat,.83),.27)
  }})
  weldHelmet(h,hat,accent,lens,short)
  return h
}
// ---- what people wear indoors ------------------------------------------------------------------------------------
// A jumper, its sleeves and a pair of trousers for the rider's bones (rider.js build): shoulders that slope into the arm, cloth
// that bunches at the elbow, the waist and the back of the knee, and hems and cuffs with an edge to them.
// Rows of [height, half width, half depth, set back, set out]; between them a smooth curve, `gap` metres a step
// where the cloth folds, at the heights [from, to] of `folds`, and twice that where it hangs smooth.
export function rowsOf(rows,gap,folds=[[-9,9]]){
  const out=[]
  rows.forEach((b,i)=>{
    if(i===rows.length-1)return out.push([0,1,2,3,4].map(j=>b[j]??0))
    const c=rows[i+1],a=rows[Math.max(0,i-1)],d=rows[Math.min(rows.length-1,i+2)],y=(b[0]+c[0])/2,n=Math.max(1,Math.round(Math.hypot(c[0]-b[0],c[1]-b[1])/gap/(folds.some(([from,to])=>y>from&&y<to)?1:2))),g=(q,j)=>q[j]??0
    for(let k=0;k<n;k++){const t=k/n;out.push([0,1,2,3,4].map(j=>j?g(b,j)+.5*t*(g(c,j)-g(a,j)+t*(2*g(a,j)-5*g(b,j)+4*g(c,j)-g(d,j)+t*(3*(g(b,j)-g(c,j))+g(d,j)-g(a,j)))):b[0]+(c[0]-b[0])*t))}
  })
  return out
}
// Cloth folds are narrow ridges with wide hollows between them, not waves.
export const pleat=u=>(.5+.5*Math.sin(u))**2.4-.32
// Rings into a mesh. `fold(y,a)` is how far the cloth stands out there; a hollow is darker than a ridge.
export function sewn(rows,n,paint,fold,lift,skinning,square=2){
  const pos=[],col=[],idx=[],si=[],sw=[],c=new T.Color()
  rows.forEach(([y,rx,rz,cz,cx],i)=>{for(let j=0;j<n;j++){
    const a=j/n*TAU,C=Math.cos(a),S=Math.sin(a),f=fold(y,a,i),round=q=>Math.sign(q)*Math.abs(q)**(2/square)
    pos.push(cx+round(C)*(rx+f),y+(lift?lift(y,a):0),cz+round(S)*(rz+f))
    paint(c,y,a,i);c.multiplyScalar(1+Math.max(-.30,Math.min(.10,f*26)));col.push(c.r,c.g,c.b)
    if(skinning){const [k,w]=skinning(y);si.push(k[0],k[1],0,0);sw.push(1-w,w,0,0)}
    if(i){const p=(i-1)*n+j,q=(i-1)*n+(j+1)%n;idx.push(p,p+n,q,q,p+n,q+n)}
  }})
  const g=mesh3(pos,col,idx)
  if(skinning)g.setAttribute('skinIndex',new T.Uint16BufferAttribute(si,4)).setAttribute('skinWeight',new T.Float32BufferAttribute(sw,4))
  return g
}
export function jumper(wool,pants,fem=0){
  const f=fem,base=rgb(wool),cloth=rgb(pants)
  const w=(y,x)=>x*(1+.09*(1-f)*smooth(.500,.530,y)-.085*f*bell(y-.10,.13)-.035*f*smooth(.30,.42,y))
  const rows=rowsOf([[-.172,.090,.075,.020],[-.164,.150,.115,.016],[-.146,.192,.138,.008],[-.128,.198,.144,.006],[-.139,.206,.152,.005],[-.130,.213,.158,.004],[-.084,.209,.154,.004],[-.074,.205,.150,.004],
    [-.050,.219,.151,-.006],[.000,.212,.145,-.006],[.060,.200,.138,-.001],[.140,.195,.138,.004],[.220,.199,.141,.002],[.300,.206,.145,.000],[.360,.217,.146,.002],[.400,.225,.141,.004],[.430,.225,.132,.006],
    [.452,.213,.121,.006],[.473,.188,.110,.004],[.492,.153,.100,.000],[.509,.116,.092,-.004],[.521,.092,.086,-.008],[.528,.081,.082,-.011],[.542,.0785,.0805,-.013],[.549,.0735,.0755,-.014],[.546,.0675,.0690,-.014],[.520,.0640,.0650,-.013],[.490,.0600,.0600,-.010],[.480,.0004,.0004,-.010]]
    .map(([y,x,...r])=>[y,w(y,x),...r]),.0235)
  const hem=rows.findIndex(r=>r[0]===-.128),inside=rows.findIndex(r=>r[0]===.546)
  return sewn(rows,42,(c,y,a,i)=>{
    if(i<=hem)c.copy(cloth).multiplyScalar(.8);else c.copy(base).multiplyScalar(i>inside?.30:y<-.076?.93:1)
    if(i>hem)c.multiplyScalar(1-.30*bell(y+.074,.006)-.22*bell(y-.5235,.005))
  },(y,a,i)=>{
    if(i<=hem||y>.522)return 0
    const x=Math.abs(Math.cos(a)),front=Math.max(0,-Math.sin(a)),rearward=Math.max(0,Math.sin(a)),side=Math.sign(Math.cos(a))||1,free=smooth(-.080,-.055,y)
    // It sags over the band, hangs from the shoulders and pulls from under the arms.
    let r=.0105*free*bell(y-.004,.055)*pleat(y*92+1.7*Math.sin(2*a+.6)+1.1*Math.sin(5*a))*(.30+.70*x*x) // least where a chair or a lap touches it
    r+=.0070*bell(y-.315,.090)*bell(x-.80,.20)*pleat((y+.42*x)*66+side*.8+(rearward?1.6:0))
    r+=.0050*bell(y-.14,.12)*pleat(6*a+y*21+side)*(.35+.65*x)
    r+=.0025*rearward*bell(y-.10,.07)*pleat(y*70+3*x)
    // The chest, the shoulder blades, and a woman's bust under the wool.
    r+=(.006*(1-f)*bell(y-.335,.07)*bell(x-.42,.3)+.024*f*bell(y-.285,.055)*bell(x-.45,.26))*front**1.5+.007*bell(y-.36,.07)*bell(x-.45,.25)*rearward
    return r
  },(y,a)=>.062*(1-Math.max(0,Math.sin(a))**1.5)*(1-smooth(-.086,.075,y)),null,2.18)
}
// Sleeves and legs are drawn straight with the elbow or knee at the origin, and ride three bones (rider.js limb).
export const ride=(bones,spread)=>y=>[[bones[y<0?0:2],bones[1]],smooth(0,1,1-Math.abs(y)/spread)]
export function jumperSleeve(wool,s,bones){
  const base=rgb(wool),rows=rowsOf([[-.250,.0310,.0310],[-.268,.0365,.0365],[-.271,.0405,.0405],[-.264,.0435,.0435],[-.226,.0415,.0420],[-.216,.0410,.0415],[-.196,.0555,.0560],[-.150,.0560,.0570],[-.100,.0555,.0570],[-.050,.0570,.0585,.003],
    [.000,.0590,.0615,.007],[.050,.0600,.0620,.003],[.110,.0635,.0650],[.180,.0680,.0710],[.235,.0690,.0730,0,-s*.003],[.275,.0640,.0690,0,-s*.009],[.305,.0520,.0560,0,-s*.016],[.325,.0360,.0390,0,-s*.021],[.336,.0170,.0180,0,-s*.024],[.338,.0004,.0004,0,-s*.024]],.0155,[[-.22,-.12],[-.055,.055],[.13,.27]])
  return sewn(rows,16,(c,y,a,i)=>c.copy(base).multiplyScalar((i<2?.45:y<-.218?.92:1)*(1-.30*bell(y+.216,.006))),(y,a,i)=>{
    if(i<4)return 0
    const inner=.5-.5*Math.sin(a),out=.5+.5*Math.cos(a)*s,free=smooth(-.218,-.198,y)*(1-smooth(.27,.32,y)) // the crook of the elbow faces -z
    return free*(.0085*bell(y+.165,.045)*pleat(y*150+1.5*Math.sin(a+s)+.8*Math.sin(3*a))
      +.0095*bell(y+.004,.055)*inner**1.4*pleat(y*165+1.9*Math.cos(a))
      +.0040*bell(y-.05,.10)*(1-inner)*pleat(y*62+2.2*a)
      +.0062*bell(y-.19,.075)*pleat(y*74-2.1*Math.cos(a-.6*s)*(1.2-out)+1))
  },null,ride(bones,.085))
}
export function trouserLeg(pants,s,bones){
  const base=rgb(pants),rows=rowsOf([[-.380,.0480,.0540,.002],[-.404,.0530,.0600,.002],[-.410,.0575,.0650,.002],[-.404,.0615,.0695,.002],[-.384,.0605,.0685,.002],[-.340,.0600,.0690,.004],[-.290,.0590,.0680,.007],[-.220,.0600,.0700,.009],[-.150,.0625,.0700,.007],
    [-.080,.0660,.0710,.001],[.000,.0710,.0750,-.008],[.080,.0770,.0820,-.002],[.160,.0855,.0900,.002],[.240,.0940,.0995,.004],[.320,.0995,.1045,.004],[.380,.0940,.0990,.002],[.420,.0840,.0880],[.444,.0740,.0780],[.466,.0540,.0570],[.480,.0260,.0280]],.0175,[[-.40,-.27],[-.085,.085],[.23,.42]])
  return sewn(rows,18,(c,y,a,i)=>c.copy(base).multiplyScalar((i<2?.4:1)*(1-.35*bell(y+.384,.0035))*(1+.12*bell(y,.07)*Math.max(0,-Math.sin(a)))),(y,a,i)=>{
    if(i<4)return 0
    const back=.5+.5*Math.sin(a),front=1-back,inner=.5-.5*Math.cos(a)*s,free=smooth(-.404,-.372,y)*(1-smooth(.40,.45,y))
    return free*(.0090*bell(y+.330,.050)*(.45+.55*front)*pleat(y*128+1.6*Math.sin(a)+.7*Math.sin(3*a))
      +.0110*bell(y-.004,.060)*back**1.5*pleat(y*150+1.7*Math.cos(a))
      +.0050*bell(y-.10,.06)*front*pleat((y+.05*Math.cos(a))*90)
      +.0045*bell(y+.16,.09)*back*pleat(y*62+2*Math.cos(a))
      +.0075*bell(y-.33,.10)*inner*pleat(y*58+4.2*front+1)
      +.0030*pleat(3*a+y*14)*bell(y+.12,.2))
  },null,ride(bones,.14))
}

function portrait(b,p,style,look){
  b.add(faceParts(p,style,look).geo(),null,look*.024,1.180,.047+style%2*.017,style%2?.04:-.045,look*.36,look*.048)
}
function weldHelmet(h,hat,accent,lens,short){
  const strap=dark(accent,.63),plume=short?.09:.106
  for(const s of [-1,1]){
    stitch(h,strap,.010,[s*.093,.073,-.061],[s*.105,.084,-.020],[s*.099,.092,.033],[s*.077,plume-.003,.068])
    dome(h,dark(hat,.64),s*.045,.147,.035,.012,.003,.013,s*.17,7)
  }
  dome(h,strap,0,plume,.092,.081,.033,.024,-.04,12,0,true)
  dome(h,dark(lens,.65),0,plume+.003,.105,.073,.027,.020,-.04,12,0,true)
  dome(h,lens,-.022,plume+.011,.115,.036,.009,.008,-.15,10)
  dome(h,mix(lens,'#e4f4fb',.76),-.029,plume+.019,.119,.025,.0029,.003,.06,8)
}

function tailoredTorso(b,p,style,look){
  const [coat,pants,hat,skin,lens,accent]=p
  const sh=[1,.93,1.04,1,.92,1.03][style],front=mix(coat,accent,.28),darkCloth=dark(coat,.76)
  fabric(b,coat,[
    [0,.526,0,.149,.114,.78],[0,.553,.008,.171,.125,.91],
    [.010*look,.611,.009,.181,.132,1],[.014*look,.666,.013,.173,.129,.88],
    [.018*look,.726,.016,.183,.137,1.02],[.018*look,.825,.024,.210*sh,.136,1.09],
    [.020*look,.895,.027,.210*sh,.120,1.01],[.022*look,.956,.036,.141,.103,1.1],
    [.018*look,.991,.044,.082,.081,.96],[.017*look,1.039,.047,.065,.061,.91]
  ],12,{warp(point,c,frontFacing){
    const stitched=Math.sin(point.y*50+Math.abs(point.x)*12)
    if(frontFacing>.4)c.lerp(front,(point.y>.835?.47:.19)*frontFacing)
    const fold=Math.exp(-((point.y-.64)**2/.0024))*frontFacing
    point.z+=.006*stitched*fold
    c.multiplyScalar(1+.053*stitched*fold)
  }})
  fabric(b,accent,[
    [0,.995,.045,.079,.076,.76],[0,1.011,.050,.081,.076,.96],[0,1.038,.049,.077,.070,1.02],[0,1.059,.049,.069,.063,.84]
  ],8)
  const zip=dark(accent,.69),silver='#bdc4bc'
  stitch(b,zip,.006,[0,.556,.139],[.004,.610,.152],[.004,.665,.148],[.006,.726,.159],[.009,.824,.165],[.006,.899,.152],[.003,.956,.143],[.002,1.039,.124])
  dome(b,silver,.007,.942,.150,.011,.024,.008,.10,8)
  for(const s of [-1,1]){
    stitch(b,darkCloth,.004,[s*.142,.693,.104],[s*.114,.717,.125],[s*.087,.747,.140])
    stitch(b,front,.003,[s*.161,.850,.113],[s*.128,.888,.127],[s*.098,.921,.119])
  }
  // Unbranded avalanche-fit patch with a graphic ridge, not a decal.
  dome(b,accent,.123,.837,.132,.025,.019,.008,.1,8,.23)
  const label=style%2?'#d6ded4':'#eddabe'
  stitch(b,label,.0026,[.107,.830,.140],[.116,.843,.144],[.125,.832,.144],[.134,.841,.142],[.141,.832,.139])
}
function sleeve(b,p,style,side,look){
  const [coat,,hat,,,accent]=p
  const s=side,outer=s*(.249+.018*look),a=style%2===0?.024:-.018,reach=style%3===0&&s<0?-.036:.020,glove=dark(accent,.79)
  fabric(b,coat,[
    [s*.131,.884,.022,.065,.070,1.01],[s*.193,.857,.023,.089,.092,1.05],
    [s*.240,.774,.034,.082,.081,.93],[outer,.703,.074,.088,.075,1.01],
    [outer,.666,.105,.069,.070,.84],[outer-s*.008,.652,.150,.079,.071,1.04],
    [outer-s*.031,.630+a,.192,.068,.066,.94],[s*.174,.611+a,.241+reach,.067,.064,1],
    [s*.15,.596+a,.287+reach,.050,.052,.91],[s*.139,.590+a,.308+reach,.046,.048,.79]
  ],8,{warp(pt,c,face,i){
    if(i===3&&face>.57)c.lerp(rgb(accent),.21*face)
    if(i===5||i===7)c.lerp(dark(coat,.77),.18*(1-face))
  }})
  fabric(b,accent,[
    [s*.142,.593+a,.298+reach,.047,.049,.71],[s*.139,.59+a,.314+reach,.051,.052,.92],[s*.134,.588+a,.328+reach,.045,.043,.80]
  ],8)
  // Knuckle dome and thumb bend sit together on the thigh, flattening
  // into curled fingers rather than ending in a single dark cube.
  fabric(b,glove,[
    [s*.134,.586+a,.313+reach,.042,.044,.80],
    [s*.130,.576+a,.346+reach,.051,.037,1.02],
    [s*.124,.566+a,.382+reach,.042,.032,1.05],
    [s*.119,.549+a,.411+reach,.026,.023,.92],
    [s*.118,.541+a,.419+reach,.012,.016,.82]
  ],8)
  dome(b,glove,s*.090,.556+a,.367+reach,.022,.022,.037,-s*.19,8,s*1.1,true)
  for(const k of [-1,0,1]){
    dome(b,dark(glove,1.15),s*.126+k*.018,.585+a,.383+reach,.008,.006,.020,-.12*k,7)
  }
}
function leg(b,p,style,s){
  const [,pants,,hat,,accent]=p
  const x=s*(.107+(style%2)*.008),toe=style%3===1&&s<0?.035:0
  fabric(b,pants,[
    [x,.555,-.044,.082,.094,1.00],[x,.542,.027,.096,.093,1.08],
    [x+s*.010,.504,.115,.094,.088,1.01],[x+s*.020,.489,.205,.087,.078,.93],
    [x+s*.025,.485,.254,.085,.082,1.08],[x+s*.030,.464,.320,.080,.078,.94],
    [x+s*.034,.401,.352,.072,.073,1.02],[x+s*.037,.326,.363,.065,.069,.94],
    [x+s*.039,.263,.376,.066,.069,1.05],[x+s*.039,.224,.380+toe,.053,.067,.86],
    [x+s*.040,.177,.387+toe,.051,.062,.83]
  ],8)
  const shell=dark(pants,.62),sole='#263137',clip=style%2?mix(accent,'#92a394',.32):'#829593'
  // Ski boots have a set-back ankle, tall closed shell, rounded toe and
  // dark sole. The ankle sits under the knee rather than straight down.
  const t=x+s*.041
  fabric(b,shell,[
    [t,.037,.436+toe,.065,.126,.64],[t,.053,.440+toe,.071,.132,.90],
    [t,.074,.443+toe,.070,.128,.85],[t,.101,.430+toe,.066,.109,1.15],
    [t,.134,.397+toe,.060,.082,.96],[t,.189,.381+toe,.054,.067,1.04],
    [t,.225,.373+toe,.052,.063,.86]
  ],8)
  fabric(b,sole,[
    [t,.012,.440+toe,.064,.123,.73],[t,.025,.440+toe,.072,.132,.95],[t,.046,.441+toe,.069,.131,1]
  ],8)
  stitch(b,clip,.008,[t-.046,.101,.532+toe],[t,.111,.535+toe],[t+.043,.102,.527+toe])
  stitch(b,clip,.008,[t-.041,.151,.462+toe],[t,.160,.467+toe],[t+.043,.151,.457+toe])
}

// Local boot soles just above y=0; trouser hips at the original bench
// cushion. Profiles keep the opposing benches' feet out of the aisle.
export function stitchCabinPassenger(palette,style){
  const b=new Parts(),look=[.26,-.28,-.17,.17,-.36,.23][style]
  tailoredTorso(b,palette,style,look)
  for(const s of [-1,1]){leg(b,palette,style,s);sleeve(b,palette,style,s,look)}
  portrait(b,palette,style,look)
  return b.geo()
}
