// Mountain rescue. The patroller skis to a casualty at the piste edge,
// marked by crossed skis planted uphill, stops beside them, and brings
// them down in a rescue toboggan: slowly, in wide arcs, with as few knocks
// as possible. RescueRun wraps the ordinary rider physics and is pure.
// RescueView below it is the Three.js side.
import {snowmobileForm} from './parked-machines.js'
import {settle} from './homestead.js'
import * as T from 'three'
import {Parts,group,put,disposeTree} from './mesh.js'
import {clamp,damp,random} from './trails.js'
import {tick} from './physics.js'
import {palette} from './folk.js'
import {batch,person,flush} from './crowd-rig.js'
import {PELVIS,SPINE,CHEST,NECK,HEAD,HEM,THIGH,KNEE,SHIN,FOOT,SKI,SHOULDER,UPPER,ELBOW,FORE,HAND,POLE,at,thigh,shin,upper,fore,atlas,collar,SIZES,WIDTH} from './crowd-pose.js'
const {abs,atan,sin,cos,max,min,hypot}=Math

// Stop within this many metres at under this speed (8 km/h), and how far
// below the casualty a rider may slide before the job is lost.
export const reach={near:7,slow:8/3.6,past:25,load:1.9}
// What counts as a knock to the sled: air time, the bump of the ground
// coming up under the runners (m/s²), a sideways snap (m/s² of change) and
// every second and a half spent over 48 km/h. Then how fast the loaded
// sled can be turned (rad/s) and how quickly it answers.
export const knock={air:.22,bump:9,snap:6.3,rest:.9,turn:.75,lag:5,fast:48/3.6,every:1.5}

// The crossed skis stand uphill and to the outside, where nobody is behind them for a rider coming down the piste.
export function site(c){
  const rng=random(c.seed*9+41)
  let d=c.length*(.36+.12*rng())
  const side=rng()<.5?-1:1
  // Never on the lip of a roll or where riders land from one.
  for(const roll of c.rolls)if(abs(d-roll.d)<45)d=roll.d+48
  const x=c.center(d)+side*(c.half(d)-2.6)
  const L=c.length+9
  return {d,x,side,skis:{x:c.center(d-2)+side*(c.half(d-2)-.8),d:d-2},sled:{x:x-side*1.7,d:d-1.1},post:{x:c.center(L)+c.half(L)*.52,d:L}}
}

