import * as T from 'three'
import {vec,PI,TAU,Parts,group,put,loft,disposeTree} from './mesh.js'
import {clamp,mix,smooth} from './trails.js'
import {read,feet,towBar,towGrip} from './stance.js'
import {liven,still,inBoot,level} from './moves.js'
import {HERO,HERO_LITE} from './hero-mesh.js'
import {reshape,hairShape,choices} from './looks.js'
import {jumper as knitJumper,jumperSleeve,trouserLeg} from './cabin-clothing.js'
import {handShape,closeHand,grips} from './hands.js'
import {skiJacket,skiSleeve,skiTrouser,onJacket} from './ski-clothes.js'
import {outfitReady,outfitKind,outfitGeometry,wear,worn} from './outfit.js'

export const colors={
  skin:[['Sand','#d9a27f'],['Pearl','#f2c7ae'],['Honey','#c58554'],['Umber','#965b3b'],['Walnut','#713f2b'],['Espresso','#502d24']],
  jacket:[['Ember','#ff5016'],['Glacier','#209cde'],['Patrol','#ee2440'],['Spruce','#037567'],['Citron','#c3ed19'],['Aubergine','#763ebc'],['Chalk','#eeeae7'],['Carbon','#243040']],
  pants:[['Ink','#19263b'],['Copper','#c55822'],['Bark','#84684c'],['Ice','#d0dfec'],['Skylight','#1e65a1'],['Berry','#972345']],
  helmet:[['Carbon','#1c2634'],['Chalk','#f2f5f3'],['Fiery','#fe4816'],['Ocean','#006cb1'],['Volt','#e4fb2e'],['Rose','#ed6997']],
  goggles:[['Amber','#ff8513'],['Cobalt','#007bfb'],['Orchid','#ee4cfa'],['Emerald','#1be6cf'],['Silver','#c3d7ef'],['Red flash','#ff2c25']],
  deck:[['Lime','#d2fd13'],['Poppy','#ff3a11'],['Arctic','#24dbea'],['Gold','#ffab00'],['Violet','#8668fc'],['Bone','#faf7ed']],
  pack:[['Midnight','#203141'],['Rescue','#d93621'],['Khaki','#6a674b'],['Bluebird','#1372a1'],['Pollen','#f5af15'],['No pack','#ffffff']]
}
export const defaultSkier={skin:0,jacket:0,pants:0,helmet:0,goggles:0,deck:0,pack:0}
export const defaultBoard={skin:0,jacket:1,pants:1,helmet:1,goggles:2,deck:2,pack:3}
// The whole figure is one skinned mesh inside this budget, the lens and the skis or board on top.
export const budget={triangles:24000,calls:10,lite:8000}
const dark='#101925',black='#090f1a',slate='#364457',gray='#677286',ivory='#e9f1ed',silver='#b9c7d2',citron='#d7fb3b',skin='#d9a27f',lip='#a35a4c'
const tint=(color,n)=>new T.Color(color).multiplyScalar(n)
const {sin,cos,sqrt,abs,max,min,hypot,atan2}=Math
// Scratch values for posing, so a frame allocates nothing.
const turned=new T.Quaternion(),angles=new T.Euler(),axisZ=vec(0,0,1),hipLine=vec(),chestRight=vec(),chestFront=vec()
const flipAxis=vec(),flipTurn=new T.Quaternion(),flipBack=new T.Quaternion(),flipMiddle=vec(0,.95,0),flipSpot=vec()
const axisY=(yaw,lean=0)=>turned.setFromEuler(angles.set(-lean,yaw,0,'YXZ'))
// The short way round from heading a to heading b, and how fast a pole
// lying in the snow swings round (rad/s).
const turnTo=(a,b)=>((b-a+PI)%TAU+TAU)%TAU-PI,poleSwing=5
const spinBack=new T.Quaternion(),poleLie=new T.Quaternion(),poleDown=vec(0,-1,0),fallBody=new T.Quaternion(),fallLay=new T.Quaternion(),layAngles=new T.Euler(),pivot=vec(),spot=vec(),layAt=vec()

