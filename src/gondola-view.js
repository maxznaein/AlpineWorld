// The gondola drawn: its stations, towers, rope and cabins (one batched
// mesh and one instanced draw), the cabin the player rides seen from
// inside, and the ride itself (world.js gondolaFrame). Where the line runs
// and how a cabin moves are in gondola.js.
import * as T from 'three'
import {vec,group,Parts,put,disposeTree,PI} from './mesh.js'
import {clamp,mix,smooth,damp} from './trails.js'
import {gondolaLine,cabinAt,heading,cabins,gauge,hang,wheel,mouth,length} from './gondola.js'
const {sin,cos,abs,min,max,atan2,hypot}=Math
const red='#ef3617',iron='#253647',slate='#495967',snow='#edf3ff',glass='#283c4e',steel='#415768',dark='#1e2d3e',zinc='#98a4ae',teal='#186680',concrete='#8191a2',rubber='#2a3440',plate='#f4c417',orange='#ed5421',seat='#27455e'

// A cabin from outside: the same eight-seat cabin as the summit gondola
// (scenery.js gondola()), with its double doors on the +x side and a ski
// rack on the other. Origin at the grip on the rope, +z the way it goes.
export function cabinShell(){
  const b=new Parts()
  b.bar(iron,.041,[.12,-.05,0],[.12,-.76,0],.041,5)
    .bar(iron,.05,[.12,-.76,0],[0,-1.19,0],.05,5)
    .block(iron,0,0,0,.38,.18,.42)
    .block(slate,0,-1.27,0,1.87,.22,1.89,.1,0,0,0,1)
    .block(snow,0,-1.155,0,1.92,.122,1.93,.05,0,0,0,1)
    .block(red,0,-2.25,0,1.92,1.96,1.9,.3,0,0,0,1)
    .block(glass,0,-2.062,0,1.939,1.15,1.927,.14,0,0,0,1)
    .block(iron,0,-3.165,0,1.74,.18,1.71)
    .block(snow,0,-2.69,0,1.953,.049,1.922)
  for(const s of [-1,1]){
    b.block(iron,0,-2.073,s*.967,.061,1.203,.05)
     .block('#62829f',0,-1.68,s*.959,1.52,.071,.02)
     .block('#66839b',s*.968,-1.68,0,.018,.071,1.54)
  }
  // Door seams and handles; the rack's two rails.
  b.block(dark,.972,-2.3,0,.012,1.62,.025).block(dark,.972,-2.3,-.46,.012,1.62,.02).block(dark,.972,-2.3,.46,.012,1.62,.02)
   .block(zinc,.985,-2.25,-.08,.02,.22,.03).block(zinc,.985,-2.25,.08,.02,.22,.03)
   .block(red,-.963,-2.077,0,.048,1.204,.07)
  for(const y of [-2.95,-1.95])b.block(zinc,-1.0,y,0,.06,.06,1.3)
  return b.geo()
}

// Cabin body colours [main, second livery] per resort.
export const liveries={vento:[red,'#f4f1ea'],arolla:['#1f5fbf',red],kestrel:['#2a7d6f','#f0b323'],asahi:['#f4f1ea',red],lumiere:['#f0b323','#1f5fbf'],
  boreal:['#8a1f2c','#d8dde2'],tasman:['#1f5fbf','#f4f1ea'],cairn:['#2a7d6f',red],condor:[orange,'#253647']}
