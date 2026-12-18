// Mountain rescue. The patroller skis to a casualty at the piste edge,
// marked by crossed skis planted uphill, stops beside them, and brings
// them down in a rescue toboggan: slowly, in wide arcs, with as few knocks
// as possible. RescueRun wraps the ordinary rider physics and is pure.
// RescueView below it is the Three.js side.
import * as T from 'three'
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'
import {Parts,group,put,disposeTree} from './mesh.js'
import {clamp,damp,random} from './trails.js'
import {tick} from './physics.js'
import {people,fixed} from './people.js'
const {abs,atan,sin,cos,max,min,hypot}=Math

// Stop within this many metres at under this speed (8 km/h), and how far
// below the casualty a rider may slide before the job is lost.
export const reach={near:7,slow:8/3.6,past:25,load:1.9}
// What counts as a knock to the sled: air time, the bump of the ground
// coming up under the runners (m/s²), a sideways snap (m/s² of change) and
// every second and a half spent over 48 km/h. Then how fast the loaded
// sled can be turned (rad/s) and how quickly it answers.
export const knock={air:.22,bump:9,snap:6.3,rest:.9,turn:.75,lag:5,fast:48/3.6,every:1.5}

export function site(c){
  const rng=random(c.seed*9+41)
  let d=c.length*(.36+.12*rng())
  const side=rng()<.5?-1:1
  // Never on the lip of a roll or where riders land from one.
  for(const roll of c.rolls)if(abs(d-roll.d)<45)d=roll.d+48
  const x=c.center(d)+side*(c.half(d)-2.6)
  const L=c.length+9
  return {d,x,side,skis:{x:x-side*.3,d:d-3.4},sled:{x:x-side*1.7,d:d-1.1},post:{x:c.center(L)+c.half(L)*.52,d:L}}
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

const orange='#f4791f',red='#c4202b',dark='#1c1f24',steel='#8f99a3',skin='#d9a27f',white='#e8eef5'
// One of the resort's standing figures, dressed for the patrol.
export function figure(kind,jacket,trousers,helmet){
  const {p,c:slot,i:index}=people[kind],pos=new Float32Array(p.length),col=new Float32Array(p.length)
  for(let i=0;i<p.length;i++)pos[i]=p[i]/1000
  const tint=[jacket,trousers,helmet,...fixed.slice(3)].map(h=>new T.Color(h))
  tint[10]=new T.Color(white)
  for(let v=0;v<slot.length;v++)tint[slot[v]].toArray(col,v*3)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(pos,3))
  g.setAttribute('color',new T.BufferAttribute(col,3))
  g.setIndex(Array.from(index))
  const out=mergeVertices(g,1e-4)
  g.dispose()
  out.computeVertexNormals()
  return out
}
// The toboggan: a shallow tub with an upturned nose on two runners, and
// the pair of shafts the patroller holds. Its nose points at -z.
function sled(){
  const b=new Parts()
  b.block(orange,0,.2,0,.62,.2,1.9,.08,0,0,0,1)
   .block(orange,0,.3,-1.02,.58,.18,.42,.07,.5,0,0,1)
   .block(dark,0,.31,0,.5,.02,1.7)
  for(const s of [-1,1]){
    b.block(steel,s*.24,.05,-.05,.05,.1,2.05)
     .bar(steel,.022,[s*.27,.26,.9],[s*.31,.86,2.05])
     .bar(dark,.03,[s*.31,.86,2.02],[s*.31,.9,2.2])
     .block(dark,s*.32,.24,-.3,.03,.06,.3).block(dark,s*.32,.24,.5,.03,.06,.3)
  }
  b.bar(steel,.02,[-.3,.84,2.02],[.3,.84,2.02])
  return b.geo()
}
// Under a blanket, head uphill, strapped in twice.
function bundle(){
  const b=new Parts()
  b.oval(red,0,.42,-.12,.25,.17,.78,0,0,0,10)
   .oval(white,0,.47,.68,.13,.13,.14,0,0,0,8)
   .oval(skin,0,.46,.6,.09,.1,.1,0,0,0,6)
  for(const z of [-.45,.2])b.block(dark,0,.46,z,.54,.14,.06)
  return b.geo()
}
// Sitting in the snow nursing a knee, facing +z (down the hill once placed).
function casualty(){
  const b=new Parts(),jacket='#2a7d6f',legs='#1c2230'
  b.oval(jacket,0,.52,-.1,.2,.3,.16,-.28,0,0,10)
   .oval(white,0,.98,-.2,.125,.125,.135,0,0,0,8)
   .oval(skin,0,.95,-.13,.085,.095,.085,0,0,0,6)
   .bar(legs,.085,[-.11,.16,0],[-.16,.12,.62]).bar(legs,.07,[-.16,.12,.62],[-.17,.1,.98])
   .bar(legs,.085,[.11,.18,0],[.15,.42,.42]).bar(legs,.07,[.15,.42,.42],[.17,.1,.66])
   .block(dark,-.17,.12,1.06,.11,.2,.3).block(dark,.17,.1,.78,.11,.18,.3)
   .bar(jacket,.06,[-.2,.72,-.14],[-.3,.3,-.3]).bar(jacket,.06,[.2,.72,-.14],[.2,.48,.36])
   .oval(dark,-.3,.26,-.32,.06,.06,.06,0,0,0,6).oval(dark,.2,.46,.4,.06,.06,.06,0,0,0,6)
  return b.geo()
}
// Everything that stays put: the crossed skis, and at the bottom the
// patrol's snowmobile with a patroller beside it.
function fixtures(c,s){
  const b=new Parts()
  const sy=c.heightAt(s.skis.x,s.skis.d)
  for(const k of [-1,1]){
    b.block('#e9edf2',s.skis.x,sy+.72,-s.skis.d,.085,1.74,.02,0,0,0,k*.36)
     .block(red,s.skis.x+k*-.29,sy+1.5,-s.skis.d,.09,.2,.024,0,0,0,k*.36)
     .block(dark,s.skis.x+k*-.06,sy+.72+.1,-s.skis.d+.02,.07,.26,.05,0,0,0,k*.36)
  }
  // Whoever stayed with them stands just uphill, where a rider sees them first.
  const fx=s.x+s.side*1.1,fd=s.d-1.5
  b.add(figure('queue','#f0b323','#1c2230','#2c4f7c'),null,fx,c.heightAt(fx,fd),-fd,0,-s.side*.5)
  const m=new Parts(),p=s.post
  m.block(red,0,.62,-.1,.9,.42,2.1,.12,0,0,0,1)
   .block(red,0,.8,-.95,.78,.34,.7,.1,-.25,0,0,1)
   .block(dark,0,.9,.45,.5,.16,1.05,.05,0,0,0,1)
   .block('#27323d',0,1.08,-.72,.62,.34,.04,0,-.5)
   .bar(dark,.022,[-.36,1.05,-.42],[.36,1.05,-.42])
   .bar(steel,.03,[0,.84,-.55],[0,1.05,-.42])
   .block(dark,0,.24,.55,.42,.4,1.5,.1,0,0,0,1)
   .block(white,0,.72,-1.28,.3,.12,.04)
  for(const k of [-1,1])m.block(steel,k*.48,.05,-1.05,.14,.05,1.15).bar(steel,.03,[k*.48,.08,-1.05],[k*.34,.5,-.9]).block(steel,k*.48,.11,-1.66,.14,.05,.2,0,.6)
  const ry=-.9
  b.add(m.geo(),null,p.x,c.heightAt(p.x,p.d),-p.d,0,ry)
  b.add(figure('queue',red,'#1c2230','#d42a22'),null,p.x-1.5,c.heightAt(p.x-1.5,p.d-.6),-p.d+.6,0,ry-.5)
  return b.geo()
}
export class RescueView{
  constructor(scene,c,run){
    this.c=c;this.run=run
    this.root=group(scene)
    const s=run.site,mat=new T.MeshLambertMaterial({vertexColors:true})
    this.fixed=put(this.root,fixtures(c,s),mat)
    this.hurt=put(this.root,casualty(),mat,s.x,c.heightAt(s.x,s.d),-s.d)
    this.hurt.rotation.y=Math.PI+s.side*.5
    this.sled=put(this.root,sled(),mat)
    this.sled.rotation.order='YXZ'
    this.load=put(this.sled,bundle(),mat)
    this.yaw=0;this.aside=0
    this.from=new T.Quaternion();this.to=new T.Quaternion()
  }
  // Called at the end of the ordinary ride frame, which then draws.
  frame(w,dt,r,freeze,remote=false){
    const c=this.c,run=this.run,s=run.site,on=run.loaded,cam=w.camera,motion=freeze?0:dt
    this.hurt.visible=!on
    this.load.visible=on
    let x=s.sled.x,d=s.sled.d,yaw=-s.side*.2
    if(on){
      // The sled runs ahead of the patroller and swings a little behind the turn.
      this.yaw=damp(this.yaw,r.yaw,6,motion)
      yaw=this.yaw
      x=r.x+sin(yaw)*2.3;d=r.d+cos(yaw)*2.3
    }else this.yaw=r.yaw
    const fx=sin(yaw),fd=cos(yaw),y=c.heightAt(x,d)+(on?r.jump:0)
    this.sled.position.set(x,y+.012,-d)
    this.sled.rotation.set(-atan((c.heightAt(x-fx,d-fd)-c.heightAt(x+fx,d+fd))/2),-yaw,atan((c.heightAt(x+fd*.4,d-fx*.4)-c.heightAt(x-fd*.4,d+fx*.4))/.8))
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
