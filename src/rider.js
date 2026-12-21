import * as T from 'three'
import {vec,PI,TAU,Parts,group,put,loft,disposeTree} from './mesh.js'
import {clamp,mix,smooth} from './trails.js'
import {read,feet,towBar,towGrip} from './stance.js'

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
const flipAxis=vec(),flipTurn=new T.Quaternion(),flipMiddle=vec(0,.95,0),flipSpot=vec()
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
function makeDeck(width,len,board,color,n=28) {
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
function makeBoot(b,board,accent,fine){
  const n=fine?12:8,shell=board?slate:dark,wide=board?1.1:1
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
// A gauntlet glove in the frame of the wrist: the cuff runs up the forearm,
// the fist closes round the pole and the thumb wraps over it.
function makeGlove(b,accent,s,fine){
  const n=fine?10:6
  b.oval(black,0,-.014,0,.042,.05,.05,0,0,0,n)
   .oval(black,-s*.014,.004,.043,.02,.03,.022,0,0,0,fine?8:6)
   .add(dye(loft([[.012,.043,.043],[.055,.049,.049],[.102,.056,.056],[.104,.045,.045]],n),(c,x,y)=>c.set(y>.1?black:slate)),null)
  if(fine)for(let j=0;j<4;j++){
    const y=-.046+j*.017
    b.block(j%2?slate:'#26374b',s*(.034-.002*Math.abs(j-2)),y,.006,.018,.014,.047,0,.06,0,s*.07)
      .block(dark,s*.017,y,.035,.032,.014,.017,0,0,s*.27)
  }
  if(fine)b.add(loft([[.058,.0515,.0515],[.074,.0535,.0535]],n),accent)
   .block(black,s*.03,-.03,-.03,.03,.03,.04,.012,0,0,0,1)
}
function makePole(b,accent,fine){
  const n=fine?6:4
  b.bar(black,.0145,[0,-.062,0],[0,.05,0],.017,fine?8:5)
   .bar(slate,.0085,[0,-.06,0],[0,-1.12,0],.0055,n)
   .bar(accent,.0092,[0,-.1,0],[0,-.38,0],.0085,n)
   .bar(silver,.005,[0,-1.11,0],[0,-1.2,0],.002,4)
   .add(new T.CylinderGeometry(.014,.046,.014,fine?10:6),black,0,-1.105,0)
  if(fine)b.oval(black,0,.054,0,.02,.012,.02,0,0,0,6).bar(ivory,.0094,[0,-.395,0],[0,-.42,0],.0094,n)
    .line(black,.004,[0,.046,.009],[0,.021,.085],[0,-.07,.07],[0,-.08,0])
}
// The jacket as rings of [height, half width, half depth, set back]. The
// first three are the seat of the trousers closing the hem from below,
// and the last rolls the collar in.
const torso=[[-.172,.09,.075,.02],[-.164,.15,.115,.016],[-.146,.198,.142,.008],[-.136,.212,.155,.004],[-.02,.208,.15,.004],[.06,.192,.137,.006],[.14,.185,.133,.004],[.22,.192,.138,.002],[.3,.2,.144,0],[.37,.205,.142,.004],[.42,.204,.134,.008],[.46,.192,.12,.01],[.49,.158,.102,.008],[.515,.108,.088,.002],[.535,.08,.082,-.006],[.575,.075,.08,-.018],[.6,.072,.077,-.026],[.596,.058,.062,-.026]]
// A point on the cloth at a height and a distance from the spine, front or back.
function on(y,x,back=0,out=.007){
  let i=1
  while(i<torso.length-2&&torso[i][0]<y)i++
  const a=torso[i-1],b=torso[i],k=clamp((y-a[0])/(b[0]-a[0])),rx=mix(a[1],b[1],k)
  return [x*(1+out/rx),y,mix(a[3],b[3],k)+(back?1:-1)*(mix(a[2],b[2],k)*sqrt(max(0,1-x*x/(rx*rx)))+out)]
}
function makeBody(b,c,fine) {
  const shell=c.jacket,shade=tint(shell,.56),n=fine?24:12
  b.add(dye(loft(torso,n,(v,i,a)=>{
    if(i>4&&i<11){
      const f=.004*sin(5*a+1.4*i)
      v.x+=cos(a)*f
      v.z+=sin(a)*f
      v.y+=.006*sin(a*3+i*.4)
    }
    // The hem is cut level over the thighs and drops to a tail behind,
    // so a leg swinging out meets trouser cloth and never the jacket.
    if(i>0&&i<4)v.y+=.075*(1-Math.pow(max(0,sin(a)),1.5))
    return v
  }),(col,x,y,z,k)=>{
    const ring=k/n|0
    if(ring<3)col.set(c.pants).multiplyScalar(.9)
    else if(ring===torso.length-1)col.set(shade).multiplyScalar(.5)
    else col.set(shell).multiplyScalar((ring<4?.8:1)*(abs(x)>.15&&y>.15&&y<.42?.86:1)*(1+.035*sin(y*38+x*11)))
  }),null)
  // A folded hood rides behind the collar.
  b.oval(shell,0,.5,.098,.125,.058,.052,.4,0,0,fine?10:6)
  if(fine){
    // Front zip with its pull, two hand pockets and a chest pocket.
    b.on(b.bone,.5).line(dark,.0048,...[-.13,-.03,.08,.2,.31,.42,.5,.545,.59].map(y=>on(y,0,0,.004)))
     .block(silver,...on(.57,0,0,.008),.012,.03,.006)
    for(const s of [-1,1])b.bar(dark,.004,on(.0,s*.105,0,.005),on(.11,s*.15,0,.005),.004,5)
    b.bar(dark,.0035,on(.3,-.085,0,.005),on(.39,-.08,0,.005),.0035,5).on(b.bone,0)
  }
  if(c.pack==='#ffffff'){
    if(fine)insignia(b,0,.33,on(.33,0,1,.006)[2],.13)
    return
  }
  const pack=c.pack
  b.on(b.bone,.12)
   .block(pack,0,.27,.228,.27,.42,.14,.055,-.04,0,0,fine?2:1)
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
    b.line(dark,.015,[s*.085,.455,.15],[s*.1,.527,.01],on(.47,s*.108,0,.012),on(.38,s*.118,0,.012),on(.28,s*.13,0,.012),on(.19,s*.158,0,.01),[s*.2,.13,.02],on(.11,s*.13,1,.008))
     .block(black,s*.137,.27,.235,.012,.03,.11).block(black,s*.137,.36,.23,.012,.03,.11)
     .block(gray,s*.14,.27,.262,.014,.034,.02)
  }
  b.line(dark,.007,on(.37,-.118,0,.016),on(.37,0,0,.012),on(.37,.118,0,.016)).block(gray,...on(.37,.03,0,.016),.03,.022,.01)
   .line(black,.011,...[-.55,-.3,0,.3,.55].map(k=>on(.06,.184*sin(k*PI),abs(k)>.5,.008)),[.19,.06,.04]).block(gray,...on(.06,0,0,.014),.05,.03,.012)
  b.on(b.bone,0)
}
// The curved face of the goggles: a notch for the nose and rounded ends.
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
const lensShape=fine=>shield(.103,.039,.109,fine?16:8,fine?4:2)
function makeHead(b,c,fine) {
  const skin=c.skin,flush=tint(skin,.79)
  const n=fine?20:10,helmet=c.helmet,bone=b.bone
  // A neck gaiter up to the jaw, then the face that shows under the goggles.
  b.on(bone,0).add(loft([[-.2,.05,.054,.04],[-.13,.055,.06,.022],[-.1,.061,.069,.006],[-.094,.05,.06,.004]],n),dark)
   .on(bone,.3).add(loft([[-.106,.04,.058,.002],[-.098,.052,.07,0],[-.086,.061,.082,-.004],[-.062,.071,.09,-.004],[-.036,.078,.094,-.002],[-.01,.083,.097,0],[.03,.085,.099,.002]],n),skin)
   .oval(skin,0,-.028,-.099,.016,.028,.021,-.3,0,0,fine?8:6)
   .block(lip,0,-.066,-.0915,.026,.004,.006)
  // Double rolled fleece follows the chin and lifts towards the ears.
  b.on(bone,.073).add(dye(loft([[-.129,.061,.068,.012],[-.101,.076,.086],[-.077,.083,.096],[-.061,.082,.101],[-.056,.08,.099]],fine?14:8,
    (v,i,a)=>{v.y+=.016*Math.abs(cos(a))*i/4;return v}),(col,x,y)=>col.set(y<-.086?dark:slate)),null)
  if(fine){
    for(const s of [-1,1]){
      b.on(bone,.23).oval(skin,s*.011,-.042,-.104,.009,.008,.009,0,0,0,6)
      b.on(bone,0).block(gray,s*.114,.011,.044,.007,.031,.009,0,0,s*.24)
    }
    const hair=['#43281d','#885934','#301e17','#251916'][colors.skin.findIndex(x=>x[1]===skin)%4]||dark
    for(const s of [-1,1]){
      b.on(bone,.24).oval(skin,s*.079,-.054,.003,.014,.027,.019,0,0,0,6)
        .oval(flush,s*.09,-.056,.003,.005,.014,.01,0,0,0,5)
        .oval(flush,s*.009,-.047,-.111,.005,.003,.005,0,0,0,5)
        .oval(tint(skin,.93),s*.039,-.044,-.081,.024,.014,.01,0,-.4*s,0,6)
      b.on(bone,0).add(loft([[-.096,.011,.014,.048,s*.053],[-.069,.029,.039,.042,s*.055],[-.041,.028,.045,.042,s*.061]],7),hair)
    }
    b.line(dark,.0025,[-.055,-.059,-.074],[0,-.066,-.101],[.055,-.059,-.074])
  }
  // The shell is cut away over the face and comes down over the ears.
  const cut=[.118,.1,.068,.03]
  const shell=[[-.066,.076,.086,.012],[-.07,.088,.098,.012],[-.052,.104,.116,.01],[-.02,.111,.126,.008],[.02,.114,.131,.006],[.05,.113,.131,.006],[.08,.106,.124,.006],[.105,.09,.106,.006],[.122,.062,.074,.006],[.131,.03,.036,.006],[.134,.004,.004,.006]]
  b.on(bone,1).add(dye(loft(shell,n,(v,i,a)=>{if(i<5)v.y+=cut[max(0,i-1)]*max(0,-sin(a));return v}),(col,x,y,z,k)=>col.set(k<n?black:helmet)),null)
  // Frame of the goggles and the strap round the back of the helmet.
  b.add(shield(.108,.046,.104,fine?16:8,fine?4:2),dark)
  const m=fine?14:7,p=[],idx=[],a0=-.62,a1=PI+.62
  for(let i=0;i<=m;i++){
    const a=mix(a0,a1,i/m)
    for(const y of [-.006,.031])p.push(.118*cos(a),y,.007+.134*sin(a))
    if(i<m)idx.push(2*i,2*i+1,2*i+2,2*i+2,2*i+1,2*i+3)
  }
  const band=new T.BufferGeometry()
  band.setAttribute('position',new T.Float32BufferAttribute(p,3))
  band.setIndex(idx)
  b.on(bone,.2).add(band,black)
  if(!fine)return
  b.on(bone,1).block(c.deck,0,.012,.143,.03,.026,.008).block(ivory,0,.076,.137,.04,.007,.006,0,-.26)
  for(const s of [-1,1]){
    for(const j of [0,1])b.block(black,s*.036,.111-.022*j,-.062-.03*j,.014,.005,.026,0,-.42-.3*j,0,-s*.3)
    b.block(c.goggles,s*.113,.012,-.03,.006,.022,.03,0,0,-s*.3)
  }
  b.on(bone,.2).line(black,.0045,[.086,-.06,.01],[.066,-.098,-.02],[0,-.114,-.04],[-.066,-.098,-.02],[-.086,-.06,.01])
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
const armRings=[[-.268,.034,.034],[-.262,.044,.044],[-.235,.045,.045],[-.2,.044,.045],[-.15,.047,.048],[-.1,.051,.052],[-.055,.055,.056,.002],[-.025,.056,.058,.005],[0,.059,.062,.009],[.025,.057,.059,.005],[.055,.058,.059,.002],[.11,.061,.062],[.18,.067,.068],[.25,.075,.076],[.29,.08,.081],[.325,.074,.075],[.35,.052,.053],[.362,.02,.02]]
const legPaint=(color,s)=>(c,y,ca,sa,i)=>i?c.set(color).multiplyScalar((y<-.36?.62:1)*(abs(y)<.1?(i%2?.9:1.04):1)*(ca*s>.93?.8:1)*(ca*s<-.5&&y>.2?.8:1)*(1+.03*sin(y*31+sa*3))):c.set(black)
const armPaint=(color,s)=>(c,y,ca,sa,i)=>!i?c.set(black):y<-.23?c.set(dark):c.set(color).multiplyScalar((abs(y)<.07?(i%2?.9:1.05):1)*(ca*s<-.6&&y>.1?.84:1)*(1+.03*sin(y*37+sa*3)))
// Three bones carry a limb: one each side of the joint and one between
// them that turns half as far, so the cloth keeps its girth round the bend.
function limb(rings,n,bones,spread,paint){
  const pos=[],col=[],si=[],sw=[],idx=[],c=new T.Color()
  rings.forEach(([y,rx,rz,cz=0],i)=>{
    const m=smooth(0,1,1-abs(y)/spread)
    for(let j=0;j<n;j++){
      const a=TAU*j/n
      pos.push(cos(a)*rx,y,cz+sin(a)*rz)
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
// Cloth, skin and plastic share one material: the gloss of each vertex
// sets how rough it is, and only cloth carries the weave.
function suit(){
  const cloth=new T.MeshStandardMaterial({roughness:.89,metalness:.012,vertexColors:true})
  cloth.onBeforeCompile=source=>{
    source.vertexShader='attribute float gloss;\nvarying float vGloss;\nvarying vec3 vTextile;\n'+source.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvTextile=position;vGloss=gloss;')
    source.fragmentShader='varying float vGloss;\nvarying vec3 vTextile;\n'+source.fragmentShader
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
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.74,.88),edge*(.075+.43*smoothstep(.79,.99,pile)));
      }
      diffuseColor.rgb*=1.+gap*((pile-.50)*.104-.084*line);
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
// One geometry for the whole figure. The boots come first in the index so
// the helmet camera can draw them alone.
function build(c,board,fine,ids){
  const b=new Kit()
  for(const k of [0,1]){b.on(ids.base[k],.85);makeBoot(b,board,c.deck,fine)}
  const boots=b.count()
  b.on(ids.body)
  makeBody(b,c,fine)
  b.on(ids.head)
  makeHead(b,c,fine)
  for(const k of [0,1]){
    const s=k?1:-1
    b.on(0,0).add(limb(legRings,fine?14:8,ids.leg[k],.14,legPaint(c.pants,s)),null)
     .add(limb(armRings,fine?12:8,ids.arm[k],.085,armPaint(c.jacket,s)),null)
    b.on(ids.hand[k],.3)
    makeGlove(b,c.deck,s,fine)
    if(board)continue
    b.on(ids.pole[k],1)
    makePole(b,c.deck,fine)
  }
  const g=b.geo()
  g.userData.boots=boots
  return g
}
export class Rider {
  constructor(parent,isBoard,look,env){
    this.root=group(parent)
    this.spinGroup=group(this.root)
    this.board=isBoard
    this.body=group(this.spinGroup)
    this.head=group(this.body,0,.675,-.055)
    const color=Object.fromEntries(Object.keys(colors).map(k=>[k,colors[k][look[k]]?.[1]||colors[k][0][1]]))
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
    this.full=build(color,isBoard,true,ids)
    this.lite=null
    this.fine=true
    this.detail=2
    this.eyes=false
    const figure=this.figure=new T.SkinnedMesh(this.full,suit())
    figure.castShadow=figure.receiveShadow=true
    figure.frustumCulled=false
    this.spinGroup.add(figure)
    figure.bind(new T.Skeleton(bones,bones.map(()=>new T.Matrix4())),new T.Matrix4())
    // Riders further down the hill are drawn from a lighter copy of the figure.
    figure.onBeforeRender=(renderer,scene,cam)=>{
      const e=figure.matrixWorld.elements,f=cam.matrixWorld.elements
      this.use(Math.hypot(f[12]-e[12],f[13]-e[13],f[14]-e[14])<(this.detail===0?10:this.detail===1?32:46)+(this.fine?5:0))
    }
    this.lens=put(this.head,lensShape(true),lensMaterial(env,color.goggles))
    this.lens.castShadow=false
    // Pose inputs, feet and springs, kept so a frame allocates nothing.
    this.k={};this.springs={};this.clock=0;this.posed=null
    this.pose(0)
  }
  // 0 is the light figure throughout, for a weak tablet; 1 and 2 keep the full one close up.
  setDetail(level){
    this.detail=level
    if(!level)this.use(false)
  }
  use(fine){
    if(fine===this.fine)return
    this.fine=fine
    const g=this.figure.geometry=fine?this.full:this.lite??=build(this.colors,this.board,false,this.ids)
    g.setDrawRange(0,this.eyes?g.userData.boots:Infinity)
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
    const a=this.flipAxis===1?flipAxis.set(0,0,-this.flipDir):flipAxis.set(this.flipAxis===3?-1:1,0,0)
    flipTurn.setFromAxisAngle(a,turn)
    g.quaternion.premultiply(flipTurn)
    // Turn about the hips, not the boots.
    g.position.copy(flipMiddle).sub(flipSpot.copy(flipMiddle).applyQuaternion(flipTurn))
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
    const now=riding?r.time??time:time,step=now-this.clock
    this.dt=step>0&&step<.3&&this.posed===mode?step:0
    this.stalled=step<=0&&step>-.3&&this.posed===mode
    this.clock=now;this.posed=mode
    const sit=k.sit=this.follow('sit',k.sit,9)
    const f=this.f=feet(k,this.f)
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
    const shift=board||k.rail?0:clamp(2*(edge-lean),-1,1)
    const rise=clamp(1.3*abs(shift))*(1-min(1,abs(lean)))
    // The pole plant that starts a turn is made with the hand on the
    // inside of the turn to come (+ the right hand). `plantGo` is the wish
    // for one: the old edges letting go and the weight not yet across.
    // Not in a tuck, a stop, a plough, the air, a fall, riding switch or
    // at a crawl.
    const free=(1-tuck)*(1-air)*(1-stop)*(1-plough)*(1-rev)*(1-fallen)
    const plantGo=board?0:Math.sign(shift)*smooth(.1,.4,abs(shift))*(1-smooth(-.25,0,Math.sign(shift)*lean))*free*clamp(3*speed)
    // The plant itself is one swing on its own clock (this.swing: t
    // seconds into it, s the hand), begun when the wish for it is clear
    // and not begun again until that wish has gone or changed sides: the
    // basket comes forward in a fifth of a second, touches as the hips
    // cross the skis, and is taken away again. No more of it than a
    // thirtieth of a second goes by in one frame, so another rider's
    // figure, posed at uneven times, does not throw its pole about.
    const sw=this.swing??={t:-1,s:0,ready:true}
    if(board||!this.dt&&!this.stalled){sw.t=-1;sw.ready=true}
    else if(sw.t>=0){sw.t+=min(this.dt,.034);if(sw.t>=.46)sw.t=-1}
    else if(sw.ready&&abs(plantGo)>.22){sw.t=0;sw.s=Math.sign(plantGo);sw.ready=false}
    else if(abs(plantGo)<.12||plantGo*sw.s<0)sw.ready=true
    // `fore` 0..1 is how far the pole has come round to the front, and
    // `touch` the moment its tip is in the snow.
    const fore=sw.t<0?0:free*smooth(0,.19,sw.t)*(1-smooth(.21,.46,sw.t)),touch=sw.t<0?0:free*smooth(.16,.19,sw.t)*(1-smooth(.21,.25,sw.t))
    // On skis a tall, ready stance, a little lower at speed and through a turn.
    const stance=board?.09*speed+.049*mass+.041*pressure:.02*speed+.02*mass+.012*pressure
    // Draw the knees up ahead of contact, then spot the landing.
    const anticipate=this.follow('ahead',r&&!r.contact&&r.vy<0?smooth(.04,.34,r.air)*(1-smooth(.1,1.18,r.jump)):0,14)
    // Heel side is a seat on a low chair. Toe side drives both knees at
    // the snow with the hips forward over the edge and the back long.
    // `posture` is how low the rider chooses to stand. `soak` is what the
    // legs take up as the snow comes at them: a roll in the piste, a
    // mogul, a landing, the stretch between two turns. A skier's knees and
    // ankles do that under hips and a back that keep their shape.
    const posture=stance+.052*anticipate+(board?.105:.22-.08*air)*tuck+.087*prepare+(board?.07:.03)*brake+(board?.07:.02)*hockey+.139*air+.026*stroke*plant
      +.09*heel+.045*toe+.15*held+.05*wobble
    const soak=.113*(r?.bump||0)+.19*land+.051*load+.05*wobble*shake-.03*rise
    const deepest=(board?.309:.389)+.14*held+.05*heel
    const crouch=clamp(posture+soak,-.014,deepest)
    const upright=board?max(.643+.091*abs(edge)+.03*toe-.21*grab,.93-crouch+bounce):.982-crouch+bounce
    const pelvisY=mix(upright,board?.42:.37,fallen)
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
        bend.x+=.42*toe-.12*heel
        bend.multiplyScalar(.63).add(t5.set(0,.92,0).applyQuaternion(this.boardBase.quaternion))
      }else{
        // Off the snow (in the air, on the hip) the knees are free: apart
        // a little, together in a plough, across to the uphill edge in a stop.
        bend.x+=edge*.61+.21*transfer+s*(.07+.079*air)-s*.2*max(plough,brake*(1-hockey))+.35*hockey*uphill
      }
    }
    // The body as it was for a board, and for a skier slid out on a hip
    // (r.down with no crash.js fall: a cut scene, the medal pilot).
    // Angulation: the hips go into the turn further than the shoulders.
    const bodySway=lean*((board?.434:.47+.05*speed)+.11*toe)*mix(1,deep,.55)+.042*edge-.018*transfer+.05*wobble*sway+.17*fallen*fallSide+.13*hockey*uphill-(board?.05*heel:0)
    const back=board?.007+.052*brake-.036*speed+.034*air+.04*heel:.038+.026*speed+.44*crouch+.05*tuck-.049*stroke*plant+.06*wobble
    const hips=this.hips.set(bodySway+.019*quiet-(board?.039+.223*crouch:0),pelvisY,back)
    let sideBend=-(board?.331:.29-.13*speed*mass)*lean-.06*edge+.027*quiet+.07*wobble*sway-.5*fallen*fallSide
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
    const straight=(1-smooth(.05,.3,abs(lean)))*(1-smooth(.03,.15,abs(edge-lean)))
    const line=this.follow('line',k.travel,mix(12,mix(1.8,6,straight),loose),true)
    const twist=clamp(.85*(line-k.travel),-.42,.42)*loose*(1-.5*plough)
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
      const late=.55*((lean*(1+.36*lean*lean)-edge*deep)*(1-.8*hockey)+lay-edged)*(1-air)*(1-(k.rail||0))
      const tilt=roll+.45*Math.tanh(late/.45),incline=.86*tilt+.32*lean*(k.rail||0)
      // `tall` is the hip joints above the ankles, measured up the leg, as
      // the posture sets it. The ankle is flexed into the tongue of the
      // boot all the time, and more the lower the stance; the two bones
      // then say how far behind the ankles the hips sit (`seat`). Standing
      // tall that is over the heels; in a tuck a hand's width behind them,
      // not out over the tails.
      const tall=min(.833,.811-clamp(posture,-.014,deepest)+bounce-jolt)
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
        .171*cos(tilt)+.049*abs(sin(tilt))+up*cos(incline),
        (left.ankle.z+right.ankle.z)/2-reach*sin(set)-hipSet+.06*wobble-.049*stroke*plant)
      // Shoulders level with the snow: the turn is made at the hips. The
      // inside hip joint drops, so the inside leg is the shorter one and
      // the outside leg stays long and carries the weight.
      // In a skidded stop the whole body leans back up the hill.
      const level=-.09*lean-.3*lay+.027*quiet+.07*wobble*sway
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
    const stanceYaw=mix(board?-1.37+.082*lean:lean*mix(.2,.238,fallen)+transfer*.045+skew*(.35*stop-.5*(1-stop))-.4*twist,0,sit)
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
      const reach=sqrt(max(.01,.863*.863-dx*dx-dz*dz))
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
    const shoulderCounter=board?-1.18+.20*lean-.132*transfer:.1*lean+.04*transfer-twist
    const torsoAngle=mix(shoulderCounter+skew*(board?.57:.82)+(riding?.32*airborneTurn:board?.056+.057*quiet:-.077+.038*quiet)+.56*rev,0,sit)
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
    const bodyPitch=mix(pitch,.04,sit)-(tow?.12:0)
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
    this.head.rotation.set(bodyPitch*(.83+.18*tuck)-(riding?.067:.021)+.023*quiet-.3*anticipate,mode==='edit'?(board?.89:.11):clamp(mix(aim,board?.4:0,sit),-1.23,1.23),-.65*sideBend*(1-sit),'YXZ')
    if(down)this.head.rotation.x=mix(this.head.rotation.x,fall.head,down)
    // Stood up again: a look up the hill before setting off.
    if(fall?.look)this.head.rotation.y=clamp(this.head.rotation.y+fall.look,-1.4,1.4)
    const railed=this.follow('rail',k.rail||0,12)
    const torsoRight=chestRight.set(1,0,0).applyQuaternion(this.body.quaternion)
    const torsoFront=chestFront.set(0,0,-1).applyQuaternion(this.body.quaternion)
    if(tow){
      // The hand whose shoulder is nearer the pole holds it; a skier's other hand carries both poles.
      tow.grip.fromArray(towGrip(state?.x||0))
      const reach=s=>t4.set(.19*s,.443,.011).applyQuaternion(this.body.quaternion).add(hips).distanceTo(tow.grip)
      tow.hand=reach(1)<=reach(-1)?1:-1
    }
    for(const part of this.parts){
      const {s,glove,pole,leg,arm,ankle,offset,bend,footRight}=part
      const hip=part.hip.copy(hips).add(offset)
      const knee=solveKnee(ankle,hip,bend,footRight,part.toe,planted,.428,.444,part.knee)
      flex(leg,ankle,knee,hip,footRight)
      const shoulder=part.shoulder.set(.19*s,.443,.011).applyQuaternion(this.body.quaternion).add(hips)
      const leading=board?-s*reversed:s*edge
      const follow=sin(elapsed*3.09+s*.7)*.019+sin(time*1.73+s*2.1)*.012
      // This hand's share of the pole plant: `swung` 0 carried, 1 the pole
      // round to the front; `stab` its tip in the snow.
      const mine=!board&&s===sw.s,swung=mine?fore:0,stab=mine?touch:0
      // Hands forward and apart, level with each other, where a tray
      // would be carried: a little wider as the edge comes on.
      const armWidth=board?
         .321+.114*mass+.122*air+.061*brake-.062*tuck+.058*leading*edge:
         .1+.05*mass+.24*air+.05*brake+.06*hockey+.005*quiet-.04*swung-.3*swung*(1-swung)
      const forward=board?
         .096-.08*leading+.104*edge+.09*airborneTurn*s+.084*tuck:
         .33-.1*swung-.036*brake+s*.03*edge-.29*stroke*plant
      const palm=glove.position.copy(shoulder).addScaledVector(torsoRight,s*(armWidth+follow)-edge*.024)
        .addScaledVector(torsoFront,forward+follow)
      const drop=board?
        -.374+.111*speed+.205*air+.052*brake-.19*lean*s+.096*airborneTurn*s+.057*leading:
        mix(-.44,-.3,moving)+.04*speed+.209*air-.02*edge*s+.026*land+.101*stroke*(1-abs(plant))+.03*swung+.44*swung*(1-swung)
      palm.y+=s*transfer*(board?.067:.027)*(1-tuck)*(1-air)+drop+.018*breathe+.023*quiet*s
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
      palm.copy(shoulder).add(delta.setLength(clamp(delta.length(),.22,mix(.6,.631,max(held,fallen)))))
      // Elbows bend out and down; in a tuck they come in ahead of the knees.
      const elbowPole=t4.copy(torsoRight).multiplyScalar(s*(.40-.22*tuck)).addScaledVector(torsoFront,-1+.6*tuck)
      // Lying down the elbows point up off the snow; on foot they hang (fall.elbow).
      elbowPole.y-=.51+.6*tuck-1.6*down*(fall?.elbow??1)
      const elbow=solveJoint(palm,shoulder,elbowPole,.32,.325,part.elbow)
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
        const carried=mix(min(1.62,trail+clear*(1-contact)+.29*stroke*max(0,-plant)),1.47,tuck*(1-air))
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
        const trailed=mix(.268+.13*brake+.3*smooth(.12,.7,s*edge)*(1-fallen),.3,tuck)
        // (Riding switch they trail the other way; down or on foot they hang as they always do.)
        pole.rotation.set(-mix(poleAng,.5,sit),s*mix(trailed,PI-.4,swung)+.119*edge*(1-swung)+PI*rev*(1-down),0,'YXZ')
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
  }
  // The helmet camera sees only the boots and what is under them.
  firstPerson(enabled){
    this.eyes=enabled
    this.lens.visible=!enabled
    const g=this.figure.geometry
    g.setDrawRange(0,enabled?g.userData.boots:Infinity)
  }
  dispose(){
    for(const g of this.loose)g.removeFromParent()
    this.arms?.dispose()
    this.full.dispose()
    this.lite?.dispose()
    disposeTree(this.root)
  }
}