// The shell's red body panels take the cabin's own colour (instanceColor); every other part keeps its paint.
function cabinPaint(){
  const mat=new T.MeshLambertMaterial({vertexColors:true})
  mat.onBeforeCompile=s=>{
    s.vertexShader=s.vertexShader.replace('#include <color_vertex>',`#include <color_vertex>
#ifdef USE_INSTANCING_COLOR
  vColor.rgb=color.r>.5&&color.g<.08&&color.b<.05?instanceColor.rgb:color.rgb;
#endif`)
  }
  mat.customProgramCacheKey=()=>'cabinpaint'
  return mat
}
// The station at one end of the line: a level deck on a concrete pad, a
// platform on each side, the bullwheel under a snow-loaded roof, rails
// round it for the cabins, and a portal over the mouth.
function station(b,line,st){
  const dir=st.dir,y0=st.y,top=y0+hang,R=wheel,G=gauge/2
  const ry=atan2(-line.ox,line.od),q=new Parts()
  // Station frame: x across (toward the piste), z along, the wheel at the origin and the line toward -dir*z.
  const Z=u=>-dir*u,blk=(c,x,y,u,w,h,len,r=0)=>q.block(c,x,y-y0,Z(u),w,h,len,r)
  const u0=-R-2,u1=mouth+.5,mid=(u0+u1)/2,L=u1-u0,W=2*G+6.4
  blk(concrete,0,y0-1.6,mid,W,3.2,L)
  // Platforms either side, their yellow edges, and the low island round the drive.
  for(const s of [-1,1]){
    blk(rubber,s*(G+1.75),y0+.02,mid+1,2.6,.05,L-2.5)
    blk(plate,s*(G+.5),y0+.035,mid+1,.12,.02,L-2.5)
    // Grip rails, from the wheel out to the mouth.
    blk(steel,s*G,top+.12,mouth/2,.1,.16,mouth)
    blk(dark,s*G,top+.36,mouth/2+3,.18,.28,mouth-6)
  }
  blk(concrete,0,y0+.35,mid+.5,2*G-2.6,.7,L-4)
  // The bullwheel and the drive housing over it.
  q.add(new T.CylinderGeometry(R+.06,R+.06,.22,28),'#2a2f36',0,top+.05-y0,0)
   .add(new T.CylinderGeometry(.6,.6,.9,12),steel,0,top+.6-y0,0)
  blk(teal,0,top+1.32,-.2,2.6,.7,3.2,.1)
  // Rail round the wheel.
  q.line(steel,.07,...Array.from({length:13},(_,k)=>{const a=k/12*PI;return vec(G*cos(a),top+.12-y0,Z(-G*sin(a)))}))
  // Roof on columns, its snow, the glazed back wall and the portal at the mouth.
  const roof=top+2.05
  blk(teal,0,roof,mid,W+.4,.42,L+.6,.08)
  blk(snow,0,roof+.36,mid,W+.5,.36,L+.7,.15)
  for(const s of [-1,1])for(const u of [u0+.3,mid,u1-.3])q.bar(steel,.13,[s*(W/2-.15),0,Z(u)],[s*(W/2-.15),roof-y0-.2,Z(u)],.13,8)
  blk(teal,0,y0+1.4,u0+.15,W,2.8,.3)
  blk('#16222e',0,y0+2.1,u0+.02,W-1.6,1.2,.06)
  blk(teal,0,roof-.55,u1-.1,W+.2,.7,.3)
  // A sign board on the roof edge facing the line.
  blk('#f6f8fb',0,roof-.55,u1+.06,3.4,.46,.04)
  blk(red,0,roof-.55,u1+.08,3.2,.12,.03)
  b.add(q.geo(),null,line.at(st.s).x,y0,-line.at(st.s).d,0,ry,0)
}
// A tower: a tapered steel column on a footing, a crossarm with a railed
// catwalk, and a train of four sheaves under each rope; its number plate.
function tower(b,line,t,n){
  const ry=atan2(-line.ox,line.od),q=new Parts(),h=t.y-t.ground,G=gauge/2,wheelG=new T.CylinderGeometry(.24,.24,.09,10).rotateZ(PI/2)
  // The footing goes down three metres, so on a steep bank its downhill side still meets the snow.
  q.block(concrete,0,-1.3,0,1.9,3.4,1.9,.06)
   .bar(zinc,.55,[0,0,0],[0,h-1.1,0],.36,10)
   .block(zinc,0,h-.95,0,2*G+1.6,.42,.5)
   .block(steel,0,h-.68,.42,2*G+1.4,.05,.05).block(steel,0,h-.68,-.42,2*G+1.4,.05,.05)
   .block(dark,.6,h/2,0,.05,h-2.4,.32)
   .block(plate,0,2.6,.56,.55,.42,.04).block(plate,0,2.6,-.56,.55,.42,.04)
  for(const s of [-1,1]){
    q.block(steel,s*G,h-.5,0,.14,.16,3.4)
     .bar(zinc,.12,[s*G,h-.85,0],[s*G,h-.55,0],.1,6)
    for(const z of [-1.2,-.4,.4,1.2])q.add(wheelG.clone(),'#22272d',s*G,h-.24,z)
  }
  wheelG.dispose()
  // The tower's number, as bars on the plate (1, 2 or 3 strokes).
  for(let k=0;k<n;k++)for(const f of [-1,1])q.block('#15181c',(k-(n-1)/2)*.12,2.6,f*.585,.05,.26,.012)
  b.add(q.geo(),null,t.x,t.ground,-t.d,0,ry,0)
}