// Every piece of the figure is baked into one geometry and follows one bone,
// with a gloss that tells cloth from skin from moulded plastic.
class Kit extends Parts {
  bone=0
  gloss=0
  on(bone,gloss=0){this.bone=bone;this.gloss=gloss;return this}
  count(){return this.parts.reduce((n,g)=>n+g.index.count,0)}
  add(g,color,...at){
    const si=g.attributes.skinIndex,sw=g.attributes.skinWeight
    super.add(g,color,...at)
    const n=g.attributes.position.count
    if(si){g.setAttribute('skinIndex',si);g.setAttribute('skinWeight',sw)}
    else{
      const i=new Uint16Array(n*4),w=new Float32Array(n*4)
      for(let k=0;k<n;k++){i[k*4]=this.bone;w[k*4]=1}
      g.setAttribute('skinIndex',new T.BufferAttribute(i,4))
      g.setAttribute('skinWeight',new T.BufferAttribute(w,4))
    }
    g.setAttribute('gloss',new T.BufferAttribute(new Float32Array(n).fill(this.gloss),1))
    return this
  }
}
function dye(g,paint){
  const p=g.attributes.position,a=new Float32Array(p.count*3),c=new T.Color()
  for(let i=0;i<p.count;i++){paint(c,p.getX(i),p.getY(i),p.getZ(i),i);c.toArray(a,i*3)}
  g.setAttribute('color',new T.BufferAttribute(a,3))
  return g
}
function insignia(b,x,y,z,size,c=ivory){
  const at=(u,v)=>[x+size*u,y+size*v,z]
  const r=size*.081
  b.bar(c,r,at(-.52,-.27),at(-.066,.39),r,5)
  b.bar(c,r,at(-.075,.38),at(.33,-.26),r,5)
  b.bar(c,r,at(.115,-.27),at(.365,.12),r,5)
  b.bar(c,r,at(.336,.12),at(.596,-.27),r,5)
}
// Ski bindings sit in the frame of the boot: a toe piece, a heel piece with
// its lever, and the plate and brake between them.
function skiBinding(b,accent){
  b.block(dark,0,.037,-.07,.066,.014,.44)
   .block(slate,0,.06,-.266,.078,.04,.07,.012,0,0,0,1).block(accent,0,.079,-.25,.094,.012,.026).block(gray,0,.083,-.283,.04,.01,.03)
   .block(slate,0,.066,.14,.07,.062,.1,.014,0,0,0,1).block(accent,0,.106,.178,.05,.014,.075,0,-.4).block(gray,0,.1,.12,.058,.012,.03)
  for(const s of [-1,1])b.bar(gray,.005,[s*.05,.042,.09],[s*.064,.07,.2],.005,5)
}
// Strap bindings: a baseplate, a highback behind the calf and two ratchet straps.
function boardBinding(b,accent){
  b.block(black,0,.03,-.07,.14,.022,.27,.008,0,0,0,1)
   .block(dark,0,.19,.108,.118,.25,.02,.01,-.2,0,0,1).block(accent,0,.265,.127,.09,.03,.012,0,-.2)
   .block(slate,0,.176,-.045,.16,.05,.05,.014,.62,0,0,1).block(gray,.079,.16,-.03,.012,.04,.03,0,.62)
   .block(slate,0,.108,-.195,.156,.04,.04,.012,.35,0,0,1).block(gray,.076,.1,-.19,.012,.03,.026,0,.35)
  for(const s of [-1,1])b.block(dark,s*.07,.07,.03,.012,.07,.2)
}
export function makeDeck(width,len,board,color,n=28) {
  // Taper, sidecut, rocker and a bevelled steel running edge. Stations
  // crowd toward the tip and tail, where the shape turns.
  const b=new Parts(),profiles=[]
  for(let i=0;i<=n;i++){
    const k=sin((2*i/n-1)*PI/2)
    const end=abs(k),r=end>.90?(end-.90)/.10:0
    const y=.010+.085*Math.pow(smooth(.69,1.08,-k),2)+.042*Math.pow(smooth(.72,1.04,k),2)+.004*(1-k*k)
    const w=width*(.4+.118*k*k)*sqrt(max(.0002,1-r*r*.999))
    const z=k*len*.5-(board?0:.076)
    profiles.push({w,y,z,k})
  }
  const g=new T.BufferGeometry(),p=[],cs=[],indices=[]
  for(let i=0;i<n;i++){
    const a=profiles[i],d=profiles[i+1],k=(a.k+d.k)/4+.5
    const paint=(k<.185 || (k>.29&&k<.73) || k>.87)?color:k<.215|| (k>.79&&k<.825)?ivory:dark
    function quad(tl,tr,bl,br,c) {
      const start=p.length/3
      const cc=new T.Color(c)
      for(const a of [tl,tr,bl,br]){p.push(...a);cs.push(cc.r,cc.g,cc.b)}
      indices.push(start,start+2,start+1,start+1,start+2,start+3)
    }
    const row=(v,sgn,dy)=>[v.w*sgn,v.y+dy,v.z]
    const top=board?.011:.016
    quad(row(a,-1,top),row(a,1,top),row(d,-1,top),row(d,1,top),paint)
    quad(row(a,1,0),row(a,-1,0),row(d,1,0),row(d,-1,0),dark)
    for(const s of [-1,1]){
      const c0=s<0?0:top,c1=top-c0
      quad(row(a,s,c0),row(a,s,c1),row(d,s,c0),row(d,s,c1),slate)
      const edge=k<.1||k>.8?dark:ivory
      const e=s<0?[-1,-.895]:[.895,1]
      quad(row(a,e[0],top+.0006),row(a,e[1],top+.0006),row(d,e[0],top+.0006),row(d,e[1],top+.0006),edge)
    }
  }
  g.setIndex(indices)
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setAttribute('color',new T.Float32BufferAttribute(cs,3))
  g.computeVertexNormals()
  b.add(g,null)
  for(const s of [-1,1])for(let k=0;k<3;k++){
    const z=len*s*(.312+k*.02)-(board?0:.076)
    b.block(k?color:ivory,0,.03,z,width*.5,.004,width*.05,0,0,.5)
  }
  if(board)for(const s of [-1,1]){
    const fix=new Parts()
    boardBinding(fix,color)
    b.add(fix.geo(),null,0,0,.281*s,0,-PI/2-.252*s)
  }else skiBinding(b,color)
  return b.geo()
}
// A moulded shell lofted along the foot, a hinged cuff, buckles and a lugged sole.
function makeBoot(b,board,accent,fine,sewn){
  const n=sewn?16:fine?20:8,shell=board?slate:dark,wide=board?1.1:1
  b.block(black,0,.048,-.073,.1*wide,.03,.318,.012,0,0,0,1)
  b.add(loft([[-.15,.03*wide,.03,.085],[-.135,.048*wide,.052,.1],[-.09,.055*wide,.064,.11],[-.03,.058*wide,.064,.112],[.03,.06*wide,.056,.104],[.09,.058*wide,.045,.094],[.135,.052*wide,.038,.087],[.158,.037*wide,.029,.08],[.166,.012,.012,.078]],n),shell,0,0,-.065,-PI/2)
  b.add(loft([[.12,.05*wide,.056,-.002],[.17,.052*wide,.06,-.012],[.215,.053*wide,.06,-.022],[.245,.05*wide,.056,-.028],[.25,.04,.046,-.028]],n),board?dark:slate,0,0,-.005)
  b.block(accent,0,.115,.083,.05,.04,.012,0,.1)
  if(board){
    // Laces up a soft tongue.
    b.block(dark,0,.15,-.12,.05,.012,.16,0,.3)
    if(fine)for(let i=0;i<4;i++)b.block(ivory,0,.128+.017*i,-.185+.045*i,.062,.006,.008,0,.3)
  }else{
    b.block(silver,0,.157,-.105,.1,.01,.022,0,.2).block(silver,0,.134,-.168,.094,.01,.02,0,.24)
     .block(accent,0,.2,-.074,.078,.022,.012,0,-.16)
    if(fine)for(const s of [-1,1])b.oval(gray,.056*s,.166,-.012,.008,.014,.014,0,0,0,6).block(gray,s*.052,.15,-.105,.012,.014,.03,0,.2)
  }
}
// Indoors (cutscene.js): a plain winter shoe down to the floor, and an open hand, palm to the body and thumb forward.
function makeShoe(b,fine){
  const n=fine?20:8
  b.block('#2b2420',0,.013,-.045,.092,.026,.262,.011,0,0,0,1)
   .add(loft([[-.126,.022,.014,.036],[-.112,.037,.024,.043],[-.06,.045,.034,.052],[.0,.043,.042,.06],[.07,.040,.044,.062],[.106,.034,.038,.058],[.12,.018,.022,.05]].map(([z,w,h,y])=>[z,w,h,-y]),n).rotateX(PI/2),'#4a3a2e',0,0,-.045)
   .add(loft([[.05,.041,.052,.0],[.09,.043,.052,.0],[.13,.044,.05,-.002],[.2,.042,.046,-.004],[.21,.03,.034,-.004]],n),'#4a3a2e')
  if(fine)for(let i=0;i<4;i++)b.bar(ivory,.0035,[-.02,.087+.009*i,-.1+.02*i],[.02,.087+.009*i,-.1+.02*i],.0035,5)
}
// `glove` is a story person's: the same hand in leather, so it can open and point.
function makeHand(b,skin,s,fine,glove=0){
  const n=fine?16:8,nail=tint(skin,1.12),fold=tint(skin,.93)
  b.add(loft([[-.062,.013,.034],[-.03,.0165,.04],[.0,.0175,.038],[.03,.019,.029],[.06,.021,.027],[.11,.022,.028]],n),skin)
  for(let j=0;j<4;j++){
    const z=-.029+j*.0195,l=[.064,.075,.07,.054][j],r=[.0088,.0092,.0088,.0076][j]*(glove?1.3:1)
    b.line(skin,r,[0,-.05,z],[-s*.004,-.062-l*.45,z*1.03],[-s*.016,-.062-l*.82,z*1.02],[-s*.028,-.062-l,z])
    if(glove)b.oval(skin,-s*.028,-.062-l,z,r,r*1.1,r,0,0,0,8)
    else if(fine)b.oval(nail,-s*.022,-.062-l*.93,z,.005,.008,.0055,0,0,0,6).oval(fold,s*.011,-.052,z,.007,.008,.008,0,0,0,6)
  }
  b.line(skin,glove?.0145:.0112,[-s*.004,.012,-.028],[-s*.010,-.018,-.049],[-s*.016,-.048,-.056],[-s*.02,-.07,-.054])
  if(glove)b.add(loft([[-.035,.024,.046],[.0,.029,.044],[.03,.038,.04],[.055,.049,.049],[.102,.056,.056],[.104,.045,.045]],n),tint(slate,.8)).add(loft([[.058,.0515,.0515],[.074,.0535,.0535]],n),glove)
}
// A gauntlet glove in the frame of the wrist: the cuff runs up the forearm,
// the fist closes round the pole and the thumb wraps over it.
function makeGlove(b,accent,s,fine){
  const n=fine?16:6
  b.oval(black,0,-.014,0,.034,.05,.043,0,0,0,n)
   .oval(black,-s*.014,.004,.043,.02,.03,.022,0,0,0,fine?8:6)
   .add(dye(loft([[.012,.043,.043],[.055,.049,.049],[.102,.056,.056],[.104,.045,.045]],n),(c,x,y)=>c.set(y>.1?black:slate)),null)
  if(fine){
    for(let j=0;j<4;j++){
      const y=-.05+j*.0185,k=j===0?.9:1
      b.line(j%2?'#141d29':black,.0112*k,[s*.03,y+.004,.022],[s*.041*k,y+.002,-.012],[s*.026*k,y,-.043*k],[-s*.008,y-.001,-.05*k],[-s*.032,y-.001,-.03],[-s*.03,y,-.008])
    }
    b.line(black,.0125,[-s*.018,.02,.03],[-s*.036,.016,.006],[-s*.03,.014,-.026],[-s*.004,.014,-.047])
     .block(slate,s*.041,-.018,.012,.008,.05,.036,.004,0,0,0,1)
  }
  if(fine)b.add(loft([[.058,.0515,.0515],[.074,.0535,.0535]],n),accent)
   .block(black,s*.03,-.03,-.03,.03,.03,.04,.012,0,0,0,1)
}
// The gauntlet of a glove whose hand is a piece of its own (hands.js).
function makeCuff(b,accent){
  b.add(loft([[.034,.036,.033],[.050,.043,.042],[.078,.049,.049],[.124,.056,.056],[.126,.045,.045]],12),tint(slate,.8)).add(loft([[.081,.0515,.0515],[.097,.0535,.0535]],12),accent)
}
function makePole(b,accent,fine){
  const n=fine?6:4
  b.bar(black,.0145,[0,-.062,0],[0,.05,0],.017,fine?8:5)
   .bar(slate,.0085,[0,-.06,0],[0,-1.12,0],.0055,n)
   .bar(accent,.0092,[0,-.1,0],[0,-.38,0],.0085,n)
   .bar(silver,.005,[0,-1.11,0],[0,-1.2,0],.002,4)
   .add(new T.CylinderGeometry(.014,.046,.014,fine?14:6),black,0,-1.105,0)
  if(fine)b.oval(black,0,.054,0,.02,.012,.02,0,0,0,6).bar(ivory,.0094,[0,-.395,0],[0,-.42,0],.0094,n)
    .line(black,.0038,[0,.052,.008],[0,.054,.040],[0,.010,.062],[0,-.044,.046],[0,-.062,.012])
}
// The same profile with smooth rings between its rows (Catmull-Rom), for the figure seen close up.
function dense(rows,k){
  const out=[],at=(i,j)=>rows[clamp(i,0,rows.length-1)][j]??0
  rows.forEach((_,i)=>{
    if(i===rows.length-1){out.push([0,1,2,3].map(j=>at(i,j)));return}
    for(let t=0;t<1;t+=1/k)out.push([0,1,2,3].map(j=>{
      const a=at(i-1,j),b=at(i,j),c=at(i+1,j),d=at(i+2,j)
      return j?b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a))):b+(c-b)*t
    }))
  })
  return out
}
// Loose cloth: how far a fold stands out at a height and an angle round the body or the limb.
const crease=(y,a,seed)=>sin(y*61+2.3*sin(a+seed)+seed)*.6+sin(y*37-3*a+seed*2)*.4
// The jacket as rings of [height, half width, half depth, set back]. The
// first three are the seat of the trousers closing the hem from below,
// and the last rolls the collar in.
const torso=[[-.172,.09,.075,.02],[-.164,.15,.115,.016],[-.146,.198,.142,.008],[-.136,.212,.155,.004],[-.02,.208,.15,.004],[.06,.192,.137,.006],[.14,.185,.133,.004],[.22,.192,.138,.002],[.3,.2,.144,0],[.37,.212,.142,.004],[.42,.214,.134,.008],[.46,.198,.121,.01],[.49,.156,.106,.008],[.515,.112,.094,.002],[.535,.088,.086,-.006],[.575,.075,.08,-.018],[.6,.072,.077,-.026],[.596,.058,.062,-.026]]
// Indoors: the same body in a jumper with a round neck, no collar.
// Knitwear slopes from the neck to the arm with no padding on the shoulder.
const jumper=[...torso.slice(0,11),[.46,.202,.122,.01],[.489,.170,.108,.008],[.509,.118,.094,.002],[.522,.086,.084,-.006],[.526,.076,.078,-.01],[.518,.066,.068,-.012]]
// A point on the cloth at a height and a distance from the spine, front or back.
function onTorso(y,x,back=0,out=.007){
  let i=1
  while(i<torso.length-2&&torso[i][0]<y)i++
  const a=torso[i-1],b=torso[i],k=clamp((y-a[0])/(b[0]-a[0])),rx=mix(a[1],b[1],k)
  return [x*(1+out/rx),y,mix(a[3],b[3],k)+(back?1:-1)*(mix(a[2],b[2],k)*sqrt(max(0,1-x*x/(rx*rx)))+out)]
}
function makeBody(b,c,fine,sewn) {
  if(sewn===2)return
  if(sewn&&!c.hand){skiJacket(b,c,TAG.torso);makeBag(b,c,fine,onJacket);return}
  const on=onTorso
  if(c.hand&&fine){b.on(b.bone,TAG.torso).add(knitJumper(c.jacket,c.pants,c.fem),null).on(b.bone,0);return}
  const shell=c.jacket,shade=tint(shell,.56),knit=!!c.hand,form=knit?jumper:torso,n=fine?36:12,rings=fine?dense(form,2):form,step=fine?2:1
  b.on(b.bone,TAG.torso).add(dye(loft(rings,n,(v,j,a)=>{
    const i=j/step
    if(i>4&&i<11){
      const f=.004*sin(5*a+1.4*i)
      v.x+=cos(a)*f
      v.z+=sin(a)*f
      v.y+=.006*sin(a*3+i*.4)
    }
    if(fine&&v.y>-.13&&v.y<.44){
      // Folds gather at the waist and under the arms, and leave the zip and the pack flat.
      const f=crease(v.y,a,1.3)*(.0025+.0055*Math.exp(-(((v.y-.03)/.07)**2)))*min(1,abs(v.x)/.11)
      v.x+=cos(a)*f
      v.z+=sin(a)*f*.6
    }
    // Room behind for either hip: standing on one leg pushed the thigh through the cloth.
    if(i>1&&sin(a)>0)v.z+=.034*sin(2*a)**2*clamp((.06-v.y)/.12)
    // The hem is cut level over the thighs and drops to a tail behind,
    // so a leg swinging out meets trouser cloth and never the jacket.
    if(i>0&&i<4)v.y+=.075*(1-Math.pow(max(0,sin(a)),1.5))
    return v
  }),(col,x,y,z,k)=>{
    const ring=(k/n|0)/step
    if(ring<3)col.set(c.pants).multiplyScalar(.9)
    else if(ring===form.length-1)col.set(shade).multiplyScalar(.5)
    else col.set(shell).multiplyScalar((ring<4?.8:1)*(abs(x)>.15&&y>.15&&y<.42?.86:1)*(1+.035*sin(y*38+x*11)))
  }),null).on(b.bone,0)
  if(knit)return
  if(fine){
    // Drawcord toggles at the hem and a zipped vent under each arm.
    for(const s of [-1,1])b.block(black,...on(-.1,s*.165,0,.009),.014,.022,.01).bar(dark,.003,on(-.06,s*.17,0,.004),on(-.1,s*.166,0,.006),.003,4)
     .bar(dark,.0032,on(.24,s*.19,0,.002),on(.4,s*.19,0,.002),.0032,4)
  }
  // A folded hood rides behind the collar.
  b.oval(shell,0,.5,.098,.125,.058,.052,.4,0,0,fine?10:6)
  if(fine){
    // Front zip with its pull, two hand pockets and a chest pocket.
    b.on(b.bone,.5).line(dark,.0048,...[-.13,-.03,.08,.2,.31,.42,.5,.545,.59].map(y=>on(y,0,0,.004)))
     .block(silver,...on(.41,0,0,.008),.012,.03,.006)
    for(const s of [-1,1])b.bar(dark,.004,on(.0,s*.105,0,.005),on(.11,s*.15,0,.005),.004,5)
    b.bar(dark,.0035,on(.3,-.085,0,.005),on(.39,-.08,0,.005),.0035,5).on(b.bone,0)
  }
  makeBag(b,c,fine,on)
}
// The bag on the back, or the mark on the jacket without one. The sewn jacket (ski-clothes.js) brings its own straps.
function makeBag(b,c,fine,on){
  if(c.pack==='#ffffff'){
    if(fine)insignia(b,0,.33,on(.33,0,1,.006)[2],.13)
    return
  }
  const pack=c.pack
  b.on(b.bone,.12)
   .block(pack,0,.27,.228,.27,.42,.14,.055,-.04,0,0,fine&&on===onTorso?2:1)
   .block(tint(pack,.74),0,.19,.285,.22,.22,.06,.028,-.04,0,0,1)
   .block(dark,0,.085,.215,.25,.06,.11,.02,0,0,0,1)
  if(!fine)return
  b.block(tint(pack,1.35),0,.405,.265,.2,.1,.06,.028,-.12,0,0,1)
   .line(black,.006,[-.03,.47,.215],[-.03,.515,.205],[.03,.515,.205],[.03,.47,.215])
   .block(citron,0,.35,.3,.06,.008,.006,0,-.04)
  // Pocket welting, metal zip slider, cord and reflective shoulder tabs.
  b.line(black,.003,[-.102,.219,.302],[-.091,.268,.307],[0,.28,.309],[.091,.268,.307],[.102,.219,.302])
   .block(silver,.056,.274,.312,.014,.018,.011)
   .line(citron,.003,[.056,.27,.32],[.067,.239,.324],[.059,.235,.324])
  for(const s of [-1,1])b.block(gray,s*.119,.38,.292,.018,.047,.009,0,-.11)
  insignia(b,0,.19,.318,.07)
  for(const s of [-1,1]){
    // Shoulder strap over the top and round under the arm, compression straps on the bag.
    if(on===onTorso)b.line(dark,.015,[s*.085,.455,.15],[s*.1,.527,.01],on(.47,s*.108,0,.012),on(.38,s*.118,0,.012),on(.28,s*.13,0,.012),on(.19,s*.158,0,.01),[s*.2,.13,.02],on(.11,s*.13,1,.008))
    b.block(black,s*.137,.27,.235,.012,.03,.11).block(black,s*.137,.36,.23,.012,.03,.11)
     .block(gray,s*.14,.27,.262,.014,.034,.02)
  }
  if(on===onTorso)b.line(dark,.007,on(.37,-.118,0,.016),on(.37,0,0,.012),on(.37,.118,0,.016)).block(gray,...on(.37,.03,0,.016),.03,.022,.01)
   .line(black,.011,...[-.55,-.3,0,.3,.55].map(k=>on(.06,.184*sin(k*PI),abs(k)>.5,.008)),[.19,.06,.04]).block(gray,...on(.06,0,0,.014),.05,.03,.012)
  b.on(b.bone,0)
}
// The curved face of the goggles: a notch for the nose and rounded ends.
// The soft lining between a helmet's edge and the cheeks: [height, half the helmet, half the face], measured on both meshes.
const lined=[[-.092,.099,.048],[-.075,.1,.054],[-.05,.103,.06],[-.02,.109,.064],[.01,.113,.065],[.04,.113,.063],[.075,.11,.06]]
function lining(){
  const p=[],uv=[],idx=[],g=new T.BufferGeometry(),n=6
  for(const k of [-1,1])lined.forEach(([y,out,face],j)=>{for(let i=0;i<=n;i++){
    const t=i/n,a=p.length/3
    p.push(k*(out+(face-out)*t),y,-.03-.02*sin(t*PI)+.006*t);uv.push(t,j/6)
    if(i<n&&j<lined.length-1)idx.push(...k>0?[a,a+1,a+n+1,a+n+1,a+1,a+n+2]:[a,a+n+1,a+1,a+1,a+n+1,a+n+2])
  }})
  g.setIndex(idx);g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals()
  return g
}
function shield(w,h,z,n=16,jmax=4){
  const p=[],idx=[],uv=[],g=new T.BufferGeometry()
  for(let i=0;i<=n;i++){
    const t=i/n*2-1,r=abs(t),x=w*sin(t*1.16)
    const edge=r>.84?sqrt(max(.02,1-((r-.84)/.16)**2)):1
    for(let j=0;j<=jmax;j++){
      const v=j/jmax
      const yy=.009+h*edge*(2*v-1)+.016*(1-v)*Math.exp(-t*t*19)
      p.push(x,yy,-z*cos(t*1.014)-.018+(.009*v*v-.006*v)-.005*sin(v*PI))
      uv.push(i/n,v)
      if(i<n&&j<jmax){
        const k=i*(jmax+1)+j
        idx.push(k,k+1,k+jmax+1,k+jmax+1,k+1,k+jmax+2)
      }
    }
  }
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}
const lensShape=fine=>shield(.103,.039,.109,fine?28:8,fine?6:2)
// What a bare face (showFace) replaces, drawn last so it can be left out: face, buff, ears, hair and the goggle frame.
function makeCover(b,c,fine){
  const skin=c.skin,flush=tint(skin,.79)
  const bone=b.bone
  b.on(bone,.3).add(dye(loft([-.106,-.098,-.086,-.074,-.064,-.056,-.05,-.044,-.038,-.032,-.024,-.014,0,.03].filter((_,i)=>fine||i%2===0||i>11).map(y=>{
      const k=smooth(-.115,-.04,y);return [y,mix(.036,.083,k),mix(.056,.097,k),-.002]}),fine?36:14,(v,i,a)=>{
      // Points crowd round the middle of the face, where the nose and the cheeks are.
      let d=a-1.5*PI;if(d<-PI)d+=TAU
      d=Math.sign(d)*PI*Math.pow(abs(d)/PI,1.6)
      const rx=v.x/(cos(a)||1),rz=(v.z+.002)/(sin(a)||1),y=v.y
      if(abs(cos(a))>1e-6&&abs(sin(a))>1e-6){v.x=rx*sin(d);v.z=-.002-rz*cos(d)}
      const x=abs(v.x),bell=(q,w)=>Math.exp(-q*q/(w*w))
      if(v.z<0)v.z-=.025*bell(x,.0105+.004*smooth(-.02,-.045,y))*smooth(-.062,-.047,y)*(1-.45*smooth(-.044,.0,y))
        +.006*bell(x-.0125,.006)*bell(y+.047,.008)+.007*bell(x-.045,.021)*bell(y+.036,.022)
      return v}),(col,x,y,z)=>{
      const cheek=Math.exp(-(((abs(x)-.045)/.02)**2)-(((y+.04)/.02)**2)),nose=Math.exp(-((x/.014)**2)-(((y+.045)/.014)**2))
      col.set(skin).lerp(flush.clone().setRGB(flush.r*1.12,flush.g*.8,flush.b*.78),.4*cheek+.5*nose)
      if(y<-.052&&abs(x)<.018)col.multiplyScalar(.72)}),null)
  // Double rolled fleece follows the chin and lifts towards the ears.
  b.on(bone,.073).add(dye(loft([[-.129,.061,.068,.012],[-.101,.076,.086],[-.077,.083,.096],[-.061,.082,.101],[-.056,.08,.099]],fine?28:8,
    (v,i,a)=>{v.y+=.016*Math.abs(cos(a))*i/4;return v}),(col,x,y)=>col.set(dark).lerp(new T.Color(slate),smooth(-.1,-.07,y))),null)
  if(fine){
    const hair=['#43281d','#885934','#301e17','#251916'][colors.skin.findIndex(x=>x[1]===skin)%4]||dark
    for(const s of [-1,1]){
      b.on(bone,.24).oval(skin,s*.079,-.054,.003,.014,.027,.019,0,0,0,6)
        .oval(flush,s*.09,-.056,.003,.005,.014,.01,0,0,0,5)
      b.on(bone,0).add(loft([[-.096,.011,.014,.048,s*.053],[-.069,.029,.039,.042,s*.055],[-.041,.028,.045,.042,s*.061]],7),hair)
    }
  }
  b.on(bone,1).add(shield(.108,.046,.104,fine?28:8,fine?6:2),dark)
}
function makeHead(b,c,fine,sewn) {
  const n=sewn?14:fine?20:10,helmet=c.helmet,bone=b.bone
  // A neck gaiter up to the jaw. In sewn clothes it belongs to the chest: with the head it swung out through the open collar.
  b.on(sewn?0:bone,0).add(loft([[-.2,.05,.054,.04],[-.13,.055,.06,.022],[-.1,.061,.069,.006],[-.094,.05,.06,.004]],n),dark,...sewn?[0,.675,-.055]:[]).on(bone,0)
  if(sewn===2)return
  if(fine)for(const s of [-1,1])b.block(gray,s*.114,.011,.044,.007,.031,.009,0,0,s*.24)
  // The shell is cut away over the face and comes down over the ears.
  const cut=[.118,.1,.068,.03]
  const shell=[[-.066,.076,.086,.012],[-.07,.088,.098,.012],[-.052,.104,.116,.01],[-.02,.111,.126,.008],[.02,.114,.131,.006],[.05,.113,.131,.006],[.08,.106,.124,.006],[.105,.09,.106,.006],[.122,.062,.074,.006],[.131,.03,.036,.006],[.134,.004,.004,.006]]
  const hn=sewn?28:fine?36:10
  b.on(bone,1).add(dye(loft(fine?dense(shell,2):shell,hn,(v,j,a)=>{
    const i=fine?j/2:j,q=max(0,i-1),e=min(3,Math.floor(q))
    if(i<5)v.y+=mix(cut[e],cut[e+1]??0,clamp(q-e))*max(0,-sin(a))
    return v}),(col,x,y,z,k)=>col.set(k<hn?black:helmet)),null)
  // The strap round the back of the helmet.
  const m=fine?28:7,p=[],idx=[],a0=-.62,a1=PI+.62
  for(let i=0;i<=m;i++){
    const a=mix(a0,a1,i/m)
    for(const y of [-.006,.031])p.push(.118*cos(a),y,.007+.134*sin(a))
    if(i<m)idx.push(2*i,2*i+1,2*i+2,2*i+2,2*i+1,2*i+3)
  }
  const band=new T.BufferGeometry()
  band.setAttribute('position',new T.Float32BufferAttribute(p,3))
  band.setIndex(idx)
  b.on(bone,.06).add(band,black)
  if(!fine)return
  b.on(bone,1).block(c.deck,0,.012,.143,.03,.026,.008).block(ivory,0,.076,.137,.04,.007,.006,0,-.26)
  for(const s of [-1,1]){
    for(const j of [0,1])b.block(black,s*.036,.111-.022*j,-.062-.03*j,.014,.005,.026,0,-.42-.3*j,0,-s*.3)
    b.block(c.goggles,s*.113,.012,-.03,.006,.022,.03,0,0,-s*.3)
  }
  b.on(bone,.2).line(black,.0045,[.086,-.06,.01],[.066,-.098,-.02],[0,-.114,-.04],[-.066,-.098,-.02],[-.086,-.06,.01])
  // Vent slots in the shell, front to back over the crown, and the fit dial at the back.
  const onShell=(y,x,back)=>{
    let i=1
    while(i<shell.length-2&&shell[i][0]<y)i++
    const p=shell[i-1],q=shell[i],k=clamp((y-p[0])/(q[0]-p[0])),rx=mix(p[1],q[1],k),rz=mix(p[2],q[2],k)
    return [x,y,mix(p[3],q[3],k)+(back?1:-1)*rz*sqrt(max(0,1-x*x/(rx*rx)))]
  }
  b.on(bone,.5)
  for(const x of [-.032,.032])for(const [y,back] of [[.1,0],[.124,0],[.11,1]]){
    const [px,py,pz]=onShell(y,x,back)
    b.block(black,px,py,pz,.012,.005,.03,0,(back?1:-1)*(y>.11?.25:.75))
  }
  const dial=onShell(-.01,0,1)
  b.oval(gray,0,-.01,dial[2]+.004,.017,.017,.009,0,0,0,6)
}
function lensMaterial(env,color){
  return new T.ShaderMaterial({
    uniforms:{ peaks:{value:env},tint:{value:new T.Color(color)} },
    vertexShader:`
      varying vec3 V; varying vec3 N; varying vec2 U;
      void main(){
        V=(modelViewMatrix*vec4(position,1.)).xyz;
        N=normalMatrix*normal;
        U=uv;
        gl_Position=projectionMatrix*vec4(V,1.);
      }`,
    fragmentShader:`
      uniform sampler2D peaks;
      uniform vec3 tint;
      varying vec3 V; varying vec3 N; varying vec2 U;
      void main(){
        vec3 r=reflect(normalize(V),normalize(N));
        vec4 m=texture2D(peaks,vec2(.48+.41*r.x,clamp(.51+.45*(U.y-.36)+r.y*.13,.2,.91)));
        vec3 base=mix(mix(tint,.62*tint+.21,U.y),m.rgb*tint*1.65+vec3(.014,.012,.02),.82*m.a);
        base+=.28*pow(1.-abs(dot(normalize(N),normalize(V))),2.);
        base+=vec3(1.,.93,.87)*pow(max(0.,dot(r,normalize(vec3(-.42,.46,.84)))),94.);
        // The inner lens stays clear. Crystals gather along the cold lower rim.
        float ice=fract(sin(dot(floor(U*vec2(189.,82.)),vec2(28.37,73.11)))*1739.91);
        float rim=min(min(U.x,1.-U.x)*2.1,min(U.y,(1.-U.y)*1.9));
        float frost=(1.-smoothstep(.0,.085,rim))*(.19+.64*smoothstep(.58,.96,ice));
        base=mix(base,vec3(.76,.89,.98),frost);
        gl_FragColor=vec4(base,1.);
        #include <colorspace_fragment>
      }`
  })
}