export class RescueRun{
  constructor(c){
    this.kind='rescue'
    this.c=c
    this.site=site(c)
    this.phase='reach'
    this.jolts=0;this.wait=0;this.rest=0;this.told=0
    // Top speed on the way to the casualty. With the sled it is r.top.
    this.approach=0
    this.lat=0;this.latSlow=0;this.lift=0;this.vy=0;this.swing=0;this.over=0
    this.failed=''
    this.drive={steer:0,brake:false,tuck:false,jump:false}
    this.tip='Stop beside the casualty, then bring the sled down gently'
  }
  begin(r){this.r=r;return this}
  get loaded(){return this.phase!=='reach'}
  result(){return {finished:!this.failed&&this.phase==='carry',jolts:this.jolts,time:this.r.time}}
  hud(r){
    const c=this.c
    return this.phase==='reach'?'Casualty '+Math.max(0,Math.round(this.site.d-r.d))+' m':this.phase==='load'?'Loading':
      (this.jolts?this.jolts+(this.jolts===1?' jolt · ':' jolts · '):'')+Math.max(0,Math.round(c.length-r.d))+' m left'
  }
  summary(){return this.jolts?this.jolts+(this.jolts===1?' jolt':' jolts')+' to the sled on the way down':'Not one jolt to the sled'}
  tick(r,c,u,dt,assist=true,emit=()=>{},o=null){
    if(r.ended)return
    const s=this.site
    if(this.phase==='load'){
      // A moment to lift the casualty in and strap the blanket down.
      r.time+=dt;u.jump=false
      if((this.wait-=dt)<=0)this.phase='carry'
      return
    }
    if(this.phase==='reach'){
      tick(r,c,u,dt,assist,emit,o)
      // A speed limit on the job is for the sled, not for getting there.
      this.approach=max(this.approach,r.top);r.top=0
      const left=s.d-r.d
      if(!this.told&&left<170){this.told=1;emit('work',{text:'Casualty ahead on the '+(s.side<0?'left':'right')+'. Stop beside the crossed skis',level:'',seconds:3})}
      if(hypot(r.x-s.x,left)<reach.near&&r.speed<reach.slow&&r.contact&&!(r.down>0)){
        this.phase='load';this.wait=reach.load
        r.speed=0;r.top=0
        emit('work',{text:'Loaded. Take it slowly.',level:'good',seconds:reach.load+1.4})
      }else if(left<-reach.past||r.ended)this.fail(r,'You skied past the casualty',emit)
      return
    }
    // With the sled: no tuck, no jump, wider turns, and brakes that have
    // twice the weight to hold.
    const speed=r.speed,yaw=r.yaw,falls=r.falls,wobble=r.wobble,d=this.drive
    let hit=''
    const hear=(name,value)=>{
      if(name==='land'&&value>knock.air)hit='Hard landing'
      if(name==='bank')hit='Into the bank'
      if(name==='tree')hit='Tree'
      emit(name,value)
    }
    d.steer=(u.steer||0)*.72;d.brake=!!u.brake
    // Tuck stays off with the sled, but steering by hand nothing else gets a
    // stopped rider going: below walking pace it is poling (physics.js).
    d.tuck=!assist&&!o?.classic&&!!u.tuck&&r.speed<4.5
    u.jump=false
    tick(r,c,d,dt,assist,hear,o)
    if(r.speed<speed)r.speed=speed+(r.speed-speed)*.6
    // The loaded sled has to be led into a turn and swings on out of it.
    if(!hit){
      this.swing=damp(this.swing,clamp((r.yaw-yaw)/dt,-knock.turn,knock.turn),knock.lag,dt)
      r.yaw=yaw+this.swing*dt
    }else this.swing=0
    // Ground that comes up or drops away under the runners.
    const heave=r.contact?(r.vy-this.vy)/dt:0
    this.vy=r.vy
    this.lift=damp(this.lift,heave,18,dt)
    if(abs(this.lift)>knock.bump&&r.contact)hit||='Bump'
    // A turn thrown from one side to the other.
    this.lat=r.speed*(r.yaw-yaw)/dt
    this.latSlow=damp(this.latSlow,this.lat,2.5,dt)
    if(abs(this.lat-this.latSlow)>knock.snap)hit||='Sharp turn'
    if(r.wobble>wobble+.2)hit||='Rough snow'
    // No sled rides quietly at this speed, however smooth the piste.
    this.over=r.speed>knock.fast?this.over+dt:0
    if(this.over>knock.every){this.over=0;hit||='Too fast'}
    this.rest=max(0,this.rest-dt)
    if(hit&&this.rest<=0){
      this.jolts++;this.rest=knock.rest
      emit('work',{text:hit+' · jolt '+this.jolts,level:'bad',seconds:1.3})
      if(hit==='Bump'||hit==='Sharp turn')emit('land',0)
    }
    if(r.falls>falls)this.fail(r,'You fell with the sled',emit)
  }
  fail(r,text,emit){
    this.failed=text
    if(!this.loaded)r.top=this.approach
    r.ended=true
    r.result=r.time
    emit('work',{text,level:'bad',seconds:2})
  }
  // A scripted patroller for tests and for setting the job's limits.
  // care 1 brakes early, holds about 30 km/h and steers round the rolls.
  // care 0 rides it like any other run.
  pilot(r,care=1){
    // Down in the snow (crash.js) it holds a control to get up and walk to its skis.
    if(r.crash)return {steer:1,brake:false,tuck:false,jump:false}
    const c=this.c,s=this.site
    if(this.phase==='reach'){
      const left=s.d-r.d,far=left>70
      const aim=far?c.center(r.d+25):s.x-s.side*2.5
      const steer=clamp(atan((aim-r.x)/(far?25:max(6,left)))*2.2-r.yaw*1.2,-1,1)
      // Hold a speed that the remaining distance can still take off.
      const brake=care<.5?false:r.speed>(left>0?max(1.6,Math.sqrt(2*3.2*max(0,left-4))):1)
      return {steer,brake,tuck:false,jump:false}
    }
    let aim=c.center(r.d+20)
    // A roll's x is across from the piste's centre (trails.js terrain).
    if(care>.5)for(const roll of c.rolls)if(roll.d>r.d-4&&roll.d-r.d<60)aim=c.center(roll.d)+roll.x+(roll.x>0?-1:1)*min(9.5,c.half(roll.d)-2)
    const steer=clamp(atan((aim-r.x)/20)*2-r.yaw*1.1,-1,1)
    return {steer,brake:care>.5?r.speed>8.2:false,tuck:false,jump:false}
  }
}