// The whole line: one batched mesh for the steel, concrete and rope, one
// instanced draw for the cabins going round.
export class GondolaLift{
  constructor(parent,c){
    this.root=group(parent)
    this.course=c
    const line=this.line=gondolaLine(c),b=new Parts()
    this.mat=new T.MeshLambertMaterial({vertexColors:true})
    for(const st of line.stations)station(b,line,st)
    line.towers.forEach((t,i)=>tower(b,line,t,i+1))
    // The haul rope: up one side, round the top wheel, down the other, round the bottom wheel.
    const P=[],add=(s,l,y)=>{const p=line.at(s,l);P.push(vec(p.x,y,-p.d))}
    const ropeAt=(s,l)=>add(s,l,line.ropeY(s)+.02)
    for(let s=length-mouth;s>=mouth;s-=4.5)ropeAt(s,gauge/2)
    for(let s=mouth;s>=0;s-=3)add(s,gauge/2,line.stations[0].y+hang+.02)
    for(let k=1;k<12;k++){const a=k/12*PI;add(-wheel*sin(a),wheel*cos(a),line.stations[0].y+hang+.02)}
    for(let s=0;s<=mouth;s+=3)add(s,-gauge/2,line.stations[0].y+hang+.02)
    for(let s=mouth;s<=length-mouth;s+=4.5)ropeAt(s,-gauge/2)
    for(let s=length-mouth;s<=length;s+=3)add(s,-gauge/2,line.stations[1].y+hang+.02)
    for(let k=1;k<12;k++){const a=k/12*PI;add(length+wheel*sin(a),-wheel*cos(a),line.stations[1].y+hang+.02)}
    for(let s=length;s>=length-mouth;s-=3)add(s,gauge/2,line.stations[1].y+hang+.02)
    P.push(P[0].clone())
    b.add(new T.TubeGeometry(new T.CatmullRomCurve3(P,false,'catmullrom',0),P.length-1,.032,4),steel)
    this.static=b.mesh(this.root,this.mat)
    this.static.castShadow=false
    this.shell=cabinShell()
    // Each resort paints its cabins its own colour, with every fourth one in a second livery.
    const [base,accent]=liveries[c.m.id]||liveries.vento
    this.paint=Array.from({length:cabins},(_,i)=>new T.Color(i%4===3?accent:base))
    this.cabins=new T.InstancedMesh(this.shell,cabinPaint(),cabins)
    this.cabins.instanceColor=new T.InstancedBufferAttribute(new Float32Array(cabins*3),3).setUsage(T.DynamicDrawUsage)
    this.cabins.instanceMatrix.setUsage(T.DynamicDrawUsage)
    // Culled cabin by cabin in draw(), against the frame's own camera.
    this.cabins.frustumCulled=false
    this.cabins.castShadow=false
    this.root.add(this.cabins)
    this.o=new T.Object3D()
    this.st={}
    this.air={}
    this.reach=1e9
    // Every cabin placed by update(): its matrix and the middle of its body.
    this.placed=new Float32Array(cabins*16)
    this.middle=new Float32Array(cabins*3)
    this.which=new Uint8Array(cabins)
    this.n=0
    this.ball=new T.Sphere(new T.Vector3(),2.3)
  }
  // Level 0 draws only the cabins near the camera.
  setDetail(level){this.reach=level>0?1e9:120}
  // Only the cabins the camera sees (`seen`, a frustum; null: all of them).
  // Chairlift.draw calls this from the scene's draw hook each frame.
  draw(seen){
    if(!this.root.visible)return
    const m=this.cabins,ball=this.ball
    let k=0
    for(let i=0;i<this.n;i++){
      if(seen&&!seen.intersectsSphere(ball.set(ball.center.fromArray(this.middle,i*3),2.3)))continue
      m.instanceMatrix.array.set(this.placed.subarray(i*16,i*16+16),k*16)
      m.setColorAt(k,this.paint[this.which[i]])
      k++
    }
    m.count=k
    m.instanceMatrix.needsUpdate=m.instanceColor.needsUpdate=true
  }
  // Every cabin at the lift clock `time`; `hide` is the one the player rides (drawn from inside).
  update(time,d,air=time,hide=-1){
    const line=this.line,c=this.course,o=this.o,st=this.st
    this.root.visible=d<line.M.d+260&&d>-60
    if(!this.root.visible)return
    let k=0
    for(let i=0;i<cabins;i++){
      if(i===hide)continue
      const tau=time+i*line.interval
      cabinAt(line,tau,st)
      const p=line.at(st.s,st.l)
      if(abs(p.d-d)>this.reach)continue
      const yaw=heading(line,tau)
      // Off a tower's sheaves a cabin rocks fore and aft; a crosswind leans it.
      let past=99
      if(st.station==null)for(const t of line.towers){const e=(st.s-t.s)*-Math.sign(st.l);if(e>=0)past=min(past,e)}
      const rock=.05*Math.exp(-past/14)*sin(past*.36)
      const w=c.wind.sample(air,p.x,-p.d,1,this.air),cross=w.x*cos(yaw)-w.z*sin(yaw)
      const lean=st.station==null?clamp(.0011*w.speed*w.speed,0,.09)*cross+.012*sin(1.9*time+i):0
      o.position.set(p.x,st.y,-p.d)
      o.rotation.set(rock+.008*sin(1.7*time+i*1.3),yaw,lean,'YXZ')
      o.updateMatrix()
      o.matrix.toArray(this.placed,k*16)
      this.middle[k*3]=p.x;this.middle[k*3+1]=st.y-2.1;this.middle[k*3+2]=-p.d
      this.which[k]=i
      k++
    }
    this.n=k
    this.draw(null)
  }
  dispose(){this.shell.dispose();disposeTree(this.root)}
}