// Bend each limb through a pole vector. The fixed bone lengths determine the
// joint position. Nothing is parented to an unplanted boot or free-floating knee.
export function solveJoint(a,b,pole,lower,upper,out=vec()) {
  const axis=t1.copy(b).sub(a)
  const d=max(.001,axis.length())
  axis.multiplyScalar(1/d)
  const along=clamp((lower*lower-upper*upper+d*d)/(2*d),0,d)
  const offset=sqrt(max(.000005,lower*lower-along*along))
  const lateral=t2.copy(pole).addScaledVector(axis,-axis.dot(pole)).normalize()
  return out.copy(a).addScaledVector(axis,along).addScaledVector(lateral,offset)
}
const t1=vec(),t2=vec(),t3=vec(),t4=vec(),t5=vec(),basis=new T.Matrix4()
// A ski boot holds the shin: the knee bends forward in the boot's own plane
// and hardly at all to the side. Of every place the two bones allow (a
// circle round the line from ankle to hip), this takes the one nearest that
// plane, on the side the toes point. `planted` 0..1 blends from the free
// pole vector (in the air, in a fall, on a chair) to the boot's plane.
// right, forward: the boot's own axes. Lengths are held as in solveJoint.
export function solveKnee(a,b,pole,right,forward,planted,lower,upper,out=vec()){
  if(planted>0){
    const axis=k1.copy(b).sub(a)
    const d=max(.001,axis.length())
    axis.multiplyScalar(1/d)
    const along=clamp((lower*lower-upper*upper+d*d)/(2*d),0,d),offset=sqrt(max(.000005,lower*lower-along*along))
    const lean=axis.dot(right),e1=k2.copy(right).addScaledVector(axis,-lean),size=e1.length()
    if(size>.001){
      e1.multiplyScalar(1/size)
      const e2=k3.crossVectors(axis,e1)
      if(e2.dot(forward)<0)e2.negate()
      const c=clamp(-along*lean/(offset*size),-1,1)
      e1.multiplyScalar(c).addScaledVector(e2,sqrt(1-c*c))
      if(planted<1)e1.multiplyScalar(planted).addScaledVector(k3.copy(pole).normalize(),1-planted)
      return solveJoint(a,b,e1,lower,upper,out)
    }
  }
  return solveJoint(a,b,pole,lower,upper,out)
}
const k1=vec(),k2=vec(),k3=vec()
// The angle at the ankle between the shin and the line to the hip joint,
// for a leg `reach` long from ankle to hip (shin .428, thigh .444).
const shinOff=reach=>Math.acos(clamp((.428*.428+reach*reach-.444*.444)/(.856*reach),-1,1))
// Trouser legs and sleeves as rings of [height from the joint, half width,
// half depth, set back], drawn straight with the knee or elbow at the
// origin. Folds gather either side of the joint and over the boot.
const legRings=[[-.412,.056,.06,-.004],[-.404,.076,.083,-.002],[-.385,.077,.084,0],[-.34,.071,.078,.004],[-.29,.067,.075,.008],[-.22,.065,.074,.01],[-.15,.065,.071,.008],[-.09,.067,.071,.002],[-.045,.071,.074,-.005],[0,.074,.077,-.01],[.045,.075,.079,-.005],[.09,.079,.083,0],[.16,.087,.091,.002],[.24,.095,.1,.004],[.32,.1,.105,.004],[.38,.094,.099,.002],[.42,.084,.088,0],[.444,.074,.078,0],[.466,.054,.057,0],[.48,.026,.028,0]]
const armRings=[[-.268,.034,.034],[-.262,.044,.044],[-.235,.045,.045],[-.2,.044,.045],[-.15,.047,.048],[-.1,.051,.052],[-.055,.055,.056,.002],[-.025,.056,.058,.005],[0,.059,.062,.009],[.025,.057,.059,.005],[.055,.058,.059,.002],[.11,.061,.062],[.18,.066,.068],[.25,.068,.073],[.29,.064,.071],[.32,.055,.064],[.343,.041,.05],[.357,.024,.031],[.362,.0004,.0005]]
const legPaint=(color,s)=>(c,y,ca,sa,i)=>i?c.set(color).multiplyScalar((y<-.36?.62:1)*1*(ca*s>.93?.8:1)*(ca*s<-.5&&y>.2?.8:1)*(1+.03*sin(y*31+sa*3))):c.set(black)
const armPaint=(color,s,knit)=>(c,y,ca,sa,i)=>!i?c.set(black):y<-.23?knit?c.set(color).multiplyScalar(.82):c.set(dark):c.set(color).multiplyScalar(1*(ca*s<-.6&&y>.1?.84:1)*(1+.03*sin(y*37+sa*3)))
// Three bones carry a limb: one each side of the joint and one between
// them that turns half as far, so the cloth keeps its girth round the bend.
function limb(rings,n,bones,spread,paint,fold=0,seed=0){
  if(fold)rings=dense(rings,2)
  const pos=[],col=[],si=[],sw=[],idx=[],c=new T.Color()
  rings.forEach(([y,rx,rz,cz=0],i)=>{
    const m=smooth(0,1,1-abs(y)/spread)
    for(let j=0;j<n;j++){
      const a=TAU*j/n
      // Cloth bunches either side of the joint and hangs almost smooth between, never past the cuff.
      const f=1+fold*crease(y,a,seed)*(.3+Math.exp(-((y/.09)**2)))*smooth(0,.06,y-rings[0][0])*smooth(0,.09,rings.at(-1)[0]-y)
      pos.push(cos(a)*rx*f,y,cz+sin(a)*rz*f)
      paint(c,y,cos(a),sin(a),i)
      col.push(c.r,c.g,c.b)
      si.push(bones[y<0?0:2],bones[1],0,0)
      sw.push(1-m,m,0,0)
      if(i){
        const k=(i-1)*n+j,l=(i-1)*n+(j+1)%n
        idx.push(k,k+n,l,l,k+n,l+n)
      }
    }
  })
  const g=new T.BufferGeometry()
  g.setIndex(idx)
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('color',new T.Float32BufferAttribute(col,3))
  g.setAttribute('skinIndex',new T.Uint16BufferAttribute(si,4))
  g.setAttribute('skinWeight',new T.Float32BufferAttribute(sw,4))
  g.computeVertexNormals()
  return g
}
// Pose a limb from its three joints: nothing is rebuilt, three bones turn.
function turn(bone,at,v,right){
  const w=t3.crossVectors(right,v).normalize(),u=t4.crossVectors(v,w)
  bone.position.copy(at)
  bone.quaternion.setFromRotationMatrix(basis.makeBasis(u,v,w))
}
function flex(bones,a,k,b,right){
  const v1=t1.copy(k).sub(a).normalize(),v2=t2.copy(b).sub(k).normalize()
  const girth=1+.35*(1/sqrt(.5+.5*sqrt(max(0,.5+.5*v1.dot(v2))))-1)
  turn(bones[0],k,v1,right)
  turn(bones[2],k,v2,right)
  turn(bones[1],k,v1.add(v2).normalize(),right)
  bones[1].scale.set(girth,1,girth)
}
// A bare face seen close: pores, uneven colour, an oily nose and brow, wet eyes, hair in strands. It fades out before it can shimmer far away.
// `fine`: its hair comes in locks (cabin-clothing.js locks), cut into single hairs here; their edges are softened by the multisampling.
// Blonde is ash and sand, not yellow, and never green in blue light.
const natural=c=>{const h=c.getHSL({}),fair=smooth(.30,.55,h.l)*smooth(.055,.09,h.h)*(1-smooth(.15,.19,h.h));return c.setHSL(h.h-.028*fair,h.s*(1-.46*fair),h.l*(1-.04*fair))}
export function faceMaterial(skin,hair='#000',fine=true){
  const m=new T.MeshStandardMaterial({vertexColors:true,roughness:.72,side:T.DoubleSide,alphaToCoverage:fine})
  m.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{faceSkin:{value:new T.Color(skin)},faceHair:{value:new T.Color(hair)},lockHair:{value:natural(new T.Color(hair))}})
    shader.vertexShader='varying vec3 vFace;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvFace=position;')
    shader.fragmentShader=`varying vec3 vFace;uniform vec3 faceSkin,faceHair,lockHair;float faceFlesh,faceEye,faceNear,faceLock,strand,lockOn,lockRound;vec3 lockAlong,lockAcross;
float faceHash(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float faceNoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(mix(faceHash(i),faceHash(i+vec3(1,0,0)),f.x),mix(faceHash(i+vec3(0,1,0)),faceHash(i+vec3(1,1,0)),f.x),f.y),
    mix(mix(faceHash(i+vec3(0,0,1)),faceHash(i+vec3(1,0,1)),f.x),mix(faceHash(i+vec3(0,1,1)),faceHash(i+vec3(1,1,1)),f.x),f.y),f.z);}
`+shader.fragmentShader
      .replace('#include <color_fragment>',`#include <color_fragment>
  lockOn=step(1.5,vColor.r);
  if(lockOn>.5){
    // Which hair, how far along it, which lock. Every hair starts, ends, bends and shines a little differently.
    float across=vColor.r-2.,v=vColor.g,hairs=floor(vColor.b),id=floor(fract(vColor.b)*512.+.5),cap=step(100.,hairs),lash=step(50.,hairs)*(1.-cap),thin=max(1.-step(6.,hairs),lash);
    float x=across*hairs+(faceNoise(vec3(across*hairs*.18,v*2.2,id))-.5)*mix(2.2,1.,thin),wide=fwidth(x),one=floor(x),off=fract(x)-.5;
    vec3 k=vec3(faceHash(vec3(one,id,1.7)),faceHash(vec3(one,id,5.3)),faceHash(vec3(one,id,9.1)));
    float edge=sqrt(max(0.,4.*across*(1.-across))),start=cap>.5?.10*k.x:.34*k.x*k.x,end=cap>.5?9.:mix(.62,1.,k.y)*mix(.72,1.,edge);
    float girth=mix(.62,.22+.04*lash,thin)*smoothstep(start-.001,start+mix(.16,.05,cap),v)*(1.-smoothstep(end*.68,end,v));
    float far=smoothstep(.45,1.1,wide),cover=mix(1.-smoothstep(girth-wide*.6,girth+wide*.6,abs(off)),min(1.,2.*girth),far);
    cover*=mix(1.,smoothstep(0.,.35,edge),1.-cap);
    if(lash>.5&&hairs<60.)cover*=.35; // the lower ones are fair and few
    if(cover<.06)discard;
    lockRound=off*2.*(1.-far);
    float tuft=faceNoise(vec3(across*hairs*.30+id*3.1,v*1.4,id));
    vec3 c=mix(lockHair,vec3(1.05,1.,.92)*dot(lockHair,vec3(.35,.5,.15)),.38*k.z);
    c*=mix(1.,.72+.56*k.x,1.-.6*far)*(.80+.40*tuft)*(1.+.10*(faceHash(vec3(id,2.,3.))-.5));
    // Five to a lock: the short ones along the hairline (cabin-clothing.js crown), dark as the roots behind them.
    c*=mix(1.,abs(hairs-5.)<.5?.54:.74,thin)*mix(hairs>30.?.56:.76,1.,smoothstep(-.05,.45+.3*k.y,v+cap*.15))*(1.-.45*(1.-far)*abs(off)*2.*(1.-thin));
    if(cap>.5)c*=.78;
    if(lash>.5)c=vec3(.016,.010,.008)+.12*lockHair*lockHair;
    diffuseColor=vec4(c,opacity*cover);
  }
  faceNear=1.-smoothstep(.0008,.0022,length(fwidth(vFace)));
  vec3 tint=normalize(vColor.rgb+.001);
  float toSkin=distance(tint,normalize(faceSkin+.001)),toHair=distance(tint,normalize(faceHair+.001));
  faceLock=step(distance(sqrt(vColor.rgb),sqrt(faceHair)),distance(sqrt(vColor.rgb),sqrt(faceSkin)))*(1.-smoothstep(.10,.20,toHair))*step(.004,dot(faceHair,vec3(1.)))${fine?'*step(.008,vFace.y)*step(vFace.z,0.)':''}; // of a fine head only the brows, not a tanned neck
  // Strands run down the sides and across the top.
  vec3 along=mix(vec3(1.,.045,1.),vec3(.06,.3,1.),smoothstep(.105,.135,vFace.y));
  strand=faceLock*(faceNoise(vFace*along*340.)*.45+mix(.5,faceNoise(vFace*along*1050.),faceNear)*.55-.5);
  faceFlesh=(1.-smoothstep(.10,.24,toSkin))*(1.-faceLock);
  faceEye=vFace.z<-.075?1.-smoothstep(.8,1.,length(vec2((abs(vFace.x)-.033)/.016,(vFace.y-.006)/.0058))):0.;
  faceEye*=1.-faceFlesh;
  float blot=faceNoise(vFace*85.)*.6+faceNoise(vFace*210.)*.4-.5,mote=smoothstep(.80,.90,faceNoise(vFace*430.));
  if(lockOn>.5)faceLock=faceFlesh=faceEye=strand=0.;
  diffuseColor.rgb*=(1.+faceFlesh*(blot*vec3(.13,.24,.26)-faceNear*mote*vec3(.07,.12,.13)))*(1.+.5*strand);`)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
  float oily=exp(-vFace.x*vFace.x/.0009)*step(vFace.z,0.);
  roughnessFactor=mix(mix(roughnessFactor-faceLock*(.14-.3*strand),.68-.10*oily+.12*blot,faceFlesh),.12,faceEye);
  if(lockOn>.5)roughnessFactor=.95;`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
  if(lockOn>.5){
    // Along and across a hair, from how its two numbers change over the screen; the lock lies the way of the skull, each hair is round.
    vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition);vec2 ux=dFdx(vColor.rg),uy=dFdy(vColor.rg);float turn=ux.x*uy.y-uy.x*ux.y;
    lockAlong=normalize((py*ux.x-px*uy.x)*sign(turn)+1e-9);normal=normalize(vNormal);
    if(dot(normal,vViewPosition)<0.)diffuseColor.rgb*=.55;
    lockAcross=normalize((px*uy.y-py*ux.y)*sign(turn)+1e-9);normal=normalize(normal+lockAcross*lockRound*.55);
  }
  if(faceNear*(faceFlesh+faceLock)>.01){
    float pore=(faceNoise(vFace*900.)*.65+faceNoise(vFace*380.)*.35)*.00016*faceNear*faceFlesh+strand*.0005*faceNear;
    vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition),ax=cross(py,normal),ay=cross(normal,px);
    float area=dot(px,ax);
    normal=normalize(abs(area)*normal-sign(area)*(dFdx(pore)*ax+dFdy(pore)*ay));
  }`)
      // Hair shines in a band across the hairs: white on the surface, and lower down in its own colour.
      .replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
#if NUM_DIR_LIGHTS>0
  // Light goes a little way through skin: past the edge of the light it comes out again, red.
  if(${fine?'faceFlesh>.01':'false'})for(int i=0;i<NUM_DIR_LIGHTS;i++){
    float n=dot(normalize(vNormal)*faceDirection,directionalLights[i].direction);
    reflectedLight.directDiffuse+=faceFlesh*directionalLights[i].color*diffuseColor.rgb*RECIPROCAL_PI*(max(vec3(0.),(n+vec3(.42,.20,.14))/vec3(1.42,1.20,1.14))-max(0.,n))*vec3(.20,.12,.10)*smoothstep(-.42,.05,n);
  }
  if(lockOn>.5){
    float lit=smoothstep(.0,.35,dot(reflectedLight.directDiffuse,vec3(.333))/max(.004,dot(diffuseColor.rgb,vec3(.333))));
    for(int i=0;i<NUM_DIR_LIGHTS;i++){
      vec3 h=normalize(directionalLights[i].direction+normalize(vViewPosition));float a=dot(normalize(lockAlong+normal*.10),h),b=dot(normalize(lockAlong-normal*.14),h),face=smoothstep(-.1,.5,dot(normal,directionalLights[i].direction));
      reflectedLight.directSpecular+=directionalLights[i].color*lit*face*(.011*pow(max(0.,1.-a*a),40.)+.10*diffuseColor.rgb*pow(max(0.,1.-b*b),10.));
    }
  }