const red='#c4202b',dark='#1c1f24',steel='#8f99a3',white='#e8eef5'
// ---- people: the piste crowd's own bodies (crowd-rig.js), struck in poses the crowd never takes.
// A pose is in the frame of the person, feet or hips as given: hip, the turns [pitch, yaw, roll] of pelvis, chest and head,
// and for the left (-1) and right side: foot [x, y, z, pitch, yaw], the way the knee points, hand and the way the elbow points.
const v3=()=>new T.Vector3(),quats=Array.from({length:28},()=>new T.Quaternion()),spots=Array.from({length:28},v3)
const root=v3(),end=v3(),pole=v3(),along=v3(),out=v3(),side3=v3(),yAxis=v3(),zAxis=v3(),euler=new T.Euler(),basis=new T.Matrix4()
const turn=(i,[x,y,z=0])=>quats[i].setFromEuler(euler.set(x,y,z,'YXZ'))
const pin=(i,x,y,z,to)=>spots[i].set(x,y,z).applyQuaternion(quats[i]).negate().add(to)
const spot=(i,x,y,z,to)=>to.set(x,y,z).applyQuaternion(quats[i]).add(spots[i])
// Two bones from `root` to `end`, the joint toward `pole`; sign 1 a knee, -1 an elbow. As limb() in crowd-pose.js, which keeps its own to itself.
function reachTo(first,l1,l2,sign){
  along.subVectors(end,root)
  const d=clamp(along.length(),.3*(l1+l2),.998*(l1+l2)),a=(l1*l1-l2*l2+d*d)/(2*d)
  along.normalize();end.copy(root).addScaledVector(along,d)
  out.copy(pole).addScaledVector(along,-along.dot(pole)).normalize()
  const joint=spots[first+1].copy(root).addScaledVector(along,a).addScaledVector(out,Math.sqrt(max(0,l1*l1-a*a)))
  side3.crossVectors(out,along).multiplyScalar(sign)
  const aim=(i,y)=>quats[i].setFromRotationMatrix(basis.makeBasis(side3,y,zAxis.crossVectors(side3,y)))
  aim(first,yAxis.subVectors(root,joint).normalize());aim(first+2,yAxis.subVectors(joint,end).normalize())
  quats[first+1].copy(quats[first]).slerp(quats[first+2],.5)
  spots[first].copy(joint);spots[first+2].copy(joint)
}
// Writes the bones over the ones person() left at `o`, for the sizes of that same person. `hold` puts both hands on the left knee.
export function strike(row,o,p){
  const z=o+SIZES,leg=row[z],arm=row[z+1],tall=row[z+2],wide=row[z+6]
  turn(PELVIS,p.pelvis);turn(CHEST,p.chest);turn(HEAD,p.head)
  quats[SPINE].copy(quats[PELVIS]).slerp(quats[CHEST],.5);quats[NECK].copy(quats[CHEST]).slerp(quats[HEAD],.5)
  spots[PELVIS].set(p.hip[0],p.hip[1]*leg,p.hip[2])
  pin(SPINE,0,.14*tall,0,spot(PELVIS,0,.14*tall,0,end));pin(CHEST,0,.27*tall,0,spot(SPINE,0,.27*tall,0,end))
  pin(NECK,0,collar-atlas,-.012,spot(CHEST,0,collar*tall,-.012,end));spot(NECK,0,0,0,spots[HEAD])
  for(const [k,s] of [[0,-1],[1,1]]){
    const [x,y,f,pitch,yaw]=p.foot[k]
    spot(PELVIS,s*.092*wide,0,0,root);end.set(x,y,f);pole.set(...p.knee[k])
    reachTo(at(THIGH,s),thigh*leg,shin*leg,1)
    for(const b of [FOOT,SKI]){turn(at(b,s),[pitch,yaw]);spots[at(b,s)].copy(end)}
  }
  const knee=spots[at(KNEE,-1)]
  for(const [k,s] of [[0,-1],[1,1]]){
    spot(CHEST,s*.176*wide,.438*tall,-.012,root)
    if(p.hold)end.copy(knee).add(out.set(s*.075,s*.03-.02,.085));else end.set(...p.hand[k])
    pole.set(...p.elbow[k])
    reachTo(at(UPPER,s),upper*arm,fore*arm,-1)
    const b=at(SHOULDER,s)
    quats[b].copy(quats[at(UPPER,s)]).slerp(quats[CHEST],.5);pin(b,0,upper*arm,0,root)
    for(const h of [HAND,POLE]){quats[at(h,s)].copy(quats[at(FORE,s)]);spots[at(h,s)].copy(end)}
  }
  quats[HEM].copy(quats[at(THIGH,-1)]).slerp(quats[at(THIGH,1)],.5).slerp(quats[PELVIS],.4);spots[HEM].copy(spots[PELVIS])
  for(let i=0;i<28;i++){quats[i].toArray(row,o+8*i);spots[i].toArray(row,o+8*i+4)}
}
// One more person this frame. A fresh `look` each time: the crowd's memory of a person hangs on the array (crowd-people.js carry()).
export function show(mesh,matrix,look,pose){
  const {finest}=mesh.userData.crowd,n=finest.userData.next
  person(mesh,matrix,look.slice(),0,0,0,false)
  const fine=finest.userData.next>n
  strike((fine?finest:mesh).userData.crowd.bones.image.data,4*WIDTH*(fine?n:mesh.count-1),pose)
}
const blend=(a,b,k)=>typeof a==='number'?a+(b-a)*k:Array.isArray(a)?a.map((x,i)=>blend(x,b[i]??0,k)):a
const mixPose=(a,b,k)=>Object.fromEntries(Object.keys(a).map(n=>[n,blend(a[n],b[n],k)]))
// Weight on one leg, the other knee loose. `look` [pitch, yaw] is where they look, `t` lets them breathe and shift.
export function standing(look,t=0){
  const sway=.012*sin(t*.7),breath=.012*sin(t*1.5),[pitch,yaw]=look
  return {hip:[.03+sway,.935,0],pelvis:[.04,yaw*.12,.05],chest:[.10+breath+pitch*.22,yaw*.38,-.03-sway],head:[pitch,yaw,.02],
    foot:[[-.13,.105,.09,0,-.28],[.105,.105,-.03,0,.2]],knee:[[-.3,0,1],[.12,0,1]],
    hand:[[-.27,.93+breath,.17],[.17,1.10+breath,.27]],elbow:[[-.7,-.2,-1],[1,-.4,-.6]]}
}
// Down on bent knees with both hands at `grip`, a point in front of them.
const bending=grip=>({hip:[0,.56,-.20],pelvis:[.55,0],chest:[.95,0],head:[.75,0],foot:[[-.17,.105,-.02,0,-.2],[.17,.105,.10,0,.2]],knee:[[-.35,.1,1],[.35,.1,1]],
  hand:[[grip[0]-.17,grip[1],grip[2]],[grip[0]+.17,grip[1],grip[2]]],elbow:[[-1,.1,-.3],[1,.1,-.3]]})