// Inside the cabin: the lower panels, the frames between the windows,
// two benches facing each other, the ceiling with a skylight to the
// hanger and grip above, the doors that slide open, glass all round, and
// the rider sitting on the front bench looking back down the line.
function interior(rider){
  const root=new T.Group(),b=new Parts(),{pants,deck}=rider.colors
  const wall='#cfd6dc',trim='#9aa7b2',cushion='#2b5f86',fl='#2c3138',E=.93
  b.block(fl,0,-3.1,0,1.8,.06,1.8)
  for(const s of [-1,1]){
    // Panels under the windows, front/back and the side opposite the doors.
    b.block(wall,0,-2.86,s*E,1.84,.5,.04).block(trim,0,-2.6,s*(E-.03),1.84,.05,.1)
    b.block(wall,0,-1.38,s*E,1.84,.22,.04).block(wall,s*E,-1.38,0,.04,.22,1.84)
    // Corner pillars and the middle frame of each face.
    for(const t of [-1,1])b.block(trim,s*.9,-2.05,t*.9,.07,1.2,.07)
    b.block(trim,0,-2.05,s*.92,.05,1.1,.05)
    // Benches across the front and back, with a backrest under the window.
    b.block(seat,0,-2.85,s*.7,1.7,.48,.38).block(cushion,0,-2.58,s*.7,1.68,.09,.4,.03).block(cushion,0,-2.4,s*.86,1.68,.3,.08,.03)
  }
  b.block(wall,-E,-2.86,0,.04,.5,1.84).block(trim,-E+.03,-2.6,0,.1,.05,1.84).block(trim,-.92,-2.05,0,.05,1.1,.05)
  b.block(trim,E-.03,-2.6,0,.1,.05,1.84)
  // Ceiling round a skylight, a grab rail and the light strip.
  for(const s of [-1,1])b.block(wall,s*.6,-1.29,0,.66,.04,1.84).block(wall,0,-1.29,s*.6,.54,.04,.66)
  b.block(zinc,0,-1.42,.3,1.2,.03,.03).block('#fff6d8',0,-1.32,-.5,.9,.02,.08)
  // A route card by the door and the cabin number.
  b.block('#f6f8fb',.91,-1.62,.78,.02,.14,.11).block(red,.9,-1.57,.78,.02,.03,.1)
  // Above the roof: the hanger and the grip on the rope, seen through the skylight.
  b.bar(iron,.041,[.12,-.05,0],[.12,-.76,0]).bar(iron,.05,[.12,-.76,0],[0,-1.19,0]).block(iron,0,0,0,.38,.18,.42).block(slate,0,-1.2,0,1.0,.06,1.0)
  // Your legs and boots off the front bench; your skis or board in the rack outside.
  for(const s of [-1,1]){
    const x=-.3+s*.13
    b.bar(pants,.075,[x,-2.52,.62],[x,-2.56,.2]).bar(pants,.065,[x,-2.56,.2],[x,-3.0,.12]).block('#1c1f24',x,-3.0,.02,.13,.16,.32)
    if(!rider.board)b.block(deck,-1.02,-2.4,s*.74,.025,1.7,.075)
  }
  if(rider.board)b.block(deck,-1.03,-2.3,-.66,.03,1.6,.28,.08)
  const opaque=new T.Mesh(b.geo(),new T.MeshLambertMaterial({vertexColors:true}))
  // Glass: every pane is one plane, faintly blue, catching the sun.
  const panes=new Parts()
  for(const s of [-1,1])panes.block('#bcd8ea',0,-2.05,s*.955,1.8,1.12,.01)
  panes.block('#bcd8ea',-.955,-2.05,0,.01,1.12,1.8)
  panes.block('#bcd8ea',0,-1.28,0,.54,.01,.54)
  const glassMat=new T.MeshPhongMaterial({vertexColors:true,transparent:true,opacity:.13,shininess:90,specular:new T.Color('#ffffff'),depthWrite:false,side:T.DoubleSide})
  const pane=new T.Mesh(panes.geo(),glassMat)
  pane.renderOrder=6
  // The doors: two leaves on the +x side that slide apart.
  const leaf=new Parts().block(red,0,-2.82,0,.045,.56,.45,.02).block(wall,-.03,-2.82,0,.02,.5,.42).block(trim,0,-2.05,-.215,.05,1.1,.03).block(zinc,-.04,-2.25,.2,.03,.2,.03).geo()
  const leafGlass=new Parts().block('#bcd8ea',0,-2.05,0,.01,1.08,.42).geo()
  const leaves=[-1,1].map(s=>{
    const g=group(root,.955,0,s*.225)
    g.add(new T.Mesh(leaf,opaque.material),new T.Mesh(leafGlass,glassMat))
    if(s<0)g.scale.z=-1
    return g
  })
  root.add(opaque,pane)
  root.traverse(o=>{if(o.isMesh)o.castShadow=o.receiveShadow=false})
  return {root,leaves}
}