#endif`)
  }
  m.customProgramCacheKey=()=>'face'+(fine?'-fine':'')
  return m
}
// Cloth, skin and plastic share one material: the gloss of each vertex
// sets how rough it is, and only cloth carries the weave.
// JOB W (people, 21 Dec): the Unreal person (AI outfit, helmet, boots, gloves, pack) drawn for every skier in third person,
// bound to this rider's own bones so the same pose drives it: the full person close up, a lighter one far away and on eco.
// FOR JUDGING ONLY: the outfit was made with Hunyuan and must be re-made or cleared before release; false here brings back the
// drawn figure everywhere. First person and boards keep the drawn figure; the skis and poles are always the drawn ones.
export const HERO_MESH=false   // LEAD 15:58/16:08: the owner rejected the fitted person: SHELVED (files kept; look.hero still builds it for tests)
// The drawn figure's arms and shoulders, which the pose is tuned on (tests/rider-tuned.test.js).
const DRAWN={x:.19,y:.443,z:.011,fore:.32,upper:.325,near:.22,reach:.6,grab:.631}
const heroGeometry=new Map()
const heroTextures={}
// The person's textures (Tools/clean_web_hero_tex.py): 2048 outfit for high and ultra, 1024 on eco; the helmet half that.
// Each is loaded the first time a rider needs it, so a phone on eco never fetches the 2048 one.
function heroTexture(name){
  let held=heroTextures[name]
  if(held)return held
  const flat=new T.DataTexture(new Uint8Array(name.includes('head')?[40,48,66,255]:[200,90,40,255]),1,1)
  flat.colorSpace=T.SRGBColorSpace;flat.needsUpdate=true;flat.userData.shared=true
  held=heroTextures[name]={value:flat,ready:typeof document==='undefined'}
  if(typeof document!=='undefined')new T.TextureLoader().load(window.ALPINE_ASSETS?.[name]||'./assets/'+name,t=>{
    t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;t.userData.shared=true;held.value=t;held.ready=true
  })
  return held
}
// The textures a rider wants: the sharp pair close up on high and ultra, the light pair far away and on eco.
export const heroTextureNames=(fine,detail)=>fine&&detail>0?['hero-outfit-2k.webp','hero-head-1k.webp']:['hero-outfit-1k.webp','hero-head-512.webp']
const LIGHT=heroTextureNames(false,0)
// The person is drawn only once its light pair has arrived (the drawn figure stands in until then); asked for the sharp pair,
// it keeps the light one until the sharp one has arrived, so a quality change never shows a flat or wrong texture.
const heroReady=()=>LIGHT.every(n=>heroTexture(n).ready)
export const heroTextureOf=name=>heroTexture(name).value   // for tests/rider-hero-fit.test.js
export const heroGeometryFor=(data,ids)=>heroMesh(data,ids)   // Tools/bake_crowd_hero.mjs (JOB U)
function heroPick(want,light){
  const t=heroTexture(want)
  return t.ready?t.value:heroTexture(light).value
}
function unpack(text,Type){
  const bytes=Uint8Array.from(atob(text),c=>c.charCodeAt(0))
  return new Type(bytes.buffer,0,bytes.byteLength/Type.BYTES_PER_ELEMENT)
}
function heroShape(){
  const J=HERO.joints,v=a=>vec(...a),hips=v(J.l.hip).add(v(J.r.hip)).multiplyScalar(.5)
  hips.z-=.027            // the hip joints ride .027 behind the hips at rest (pose(): offset.z)
  const side=[J.l,J.r].map(j=>({sh:v(j.shoulder),el:v(j.elbow),palm:v(j.palm)}))
  const sh=side[1].sh.clone().sub(hips),upper=side.reduce((n,j)=>n+j.sh.distanceTo(j.el),0)/2,fore=side.reduce((n,j)=>n+j.el.distanceTo(j.palm),0)/2
  const k=(upper+fore)/(DRAWN.upper+DRAWN.fore)
  return {hips,x:(abs(side[0].sh.x-hips.x)+abs(side[1].sh.x-hips.x))/2,y:sh.y,z:sh.z,fore,upper,near:.22*k,reach:.6*k,grab:.631*k,sole:heroSoles()}
}
// Where the boot soles stand in the fitted person: the centre of each sole and the way its toe points (yaw about y), from the
// vertices that ride the foot. The boot is bound so this centre sits on the binding's (BINDING, in the foot's own frame).
const BINDING=vec(0,.044,-.07)
function heroSoles(data=HERO){
  const pos=unpack(data.position,Float32Array),bi=unpack(data.skinIndex,Uint8Array),bw=unpack(data.skinWeight,Uint8Array)
  return ['l','r'].map(s=>{
    const b=data.bones.indexOf('base_'+s),v=[]
    for(let i=0;i<data.count;i++){let w=0;for(let k=0;k<4;k++)if(bi[i*4+k]===b)w+=bw[i*4+k];if(w>127)v.push(i)}
    const low=Math.min(...v.map(i=>pos[i*3+1])),sole=v.filter(i=>pos[i*3+1]<low+.03)
    const c=vec();for(const i of sole)c.x+=pos[i*3]/sole.length,c.z+=pos[i*3+2]/sole.length
    c.y=low
    const zs=sole.map(i=>pos[i*3+2]),mid=(Math.min(...zs)+Math.max(...zs))/2,toe=vec(),heel=vec()
    for(const i of sole)(pos[i*3+2]<mid?toe:heel).add(vec(pos[i*3],0,pos[i*3+2]))
    toe.divideScalar(sole.filter(i=>pos[i*3+2]<mid).length);heel.divideScalar(sole.filter(i=>pos[i*3+2]>=mid).length)
    const d=toe.sub(heel)
    return {centre:c,yaw:Math.atan2(-d.x,-d.z)}
  })
}
function heroMesh(data,ids){
  let g=heroGeometry.get(data)
  if(g)return g
  g=new T.BufferGeometry()
  const name={body:ids.body,head:ids.head}
  for(const [k,s] of [[0,'l'],[1,'r']])Object.assign(name,{['base_'+s]:ids.base[k],['hand_'+s]:ids.hand[k],['leg0_'+s]:ids.leg[k][0],['leg2_'+s]:ids.leg[k][2],['arm0_'+s]:ids.arm[k][0],['arm2_'+s]:ids.arm[k][2]})
  const bone=data.bones.map(b=>name[b])
  const position=unpack(data.position,Float32Array)
  // The light person's boots (from its own LOD) are moved onto the full person's soles: both share one bind.
  if(data!==HERO){
    const want=heroSoles(HERO),have=heroSoles(data),bi=unpack(data.skinIndex,Uint8Array),bw=unpack(data.skinWeight,Uint8Array)
    ;['l','r'].forEach((s,k)=>{
      const b=data.bones.indexOf('base_'+s),d=want[k].centre.clone().sub(have[k].centre)
      for(let i=0;i<data.count;i++){
        let w=0;for(let j=0;j<4;j++)if(bi[i*4+j]===b)w+=bw[i*4+j]/255
        if(w>0){position[i*3]+=d.x*w;position[i*3+1]+=d.y*w;position[i*3+2]+=d.z*w}
      }
    })
  }
  g.setAttribute('position',new T.BufferAttribute(position,3))
  g.setAttribute('normal',new T.BufferAttribute(unpack(data.normal,Int16Array),3,true))
  g.setAttribute('heroUv',new T.BufferAttribute(unpack(data.uv,Uint16Array),2,true))
  g.setAttribute('part',new T.BufferAttribute(unpack(data.part,Uint8Array),1))
  g.setAttribute('skinIndex',new T.BufferAttribute(Uint16Array.from(unpack(data.skinIndex,Uint8Array),i=>bone[i]),4))
  g.setAttribute('skinWeight',new T.BufferAttribute(unpack(data.skinWeight,Uint8Array),4,true))
  g.setIndex(new T.BufferAttribute(unpack(data.index,Uint16Array),1))
  g.userData.shared=true
  heroGeometry.set(data,g)
  return g
}
// Where each bone stood when the person was fitted (Tools/build_web_hero.py), the way pose() places them.
function heroBind(bones,ids,shape){
  const J=HERO.joints,v=a=>vec(...a),X=vec(1,0,0),bind=bones.map(()=>new T.Matrix4()),one=vec(1,1,1)
  const frame=(dir,right)=>{const w=vec().crossVectors(right,dir).normalize();return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(vec().crossVectors(dir,w),dir,w))}
  const at=(i,p,q=new T.Quaternion())=>bind[i].compose(p,q,one)
  at(ids.body,shape.hips)
  at(ids.head,shape.hips.clone().add(vec(0,.675,-.055)))
  ;[J.l,J.r].forEach((j,k)=>{
    const ankle=v(j.ankle),knee=v(j.knee),hip=v(j.hip),sh=v(j.shoulder),el=v(j.elbow),palm=v(j.palm)
    const sole=shape.sole[k],turn=new T.Quaternion().setFromAxisAngle(vec(0,1,0),sole.yaw)
    at(ids.base[k],sole.centre.clone().sub(BINDING.clone().applyQuaternion(turn)),turn)
    at(ids.leg[k][0],knee,frame(knee.clone().sub(ankle).normalize(),X))
    at(ids.leg[k][2],knee,frame(hip.clone().sub(knee).normalize(),X))
    at(ids.arm[k][0],el,frame(el.clone().sub(palm).normalize(),X))
    at(ids.arm[k][2],el,frame(sh.clone().sub(el).normalize(),X))
    const wrist=el.clone().sub(palm).normalize(),across=vec().crossVectors(wrist,v(j.grip)).normalize()
    at(ids.hand[k],palm,new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(across,wrist,vec().crossVectors(across,wrist))))
  })
  return bind
}
// The person's material (W2). One draw call: the part each vertex belongs to picks the texture and the finish.
//  cloth: the cleaned outfit texture, recoloured to the rider's jacket and trousers, the woven fabric as a fine normal, and
//         thin straight seams, zip and top-stitching drawn on the fitted (bind) shape, so they stay straight and pixel-thin;
//  helmet: the helmet texture recoloured to the helmet colour; its goggle lens mirrors the peaks and sky like the drawn lens;
//  skin, and a neck gaiter pulled up under the goggles.
function heroCloth(c,env,hips){
  // double-sided: the AI-made mesh has faces turned inward here and there (the hood), which showed as holes
  const m=new T.MeshStandardMaterial({roughness:.82,metalness:0,side:T.DoubleSide})
  const tone=x=>new T.Color(x)
  const u=m.userData.u={
    outfitMap:heroTexture('hero-outfit-1k.webp'),headMap:heroTexture('hero-head-512.webp'),fabricMap:fabricMap(),
    peaks:{value:env||heroTexture('hero-head-512.webp').value},
    jacketTone:{value:tone(c.jacket)},trimTone:{value:tone(c.pants)},helmetTone:{value:tone(c.helmet)},lensTone:{value:tone(c.goggles)},
    skinTone:{value:tone(c.skin)},gaiterTone:{value:tone(c.pants).lerp(tone('#141b26'),.7)},
    swap:{value:new T.Vector3(c.jacket===colors.jacket[0][1]?0:1,c.pants===colors.pants[0][1]?0:1,c.helmet===colors.helmet[0][1]?0:1)},
    middle:{value:hips.z},
    eyeCut:{value:0},heroEyes:{value:0},keepA:{value:new T.Vector4(-9,0,0,0)},keepB:{value:new T.Vector4(-9,0,0,0)}
  }
  m.onBeforeCompile=source=>{
    Object.assign(source.uniforms,u)
    source.vertexShader='attribute vec2 heroUv;\nattribute float part;\nvarying vec2 vHeroUv;\nvarying float vPart;\nvarying vec3 vBind;\nvarying vec3 vBindN;\n'
      +'uniform vec4 keepA,keepB;flat varying float vDrop;\n'+source.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvHeroUv=heroUv;vPart=part;vBind=position;vBindN=normal;').replace('#include <skinbase_vertex>','#include <skinbase_vertex>\n{float dom=skinIndex.x,dw=skinWeight.x;if(skinWeight.y>dw){dom=skinIndex.y;dw=skinWeight.y;}if(skinWeight.z>dw){dom=skinIndex.z;dw=skinWeight.z;}if(skinWeight.w>dw){dom=skinIndex.w;}vec4 a=abs(keepA-dom),b=abs(keepB-dom);vDrop=(keepA.x<-1.||min(min(min(a.x,a.y),min(a.z,a.w)),min(min(b.x,b.y),min(b.z,b.w)))<.5)?0.:1.;}')
    source.fragmentShader=`uniform sampler2D outfitMap,headMap,fabricMap,peaks;
uniform vec3 jacketTone,trimTone,helmetTone,lensTone,skinTone,gaiterTone,swap;uniform float middle,eyeCut,heroEyes;flat varying float vDrop;
varying vec2 vHeroUv;varying float vPart;varying vec3 vBind;varying vec3 vBindN;
const vec3 LUM=vec3(.2126,.7152,.0722);const float STRAP=1.358;
float heroLine(float d,float w){float f=max(fwidth(d),1e-5);return 1.-smoothstep(w-f,w+f,abs(d));}
`+source.fragmentShader.replace('#include <clipping_planes_fragment>',`
      #include <clipping_planes_fragment>
      // JOB Y: the helmet camera sees the legs, boots, forearms and gloves: what rides the body, the head or an upper arm
      // is not drawn (so every cut falls at a joint), nor anything nearer the eye than eyeCut.
      if(heroEyes>.5&&(vDrop>.5||length(vViewPosition)<eyeCut))discard;
      // W2: behind the neck the helmet's own hood layer lies on the jacket's hood (they fought for the same pixels): the
      // jacket's is drawn
      if(floor(vPart+.5)==1.&&vBind.y<1.62&&normalize(vBindN).z>-.1&&vBind.y>1.4)discard;
    `).replace('#include <map_fragment>',`
      #include <map_fragment>
      float P=floor(vPart+.5),heroLens=0.,heroWeave=0.;
      {
        vec3 o=texture2D(outfitMap,vHeroUv).rgb,h=texture2D(headMap,vHeroUv).rgb,c=P<.5?o:h;
        float hi=max(c.r,max(c.g,c.b)),lo=min(c.r,min(c.g,c.b)),l=dot(c,LUM);
        float orange=smoothstep(.45,.65,(hi-lo)/max(hi,1e-4))*step(c.b,c.g)*step(c.g,c.r)*step(.03,hi);
        float navy=smoothstep(.004,.015,c.b-c.r)*(1.-smoothstep(.15,.3,hi));
        if(P<.5){
          c=mix(c,jacketTone*(l/.148),orange*swap.x);
          c=mix(c,trimTone*(l/.028),navy*swap.y);
          heroWeave=max(orange,navy);
          // the hood and upper back carry no straps: dark there is the AI texture's gaps, so it is the jacket's cloth
          float hoodBack=step(1.47,vBind.y)*(1.-smoothstep(-.2,-.45,normalize(vBindN).z))*step(abs(vBind.x),.16)*(1.-smoothstep(.03,.06,l));
          c=mix(c,(swap.x>.5?jacketTone:vec3(.42,.081,.013))*.8,hoodBack);heroWeave=max(heroWeave,hoodBack);
          // Seams on the fitted shape (metres; x right, y up, z back): a zip down the front, a yoke, side seams on
          // the jacket and the trousers, knee seams; each a hairline darker than the cloth with dashed stitching beside it.
          vec3 b=vBind,n=normalize(vBindN);
          float front=smoothstep(-.25,-.5,n.z),side=smoothstep(.55,.8,abs(n.x)),jacket=orange,legs=navy;
          // the texture's own wobbly zip is painted out of a band down the front (the chest strap is kept), then a clean one drawn
          float band=front*step(abs(b.x),.016)*step(.9,b.y)*step(b.y,1.5)*(1.-step(abs(b.y-STRAP),.013))*(1.-smoothstep(.02,.06,l));
          c=mix(c,(swap.x>.5?jacketTone:vec3(.42,.081,.013))*.92,band);jacket=max(jacket,band);
          float zip=front*jacket*heroLine(b.x,.0036)*step(.9,b.y)*step(b.y,1.5);
          float teeth=zip*step(.5,fract(b.y*900.));
          float yoke=jacket*heroLine(b.y-1.355-.02*abs(b.x),.0011)*step(abs(b.x),.21);
          float seamS=side*heroLine(b.z-middle,.0011)*step(.62,b.y)*step(b.y,1.34);
          float seamK=front*legs*heroLine(b.y-.555+.03*abs(abs(b.x)-.1),.0011)*step(b.y,.7);
          float stitch=(heroLine(b.y-1.345-.02*abs(b.x),.0006)*jacket*step(abs(b.x),.21)+side*heroLine(b.z-middle-.006,.0006)*step(.62,b.y)*step(b.y,1.34))*step(.45,fract((b.x+b.y+b.z)*260.));
          c*=1.-.42*max(max(yoke,seamS),seamK)-.25*stitch;
          c=mix(c,vec3(.008,.009,.011)+.022*teeth,zip);
        }else if(P<2.5){
          // the goggle: the lens inside its frame mirrors (below); the shell takes the helmet colour
          vec2 e=(vHeroUv-vec2(.422,.604))/vec2(.1,.043);
          heroLens=(1.-smoothstep(.75,.92,dot(e,e)))*smoothstep(.04,.09,l);
          // what is left of a painted face round the goggle (skin-coloured) becomes the gaiter
          float sat=(hi-lo)/max(hi,1e-4),face=smoothstep(.12,.2,sat)*(1.-smoothstep(.55,.7,sat))*step(c.b,c.g)*step(c.g,c.r)*smoothstep(.08,.16,l)*smoothstep(-.2,-.45,normalize(vBindN).z)*step(1.5,vBind.y)*step(vBind.y,1.72);
          c=mix(c,gaiterTone*.9,face);heroLens*=1.-face;heroWeave=face;
          // the hood and collar (in the helmet's texture, painted patchy there) are the jacket's cloth, its fold shading kept
          float front=smoothstep(-.2,-.45,normalize(vBindN).z),hood=step(vBind.y,1.6)*(1.-front*step(1.53,vBind.y))*(1.-heroLens);
          vec3 cloth=swap.x>.5?jacketTone:vec3(.42,.081,.013);
          c=mix(c,cloth*clamp(.55+.45*l/.148,.6,1.15),hood*(1.-orange*(1.-swap.x)));heroWeave=max(heroWeave,hood);
          c=mix(c,helmetTone*(l/.03),navy*swap.z*(1.-heroLens));
          c=mix(c,jacketTone*(l/.148),orange*swap.x*(1.-heroLens));
        }else if(P<3.5&&vBind.y>1.672){
          c=skinTone;
        }else{
          c=gaiterTone*.9;heroWeave=1.;
        }
        diffuseColor.rgb=c;
      }
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      if(heroWeave>0.){
        vec3 b=vBind,an=abs(normalize(vBindN));
        vec2 q=an.x>max(an.y,an.z)?b.zy:an.y>an.z?b.xz:b.xy,wu=q*(P>3.5?40.:28.);
        vec3 dpx=dFdx(-vViewPosition),dpy=dFdy(-vViewPosition),r1=cross(dpy,normal),r2=cross(normal,dpx);
        vec2 dux=dFdx(wu),duy=dFdy(wu);
        vec3 tu=r1*dux.x+r2*duy.x,tv=r1*dux.y+r2*duy.y;
        float sc=faceDirection*inversesqrt(max(max(dot(tu,tu),dot(tv,tv)),1e-24));
        vec3 mn=texture2D(fabricMap,wu).xyz*2.-1.;
        normal=normalize(mix(normal,normalize(tu*(mn.x*1.4*sc)+tv*(mn.y*1.4*sc)+normal*mn.z),heroWeave));
      }
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=P<.5?.84:P<2.5?mix(.38,.06,heroLens):P<3.5?.55:.92;
    `).replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      if(heroLens>0.){
        vec3 V=normalize(-vViewPosition),r=reflect(-V,normal);
        vec4 sky=texture2D(peaks,vec2(.48+.41*r.x,clamp(.55+.3*r.y,.2,.91)));
        vec3 mirror=mix(lensTone*.18,sky.rgb*lensTone*1.65+vec3(.014,.012,.02),.82*sky.a)+.28*pow(1.-abs(dot(normal,V)),2.);
        totalEmissiveRadiance+=mirror*heroLens;
        diffuseColor.rgb*=1.-.92*heroLens;
      }
    `)
  }
  return m
}
// Garments tell the shader what they are through tiny gloss values (roughness moves by under 0.003).
const TAG={torso:.002,legL:.004,legR:.005,armL:.007,armR:.008}
// The cloth's weave: a 256 px tile of Poly Haven's 'bi_stretch' normal map (CC0), shared by every rider and never
// disposed. Flat until the picture has loaded, and in node.
const fabric={value:null}
function fabricMap(){
  if(fabric.value)return fabric
  const flat=fabric.value=new T.DataTexture(new Uint8Array([128,128,255,255]),1,1)
  flat.wrapS=flat.wrapT=T.RepeatWrapping;flat.userData.shared=true;flat.needsUpdate=true
  if(typeof document!=='undefined')new T.TextureLoader().load(window.ALPINE_ASSETS?.['fabric-normal.webp']||'./assets/fabric-normal.webp',t=>{
    t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;t.userData.shared=true;fabric.value=t
  })
  return fabric
}
function suit(c){
  const cloth=new T.MeshStandardMaterial({roughness:.89,metalness:.012,vertexColors:true})
  const jacket=new T.Color(c?.jacket||'#ff5016'),trim=new T.Color(c?.pants||'#19263b'),weave=fabricMap()
  const eyeCut=cloth.userData.eyeCut={value:0},keepA=cloth.userData.keepA={value:new T.Vector4(-9,0,0,0)},keepB=cloth.userData.keepB={value:new T.Vector4(-9,0,0,0)}
  cloth.onBeforeCompile=source=>{
    Object.assign(source.uniforms,{fabricMap:weave,jacketTone:{value:jacket},trimTone:{value:trim},eyeCut,keepA,keepB,knit:{value:c?.hand?1:0}})
    source.vertexShader='uniform vec4 keepA,keepB;flat varying float vDrop;\n'+source.vertexShader.replace('#include <skinbase_vertex>','#include <skinbase_vertex>\n{float dom=skinIndex.x,dw=skinWeight.x;if(skinWeight.y>dw){dom=skinIndex.y;dw=skinWeight.y;}if(skinWeight.z>dw){dom=skinIndex.z;dw=skinWeight.z;}if(skinWeight.w>dw){dom=skinIndex.w;}vec4 a=abs(keepA-dom),b=abs(keepB-dom);vDrop=(keepA.x<-1.||min(min(min(a.x,a.y),min(a.z,a.w)),min(min(b.x,b.y),min(b.z,b.w)))<.5)?0.:1.;}')
    source.fragmentShader='uniform float eyeCut;flat varying float vDrop;\n'+source.fragmentShader.replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nif(eyeCut>0.&&(vDrop>.5||length(vViewPosition)<eyeCut))discard;')
    source.vertexShader='attribute float gloss;\nvarying float vGloss;\nvarying vec3 vTextile;\n'+source.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvTextile=position;vGloss=gloss;')
    source.fragmentShader=`varying float vGloss;
varying vec3 vTextile;
uniform sampler2D fabricMap;
uniform vec3 jacketTone,trimTone;
uniform float knit;
float clothHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float clothNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(clothHash(i),clothHash(i+vec2(1,0)),f.x),mix(clothHash(i+vec2(0,1)),clothHash(i+vec2(1,1)),f.x),f.y);}
// A sewn line, antialiased, d metres from it.
float sewn(float d,float w){return 1.-smoothstep(w,w+max(fwidth(d),1e-5),abs(d));}
// Big soft folds that fall across the body, about a hand wide.
float loose(vec2 q){return clothNoise(vec2(q.x*8.+q.y*6.,q.y*19.-q.x*5.)+clothNoise(q*6.)*1.4);}
float dashes(float u){return step(.42,fract(u*190.));}
`+source.fragmentShader
    source.fragmentShader=source.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      // A subtle ripstop grid follows the seams. Fade it smoothly into
      // the material when it becomes smaller than a screen pixel.
      vec2 p=vec2(vTextile.x+.613*vTextile.z,vTextile.y-.24*vTextile.z);
      vec2 ring=abs(fract(p*71.)-.5);
      float line=1.-smoothstep(.00,.093,min(ring.x,ring.y));
      float gap=(1.-smoothstep(.0023,.0065,length(fwidth(p))))*(1.-smoothstep(.0,.25,vGloss));
      float pile=fract(sin(dot(floor(p*357.),vec2(11.231,7.845)))*5248.123);
      // The buff has its own textile gloss. Breath freezes near its top edge.
      if(abs(vGloss-.073)<.0005){
        float edge=smoothstep(-.091,-.058,vTextile.y)*smoothstep(.054,.09,-vTextile.z);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.74,.88),edge*(.05+.16*clothNoise(p*260.)));
      }
      diffuseColor.rgb*=1.+gap*((pile-.50)*.104-.084*line);
      // Garment construction (JOB W): panel seams with top-stitching beside them, and a shoulder yoke in the
      // trouser colour, as on the Unreal hero's orange and navy. Faded out once a seam is narrower than a pixel.
      {
        vec3 t=vTextile;float tag=vGloss,seam=0.,stitch=0.,yoke=0.;
        if(abs(tag-.002)<.0005){
          float body=step(-.128,t.y),front=step(t.z,0.);
          yoke=smoothstep(.424,.432,t.y);
          float px=abs(t.x)-.092-.012*sin(t.y*5.),panel=front*step(t.y,.428)*step(-.12,t.y);
          seam=max(max(sewn(t.y-.428,.0016)*body,sewn(px,.0016)*panel),sewn(t.z-.004,.0018)*step(.15,abs(t.x))*body*step(t.y,.43));
          stitch=max(max(sewn(t.y+.103,.0011)*dashes(t.x)*body,sewn(t.y-.437,.001)*dashes(t.x)),sewn(px-.006,.001)*dashes(t.y)*panel);
        }else if(tag>.0035&&tag<.0055){
          float above=step(-.37,t.y);
          seam=max(sewn(t.z,.0018)*above,max(sewn(t.y-.06-6.*t.x*t.x,.0015),sewn(t.y+.045+6.*t.x*t.x,.0015))*step(t.z,0.));
          stitch=sewn(abs(t.z)-.0055,.001)*dashes(t.y)*above;
        }else if(tag>.0065&&tag<.0085){
          float side=tag>.0075?1.:-1.;
          seam=max(max(sewn(t.y-.2-.5*t.x*side,.0015),sewn(t.z,.0016)*step(t.x*side,0.)*step(-.23,t.y)),sewn(t.y-.012-5.*t.x*t.x,.0014)*step(t.z,0.));
          stitch=sewn(t.y-.207-.5*t.x*side,.001)*dashes(t.x+t.z);
        }
        // Wool has no panels or yoke: ribs at the hem and the cuffs, and rows of stitches between.
        if(knit>.5&&(abs(tag-.002)<.0005||(tag>.0065&&tag<.0085))){
          seam=stitch=yoke=0.;
          float body=step(tag,.004),band=body>.5?max(step(t.y,-.075),step(.497,t.y)):step(t.y,-.2);
          float round=atan(t.z,t.x)*(body>.5?.19:.05),wale=.5+.5*cos(round*mix(1100.,700.,band)),row=.5+.5*cos(t.y*900.+3.*abs(wale-.5));
          float seen=1.-smoothstep(.0016,.005,length(fwidth(t)));
          diffuseColor.rgb*=1.-seen*(band*.34*(1.-wale)+(1.-band)*(.16*(1.-wale)+.12*(1.-row)));
        }
        float lum=dot(diffuseColor.rgb,vec3(.3,.59,.11))/max(dot(jacketTone,vec3(.3,.59,.11)),.02);
        diffuseColor.rgb=mix(diffuseColor.rgb,trimTone*min(lum,1.4),yoke);
        // Less sky reaches the bottom of a fold.
        diffuseColor.rgb*=mix(1.,mix(.74,1.1,loose(p)),1.-smoothstep(.09,.2,vGloss));
        float fade=1.-smoothstep(.0012,.0035,length(fwidth(t)));
        diffuseColor.rgb*=1.-fade*(.5*seam+.22*stitch);
      }
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      // Cloth (JOB W): the woven fabric's normal map on a 3.6 cm tile, and a soft relief over it: crumples over
      // the panels and folds that gather at the knees, the elbows and the waist. Skin, plastic and metal keep theirs.
      {
        float cloth=1.-smoothstep(.09,.2,vGloss);
        if(cloth>0.){
          vec3 t=vTextile;float tag=vGloss;
          vec2 q=vec2(t.x+.613*t.z,t.y-.24*t.z),wu=q*28.;
          vec3 dpx=dFdx(-vViewPosition),dpy=dFdy(-vViewPosition),r1=cross(dpy,normal),r2=cross(normal,dpx);
          vec2 dux=dFdx(wu),duy=dFdy(wu);
          vec3 tu=r1*dux.x+r2*duy.x,tv=r1*dux.y+r2*duy.y;
          float sc=faceDirection*inversesqrt(max(max(dot(tu,tu),dot(tv,tv)),1e-24));
          vec3 mn=texture2D(fabricMap,wu).xyz*2.-1.;
          vec3 woven=normalize(tu*(mn.x*1.6*sc)+tv*(mn.y*1.6*sc)+normal*mn.z);
          float limb=step(.0035,tag)*step(tag,.0085),waist=step(abs(tag-.002),.0005);
          float h=loose(q)*3.2+clothNoise(q*13.)*.55+clothNoise(q*29.+7.)*.25;
          h+=(limb*exp(-t.y*t.y*90.)+waist*exp(-(t.y-.01)*(t.y-.01)*160.))*.7*sin(t.y*150.+clothNoise(q*7.)*4.);
          h*=.0042;
          float det=dot(dpx,r1)*faceDirection;
          vec3 relief=normalize(abs(det)*normal-sign(det)*(dFdx(h)*r1+dFdy(h)*r2));
          normal=normalize(mix(normal,normalize(relief+woven-normal),cloth));
        }
      }
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=mix(.89,.34,vGloss);
    `).replace('#include <metalnessmap_fragment>',`
      #include <metalnessmap_fragment>
      metalnessFactor=mix(.012,.2,vGloss*vGloss);
    `).replace('#include <opaque_fragment>',`
      float rim=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
      outgoingLight+=rim*(diffuseColor.rgb*.25+vec3(.023,.03,.041))*(1.-.6*vGloss);
      #include <opaque_fragment>
    `)
  }
  return cloth
}
// One geometry for the whole figure, in the order the helmet camera needs it (JOB Y): boots, legs, gloves and poles, arms,
// then the body and the head. First person draws up to the end of the arms (userData.eyes): never the body or the head.
function build(c,board,fine,ids,sewn){
  const b=new Kit()
  for(const k of [0,1])if(c.hand)makeShoe(b.on(ids.base[k],.3),fine)
    else makeBoot(b.on(ids.base[k],.85),board,c.deck,fine,sewn)
  const boots=b.count(),fingers=[]
  for(const k of [0,1]){
    const s=k?1:-1
    if(sewn===2)continue // outfit.js
    if(sewn&&!c.hand){skiTrouser(b,c,s,ids.leg[k],k?TAG.legR:TAG.legL);continue}
    b.on(0,k?TAG.legR:TAG.legL).add(c.hand&&fine?trouserLeg(c.pants,s,ids.leg[k]):limb(legRings,fine?20:8,ids.leg[k],.14,legPaint(c.pants,s),fine?.055:0,k*2),null)
    // A cargo pocket with its flap on the outside of each thigh.
    if(fine&&!c.hand)b.on(ids.leg[k][2],0).block(tint(c.pants,1.06),s*.086,.15,.006,.012,.11,.068)
       .block(tint(c.pants,.94),s*.09,.208,.006,.01,.03,.072)
  }
  for(const k of [0,1]){
    b.on(ids.hand[k],c.hand?sewn?.22:0:.3)
    if(sewn===2){/* outfit.js */}
    else if(sewn){
      fingers.push(b.parts.reduce((n,g)=>n+g.attributes.position.count,0))
      b.add(handShape(c.hand||black,k?1:-1,!c.hand,board||c.hand||c.fingers?grips.rest:grips.pole,!c.hand&&!c.fingers),null)
      if(!c.hand)makeCuff(b,c.deck)
    }
    else if(c.hand)makeHand(b,c.hand,k?1:-1,fine)
    else if(c.fingers)makeHand(b,black,k?1:-1,fine,c.deck)
    else makeGlove(b,c.deck,k?1:-1,fine)
    if(board||c.hand)continue
    b.on(ids.pole[k],1)
    makePole(b,c.deck,fine)
  }
  for(const k of [0,1]){
    const s=k?1:-1
    if(sewn===2)continue
    if(sewn&&!c.hand){skiSleeve(b,c,s,ids.arm[k],k?TAG.armR:TAG.armL);continue}
    b.on(0,k?TAG.armR:TAG.armL).add(c.hand&&fine?jumperSleeve(c.jacket,s,ids.arm[k]):limb(c.hand?armRings.map(([y,a,b,z=0])=>y>.2?[.2+(y-.2)*.93,a*.97,b*.97,z]:[y,a,b,z]):armRings,fine?18:8,ids.arm[k],.085,armPaint(c.jacket,s,c.hand),fine?.06:0,k*2+.7),null)
    // A ski-pass pocket on the left forearm.
    if(fine&&!k&&!c.hand)b.on(ids.arm[k][0],0).block(tint(c.jacket,.84),-.05,-.13,-.004,.007,.07,.055)
        .bar(dark,.0025,[-.054,-.098,-.024],[-.054,-.098,.016],.0025,4)
  }
  const eyes=b.count()
  b.on(ids.body)
  makeBody(b,c,fine,sewn)
  const neck=b.count()
  b.on(ids.head)
  makeHead(b,c,fine,sewn)
  const cover=b.count()
  b.on(ids.head)
  if(sewn!==2)makeCover(b,c,fine)
  const g=b.geo()
  g.userData.boots=boots
  g.userData.fingers=fingers // where either hand begins
  g.userData.eyes=eyes
  g.userData.cover=cover
  g.userData.neck=neck
  return g
}
// The helmet camera never sees inside the figure: in first person, what comes nearer the eye than this is not drawn.
const EYE_CUT=.22
// Ski clothes are sewn (1) on High and Ultra, told apart from Medium (0) by their soft shadows, and draped (2, outfit.js) as
// soon as the pictures for that have come; a new rider starts as the last one was drawn.
let tailored=1
export class Rider {
  constructor(parent,isBoard,look,env){
    this.root=group(parent)
    this.spinGroup=group(this.root)
    this.board=isBoard
    this.body=group(this.spinGroup)
    this.head=group(this.body,0,.675,-.055)
    const color=Object.fromEntries(Object.keys(colors).map(k=>[k,look.extra?.[k]||colors[k][look[k]]?.[1]||colors[k][0][1]]))
    // Boots, gloves and ski jacket stay at the door: shoes, bare hands and a wool jumper in a softer shade of the same colour.
    if(look.indoor){color.hand=look.indoor===true?color.skin:look.indoor;color.jacket='#'+new T.Color(color.jacket).lerp(new T.Color('#77706a'),.5).getHexString()}
    color.fingers=look.fingers;color.fem=look.fem
    this.colors=color
    const gear=new T.MeshStandardMaterial({roughness:.42,metalness:.2,vertexColors:true})
    this.boardBase=group(this.spinGroup)
    // Skis and board stay meshes of their own: they come off at the gondola.
    if(isBoard)put(this.boardBase,makeDeck(.308,1.63,true,color.deck),gear)
    const ski=isBoard?null:makeDeck(.129,1.85,false,color.deck)
    const bones=[this.body,this.head],ids=this.ids={body:0,head:1,base:[],hand:[],pole:[],leg:[],arm:[]}
    const bone=o=>bones.push(o)-1,three=()=>[0,1,2].map(()=>group(this.spinGroup))
    this.parts=[]
    this.hips=vec()
    // Skis that come off in a fall (crash.js) lie in the snow as copies of
    // the same mesh, outside the figure; the one on the boot is hidden. Off
    // the boot the brake arms spring down either side of the heel piece.
    this.arms=ski?new Parts().bar(gray,.006,[-.052,.036,.09],[-.084,-.05,.19],.005,5).bar(gray,.006,[.052,.036,.09],[.084,-.05,.19],.005,5).geo():null
    this.loose=ski?[-1,1].map(()=>{const g=group(parent);put(g,ski,gear);put(g,this.arms,gear);g.visible=false;return g}):[]
    for(const s of [-1,1]){
      const base=group(isBoard?this.boardBase:this.spinGroup)
      if(ski)base.userData.ski=put(base,ski,gear)
      const glove=group(this.spinGroup),pole=isBoard?null:group(this.spinGroup),leg=three(),arm=three()
      ids.base.push(bone(base))
      ids.hand.push(bone(glove))
      if(pole)ids.pole.push(bone(pole))
      ids.leg.push(leg.map(bone))
      ids.arm.push(arm.map(bone))
      this.parts.push({s,base,glove,pole,leg,arm,ankle:vec(),offset:vec(),bend:vec(),footRight:vec(),toe:vec(),knee:vec(),hip:vec(),shoulder:vec(),elbow:vec()})
    }
    this.look=look
    this.held=color.fingers?[grips.rest,grips.rest]:[null,null]
    this.fits=[]
    this.sewn=min(tailored,this.draped?2:1)
    this.full=this.fit(this.sewn)
    this.lite=null
    this.fine=true
    this.detail=2
    this.eyes=false
    const figure=this.figure=new T.SkinnedMesh(this.full,suit(color))
    figure.castShadow=figure.receiveShadow=true
    figure.frustumCulled=false
    this.spinGroup.add(figure)
    figure.bind(new T.Skeleton(bones,bones.map(()=>new T.Matrix4())),new T.Matrix4())
    // Riders further down the hill are drawn from a lighter copy of the figure.
    figure.onBeforeRender=(renderer,scene,cam)=>{
      if(this.hero&&!this.eyes&&!this.hero.visible&&heroReady())this.dress()
      if(renderer)this.tailor(tailored=renderer.shadowMap.type===T.PCFSoftShadowMap?outfitReady(renderer)?2:1:0)
      const e=figure.matrixWorld.elements,f=cam.matrixWorld.elements
      this.use(Math.hypot(f[12]-e[12],f[13]-e[13],f[14]-e[14])<(this.detail===0?10:this.detail===1?32:46)+(this.fine?5:0))
    }
    this.lens=put(this.head,lensShape(true),lensMaterial(env,color.goggles))
    this.lens.castShadow=false
    this.hairPaint=choices.hairColour[look.hairColour|0][1]
    const hair=look.indoor&&look.hair===2?null:hairShape(look,tailored) // indoors long hair hangs loose from the bare head
    this.hair=hair&&put(this.head,hair,faceMaterial(color.skin,this.hairPaint,tailored))
    this.shape=DRAWN
    // JOB W: in the browser (or when a test asks with look.hero) a skier is drawn as the fitted person in third person.
    if(HERO&&!isBoard&&(look.hero??(HERO_MESH&&typeof document!=='undefined'))){   // look.hero (tests, photos) asks for it whatever HERO_MESH says
      const shape=this.heroShape=heroShape()
      const hero=this.hero=new T.SkinnedMesh(heroMesh(HERO,ids),heroCloth(color,env,shape.hips))
      hero.castShadow=hero.receiveShadow=true
      hero.frustumCulled=false
      this.spinGroup.add(hero)
      hero.bind(new T.Skeleton(bones,heroBind(bones,ids,shape).map(m=>m.invert())),new T.Matrix4())
      const u=hero.material.userData.u
      hero.onBeforeRender=(renderer,scene,cam)=>{
        figure.onBeforeRender(renderer,scene,cam)
        const [outfit,head]=heroTextureNames(this.fine,this.detail)
        u.outfitMap.value=heroPick(outfit,LIGHT[0])
        u.headMap.value=heroPick(head,LIGHT[1])
      }
      // Its poles: the drawn ones, on their own, fine and light.
      this.heroPoles=[true,false].map(fine=>{const b=new Kit();for(const k of [0,1]){b.on(ids.pole[k],1);makePole(b,color.deck,fine)}return b.geo()})
      const poles=this.poles=new T.SkinnedMesh(this.heroPoles[0],figure.material)
      poles.castShadow=true
      poles.frustumCulled=false
      this.spinGroup.add(poles)
      poles.bind(figure.skeleton,new T.Matrix4())
    }
    this.dress()
    // Pose inputs, feet and springs, kept so a frame allocates nothing.
    this.k={};this.springs={};this.clock=0;this.posed=null
    this.pose(0)
  }
  // 0 is the light figure throughout, for a weak tablet; 1 and 2 keep the full one close up.
  setDetail(level){
    this.detail=level
    if(!level)this.use(false)
  }
  // Bare hands and wool stay sewn, and so does a ghost: its see-through copy of the cloth cannot follow the bones.
  get draped(){return !this.colors.hand&&!this.look.ghost}
  fit(on){return this.fits[on]??=reshape(build(this.colors,this.board,true,this.ids,on),this.ids,this.look.build)}
  tailor(on){
    on=min(Number(on),this.draped?2:1)
    if(on===2&&this.garb)this.garb.geometry=outfitGeometry(outfitKind.now,this.look.build|0,worn(this))
    if(on===this.sewn)return
    this.sewn=on
    this.full=this.fit(on)
    if(this.fine)this.range(this.figure.geometry=this.full)
    this.dress()
    if(!this.hair)return
    this.hair.geometry.dispose();this.hair.geometry=hairShape(this.look,on)
    if(!this.hair.material.transparent)this.hair.material.alphaToCoverage=!!on // not on a ghost
    this.hair.material.needsUpdate=true
  }
  use(fine){
    if(fine===this.fine)return
    this.fine=fine
    const g=this.figure.geometry=fine?this.full:this.lite??=reshape(build(this.colors,this.board,false,this.ids),this.ids,this.look.build)
    this.range(g)
    this.dress()
  }
  // Which body is drawn: the Unreal person close up in third person, else the drawn figure. The arms follow the body drawn.
  dress(){
    const hero=!!this.hero&&!this.eyes&&heroReady()   // LEAD 16:00: first person stays as the owner has it (boots and ski tips only)
    this.figure.visible=!hero
    if(this.sewn===2)this.garb??=wear(this,outfitKind.now,fabricMap())
    if(this.garb)this.garb.visible=this.sewn===2&&this.fine&&!this.eyes&&!hero
    this.lens.visible=!this.eyes&&!hero&&!this.bare
    if(this.hair)this.hair.visible=!this.eyes&&!this.face?.userData.real   // a real head has its own
    if(this.hair)this.hair.position.z=this.sewn===2&&this.look.hair===2?.04:0 // loose hair falls outside the thicker hood
    this.shape=hero?this.heroShape:DRAWN
    // JOB Y (first person keeps legs/gloves) was CANCELLED by the lead at 16:00: nothing is cut; first person draws the boots.
    // The cut uniforms keep their first values: a ghost's cloned material has no live copy of them to write to.
    if(!this.hero)return
    this.hero.visible=this.poles.visible=hero
    this.hero.geometry=heroMesh(this.fine?HERO:HERO_LITE,this.ids)
    this.poles.geometry=this.heroPoles[this.fine?0:1]
  }
  // A flip or a cork (tricks.js): the whole figure turns over about its
  // middle, on an axis fixed to the line of flight (not to the spin), so the
  // body shows the trick while the camera keeps following the travel.
  // Back flips turn over backwards across the skis, front flips forwards,
  // and a cork rolls over sideways in the direction of the spin. Back on
  // the snow (physics.js sets r.flip to 0 there) whatever is left of the
  // turn eases out to the nearest whole one in a few frames, so a short or
  // bailed flip does not snap upright. Other riders online send no flip
  // in their pose (race-protocol.js), so they are drawn spinning flat.
  invert(r){
    const g=this.spinGroup,s=this.springs.flip??={x:0,v:0}
    if(r&&!r.contact&&r.flip){s.x=r.flip;s.v=r.flipVelocity||0;this.flipAxis=r.axis;this.flipDir=r.flipDir||1}
    // A fall that came down part of the way over (crash.js flipped) has
    // taken the turn up in its own roll: nothing left to ease out here.
    else if(!r||r.crash?.flipped){s.x=0;s.v=0}
    else if(s.x&&this.dt){
      // (Into any other fall the turn comes out as the body goes down,
      // not ahead of it: it does not stand up first.)
      const goal=Math.round(s.x/TAU)*TAU
      this.follow('flip',goal,r.crash?9:24)
      if(abs(s.x-goal)<.003){s.x=0;s.v=0}
    }
    const turn=this.turning=s.x
    if(!turn){g.position.set(0,0,0);return}
    g.quaternion.premultiply(this.overturn())
    // Turn about the hips, not the boots.
    g.position.copy(flipMiddle).sub(flipSpot.copy(flipMiddle).applyQuaternion(flipTurn))
  }
  overturn(){
    const a=this.flipAxis===1?flipAxis.set(0,0,-this.flipDir):flipAxis.set(this.flipAxis===3?-1:1,0,0)
    return flipTurn.setFromAxisAngle(a,this.turning)
  }
  // Through the rider's own eyes the whole view goes over with the body,
  // about the same hips, so sky and snow change places as they do for them.
  tip(camera){
    if(!this.turning)return
    const {position,quaternion}=this.root,turn=this.overturn().premultiply(quaternion).multiply(flipBack.copy(quaternion).invert())
    const hips=flipSpot.copy(flipMiddle).applyQuaternion(quaternion).add(position)
    camera.position.sub(hips).applyQuaternion(turn).add(hips)
    camera.quaternion.premultiply(turn)
  }
  // Critically damped spring on one pose input: steps in the state (a
  // landing, a pop, a switch) arrive smoothly, and steering is never sprung.
  // `keep`: on a clock that has not moved (another rider between two
  // packets, world.js guests) the value stays where it was.
  follow(name,target,omega,keep){
    const s=this.springs[name]??={x:target,v:0},dt=this.dt
    if(!dt&&keep&&this.stalled)return s.x
    if(!dt){s.x=target;s.v=0;return target}
    const x=s.x-target,e=Math.exp(-omega*dt),t=(s.v+omega*x)*dt
    s.v=(s.v-omega*t)*e
    s.x=target+(x+t)*e
    return s.x
  }
  pose(time,state=null,mode='menu'){
    const riding=mode==='ride', r=riding?state:null,board=this.board
    // On a drag lift (`state` {x}: the pole that far across): sat back a little against the bar, one hand on its pole.
    const tow=mode==='tow'?this.towing??={grip:vec(),hand:1}:null
    // The feet come from stance.js, the same numbers the tracks are laid from.
    const k=read(r,this.k,board)
    k.board=board
    // Somebody just standing in a room (cutscene.js) brings a whole pose, laid out as crash.js does a fall's.
    if(r?.key)k.crash=r.key
    const now=riding?r.time??time:time,step=now-this.clock
    this.dt=step>0&&step<.3&&this.posed===mode?step:0
    this.stalled=step<=0&&step>-.3&&this.posed===mode
    this.clock=now;this.posed=mode
    const sit=k.sit=this.follow('sit',k.sit,9)
    const f=this.f=feet(k,this.f)
    if(r?.key?.feet)for(const i of [0,1])Object.assign(f.base[i],r.key.feet[i])
    // The edge the boots were just set on (stance.js feet, above) is the state's own. moves.js then eases k.edge and
    // k.lean for the body of a lively figure, so below `edge` and `lean` are where the weight is and these two are the skis.
    const onEdge=k.edge,booted=onEdge*k.deep,onLean=k.lean
    // The player's own way of getting from turn to turn (moves.js), on top of all that follows.
    const m=r&&this.lively?liven(this,r,k):still
    const {speed,reversed,fallen,fallSide,edge,lean,deep,wobble,grab,grabKind,transfer,mass,pressure,air,brake,plough,elapsed,stroke,plant,skew,stop}=k
    const toe=board?max(0,lean):0, heel=board?max(0,-lean):0
    const tuck=this.follow('tuck',k.tuck,12),land=this.follow('land',k.land,19),prepare=this.follow('pop',k.prepare,22)
    const load=k.load,pop=k.pop
    const rev=this.follow('switch',reversed<0&&!board?1:0,9)
    const airborneTurn=this.follow('spin',k.spinning,14)
    const shake=sin(elapsed*13.7),sway=sin(elapsed*9.3+1.1)
    const breathe=sin(time*2.17+.38)
    const rough=r?sin(r.d*1.32)*.006+sin(r.d*.78-.25)*.008:0
    const quiet=riding?0:sin(time*.83+.45)
    // Under way, as against stood about (the start, a stop, a cut scene, the menu).
    const moving=r?smooth(.4,3,r.speed):0
    // The jolt of the snow under the skis, and the hop off a lip.
    const jolt=speed*rough+.041*pop
    const bounce=.0055*breathe+.013*quiet+jolt
    // A skidded stop, as against a wedge: the legs turn across under the
    // hips (k.stop: for as long as the skis are across, stance.js).
    const hockey=stop*clamp(abs(skew)*1.4),uphill=Math.sign(skew)*(1-.8*min(1,abs(lean)))
    // Tuned (JOB T, from the Unreal rig the owner liked, Tools/vento_rider_rig.py): a skier riding on snow only, never on a
    // board, a lift, a chair, a rail or in a fall. Its hips over the boots, quieter chest, hands forward and lower tuck are
    // now the skier's pose below; its longer-flexed leg, softer knees and level head are kept as they were.
    const tuned=riding&&!board&&!sit&&!k.rail&&!k.crash&&!fallen
    // Stood still the skier stands easy, a little taller (main's tall stand, on these legs); it goes as they move off.
    const ease=tuned?.022*(1-moving)*(1-tuck):0
    // The body braced back up the hill against the braking (`lay`, + to
    // the right of the skis; `edged` is where the edges are this moment).
    // The knees set the edges and let them go at once; the hips and the
    // trunk are heavier and take a third of a second to go over and to
    // come back, so letting go of the brake, or a dab of it, does not
    // throw the body about.
    const edged=board?0:k.bite*Math.tanh(1.4*skew),lay=board?0:this.follow('brace',edged,8,true)
    // With the chest turned to the way down, across the skis, there is no
    // bowing forward over them: the back comes up as the skis go across,
    // at the same unhurried rate.
    const squared=board?0:this.follow('square',hockey,8,true)
    // A grab let go at the landing (physics.js drops r.grab there) leaves
    // the hand and the bow of the back to come away over a few frames.
    const held=board?grab:max(grab,this.follow('grab',grab,16,true))
    // Between two turns, as one edge lets go and before the next has bitten,
    // a skier stands up a little; through the turn they sink again.
    // `shift` is the edges on their way over ahead of the weight: + for
    // a turn to the right coming (twice r.edge less r.lean, so another
    // rider's figure has it too; r.edgeRate is not sent).
    const shift=board||k.rail?0:clamp(2*(onEdge-lean),-1,1)
    const rise=clamp(1.3*abs(shift))*(1-min(1,abs(lean)))
    // The pole plant that starts a turn is made with the hand on the
    // inside of the turn to come (+ the right hand). `plantGo` is the wish
    // for one: the old edges letting go and the weight not yet across.
    // Not in a tuck, a stop, a plough, the air, a fall, riding switch or
    // at a crawl.
    const free=(1-tuck)*(1-air)*(1-stop)*(1-plough)*(1-rev)*(1-fallen)
    // No pole plant out of a long carved turn (main lightens its own tap by how long the turn was): when fast, none after a
    // turn held a second; at any speed a fainter wish after one held longer. And none begun until the old edge has let go.
    const fast=r?smooth(14.5,17,r.speed):0
    // Nor on a twitch of the stick (main's tap throws none there): a plant needs a turn behind it, the weight a third of
    // a second on the old side. `sw.on` is how long it has been on the side `sw.side`.
    const sw=this.swing??={t:-1,s:0,ready:true,on:0,side:0},weighted=abs(lean)>.1?Math.sign(lean):0
    if(!this.dt&&!this.stalled)sw.on=0
    else if(weighted&&weighted===sw.side)sw.on+=this.dt
    else if(weighted){sw.side=weighted;sw.on=0}
    // The wish reads the lean half a step ahead of the eased one, as the hips do (`over`, below), so the player's own figure
    // plants in slow turns where any other skier does. At speed it reads the eased lean alone: the state's runs ahead of a
    // sagging edge in the middle of a long carve and would throw a plant there.
    // (Whichever of the two leans the edge has got further ahead of: a ghost's state has its lean equal to its edge
    // (goals.js ghostState) and a friend's comes in packets, and half way to that lean took their plants in slow turns.
    // Where the edge is between the two, the two wishes pull opposite ways and are added, so the wish never jumps.)
    const w0=onEdge-lean,w1=onEdge-mix(lean,onLean,.5*(1-fast)),half=onEdge-(w0*w1<0?w0+w1:abs(w1)>abs(w0)?w1:w0),go=board||k.rail?0:clamp(2*(onEdge-half),-1,1)
    const plantGo=board?0:Math.sign(go)*smooth(.1,.4,abs(go))*(1-smooth(-.25,0,Math.sign(go)*half))*(1-smooth(.3,.6,-Math.sign(go)*onEdge))
      *(1-mix(.45*smooth(1.1,1.6,sw.on),smooth(.95,1.1,sw.on),fast))*smooth(.25,.4,sw.on)*free*clamp(3*speed)
    // The plant itself is one swing on its own clock (this.swing: t
    // seconds into it, s the hand), begun when the wish for it is clear
    // and not begun again until that wish has gone or changed sides: the
    // basket comes forward in a quarter of a second, touches as the hips
    // cross the skis, and is taken away again. No more of it than a
    // thirtieth of a second goes by in one frame, so another rider's
    // figure, posed at uneven times, does not throw its pole about.
    if(board||!this.dt&&!this.stalled){sw.t=-1;sw.ready=true}
    else if(sw.t>=0){sw.t+=min(this.dt,.034);if(sw.t>=.46)sw.t=-1}
    else if(sw.ready&&abs(plantGo)>.22){sw.t=0;sw.s=Math.sign(plantGo);sw.ready=false}
    else if(abs(plantGo)<.12||plantGo*sw.s<0)sw.ready=true
    // `fore` 0..1 is how far the pole has come round to the front, and
    // `touch` the moment its tip is in the snow.
    // (It starts away again as it touches, so the tip is not pushed forward a second time on its way out of the snow.)
    const fore=sw.t<0?0:free*smooth(0,.23,sw.t)*(1-smooth(.23,.46,sw.t)),touch=sw.t<0?0:free*smooth(.18,.23,sw.t)*(1-smooth(.23,.32,sw.t))
    // On skis a tall, ready stance, a little lower at speed and through a turn.
    const stance=board?.09*speed+.049*mass+.041*pressure:.03*speed+.02*mass+.012*pressure
    // Draw the knees up ahead of contact, then spot the landing.
    const anticipate=this.follow('ahead',r&&!r.contact&&r.vy<0?smooth(.04,.34,r.air)*(1-smooth(.1,1.18,r.jump)):0,14)
    // Heel side is a seat on a low chair. Toe side drives both knees at
    // the snow with the hips forward over the edge and the back long.
    // `posture` is how low the rider chooses to stand. `soak` is what the
    // legs take up as the snow comes at them: a roll in the piste, a
    // mogul, a landing, the stretch between two turns. A skier's knees and
    // ankles do that under hips and a back that keep their shape.
    const posture=stance+.052*anticipate+(board?.105:.245-.08*air)*tuck+.087*prepare+(board?.07:.03)*brake+(board?.07:.02)*hockey+.139*air+.026*stroke*plant
      +.09*heel+.045*toe+.15*held+.05*wobble
    // On skis the legs take the whole bump here, once (moves.js adds none to a skier), and bend as the edges bite in a stop.
    const soak=(board?.113:.18)*(r?.bump||0)+(board?0:.04*k.bite*hockey)+.19*land+.051*load+.05*wobble*shake-.03*rise
    const deepest=(board?.309:.389)+.14*held+.05*heel
    const crouch=clamp(posture+soak,-.014,deepest)
    const upright=board?max(.643+.091*abs(edge)+.03*toe-.21*grab,.93-crouch+bounce):.982+ease-crouch+bounce
    const pelvisY=mix(upright,board?.42:.37,fallen)+m.y
    this.spinGroup.rotation.set(0,k.spin,0)
    this.invert(r)
    this.boardBase.rotation.set(f.board.rx,f.board.ry,f.board.rz,'YXZ')
    this.boardBase.position.set(f.board.x,f.board.y,f.board.z)
    // Mount the boots first: they are where stance.js puts them, and the
    // legs and the hips are worked out from them, not the other way round.
    for(const part of this.parts){
      const {s,base}=part
      const p=f.base[s>0?1:0]
      base.position.set(p.x,p.y,p.z)
      base.rotation.set(p.rx,p.ry,p.rz,'YXZ')
      const ankle=part.ankle.set(0,.171,-.008).applyQuaternion(base.quaternion).add(base.position)
      const footRight=part.footRight.set(1,0,0).applyQuaternion(base.quaternion)
      const toes=part.toe.set(0,0,-1).applyQuaternion(base.quaternion)
      if(board){
        ankle.applyQuaternion(this.boardBase.quaternion).add(this.boardBase.position)
        footRight.applyQuaternion(this.boardBase.quaternion)
        toes.applyQuaternion(this.boardBase.quaternion)
      }
      const bend=part.bend.copy(toes)
      if(board){
        bend.z+=s*.147-.072*edge+.071*airborneTurn
        bend.x+=.42*toe-.12*heel+m.limbs[s>0?1:0].knee
        bend.multiplyScalar(.63).add(t5.set(0,.92,0).applyQuaternion(this.boardBase.quaternion))
      }else{
        // Off the snow (in the air, on the hip) the knees are free: apart
        // a little, together in a plough, across to the uphill edge in a stop.
        bend.x+=edge*(tuned?.42:.61)+.21*transfer+s*(.07+.079*air)-s*.2*max(plough,brake*(1-hockey))+.35*hockey*uphill
      }
    }
    // The body as it was for a board, and for a skier slid out on a hip
    // (r.down with no crash.js fall: a cut scene, the medal pilot).
    // Angulation: the hips go into the turn further than the shoulders.
    const bodySway=lean*((board?.434:.47+.05*speed)+.11*toe)*mix(1,deep,.55)+.042*edge-.018*transfer+.05*wobble*sway+.17*fallen*fallSide+.13*hockey*uphill-(board?.05*heel:0)
    const back=board?.007+.052*brake-.036*speed+.034*air+.04*heel:.038+.026*speed+.44*crouch+.05*tuck-.049*stroke*plant+.06*wobble
    const hips=this.hips.set(bodySway+.019*quiet-(board?.039+.223*crouch:0)+m.x,pelvisY,back+m.z)
    let sideBend=-(board?.331:.29-.13*speed*mass)*lean-.06*edge+.027*quiet+.07*wobble*sway-.5*fallen*fallSide+m.roll
    const pelvisPitch=board?.014*transfer-.045*lean:-.048*lean
    // How far the hip joints tilt with the turn (+ lifts the right one),
    // and how far they sit behind the middle of the jacket's hem.
    let hipLift=pelvisPitch+.098*sin(.75*sideBend),hipSet=board?0:.027+.021*speed
    // A quiet upper body: the chest of a skier keeps to the line the run
    // has taken over the last second or so, which in linked turns is down
    // the hill, while the legs turn under it. `twist` is how far that line
    // lies off the skis (+ to the right). On a long traverse the line comes
    // round to the skis and the twist goes. Not in a tuck, a stop, the air
    // or riding switch.
    // The line is slow to come round while the turns keep coming and
    // quick once they stop (no edge, and none on its way), so a run-out
    // or a bend in the trail leaves nothing twisted. Where the twist is
    // not used at all the line keeps up with the skis. On a clock that
    // has not moved (another rider between two packets) it is kept.
    const loose=board||!riding?0:clamp(2.5*speed)*(1-tuck)*(1-stop)*(1-air)*(1-rev)*(1-fallen)
    const straight=(1-smooth(.05,.3,abs(lean)))*(1-smooth(.03,.15,abs(onEdge-lean)))
    const line=this.follow('line',k.travel,mix(12,mix(1.8,6,straight),loose),true)
    // Laid well over in a long turn the chest comes nearer square to the skis (main's chest there); short turns keep it all.
    // It squares quickly and is let go over a third of a second, so the chest unwinds one way as the turn ends.
    const deepIn=smooth(.6,.8,abs(lean)),laid=this.follow('laid',deepIn,deepIn>(this.springs.laid?.x??0)?30:6,true)
    const counter=.42*(1-.45*clamp(laid))
    const twist=clamp(.85*(line-k.travel),-counter,counter)*loose*(1-.5*plough)
    let flexed=0,seat=0,sat=0
    if(!board){
      // Skis. The boots roll onto their edges and the legs go over with
      // them: `roll` is the edge angle of the two boots together (a wedge
      // cancels out). The line from the feet to the hips leans a little
      // less than the boots do, because the knees go further into the turn
      // than the hips (the thigh turns in the hip socket). On a rail there
      // is no edge, only balance.
      const left=this.parts[0],right=this.parts[1]
      const roll=-(f.base[0].rz+f.base[1].rz)/2*(1-air)
      // The hips cross over the skis as the weight does (physics.js
      // r.lean, a moment behind r.edge): the knees roll the skis onto
      // their new edges and the hips come across after them, never
      // further behind than a thigh will angle in its socket.
      // The hips start across half a step ahead of the eased lean, and so are over the skis as the edges change.
      const over=mix(lean,onLean,.5),late=.55*((over*(1+.36*over*over)-booted)*(1-.8*hockey)+lay-edged)*(1-air)*(1-(k.rail||0))
      const tilt=roll+.45*Math.tanh(late/.45),incline=.86*tilt+.32*lean*(k.rail||0)
      // `tall` is the hip joints above the ankles, measured up the leg, as
      // the posture sets it. The ankle is flexed into the tongue of the
      // boot all the time, and more the lower the stance; the two bones
      // then say how far behind the ankles the hips sit (`seat`). Standing
      // tall that is over the heels; in a tuck a hand's width behind them,
      // not out over the tails.
      const tall=min(.833,.811+ease-clamp(posture,-.014,deepest)+bounce-jolt)
      flexed=clamp(.33+1.05*(.8-tall),.24,.58)+.06*tuck
      seat=tall*sin(shinOff(tall)-flexed)
      // `reach` is the same leg with what the snow is doing to it. The
      // hips stay as far behind the ankles as the posture put them and
      // the ankles and knees take up the difference, as far as a boot
      // gives; past that (a hard landing) the hips are pushed back.
      const reach=min(.833,upright-.171),give=shinOff(reach)
      const set=clamp(give-Math.asin(clamp(seat/reach,-1,1)),.2,.62+.06*tuck)-give,up=reach*cos(set)
      sat=-reach*sin(set)
      hipSet+=.04*tuck
      t5.copy(hips)
      hips.set((left.ankle.x+right.ankle.x)/2+.171*(sin(tilt)-sin(roll))+up*sin(incline)+.019*quiet+.05*wobble*sway,
        .171*cos(tilt)+.049*abs(sin(tilt))+up*cos(incline)+m.y,
        (left.ankle.z+right.ankle.z)/2-reach*sin(set)-hipSet+.06*wobble-.049*stroke*plant+m.z)
      // Shoulders level with the snow: the turn is made at the hips. The
      // inside hip joint drops, so the inside leg is the shorter one and
      // the outside leg stays long and carries the weight.
      // In a skidded stop the whole body leans back up the hill.
      const level=-.09*lean-.3*lay+.027*quiet+.07*wobble*sway+m.roll
      const drop=-.098*sin(.42*roll)
      if(fallen){hips.lerp(t5,fallen);sideBend=mix(level,sideBend,fallen);hipLift=mix(drop,hipLift,fallen)}
      else{sideBend=level;hipLift=drop}
    }
    // On a chair: sat back on the seat, thighs level.
    if(sit)hips.lerp(t5.set(0,.63,.06),sit)
    // A fall (crash.js) has its own place for the hips, the knees, the
    // chest and the hands, eased in by how far down the rider is.
    const fall=k.crash,down=fall?fall.on:0
    if(down)hips.lerp(t5.fromArray(fall.hip),down)
    if(tow){hips.y-=.05;hips.z+=.06}
    // In a stop the hips open to the way down, the uphill one leading as its boot does.
    const stanceYaw=mix(board?-1.37+.082*lean:lean*mix(.2,.238,fallen)+transfer*.045+skew*(.35*stop-.5*(1-stop))-.4*twist,0,sit)+(board?m.hips:0)
    const pelvisRight=hipLine.set(1,0,0).applyQuaternion(axisY(stanceYaw))
    // How firmly the boots hold the knees in line (solveKnee): on the snow.
    // (On a rail the boots are side by side on it and the knees stand a little apart, as they did.)
    const planted=board?0:(1-air)*(1-grab)*(1-sit)*(1-down)*(1-fallen)*(1-(k.rail||0))

    // Solve both legs against the same pelvis. Neither may be asked to
    // reach further than a leg is long.
    let top=9
    for(const part of this.parts){
      const {s,ankle,bend}=part
      if(down)bend.lerp(t5.set(fall.knee[0]+s*fall.knee[3],fall.knee[1],fall.knee[2]),down)
      // The hip joints tilt with the pelvis, so the hem stays over the thigh.
      const offset=part.offset.copy(pelvisRight).multiplyScalar(s*.098)
      offset.y+=s*hipLift
      offset.z+=hipSet
      let dx=hips.x+offset.x-ankle.x, dz=hips.z+offset.z-ankle.z
      // No further out than a long outside leg reaches at a real edge angle.
      const out=sqrt(dx*dx+dz*dz)
      if(out>.64){const k=1-.64/out;hips.x-=dx*k;hips.z-=dz*k;dx*=1-k;dz*=1-k}
      // Tuned: the leg reaches .85 m, not .863, so a running skier's knees never lock straight.
      const reachMax=tuned?.85:r?.key?.feet?.8705:.863,reach=sqrt(max(.01,reachMax*reachMax-dx*dx-dz*dz))
      hips.y=min(hips.y,ankle.y+reach-offset.y)
      top=min(top,ankle.y+reach-offset.y)
    }
    // On the snow a ski boot keeps the shin in its own plane and the
    // ankle flexed at least 12 degrees. A hip joint out to the side of
    // that plane leaves the thigh less of its length to reach with. The
    // hips come down until neither leg is asked for a straighter ankle.
    // (Not once a fall has the hips on their way to the snow.)
    const stood=planted*clamp(1-4*down)
    if(stood>0)for(let pass=0;pass<3;pass++){
      let over=0
      for(const {ankle,offset,footRight,toe} of this.parts){
        const w=t5.copy(hips).add(offset).sub(ankle),bootUp=t4.crossVectors(footRight,toe)
        const side=w.dot(footRight),high=w.dot(bootUp),fore=w.dot(toe),far=sqrt(high*high+fore*fore)
        const open=.21+Math.atan2(-fore,high),thigh=max(.02,.444*.444-side*side)
        const most=.428*cos(open)+sqrt(max(.01,thigh-.1832*sin(open)*sin(open)))
        if(far>most)over=max(over,(far-most)*far/max(.25,high*bootUp.y+fore*toe.y))
      }
      if(over<1e-4)break
      hips.y-=over*stood
    }
    // Braking hard out of a deep tuck, sat far back and low, a knee
    // can fold up past the hip or down to the boot: the hips come up, no
    // higher than the legs reach, until neither does.
    for(let pass=0;pass<4&&down<.3;pass++){
      let need=0
      for(const {ankle,offset,bend,footRight,toe} of this.parts){
        const knee=solveKnee(ankle,t5.copy(hips).add(offset),bend,footRight,toe,planted,.428,.444,t4)
        need=max(need,knee.y-hips.y-offset.y,.12-knee.y+ankle.y)
      }
      if(need<=0||hips.y>=top)break
      hips.y=min(top,hips.y+need*.8+.002)
    }

    // A little counter over the outside ski, and the chest down the hill.
    // (moves.js turns a lively board rider's chest; a skier's is already held to the line of the run by `twist`.)
    const shoulderCounter=board?-1.18+.20*lean-.132*transfer:.1*lean+.04*transfer-twist
    const torsoAngle=mix(shoulderCounter+skew*(board?.57:.82)+(riding?.32*airborneTurn:board?.056+.057*quiet:-.077+.038*quiet)+.56*rev,0,sit)+(board?m.chest:0)
    let pitch=(board?.181:.161)+speed*(board?.18:.264)+tuck*(board?.18:.74)+.107*land+.097*brake+.07*hockey+.115*prepare+.044*mass+.116*air+.088*stroke*plant
      -.15*toe+.06*heel+(board?.3:.36)*grab+wobble*(.11*shake-.17)-(board?.1:.3)*fallen
    if(!board){
      // A skier's back balances the hips: the further they sit behind the
      // ankles, the further the chest comes forward, so the weight stays
      // over the middle of the boots. Roughly: thighs, shins, trunk and
      // head, weighed and set against the knees out in front.
      // It goes by the posture, not by what the snow does to the legs
      // from moment to moment, so the back stays quiet over rough ground;
      // only a landing hard enough to push the hips back bows it further.
      // Stood still there is nothing to balance against and a skier can
      // sit back on the cuffs of the boots: the back is as upright as it
      // was (a crouch beside a child, a rest on the poles).
      const poise=Math.asin(clamp((.045+.775*(max(seat,sat)+.06*wobble-.049*stroke*plant)-.165*.428*sin(flexed))/.221,.1,.92))*(1-.25*air)*(1-.75*squared)
      pitch=mix(mix(pitch,poise+.05*speed+.66*tuck+.03*land+.115*prepare+.088*stroke*plant+.36*held+wobble*(.11*shake-.17),max(moving,hockey)),pitch,fallen)
    }
    const bodyPitch=mix(pitch,.04,sit)-(tow?.12:0)+m.pitch
    // Rotate around the fall line as well as the athlete's local waist.
    // This preserves a counter-rotated chest above the downhill ski.
    this.body.position.copy(hips)
    this.body.quaternion.setFromAxisAngle(axisZ,sideBend*(1-sit))
      .multiply(axisY(torsoAngle,bodyPitch))
    if(down)this.body.quaternion.slerp(fallBody.setFromAxisAngle(axisZ,fall.torso[1]).multiply(axisY(fall.torso[2],fall.torso[0])),down)
    // In a stop the chest is already most of the way back round to the
    // way down; the eyes go the rest and no further.
    const watch=riding?-(r.gaze||0)-.18*transfer+(board?.49:mix(.49,.14,stop))*skew-.058*edge*(1-tuck):tow?.1*sin(time*.41):.55+.15*sin(time*.69)
    // The eyes stay where they were looking while the chest turns under them.
    const aim=board?(reversed<0?-1.18:.95)+watch*.57-.17*lean:mix(watch-.043*lean+.035*transfer+twist,1.04,rev)
    // The head stays level to look down the hill, and drops to spot a landing.
    this.head.rotation.set(bodyPitch*(.83+.18*tuck)-(riding?.067:.021)+.023*quiet-.3*anticipate,mode==='edit'?(board?.89:.11):clamp(mix(aim+m.look+(board?0:m.chest),board?.4:0,sit),-1.23,1.23),(tuned?-.9:-.65)*sideBend*(1-sit),'YXZ')
    if(m.level)level(this.head,[this.root,this.spinGroup,this.body],m.level)
    if(down)this.head.rotation.x=mix(this.head.rotation.x,fall.head,down)
    // Stood up again: a look up the hill before setting off.
    if(fall?.look)this.head.rotation.y=clamp(this.head.rotation.y+fall.look,-1.4,1.4)
    const railed=this.follow('rail',k.rail||0,12)
    const torsoRight=chestRight.set(1,0,0).applyQuaternion(this.body.quaternion)
    const torsoFront=chestFront.set(0,0,-1).applyQuaternion(this.body.quaternion)
    if(tow){
      // The hand whose shoulder is nearer the pole holds it; a skier's other hand carries both poles.
      tow.grip.fromArray(towGrip(state?.x||0))
      const reach=s=>t4.set(this.shape.x*s,this.shape.y,this.shape.z).applyQuaternion(this.body.quaternion).add(hips).distanceTo(tow.grip)
      tow.hand=reach(1)<=reach(-1)?1:-1
    }
    for(const part of this.parts){
      const {s,glove,pole,leg,arm,ankle,offset,bend,footRight}=part,own=m.limbs[s>0?1:0]
      const hip=part.hip.copy(hips).add(offset)
      if(m.boot)inBoot(bend,ankle,hip,footRight,m.boot)
      const knee=solveKnee(ankle,hip,bend,footRight,part.toe,planted,.428,.444,part.knee)
      flex(leg,ankle,knee,hip,footRight)
      const shoulder=part.shoulder.set(this.shape.x*s,this.shape.y,this.shape.z).applyQuaternion(this.body.quaternion).add(hips)
      const leading=board?-s*reversed:s*edge
      const follow=sin(elapsed*3.09+s*.7)*.019+sin(time*1.73+s*2.1)*.012
      // This hand's share of the pole plant: `swung` 0 carried, 1 the pole
      // round to the front; `stab` its tip in the snow.
      const mine=!board&&s===sw.s,swung=mine?fore:0,stab=mine?touch:0
      // Hands forward and apart, level with each other, where a tray
      // would be carried: a little wider as the edge comes on.
      const armWidth=board?
         .321+.114*mass+.122*air+.061*brake-.062*tuck+.058*leading*edge:
         .1+.05*mass+.24*air+.05*brake+.06*hockey+.005*quiet-.04*swung-.26*swung*(1-swung)
      const forward=board?
         .096-.08*leading+.104*edge+.09*airborneTurn*s+.084*tuck:
         .33-.1*swung-.036*brake+s*.03*edge-.29*stroke*plant
      const palm=glove.position.copy(shoulder).addScaledVector(torsoRight,s*(armWidth+follow)-edge*.024+own.across)
        .addScaledVector(torsoFront,forward+follow+own.ahead)
      const drop=board?
        -.374+.111*speed+.205*air+.052*brake-.19*lean*s+.096*airborneTurn*s+.057*leading:
        mix(-.44,-.3,moving)+.04*speed+.209*air-.02*edge*s+.026*land+.101*stroke*(1-abs(plant))+.06*swung+.4*swung*(1-swung)
      palm.y+=s*transfer*(board?.067:.027)*(1-tuck)*(1-air)+drop+.018*breathe+.023*quiet*s+own.up
      // A ski tuck: fists together under the chin, elbows ahead of the
      // knees. Held still (a cut scene's seat on a bench) the hands are
      // where they always were, up and apart in front of the shoulders.
      if(!board&&tuck)palm.lerp(t4.set(mix(.11,-.105,moving)*s,mix(.03,-.09,moving),mix(-.36,-.47,moving)).add(shoulder),tuck)
      // During a low carve the trailing hand approaches the snow without
      // dragging the shoulder below the hips. Pull both hands in for a spin.
      if(board){
        const trail=clamp(-leading)
        palm.y-=trail*mass*.19
        palm.x+=lean*.24*trail+.034*transfer
      }
      if(airborneTurn){
        palm.lerp(t4.set(.19*s,.32,-.34).add(hips),abs(airborneTurn)*.86)
      }
      // On a rail (park.js, stance.js rail): arms out to the sides for
      // balance, the hand on the side of the lean higher.
      if(railed){palm.addScaledVector(torsoRight,s*.24*railed);palm.y+=railed*(.16+.18*clamp(s*k.railLean*k.reversed,-1,1))}
      // Saving a stumble: both arms fly out and circle against the fall.
      if(wobble){
        palm.addScaledVector(torsoRight,s*.2*wobble)
        palm.y+=wobble*(.24+.15*sin(elapsed*11.3+s*2.6))
      }
      if(down)palm.lerp(t4.fromArray(fall.hand[s>0?1:0]),down)
      // On foot the arms swing against the legs.
      if(k.walk)palm.addScaledVector(torsoFront,.1*sin(k.stride+(s>0?0:PI))*k.walk)
      if(fallen&&!fall){
        // The uphill hand drags in the snow and the other one balances.
        const uphillHand=s*fallSide>0||board
        palm.x+=fallSide*.22*fallen
        palm.y=mix(palm.y,uphillHand?.09:hips.y+.5,fallen)
      }
      if(held){
        let hold=null
        if(board){
          // Indy: back hand, toe edge. Mute: front hand, toe edge. Melon:
          // front hand, heel edge. Tail: back hand on the tail.
          const hand=grabKind===0||grabKind===3?1:-1
          if(s===hand)hold=t4.set(grabKind===2?-.17:grabKind===3?0:.17,.035,grabKind===3?.78:grabKind===0?.07:-.08)
            .applyQuaternion(this.boardBase.quaternion).add(this.boardBase.position)
        }else{
          const right=this.parts[1].base,left=this.parts[0].base
          if(grabKind===0&&s>0)hold=t4.set(.085,.075,.04).applyQuaternion(right.quaternion).add(right.position)
          if(grabKind===1&&s>0)hold=t4.set(.02,.075,-.36).applyQuaternion(left.quaternion).add(left.position)
          if(grabKind===2&&s<0)hold=t4.set(-.07,.085,.14).applyQuaternion(right.quaternion).add(right.position)
          if(grabKind===3&&s>0)hold=t4.set(0,.05,.56).applyQuaternion(right.quaternion).add(right.position)
        }
        if(hold)palm.lerp(hold,held)
        else{
          // The free arm goes out and up for balance and for style.
          palm.addScaledVector(torsoRight,s*.16*held)
          palm.y+=.2*held
        }
      }
      // Sat on a chair, the hands rest on the thighs.
      if(sit)palm.lerp(t4.set(.2*s,.1,-.3).add(hips),sit)
      if(tow)palm.copy(s===tow.hand?tow.grip:t4.set(.3*s,.9+.012*breathe,-.16))
      palm.y=max(.072,palm.y)
      const delta=t4.copy(palm).sub(shoulder)
      // Short of full reach unless the hand is on a grab or on the snow, so the elbow always shows.
      palm.copy(shoulder).add(delta.setLength(clamp(delta.length(),this.shape.near,mix(this.shape.reach,this.shape.grab,max(held,fallen)))))
      // Elbows bend out and down; in a tuck they come in ahead of the knees.
      const elbowPole=t4.copy(torsoRight).multiplyScalar(s*(.40-.22*tuck)).addScaledVector(torsoFront,-1+.6*tuck)
      // Lying down the elbows point up off the snow; on foot they hang (fall.elbow).
      elbowPole.y-=.51+.6*tuck-1.6*down*(fall?.elbow??1)
      const elbow=solveJoint(palm,shoulder,elbowPole,this.shape.fore,this.shape.upper,part.elbow)
      flex(arm,palm,elbow,shoulder,torsoRight)
      // The glove follows the forearm, with its grip turned along the pole.
      const grip=t4.copy(torsoFront)
      if(tow&&s===tow.hand)grip.set(0,cos(towBar.tilt),-sin(towBar.tilt))
      else if(pole){
        pole.position.copy(palm)
        const poleY=clamp((palm.y+.018)/1.20,.16,.997)
        const trail=Math.acos(poleY)
        const clear=speed*.153+.28*air+.076*brake
        const contact=.79*stroke*clamp(plant+.32)
        // Tucked, the poles lie back along the ribs under the arms.
        const carried=mix(min(1.62,trail+(clear+m.trail)*(1-contact)+.29*stroke*max(0,-plant)),1.47,tuck*(1-air))
        // A plant is a flick of the wrist: the tip comes round the
        // outside of the hand to point ahead and a little out, and is set
        // down beside the front of the ski. The pole is longer than the
        // hand is high, so it cannot pass under the hand: the hand comes
        // up and in a little and the tip skims round a few centimetres
        // off the snow, the same way in and out, and only the end of the
        // swing puts it in (to the basket, .095 up the shaft).
        const tip=mix(palm.y+.018-1.2*cos(carried),.045,smooth(0,.45,swung))-.08*stab
        const poleAng=swung?Math.acos(clamp((palm.y+.018-tip)/1.2,.05,.997)):carried
        // Carried, the baskets trail a little out from the heels. The
        // one on the inside of a turn swings wider, clear of that thigh
        // (not in a fall, where k.edge is only the side fallen to).
        // (moves.js splay, which drew the old carriage in, is left out: it puts this pole back through the thigh.)
        // At speed the poles are carried flatter and pass behind the thigh: the wider swing goes (it stood out like an
        // outrigger through a long turn), and half of the inside pole's turn with the edge.
        const flat=r?smooth(9,12,r.speed)*(1-stop):0
        // (Tucked they lie close along the body on a straight run, and open as an edge or the lean comes on, clear of the thighs.)
        const trailed=mix(.268+.13*brake+.24*(1-flat)*smooth(.12,.7,s*edge)*(1-fallen),.2+.16*smooth(0,.3,max(abs(onEdge),abs(lean))),tuck)
        // (Riding switch they trail the other way; down or on foot they hang as they always do.)
        // (The hand comes up first and the tip round after it, swung**1.5: most of the turn is made with the pole steep,
        // where the tip has least way to go.)
        pole.rotation.set(-mix(poleAng,.5,sit),s*mix(trailed,PI-.2,swung**1.5)+.119*edge*(1-swung)*(1-.5*flat*(s*edge>0?1:0))+.6*skew*hockey+PI*rev*(1-down),0,'YXZ')
        grip.set(0,1,0).applyQuaternion(pole.quaternion)
      }
      const wrist=t1.copy(elbow).sub(palm).normalize(),across=t2.crossVectors(wrist,grip).normalize()
      glove.quaternion.setFromRotationMatrix(basis.makeBasis(across,wrist,t3.crossVectors(across,wrist)))
    }
    // The holding hand's ski pole goes into the other hand, beside its own.
    if(tow&&!board){
      const held=this.parts[tow.hand>0?1:0].pole,free=this.parts[tow.hand>0?0:1].pole
      held.position.copy(free.position).addScaledVector(torsoFront,.02)
      held.rotation.copy(free.rotation);held.rotation.y+=.1*tow.hand
    }
    this.fallen(r,fall,down)
  }
  // Lay the figure over for a fall and set it down on the snow, and show
  // the skis that came off where they lie (crash.js).
  fallen(r,fall,down){
    const g=this.spinGroup,off=fall?.off
    for(let i=0;i<this.parts.length;i++){
      const ski=this.parts[i].base.userData.ski
      if(ski)ski.visible=!off?.[i]
    }
    const gear=r?.crash?.gear,scale=this.root.scale.x
    for(let i=0;i<this.loose.length;i++){
      const m=this.loose[i],o=gear?.find(o=>o.side===(i?1:-1)&&!o.on&&!o.held)
      m.visible=!!o&&this.root.visible
      if(!o)continue
      m.position.set(o.x,o.y+.02*scale,-o.d)
      m.rotation.set(o.pitch,-o.yaw,o.bank,'YXZ')
      m.scale.setScalar(scale)
    }
    if(!down){for(const p of this.parts)p.lain=false;return}
    // About x for a skier going over the front, about z for a board on an edge.
    fallLay.setFromEuler(layAngles.set(fall.ax,0,fall.az,'XYZ'))
    pivot.fromArray(fall.pivot)
    // g's own turn (the spin, any flip) then the lay about the pivot.
    spot.copy(pivot).sub(layAt.copy(pivot).applyQuaternion(fallLay)).applyQuaternion(g.quaternion)
    g.position.add(spot)
    g.quaternion.multiply(fallLay)
    // The lowest point of the figure touches the snow: no limb under it,
    // and nothing left hanging above it.
    let low=9
    const at=(v,clear)=>{
      layAt.copy(v).applyQuaternion(g.quaternion).add(g.position)
      low=min(low,layAt.y-clear)
    }
    at(this.hips,.12)
    at(layAt.set(0,.77,-.03).applyQuaternion(this.body.quaternion).add(this.body.position),.13)
    at(layAt.set(0,.28,.2).applyQuaternion(this.body.quaternion).add(this.body.position),.07)
    for(const p of this.parts){
      at(p.knee,.065);at(p.ankle,.06);at(p.shoulder,.09);at(p.elbow,.045);at(p.glove.position,.035)
      if(!this.board)at(p.base.position,0)
    }
    if(this.board)for(const x of [-.14,.14])for(const z of [-.78,.78])at(spot.set(x,0,z).applyQuaternion(this.boardBase.quaternion).add(this.boardBase.position),0)
    // Stood on skis or sat with them on, it is only ever lifted out of the
    // snow, so the skis stay where stance.js puts them for the tracks.
    if(!fall.ax&&!fall.az)low=min(low,0)
    g.position.y-=low*(fall.settle??down)
    // A pole held low lies in the snow the way the arm points, not stuck
    // through it; held higher (getting up) it hangs as it does riding.
    // Which way it lies (p.lay, a heading over the snow, + toward +x from
    // straight ahead) is kept from frame to frame and only ever swings
    // round, at poleSwing rad/s at most: it starts as the way the pole
    // hangs, turns to the way the forearm points while that lies along the
    // snow, and back to the way it hangs as the hand comes up. So a
    // forearm passing through upright (pushing up off that hand) cannot
    // flip the pole end over end, and a pole is never laid down or picked
    // up across itself. Sat up and getting to the feet (fall.elbow going
    // from 1, lying, to 0, stood) the hands are low but the poles are
    // being gathered: they come round to trail as they hang, in good time
    // before the hands lift them.
    spinBack.copy(g.quaternion).invert()
    const lying=smooth(.3,.6,fall.elbow??1)
    for(const p of this.parts){
      if(!p.pole)continue
      const lie=clamp(3*down)*(1-smooth(.35,.9,layAt.copy(p.glove.position).applyQuaternion(g.quaternion).add(g.position).y))
      if(!lie){p.lain=false;continue}
      // The way it hangs, and the forearm's, over the snow.
      layAt.copy(poleDown).applyQuaternion(p.pole.quaternion).applyQuaternion(g.quaternion)
      const hangs=hypot(layAt.x,layAt.z)>.05,hang=hangs?atan2(layAt.x,-layAt.z):p.lay||0
      layAt.copy(p.glove.position).sub(p.elbow).applyQuaternion(g.quaternion)
      const along=smooth(.08,.2,hypot(layAt.x,layAt.z))*smooth(.3,.8,lie)*lying
      const want=hang+along*turnTo(hang,atan2(layAt.x,-layAt.z))
      if(!p.lain||!this.dt)p.lay=p.lain?want:hang
      else p.lay+=clamp(turnTo(p.lay,want),-poleSwing*this.dt,poleSwing*this.dt)
      p.lain=true
      layAt.set(sin(p.lay),0,-cos(p.lay)).applyQuaternion(spinBack)
      p.pole.quaternion.slerp(poleLie.setFromUnitVectors(poleDown,layAt),lie)
    }
    // It swings at a pace an arm could swing it, and its tip stays on the snow.
    for(const p of this.parts){
      if(!p.pole)continue
      const hand=layAt.copy(p.glove.position).applyQuaternion(g.quaternion).add(g.position).y
      spot.copy(poleDown).applyQuaternion(p.pole.quaternion).applyQuaternion(g.quaternion)
      const last=p.poleAt??=vec()
      if(this.dt&&this.clock-this.poleT<1.5*this.dt)spot.lerpVectors(last,spot,1-smooth(0,.4,down)*Math.exp(-10*this.dt)).normalize()
      const floor=(.02-hand)/1.18
      if(spot.y<floor){
        const flat=Math.hypot(spot.x,spot.z)
        if(flat<.05)spot.set(0,0,1);else spot.set(spot.x/flat,0,spot.z/flat)
        const y=clamp(floor,-1,1)
        spot.multiplyScalar(Math.sqrt(1-y*y)).y=y
      }
      last.copy(spot)
      p.pole.quaternion.setFromUnitVectors(poleDown,spot.applyQuaternion(spinBack.copy(g.quaternion).invert()))
    }
    this.poleT=this.clock
  }
  // The helmet camera sees only the boots and what is under them.
  range(g){g.setDrawRange(0,this.eyes?g.userData.boots:this.face?g.userData[this.bare?'neck':'cover']:Infinity)}
  // Story scenes: a bare face (cabin-clothing.js faceParts, or a finished mesh from real-head.js) under the rider's own helmet, goggles pushed up on it, or with `bare` no helmet at all; null puts it all back.
  showFace(parts,bare=false,skin=this.colors.skin,hair,big=1){
    this.bare=bare
    this.head.scale.setScalar(big);this.head.position.y=.675+.1*(big-1)   // a child's bigger head, its chin still above the collar
    if(this.face)disposeTree(this.face)
    // Pushed up, the lens lies flatter than its frame: a little shallower and further out, its ends stand clear of it too.
    this.lens.position.set(0,parts?.0491:0,parts?-.0519:0);this.lens.scale.z=parts?.88:1
    this.lens.rotation.x=parts?.45:0
    const frame=!parts||bare?null:this.sewn===2?new Parts().add(lining(),'#2b303b'):new Parts().add(shield(.108,.046,.104,28,6),dark,0,.042,-.037,.45)
    if(parts?.isMesh){
      this.head.add(this.face=parts)
      if(frame)put(parts,frame.geo(),new T.MeshLambertMaterial({vertexColors:true})).position.y=-parts.position.y
    }else this.face=parts?put(this.head,(frame?parts.add(frame.parts[0],null):parts).geo(),faceMaterial(skin,hair)):null
    this.range(this.figure.geometry)
    this.dress()
    if(!parts)for(const k of [0,1])this.grip(k)
  }
  // How a hand (0 left, 1 right) is closed: a row of numbers as in hands.js grips; none puts it back on the pole. Only the sewn figure has fingers.
  grip(k,shape){
    const g=this.full,own=!shape,to=shape||(this.board?grips.rest:grips.pole),same=row=>own?!row:row?.every((v,i)=>abs(v-to[i])<.002)
    if(!same(this.held[k]))this.held[k]=own?null:Array.from(to)
    if(!this.sewn||!g.userData.fingers.length||same((g.userData.grip??=[])[k]))return
    closeHand(g,g.userData.fingers[k],k?1:-1,!this.colors.hand,to,own)
    g.userData.grip[k]=own?null:Array.from(to)
  }
  firstPerson(enabled){
    this.eyes=enabled
    this.lens.visible=!enabled
    const g=this.figure.geometry
    this.range(g)
    this.dress()
  }
  dispose(){
    this.showFace(null)
    for(const g of this.loose)g.removeFromParent()
    this.arms?.dispose()
    for(const g of this.fits)g?.dispose()
    this.lite?.dispose()
    this.garb?.removeFromParent() // its shape and pictures belong to everybody
    this.garb?.material.dispose()
    this.garb?.customDepthMaterial.dispose()
    this.garb?.skeleton.dispose()
    this.heroPoles?.forEach(g=>g.dispose())
    disposeTree(this.root)
  }
}