// Curled round the left knee. Their own upright; onTheirSide lays them down.
const nursing=t=>{
  const b=sin(t*2.1),rock=.03*sin(t*.8)
  return {hip:[0,0,0],pelvis:[.10,0],chest:[.62+.022*b+rock,.05,-.06],head:[.36+rock+.05*sin(t*.37),-.12,.20],foot:[[-.04,-.33,.12+.01*b,.35,-.1],[.05,-.70,.02,.45,.1]],
    knee:[[-.05,.5,1],[.05,.2,1]],hand:[[0,0,0],[0,0,0]],elbow:[[-.9,-.5,-.3],[.7,-.6,-.4]],hold:true}
}
const strapped=t=>{
  const b=.012*sin(t*1.8)
  return {hip:[0,0,0],pelvis:[-.02,0],chest:[.10+b,0],head:[.34,.14*sin(t*.31),0],foot:[[-.09,-.81,-.03,.75,-.3],[.09,-.815,-.03,.75,.3]],
    knee:[[-.1,0,1],[.1,0,1]],hand:[[-.06,.06,.10],[.06,.10,.10]],elbow:[[-.35,-.2,-1],[.35,-.2,-1]]}
}
const onTheirSide=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),-Math.PI/2)
// On the back, head toward the handles (+z of the sled).
const onTheirBack=new T.Quaternion(0,Math.SQRT1_2,Math.SQRT1_2,0)
const looks={patrol:[11,3,12,15],hurt:[3,0,12,15],base:[10,2,12,15]}