// The rider's look round the cabin: drag on the picture, the arrow keys
// or a gamepad's right stick. Installed once per world; read only while
// the gondola is being ridden.
function looking(world){
  if(world.gondolaLook)return world.gondolaLook
  const look=world.gondolaLook={yaw:0,pitch:0,idle:9,keys:new Set()}
  const on=()=>world.mode==='lift'&&world.liftRide==='gondola'&&!world.boarding?.m
  let p=null
  addEventListener('pointerdown',e=>{if(!on()||e.button>0||e.target.closest?.('button,[data-do],a,input,select'))return;p={id:e.pointerId,x:e.clientX,y:e.clientY}})
  addEventListener('pointermove',e=>{
    if(!p||p.id!==e.pointerId||!on())return
    const k=2.6/max(320,world.height||innerHeight)
    look.yaw+=(e.clientX-p.x)*k;look.pitch+=(e.clientY-p.y)*k*.8;look.idle=0
    p.x=e.clientX;p.y=e.clientY
  })
  for(const ev of ['pointerup','pointercancel'])addEventListener(ev,e=>{if(p?.id===e.pointerId)p=null})
  addEventListener('keydown',e=>{if(on()&&e.key.startsWith('Arrow')){look.keys.add(e.key);e.preventDefault()}})
  addEventListener('keyup',e=>look.keys.delete(e.key))
  addEventListener('blur',()=>look.keys.clear())
  return look
}
function steerLook(look,dt){
  const k=look.keys,pad=navigator.getGamepads?.()?.find(g=>g?.connected)
  let x=(k.has('ArrowLeft')?-1:0)+(k.has('ArrowRight')?1:0),y=(k.has('ArrowUp')?-1:0)+(k.has('ArrowDown')?1:0)
  if(pad){const ax=pad.axes[2]||0,ay=pad.axes[3]||0;if(abs(ax)>.18)x+=ax;if(abs(ay)>.18)y+=ay}
  if(x||y){look.yaw+=x*1.3*dt;look.pitch+=y*.9*dt;look.idle=0}
  look.idle+=dt
  // Left alone for a while, the gaze drifts back to the view down the line.
  if(look.idle>4){look.yaw=damp(look.yaw,0,.6,dt);look.pitch=damp(look.pitch,0,.6,dt)}
  look.yaw=clamp(look.yaw,-1.9,1.9);look.pitch=clamp(look.pitch,-.55,.4)
}

// Up the top section in a cabin, at the rope's own speed: out of the mid
// station past the platform as the doors close, onto the rope, over the
// towers and into the top station, where it slows and the doors open.
export function gondolaRide(world,dt){
  const c=world.c,cam=world.camera,time=world.time,chairs=world.lift.chairs
  const lift=chairs.gondola??=new GondolaLift(world.scene,c)
  const line=lift.line,look=looking(world)
  if(world.liftSeat==null){
    world.liftSeat=0
    world.gondola={tau:line.ride.from,swing:0,spin:0,lean:0,tilt:0,last:null}
  }
  const g=world.gondola
  world.wind=(world.wind||0)+dt
  g.tau=min(line.ride.to,g.tau+dt)
  world.liftDone=g.tau>=line.ride.to
  const st=cabinAt(line,g.tau,{}),p=line.at(st.s,st.l),d=p.d,yaw=heading(line,g.tau)
  const y=st.y,below=c.heightAt(p.x,d),r={...world.idle,d,x:p.x,y:below,ground:below,speed:0,jump:9}
  world.field.update(d-70)
  world.scenery.update(d-70,false,world.wind,world.quality)
  world.sky.update(time,r,false)
  world.lift.update(time,d,world.wind)
  lift.update(g.tau,d,world.wind,0)
  world.rider.root.visible=false
  // The cabin hangs 2.3 m under its grip: a pendulum near 2 rad/s. Speeding
  // up or slowing swings it fore and aft, running over a tower's sheaves
  // kicks it, and a crosswind leans it and sets it rocking. In a station
  // the rails hold it.
  const w=c.wind.sample(world.wind,p.x,-p.d,c.exposure(d),{}),cross=w.x*cos(yaw)-w.z*sin(yaw)
  const held=st.station!=null,damping=held?3.5:.22,wn=2.07
  for(const t of line.towers)if(g.last!=null&&(g.last-t.s)*(st.s-t.s)<0)g.spin+=.075
  g.last=st.s
  for(let left=dt;left>1e-6;left-=1/120){
    const h=min(left,1/120)
    g.spin+=(-wn*wn*g.swing-damping*g.spin+st.a/2.3)*h;g.swing+=g.spin*h
    g.tilt+=(-wn*wn*g.lean-damping*g.tilt+(held?0:(.0016*w.speed*w.speed*cross+.25*(w.gust-.5)*sin(time*1.1))))*h;g.lean+=g.tilt*h
  }
  if(!world.cabin||world.cabinFor!==world.rider){
    world.cabin?.removeFromParent()
    if(world.cabinParts)disposeTree(world.cabinParts.root)
    world.cabinParts=interior(world.rider)
    world.cabin=world.cabinParts.root
    world.scene.add(world.cabin)
    world.cabinFor=world.rider
  }
  const cab=world.cabin
  cab.visible=true
  cab.position.set(p.x,y,-p.d)
  cab.rotation.set(g.swing,yaw,g.lean,'YXZ')
  cab.updateMatrixWorld()
  const open=st.doors
  for(const [i,l] of world.cabinParts.leaves.entries())l.position.z=(i?1:-1)*(.225+.42*open)
  // Seated on the front bench, eyes about at the window rail, looking back
  // down the line and a little toward the piste.
  steerLook(look,dt)
  const eye=vec(-.3,-1.78,.46).applyMatrix4(cab.matrixWorld)
  cam.position.copy(eye)
  const q=new T.Quaternion().setFromEuler(new T.Euler(-.3-look.pitch,-.95-look.yaw,0,'YXZ'))
  cam.quaternion.copy(cab.quaternion).multiply(q)
  cam.fov=64
  world.present(dt,false,r,false)
}