// Hull sections [distance along the sled, half width, rocker, side height].
// The deep rounded tail holds the head pad, the nose curls up into clear snow.
const tub=[
  [-1.216,.196,.239,.135],[-1.132,.262,.185,.180],[-.945,.296,.111,.219],[-.649,.316,.096,.245],
  [-.13,.322,.091,.247],[.39,.319,.094,.262],[.745,.310,.104,.275],[.904,.297,.126,.277],[.973,.252,.192,.216]
]
// Across each mold: inner bed, flared side, rolled rim, outer ribs and base.
const tubShape=[
  [-1,.858,0],[-.983,1,1],[-.894,1.006,2],[-.834,.86,2],[-.719,.374,3],[0,.352,3],
  [.719,.374,3],[.834,.86,2],[.894,1.006,2],[.983,1,1],[1,.858,0],
  [.92,.28,0],[.69,.026,4],[0,0,4],[-.69,.026,4],[-.92,.28,0]
]
function profile(z,rows){
  let i=0
  while(i<rows.length-2&&rows[i+1][0]<z)i++
  const a=rows[i],k=rows[i+1],t=clamp((z-a[0])/(k[0]-a[0])),out=[]
  for(let j=1;j<a.length;j++)out.push(a[j]+(k[j]-a[j])*t)
  return out
}
function colored(pos,index,col){
  const g=new T.BufferGeometry().setIndex(index).setAttribute('position',new T.Float32BufferAttribute(pos,3))
  if(col)g.setAttribute('color',new T.Float32BufferAttribute(col,3))
  g.computeVertexNormals()
  return g
}
function tubSkin(b){
  const color=['#dc4519','#ff8a3d','#f66a2a','#a63821','#34313a'].map(h=>new T.Color(h)),pos=[],col=[],idx=[]
  const n=tubShape.length
  for(let r=0;r<tub.length;r++){
    const [z,w,y,h]=tub[r]
    for(let j=0;j<n;j++){
      const [x,k,i]=tubShape[j]
      pos.push(w*x,y+h*k,z)
      color[i].clone().multiplyScalar(r===0||r===tub.length-1?1.04:.96+.035*sin(r*.8+j)).toArray(col,col.length)
      if(r){
        const q=(r-1)*n+j,u=(r-1)*n+(j+1)%n
        idx.push(q,q+n,u,u,q+n,u+n)
      }
    }
  }
  const loop=tubShape.map(([x,h])=>new T.Vector2(x,h))
  for(const tri of T.ShapeUtils.triangulateShape(loop,[])){
    const at=(tub.length-1)*n
    idx.push(tri[2],tri[1],tri[0],at+tri[0],at+tri[1],at+tri[2])
  }
  b.add(colored(pos,idx,col),null)
}
// An open-ended rounded-square sweep (the ends are hidden by hinges or
// welds). A curved runner/shaft is one piece, not boxes at each bend.
function sweep(b,paint,at,rx,ry,corners=6,ends=false){
  const p=[],i=[],vs=at.map(x=>new T.Vector3(...x)),up=new T.Vector3(1,0,0)
  for(let j=0;j<at.length;j++){
    const dir=vs[min(at.length-1,j+1)].clone().sub(vs[max(0,j-1)]).normalize()
    const axis=Math.abs(dir.x)>.97?new T.Vector3(0,1,0):up
    const width=axis.clone().addScaledVector(dir,-axis.dot(dir)).normalize(),high=new T.Vector3().crossVectors(dir,width)
    for(let k=0;k<corners;k++){
      const a=Math.PI*2*k/corners,pt=vs[j].clone().addScaledVector(width,rx*cos(a)).addScaledVector(high,ry*sin(a))
      p.push(pt.x,pt.y,pt.z)
      if(j){
        const s=(j-1)*corners+k,t=(j-1)*corners+(k+1)%corners
        i.push(s,t,s+corners,t,t+corners,s+corners)
      }
    }
  }
  if(ends)for(const row of [0,at.length-1]){
    const center=p.length/3,base=row*corners
    p.push(...at[row])
    for(let k=0;k<corners;k++){
      const a=base+k,b=base+(k+1)%corners
      if(row)i.push(center,a,b);else i.push(center,b,a)
    }
  }
  b.add(colored(p,i),paint)
}
function bodyStrip(b,color,side,z0,z1,h0,h1){
  const pts=[]
  for(const [z,h] of [[z0,h0],[z1,h0],[z1,h1],[z0,h1]]){
    const [w,y,shell]=profile(z,tub)
    const factor=h<.72?.917+.10*(h-.28):.988+.052*(h-.72)
    pts.push(side*(w*factor+.009),y+h*shell,z)
  }
  b.add(colored(pts,side>0?[0,1,2,0,2,3].reverse():[0,1,2,0,2,3]),color)
}
function sled(){
  const b=new Parts(),edge='#c6ced0',poly='#25323b',cold='#394952'
  tubSkin(b)
  // Substantial UHMW glide rails and the steel leading edge, with a
  // shallow rocker that turns up under the sculpted nose.
  for(const s of [-1,1]){
    sweep(b,poly,[[-.958,.109],[-.810,.058],[-.545,.038],[-.06,.033],[.57,.034],[.773,.069],[.881,.096]].map(([z,y])=>[s*.231,y,z]),.031,.031,5,true)
    sweep(b,edge,[[-.988,.14],[-.814,.092],[-.555,.072],[.57,.068],[.781,.101]].map(([z,y])=>[s*.232,y,z]),.036,.018,5,true)
    // Two substantial pivot plates above the axle and curved steering
    // shafts are visually fastened to the lip. Their grips remain where
    // the character reaches: around x ±.31, z 2.05, y .86.
    b.block(cold,s*.286,.30,.797,.087,.145,.16)
     .block(edge,s*.332,.309,.795,.009,.091,.111)
    for(const z of [.751,.84])b.add(new T.CircleGeometry(.018,6).rotateY(s*Math.PI/2),poly,s*.339,.316,z)
    sweep(b,edge,[[s*.275,.309,.78],[s*.287,.372,1.052],[s*.300,.558,1.454],[s*.311,.794,1.91],[s*.31,.861,2.065]],.023,.023,6)
    sweep(b,poly,[[s*.31,.846,2.024],[s*.31,.883,2.13],[s*.31,.9,2.177]],.027,.026,7)
    b.add(new T.CircleGeometry(.026,7).rotateX(-.34),poly,s*.31,.9,2.177)
    // Carry loops, molded inset, and visible night reflective strips.
    for(const z of [-.38,.44]){
      sweep(b,poly,[[s*.314,.319,z-.106],[s*.323,.358,z-.081],[s*.324,.359,z+.076],[s*.313,.318,z+.109]],.016,.019,5)
    }
    for(const z of [-.75,.52]){
      bodyStrip(b,'#773228',s,z-.13,z+.13,.53,.78)
      bodyStrip(b,'#f3e69c',s,z-.107,z+.107,.568,.747)
      bodyStrip(b,red,s,z-.014,z+.014,.568,.747)
    }
  }
  sweep(b,steel,[[-.310,.838,2.027],[-.197,.822,2.047],[.197,.822,2.047],[.310,.838,2.027]],.018,.018,6)
  // Rear retention/tether tab and a central molded protector on the nose.
  sweep(b,poly,[[-.144,.351,-1.073],[-.10,.373,-1.201],[.10,.373,-1.201],[.144,.351,-1.073]],.016,.015,6)
  return b.geo()
}
// The blanket lies over the feet, the raised knees and the hands of whoever is under it (strapped()), and stops at the chest.
// Rows of [along, half width, middle, height]. Straps sample this same surface, so they sit on the cloth and draw it in.
const quilt=[
  [-.965,.150,.300,.150],[-.92,.205,.296,.232],[-.79,.225,.292,.262],[-.62,.228,.290,.252],[-.46,.238,.290,.285],[-.32,.248,.290,.306],
  [-.16,.255,.290,.300],[.02,.264,.290,.272],[.17,.268,.290,.268],[.30,.268,.292,.240],[.39,.264,.296,.216],[.43,.254,.302,.194]
]
const straps=[-.429,.230]
function clothPoint(z,n,pad=0){
  const [w,y,h]=profile(z,quilt),u=cos(n),s=sin(n),up=max(0,s)
  let tight=0
  for(const q of straps)tight=max(tight,Math.exp(-(((z-q)/.055)**2)))
  // Soft hollows between knees and hands, and sharp creases that run in to the straps.
  const crease=1-abs(sin(4.1*n+5*z+1.6*sin(9*z))),slack=(1-tight)*up
  const fold=slack*(.040*crease**4+.013*sin(11*z+u*3.8)+.008*sin(27*z-u*5)-.012)-.014*tight*up
  return [(w+pad-.010*tight)*u,y+(h+pad)*(s<0?s*.20:s)+fold,z,fold]
}
function bandOnBlanket(b,z,w){
  const p=[],index=[],N=18
  for(let i=0;i<=N;i++){
    const theta=Math.PI*i/N
    for(const dz of [-w/2,w/2])p.push(...clothPoint(z+dz,theta,.008).slice(0,3))
    if(i){const n=(i-1)*2;index.push(n,n+2,n+1,n+1,n+2,n+3)}
  }
  b.add(colored(p,index),'#27333b')
  for(const s of [-1,1]){
    const [x,y,d]=clothPoint(z,s>0?0:Math.PI,.009)
    b.block('#313b45',x,y-.031,d,.036,.084,.050,0,0,-s*.2)
  }
  const [x,y,d]=clothPoint(z,Math.PI*.44,.016)
  b.block('#8f9aa5',x,y,d,.075,.016,.065,.009,0,0,-.14,1)
   .block('#202c36',x,y+.009,d,.045,.009,.036)
}
function blanket(){
  const b=new Parts(),p=[],i=[],c=[],N=26,rows=41,pale=new T.Color('#d8cfc0'),redCloth=new T.Color('#a93a37'),trim=new T.Color('#6b2831')
  for(let j=0;j<rows;j++){
    const z=quilt[0][0]+(quilt.at(-1)[0]-quilt[0][0])*j/(rows-1),hem=j<2||j>rows-4
    for(let k=0;k<N;k++){
      const a=k/N*Math.PI*2,[x,y,,fold]=clothPoint(z,a,j>rows-4?.008:0)
      p.push(x,y,z)
      redCloth.clone().lerp(hem?pale:trim,hem?.8:.19).multiplyScalar(.90+.09*sin(a)+9*fold).toArray(c,c.length)
      if(j){const a=(j-1)*N+k,u=(j-1)*N+(k+1)%N;i.push(a,u,a+N,u,u+N,a+N)}
    }
  }
  for(const row of [0,rows-1]){
    const k=p.length/3,at=row*N,q=quilt.at(row?-1:0)
    p.push(0,q[2],q[0]);trim.toArray(c,c.length)
    for(let n=0;n<N;n++)if(row)i.push(k,at+n,at+(n+1)%N);else i.push(k,at+(n+1)%N,at+n)
  }
  b.add(colored(p,i,c),null)
  // Dark foam headrest under the helmet.
  b.add(new T.SphereGeometry(1,10,6).scale(.17,.055,.17),'#283b42',0,.255,.71,.12)
  for(const z of straps)bandOnBlanket(b,z,.064)
  return b.geo()
}
// Everything that stays put: the crossed skis, and the patrol's snowmobile at the bottom.
function fixtures(c,s){
  const b=new Parts()
  const sy=c.heightAt(s.skis.x,s.skis.d)-.14
  for(const k of [-1,1]){
    b.block('#e9edf2',s.skis.x,sy+.72,-s.skis.d,.085,1.74,.02,0,0,0,k*.36)
     .block(red,s.skis.x+k*-.29,sy+1.5,-s.skis.d,.09,.2,.024,0,0,0,k*.36)
     .block(dark,s.skis.x+k*-.06,sy+.72+.1,-s.skis.d+.02,.07,.26,.05,0,0,0,k*.36)
     // A rounded tip, and the snow heaped where the tail went in.
     .oval(red,s.skis.x-k*sin(.36)*.87,sy+.72+cos(.36)*.87,-s.skis.d,.0445,.085,.012,0,0,k*.36,10)
     .oval('#eef4fb',s.skis.x+k*.27,sy+.12,-s.skis.d,.17,.09,.14,0,0,0,8)
  }
  const p=s.post
  const ry=-.9
  // It lies as the slope does, its skis on the snow.
  const sled=snowmobileForm(),y=(u,v)=>c.heightAt(p.x+u,p.d-v)
  settle(sled.attributes.position.array,{kind:'groomer',yaw:ry,lean:[y(.5,0)-y(-.5,0),(y(0,1)-y(0,-1))/2]})
  sled.computeVertexNormals()
  b.add(sled,null,p.x,y(0,0),-p.d,0,ry)
  return b.geo()
}
export class RescueView{
  constructor(scene,c,run){
    this.c=c;this.run=run
    this.root=group(scene)
    const s=run.site,mat=new T.MeshLambertMaterial({vertexColors:true})
    this.fixed=put(this.root,fixtures(c,s),mat)
    // The people are one batch of the crowd's; `hurt` only says where the casualty lies.
    this.folk=batch(this.root,2,true,3,palette)
    this.hurt=group(this.root,s.x,c.heightAt(s.x,s.d),-s.d)
    this.hurt.rotation.y=s.side*.35
    this.sled=put(this.root,sled(),mat)
    this.sled.rotation.order='YXZ'
    this.load=put(this.sled,blanket(),mat)
    this.yaw=0;this.aside=0
    this.from=new T.Quaternion();this.to=new T.Quaternion()
    this.clock=0;this.turned=0
    this.o=new T.Object3D();this.grip=v3();this.lying=v3();this.lain=new T.Quaternion()
  }
  // Where somebody standing at (x, d), facing `yaw`, has to look to see a point: [pitch down, turn].
  gaze(x,d,yaw,px,py,pd){
    const y=this.c.heightAt(x,d)+1.58,far=hypot(px-x,pd-d),q=Math.atan2(px-x,-(pd-d))-yaw
    return [clamp(atan((y-py)/max(.4,far)),-.35,.8),clamp(Math.atan2(sin(q),cos(q)),-1.15,1.15)]
  }
  // `k` runs 0 to 1 while the casualty is lifted in (null before, 1 after).
  people(r,k){
    const {c,run,folk,o,clock:t}=this,s=run.site,rise=(a,b)=>{const q=clamp((k-a)/(b-a));return q*q*(3-2*q)}
    folk.count=0
    const near=abs(r.d-s.d)<150
    if(near||k!=null){
      // Casualty: on their side in the snow, over in an arc, then on their back in the sled.
      this.hurt.updateMatrixWorld();this.sled.updateMatrixWorld()
      const lift=k==null?0:rise(.26,.58),over=k==null?0:rise(.10,.32)
      o.position.copy(this.hurt.position);o.position.y+=.205
      o.quaternion.copy(this.hurt.quaternion).multiply(onTheirSide)
      // First over on to their back where they lie, then across: never head over heels.
      if(over){o.quaternion.slerp(this.lain.setFromEuler(euler.set(0,this.hurt.rotation.y+Math.PI/2,0)).multiply(onTheirBack),over);o.position.y+=.05*over}
      if(lift){
        o.position.lerp(this.sled.localToWorld(this.lying.set(0,.335,.05)),lift)
        o.position.y+=.3*sin(Math.PI*lift)*(1-lift*.5)
        o.quaternion.slerp(this.lain.copy(this.sled.quaternion).multiply(onTheirBack),lift)
      }
      o.scale.setScalar(1);o.updateMatrix()
      show(folk,o.matrix,looks.hurt,!over?nursing(t):lift===1?strapped(t):mixPose({...nursing(t),hold:false,hand:[[-.1,.0,.35],[.1,.05,.35]]},{...strapped(t),hold:false},over))
      this.grip.copy(o.position)
    }
    if(near){
      // The patroller stands below the casualty, looks down at them, and up at the rider who comes.
      const x0=s.x-s.side*.35,d0=s.d+1.05,x1=s.sled.x+s.side*.15,d1=s.sled.d+1.0,go=k==null?0:rise(.1,.55)
      const x=x0+(x1-x0)*go,d=d0+(d1-d0)*go,yaw=Math.atan2(this.grip.x-x,this.grip.z+d)*(k==null||k>.7?.5:1)
      const down=this.gaze(x,d,yaw,s.x,c.heightAt(s.x,s.d)+.3,s.d),up=this.gaze(x,d,yaw,r.x,r.y+1.5,r.d)
      const stand=standing(blend(down,up,this.turned),t)
      o.position.set(x,c.heightAt(x,d),-d);o.rotation.set(0,yaw,0);o.updateMatrix()
      const busy=k==null?0:rise(0,.14)*(1-rise(.66,.9))
      if(busy)end.copy(this.grip).applyMatrix4(basis.copy(o.matrix).invert())
      show(folk,o.matrix,looks.patrol,busy?mixPose(stand,bending([end.x,end.y+.08,end.z-.05]),busy):stand)
    }
    const p=s.post
    if(abs(r.d-p.d)<150){
      const x=p.x-1.5,d=p.d-.6,yaw=-.35
      o.position.set(x,c.heightAt(x,d),-d);o.rotation.set(0,yaw,0);o.updateMatrix()
      show(folk,o.matrix,looks.base,standing(this.gaze(x,d,yaw,r.x,r.y+1.2,r.d),t+2))
    }
    flush([folk])
  }
  // Called at the end of the ordinary ride frame, which then draws.
  frame(w,dt,r,freeze,remote=false){
    const c=this.c,run=this.run,s=run.site,on=run.loaded,cam=w.camera,motion=freeze?0:dt
    // The lift takes the wait of the job itself (run.wait), so it ends when the rider may go.
    const k=run.phase==='reach'?null:run.phase==='load'?clamp(1-run.wait/reach.load):1
    this.hurt.visible=!on
    this.load.visible=on&&k>.6
    this.clock+=motion
    this.turned=damp(this.turned,on||hypot(r.x-s.x,r.d-s.d)<24?1:0,3,motion)
    let x=s.sled.x,d=s.sled.d,yaw=-s.side*.2
    if(on){
      // The sled runs ahead of the patroller and swings a little behind the turn.
      this.yaw=damp(this.yaw,r.yaw,6,motion)
      yaw=this.yaw
      // It waits for the casualty to be in it, then comes round to the rider's hands.
      const q=clamp((k-.68)/.32),go=q*q*(3-2*q)
      x+=(r.x+sin(yaw)*2.3-x)*go;d+=(r.d+cos(yaw)*2.3-d)*go;yaw=yaw*go-s.side*.2*(1-go)
    }else this.yaw=r.yaw
    const fx=sin(yaw),fd=cos(yaw),y=c.heightAt(x,d)+(on?r.jump:0)
    this.sled.position.set(x,y+.012,-d)
    this.sled.rotation.set(-atan((c.heightAt(x-fx,d-fd)-c.heightAt(x+fx,d+fd))/2),-yaw,atan((c.heightAt(x+fd*.4,d-fx*.4)-c.heightAt(x-fd*.4,d+fx*.4))/.8))
    this.people(r,k)
    // A chase camera straight behind hides the sled behind the patroller,
    // so with a load on it moves out over one shoulder and looks past them.
    this.aside=damp(this.aside,on?1:0,1.8,motion)
    if(!remote&&this.aside>.002&&w.cameraMode!=='eyes'){
      const a=w.followAngle,k=this.aside*(w.cameraMode==='wide'?2.5:1.75)
      cam.position.x+=cos(a)*k;cam.position.z+=sin(a)*k
      cam.position.y=max(cam.position.y+.35*this.aside,c.heightAt(cam.position.x,-cam.position.z)+1.4)
      this.from.copy(cam.quaternion)
      cam.up.set(0,1,0)
      cam.lookAt(r.x+sin(r.yaw)*1.5,r.y+.85,-r.d-cos(r.yaw)*1.5)
      cam.quaternion.slerpQuaternions(this.from,this.to.copy(cam.quaternion),this.aside)
    }
    return false
  }
  dispose(){disposeTree(this.root)}
}
