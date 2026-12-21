// Moving resort life: skiers and boarders making their own turns, a ski
// school snake on the green runs, people resting at the piste side, the
// drag-lift queue shuffling forward onto the hangers, lifties and a walker
// carrying skis. Positions are a pure function of course and time, so they
// are seeded, testable and the same for everyone.
//
// Cheap on purpose: three small block figures (a few hundred triangles),
// one instanced mesh each, a hard cap on how many are drawn at each detail
// level, and the colours of each person come from a 16-colour palette in
// the vertex shader rather than from more geometry or textures.
//
// The skiers on the piste also answer the rider (heed, knock, further
// down): they hold a line and move over for someone closing on them, and
// one who is run into falls and gets up by crash.js, as the player does.
// That is the only state here, kept per course, stepped from the rider's
// own physics tick by the run clock; with nobody near, everyone is exactly
// where place() says.
import * as T from 'three'
import {contact} from './solids.js'
import * as crash from './crash.js'
import {figure,batch,person,flush} from './crowd-rig.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {PI} from './mesh.js'
import {random,clamp,smooth,mix} from './trails.js'
import {cable,dragLine,dragMaze,dragStep,operatorHut} from './chairlift.js'

// Parts painted in these exact colours take each person's own colours.
export const keys={jacket:'#ff0000',pants:'#00ff00',gear:'#0000ff',helmet:'#00ffff',prop:'#ff00ff',skin:'#ffff00',dark:'#000000',ski:'#ffffff'}
export const palette=['#d8322a','#1f5fbf','#f0b323','#2a7d6f','#e86f2c','#7d4dc2','#ff4f6d','#33c1d6','#5b8f2a','#f2f2f2',
  '#d42a22','#dbef53','#1c2230','#2f3a2c','#3b3f46','#121212']
export const SCHOOL=10,HIVIS=11
export const jackets=[0,1,2,3,4,5,6,7,8,9],pantsOf=[12,13,14,15,12,14],kids=[2,7,4,8,6,0,1]
// Modes where the public shares the piste. Timed runs are closed courses:
// people watch from behind the netting instead.
export const openModes=['free','bumps']
// Drawn people per pose (ski, board, walk) at detail 0, 1 and 2: the hard cap.
export const caps=[[7,2,5],[16,5,9],[26,8,14]]

// One material for every person: the vertex shader swaps the key colours
// for palette colours from the instance's `look` (jacket, gear, pants,
// shown parts). Bits 1, 2, 4 of look.w keep the figures sitting left,
// middle and right of a chair; bit 8 keeps carried props. Vertex shader
// only, so precision is highp on every phone.
const head=`attribute vec4 look;
uniform vec3 folkPalette[16];
float folkOn(vec3 k,float x){
  // Only key-coloured vertices (each channel 0 or 1) belong to a person.
  if(any(greaterThan(abs(k-floor(k+.5)),vec3(.01))))return 1.;
  int m=int(look.w+.5),s=x<-.33?0:x<.42?1:2;
  float on=float((m>>s)&1);
  if(k.r>.99&&k.b>.99&&k.g<.01&&(m&8)==0)on=0.;
  return on;
}
`
const tint=`vec3 folkTint(vec3 k,vec3 c){
  if(k.r>.99&&k.g<.01&&k.b<.01)return folkPalette[int(look.x+.5)];
  if(k.r<.01&&k.g>.99&&k.b<.01)return folkPalette[int(look.z+.5)];
  if(k.r<.01&&k.g<.01&&k.b>.99)return folkPalette[int(look.y+.5)];
  if(k.r<.01&&k.g>.99&&k.b>.99)return folkPalette[(int(look.y+.5)+7)&15];
  if(k.r>.99&&k.g<.01&&k.b>.99)return folkPalette[(int(look.y+.5)+3)&15];
  if(k.r>.99&&k.g>.99&&k.b<.01)return vec3(.694,.361,.212);
  if(k.r>.99&&k.g>.99&&k.b>.99)return vec3(.708,.862,.087);
  if(k.r<.01&&k.g<.01&&k.b<.01)return vec3(.012,.014,.018);
  return c;
}
`
export function folkMaterials(){
  const colors={value:palette.map(h=>new T.Color(h))}
  const mat=new T.MeshLambertMaterial({vertexColors:true})
  mat.onBeforeCompile=s=>{
    s.uniforms.folkPalette=colors
    s.vertexShader=head+tint+s.vertexShader
      .replace('#include <color_vertex>','#include <color_vertex>\n  float folkShow=folkOn(color,position.x);\n  vColor.rgb=folkTint(color,vColor.rgb);')
      .replace('#include <begin_vertex>','#include <begin_vertex>\n  transformed*=folkShow;')
  }
  mat.customProgramCacheKey=()=>'folk'
  // Shadows leave out the empty seats and stowed props too.
  const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking})
  depth.onBeforeCompile=s=>{
    s.vertexShader='#ifndef USE_COLOR\nattribute vec3 color;\n#endif\n'+head+s.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\n  transformed*=folkOn(color,position.x);')
  }
  depth.customProgramCacheKey=()=>'folkdepth'
  return {mat,depth}
}
// An instanced mesh with a per-instance look, drawn only as far as `count`.
export function folkMesh(parent,geo,{mat,depth},cap){
  geo.setAttribute('look',new T.InstancedBufferAttribute(new Float32Array(cap*4),4).setUsage(T.DynamicDrawUsage))
  const m=new T.InstancedMesh(geo,mat,cap)
  m.instanceMatrix.setUsage(T.DynamicDrawUsage)
  m.customDepthMaterial=depth
  m.frustumCulled=false
  m.castShadow=true
  m.count=0
  parent.add(m)
  return m
}

export const skierFigure=()=>figure(0)
export const boarderFigure=()=>figure(1)
export const walkerFigure=()=>figure(2)
// Compact preview for an unanimated chair outside the moving line.
export function passengers(){
  const seats=[-.72,.06,.77].map(x=>{
    const g=figure(3).translate(x,-2.45,0)
    g.deleteAttribute('joint')
    return g
  })
  const all=mergeGeometries(seats)
  seats.forEach(g=>g.dispose())
  return all
}

// ---- where everyone is: pure functions of course and time ----

export const hash=(a,b)=>{const r=random(a*7919+b*104729+13);r();return r()}
// Speed profile over one leg: eases in and out, linear in between.
function ease(u,e=.12){
  const k=1/(2*e*(1-e))
  return u<e?u*u*k/1:u>1-e?1-(1-u)*(1-u)*k:(u-e/2)/(1-e)
}
// Every person the course can show. `tier` is the lowest detail level that
// draws them. Plan once per course; place() is called per frame. After dark
// (work.js afterDark: the night grooming job, co-op night shifts) the lifts
// are closed: nobody on the piste, at its side or in the queue, only the
// operator in the hut.
export function folkPlan(c,closed=!!c.m.dark){
  const rng=random(c.seed*13+29),list=[],open=!closed&&openModes.includes(c.mode)
  const top=24,bottom=c.length-18,span=bottom-top,{nodes,side}=cable(c),line=dragLine(c)
  if(open){
    // Singles, pairs and threes, each with their own turn size, rhythm and speed.
    for(let g=0;g<15;g++){
      const size=[1,2,1,3,1,2][g%6],side=rng()<.5?-1:1,board=rng()<.28,af=.05+.07*rng()
      const group={side,af,band:.62+.16*rng(),wave:board?22+18*rng():12+16*rng(),v:5+5*rng(),ride:140+220*rng(),rest:7+9*rng(),d0:rng()*span,phase:rng()}
      for(let m=0;m<size;m++){
        const band=clamp(group.band+(m%2?-.04:.04)*Math.sign(m),.5+af,.9-af)
        list.push({type:'cruise',pose:(m?rng()<.28:board)?'board':'ski',tier:g<4?0:g<10?1:2,...group,band,back:2.4*m,edge:.9-.08*m,
          look:[jackets[Math.floor(rng()*10)],Math.floor(rng()*10),pantsOf[Math.floor(rng()*6)],15],scale:1})
      }
    }
    // A ski school on the green runs: an instructor in school red and five
    // small pupils following in the same tracks.
    if(c.route===0||c.route===4){
      const school={side:rng()<.5?-1:1,af:.1,band:.7,wave:17,v:3.2,ride:170,rest:14,d0:rng()*span,phase:0}
      for(let m=0;m<6;m++)list.push({type:'cruise',pose:'ski',tier:m<3?0:1,...school,lag:m*.65625,back:2.1*m,edge:.9-.045*m,
        look:m?[kids[m%7],Math.floor(rng()*10),pantsOf[m%6],15]:[SCHOOL,9,12,15],scale:m?.62:1})
    }
  }
  // People standing in twos and threes just behind the netting: spectators
  // on a closed course, a rest on an open one.
  for(let d=150+80*rng(),k=0;d<c.length-40;d+=open?330+120*rng():240+80*rng(),k++){
    const side=rng()<.5?-1:1,n=2+(rng()<.4)
    for(let j=0;j<n;j++){
      const dd=d+1.2*j+.3*rng(),x=c.center(dd)+side*(c.half(dd)+2.9+.7*j+.4*rng())
      if(nodes.some(p=>Math.hypot(x-p.x,dd+p.z)<9))continue
      if(line&&dd>line.d0-6&&dd<line.d1+12&&Math.abs(x-line.at(dd))<6)continue
      if(!closed)list.push({type:'stand',pose:'walk',tier:open?1+(k%2):k%3?0:1,x,d:dd,yaw:side>0?-PI/2:PI/2,turn:(rng()-.5)*1.1,
        look:[jackets[Math.floor(rng()*10)],Math.floor(rng()*10),pantsOf[Math.floor(rng()*6)],rng()<.5?15:7],scale:1})
    }
  }
  // Someone walking between the ticket hut and the queue with skis on the
  // shoulder, outside the bottom station on the lift's side (lift-plan.js).
  const low=nodes.at(-1)
  if(!closed)list.push({type:'stroll',pose:'walk',tier:1,a:[low.x+side*4.4,-low.z-2.7],b:[low.x+side*11.8,-low.z-2.7],v:1.1,look:[4,6,13,15],scale:1})
  // The chair's operator at the panel in the hut, watching the gates.
  const hut=operatorHut(c,low)
  list.push({type:'stand',pose:'walk',tier:0,x:hut.x+side*.15,d:hut.d,y:hut.y,yaw:-side*PI/2,turn:0,look:[HIVIS,1,12,7],scale:1})
  if(line&&!closed){
    // Lifties at both ends of the drag lift, and the queue in its maze.
    const {d0,d1,at}=line
    list.push({type:'stand',pose:'walk',tier:0,x:at(d1)+2.6,d:d1+.6,yaw:-PI/2,turn:.3,look:[HIVIS,1,12,7],scale:1})
    list.push({type:'stand',pose:'walk',tier:1,x:at(d0)+2.6,d:d0-1.6,yaw:-PI/2,turn:-.3,look:[HIVIS,1,12,7],scale:1})
    for(let k=0;k<11;k++)list.push({type:'queue',pose:'ski',tier:k<4?0:k<8?1:2,slot:k,scale:1})
  }
  return {list,maze:line&&dragMaze(c,line),line}
}
// What rocks and trees keep clear of (scenery.js, forest.js): the bottom
// station's gates, huts, queue lanes and the walker's path, the drag-lift
// maze, and the people standing at the piste side. Boxes are [x0,x1,d0,d1].
// Always the daytime plan, so a run keeps the same rocks and trees at night.
export function keepClear(c){
  const {nodes,side}=cable(c),low=nodes.at(-1),top=nodes[0],{list,line}=folkPlan(c,false),boxes=[side>0?[low.x-3.5,low.x+14,-low.z-7.5,-low.z+4]:[low.x-14,low.x+3.5,-low.z-7.5,-low.z+4]]
  // The foot of every tower, and the top station's attendant beside it (scenery.js crowdSpots).
  for(const p of nodes)boxes.push([p.x-1.2,p.x+1.2,-p.z-1.2,-p.z+1.2])
  boxes.push([Math.min(top.x,top.x+side*5.6),Math.max(top.x,top.x+side*5.6),-top.z-3.6,-top.z+1.2])
  if(line){const x=line.at(line.d1);boxes.push([x-6,x+4,line.d1-2,line.d1+8])}
  return {boxes,spots:list.filter(a=>a.type==='stand'&&a.y==null).map(({x,d})=>({x,d}))}
}
// Whether a point comes within `m` metres of anything kept clear.
export function kept(keep,x,d,m=0){
  for(const [x0,x1,d0,d1] of keep.boxes)if(x>x0-m&&x<x1+m&&d>d0-m&&d<d1+m)return true
  for(const p of keep.spots)if(Math.hypot(x-p.x,d-p.d)<m+.5)return true
  return false
}
// Where a story scene is staged (scenes.js block()): the group and anyone
// blocked at another spot, with room round them for the camera. The crowd
// keeps out so nobody skis through the cast.
export function sceneZones(lay){
  const {home,marks}=lay,zones=[]
  let r=0
  for(const k of marks)if(k.away)zones.push({x:k.x,d:k.d,r:7});else r=Math.max(r,Math.hypot(k.x-home.x,k.d-home.d))
  zones.push({x:home.x,d:home.d,r:r+7})
  return zones
}
const inside=(zones,x,d)=>zones.some(z=>Math.hypot(x-z.x,d-z.d)<z.r)
// A person's place at time t: {x, d, yaw (0 faces uphill +z... see below), roll, show}.
// Yaw follows three.js: 0 faces +z (uphill), PI faces downhill.
// The skiers on the piste and the walker keep the crowd's own clock, the
// plan's `shift` on (scenery.js Lift sets it on the drawn crowd's plan so
// that, while a run is on, they go by the run clock, as the rider meets
// them). The drag-lift queue keeps to the hangers' clock.
// For a skier also: sway, the metres their own turns have them out to the
// side of the line they keep just now, and v, the pace they make (m/s).
export function place(plan,a,t,c,o={}){
  o.show=true;o.roll=0;o.speed=0;o.s=a.scale||1;o.y=undefined;o.sway=0;o.v=0
  if(a.type==='cruise'||a.type==='stroll')t+=plan.shift||0
  if(a.type==='cruise'){
    const top=24,span=c.length-18-top,rv=a.ride/a.v,cycle=rv+a.rest,n=Math.floor(t/cycle),r=t-n*cycle
    const u=Math.min(1,r/rv)
    const s=along(a,t,span),d=top+s
    // Off to the side for the stop, back into the turns after it.
    const k=r>=rv?1:Math.max(smooth(1-.2,1,u),1-smooth(0,.2,u))
    const at=q=>{
      const w=Math.sin(2*PI*(q/a.wave+a.phase))*(1-k)
      return c.center(q)+a.side*c.half(q)*(mix(a.band,a.edge,k)+a.af*w)
    }
    const x=at(d),dx=at(d+.6)-x,speed=r>=rv?0:a.v*Math.min(1,u/.12,(1-u)/.12+.05)
    o.speed=Math.min(1,speed/4);o.x=x;o.d=d
    const travel=Math.atan2(dx,-.6)
    // Stopped: turned half toward the piste, chatting.
    const rest=a.side>0?-PI/2-.5:PI/2+.5
    o.yaw=k>.999?rest+.25*Math.sin(t*.37+a.d0):travel+(rest-travel)*smooth(.6,1,k)
    // Lean into the turn by the lateral acceleration.
    const curve=(at(d+1.2)-2*x+at(d-1.2))/1.44
    o.roll=clamp(-Math.atan(speed*speed*curve/9.8),-.55,.55)
    o.show=s>8&&s<span-8
    o.k=k
    o.sway=a.side*c.half(d)*a.af*Math.sin(2*PI*(d/a.wave+a.phase))*(1-k)
    o.v=speed
  }else if(a.type==='stand'){
    o.x=a.x;o.d=a.d;o.y=a.y;o.yaw=a.yaw+a.turn+.18*Math.sin(t*.29+a.x)
  }else if(a.type==='stroll'){
    // There and back with a pause at each end.
    const L=Math.hypot(a.b[0]-a.a[0],a.b[1]-a.a[1]),leg=L/a.v,cycle=2*leg+6,r=t%cycle
    const q=r<leg?r/leg:r<leg+3?1:r<2*leg+3?1-(r-leg-3)/leg:0
    o.speed=r<leg||r>=leg+3&&r<2*leg+3?1:0;o.x=mix(a.a[0],a.b[0],q);o.d=mix(a.a[1],a.b[1],q)
    const dir=r<leg+3?1:-1
    o.yaw=Math.atan2(dir*(a.b[0]-a.a[0]),-dir*(a.b[1]-a.a[1]))
  }else if(a.type==='queue'){
    // The queue moves up one place (two for a T-bar) each time someone takes a hanger.
    const {maze,line}=plan,{step,per}=dragStep(c,line),k=Math.floor(t/step),f=t/step-k
    const boarded=j=>per*(j-Math.floor((j+1)/3))
    const B=boarded(k),jump=B-boarded(k-1),slot=a.slot+jump*(1-smooth(0,.45,f))
    const p=walk(maze.path,slot*1.05)
    o.x=p.x;o.d=p.d;o.yaw=p.yaw
    const id=a.slot+B
    a.look=a.look||[0,0,0,0]
    a.look[0]=jackets[Math.floor(hash(id,1)*10)];a.look[1]=Math.floor(hash(id,2)*10);a.look[2]=pantsOf[Math.floor(hash(id,3)*6)];a.look[3]=15
    o.s=hash(id,4)<.18?.66:1
  }
  // Resolve against the same objects for both rendering and rider contact.
  if(o.show&&a.type!=='stand'&&c.solids?.length)clearPath(o,c.solids)
  return o
}
export function clearPath(o,all){
  const radius=.43*o.s,range=(all.reach||6)+radius+1
  let l=0,h=all.length
  while(l<h){
    const m=(l+h)>>1
    if(all[m].d<o.d-range)l=m+1
    else h=m
  }
  for(let pass=0;pass<3;pass++){
    let moved=false
    for(let j=l;j<all.length&&all[j].d<=o.d+range;j++){
      const item=all[j]
      if(item.kind==='person'||Math.abs(item.x-o.x)>item.R+radius)continue
      const k=contact(item,o.x,o.d,radius)
      if(!k)continue
      o.x+=k.nx*(k.pen+.001)
      o.d+=k.nd*(k.pen+.001)
      moved=true
    }
    if(!moved)break
  }
  return o
}
// How far down from the top of the cruising band a skier is at time t:
// a few sums, so anyone far off is passed over before place().
function along(a,t,span){
  const rv=a.ride/a.v,cycle=rv+a.rest,n=Math.floor(t/cycle),u=Math.min(1,(t-n*cycle)/rv)
  return ((a.d0+n*a.ride+a.ride*ease(u)-a.back)%span+span)%span
}
// Whether a person can be anywhere near d0..d1 (m metres either side) at
// time t without placing them: a skier by along(), the queue and the
// walker by the stretch of hill they keep to.
function nearby(plan,a,t,c,d0,d1,m){
  if(a.type==='cruise'){const d=24+along(a,t+(plan.shift||0),c.length-42);return d>=d0-m&&d<=d1+m}
  if(a.type==='stand')return a.d>=d0-m&&a.d<=d1+m
  const [lo,hi]=a.range??=a.type==='stroll'?[Math.min(a.a[1],a.b[1]),Math.max(a.a[1],a.b[1])]:
    plan.maze?plan.maze.path.reduce(([l,h],p)=>[Math.min(l,p[1]),Math.max(h,p[1])],[Infinity,-Infinity]):[-Infinity,Infinity]
  return hi>=d0-m&&lo<=d1+m
}
// Everyone on the hill between d0 and d1 at time t, at detail `level`
// (2: everyone), the skiers and the walker `shift` s on (place()): [{x, d,
// s, i}]. The same plan and place() as Crowd, kept per course, for the
// rider to bump into (solids.js). Crowd draws everyone this near the
// camera at every detail, so what can be hit is the same on every device
// and always drawn. Someone the rider has disturbed (heed, below) also has
// vx, vd (m/s), down and r.
const plans=new WeakMap(),spot={},found=[]
export function folkAt(c,t,d0,d1,level=2,shift=0){
  let plan=plans.get(c)
  if(!plan)plans.set(c,plan=folkPlan(c))
  plan.shift=shift
  found.length=0
  const list=plan.list,m=moods.get(c),by=m&&m.live.length&&Math.abs(t+shift-onHill-m.clock)<1e-6?m.by:null
  for(let i=0;i<list.length;i++){
    const a=list[i],e=by&&by.get(i)
    // Anyone who has moved over for the rider or been knocked down is as
    // heed left them this tick, with their velocity (and, lying in the
    // snow, the middle of the body and its radius).
    if(e){
      if(a.tier<=level&&e.bd>=d0&&e.bd<=d1)found.push({x:e.bx,d:e.bd,s:e.s,i,vx:e.vx,vd:e.vd,down:e.down,r:e.r})
      continue
    }
    if(a.tier>level||!nearby(plan,a,t,c,d0,d1,1))continue
    const q=place(plan,a,t,c,spot)
    if(q.show&&q.d>=d0&&q.d<=d1)found.push({x:q.x,d:q.d,s:q.s,i})
  }
  return found
}
// Where the skiers' clock stands as a run starts: well into the day, so the
// groups are spread through their rides, not all pushing off together.
export const onHill=600

// ---- how the skiers on the piste answer the rider ----
//
// Everything above is a pure function of time. This is the one piece of
// state: per course, a few skiers at a time, keyed by their place in the
// plan's list. scenery.js Lift calls heed(c,run,rider) from the rider's
// own physics tick (solids.js asks who is near), so it steps at 120 Hz by
// the run clock: no frame time, no Math.random, the same every attempt.
// folkAt and Crowd read what heed left, so who is drawn is who is hit.
export const manners={
  see:45,        // m: how far below the rider a skier can be and still hear them coming
  ahead:25,      // m: and how far above a slow rider a skier looks down the hill
  closing:3,     // m/s: nobody moves over for less than this
  soon:3,        // s: nor for a rider who is further off than this
  wide:3.5,      // m: nor if the rider's line passes further off than this
  keep:2,        // m: the room between centres a skier wants from the rider's line
  room:1.4,      // m: the most they move over from the line they were on for a rider coming from behind
  round:2.4,     // m: and the most they go round a slow rider below them (theirs to avoid: they can see them)
  firm:2.5,      // 1/s: how firmly they take the new line (the sideways speed they want is this times how far off it they are)
  over:1.5,      // m/s: the fastest they move over
  push:2.5,      // m/s2: the hardest they push sideways to get there
  check:5,       // m/s2: the hardest they check a sideways swing they already have
  calm:1,        // s after the rider is no longer a threat before they go back to their own turns
  back:1.6,      // 1/s: how firmly they come back to their planned line
  edge:.93,      // share of the half width nobody is moved beyond
  down:4,        // m/s closing: from this a skier who is hit goes down; under it they stumble
  thrown:7,      // m/s closing: from behind at this they go forward over the ski fronts; under it they sit back
  fast:12,       // m/s: the most a skier slides off at (under crash.js values.release: the skis stay on)
  stumble:.6,    // s a skier who was only bumped has the arms out
  shove:.4,      // share of the closing speed a bump pushes them aside at
  lie:[1.6,1.2], // s lying still before they start to get up: least and spread (nobody presses for them)
  away:2,        // s from standing to their own pace again
  catchUp:.15,   // share faster (or slower) than planned they ski until they are back on their own clock
  body:.5        // m: the radius a body lying in the snow is hit at (times their size), about its middle
}
const moods=new WeakMap(),idle={steer:0,brake:false,tuck:false,jump:false},press={steer:0,brake:false,tuck:false,jump:true},nobody=()=>{},spot2={}
const {abs,sin,cos,atan,atan2,hypot,min,max,sign,exp}=Math
const wrap=a=>((a+PI)%(2*PI)+2*PI)%(2*PI)-PI
function moodOf(c){
  let m=moods.get(c)
  if(!m)moods.set(c,m={clock:-9,by:new Map(),live:[]})
  return m
}
// Everyone on this course who is off their plan just now, as heed left
// them (tests, and anything that wants to look): [{i, x, d, yaw, roll,
// speed, vx, vd, off, lag, hold, down, phase, pose}]. Read only.
export const moved=c=>moods.get(c)?.live||[]
// One tick of the crowd's answer to this rider, at run time `run` (the
// rider's r.time). Steps everyone who is off their plan from the last
// call's clock to this one (not at all if this is the same tick again),
// then looks at who should answer this rider now. A clock that went back,
// or on by more than half a second, is a new run: everyone is on plan.
export function heed(c,run,r){
  let plan=plans.get(c)
  if(!plan)plans.set(c,plan=folkPlan(c))
  const m=moodOf(c),T=run+onHill,list=plan.list,was=plan.shift
  let dt=run-m.clock
  if(dt<0||dt>.5){m.by.clear();m.live.length=0;dt=0}
  m.clock=run
  plan.shift=0
  const live=m.live
  if(dt>0)for(let j=live.length-1;j>=0;j--){
    const e=live[j]
    if(advance(c,plan,e,T,dt)){m.by.delete(e.i);live.splice(j,1)}
  }
  if(r&&!r.ended)for(let i=0;i<list.length;i++){
    const a=list[i]
    if(a.type!=='cruise')continue
    let e=m.by.get(i)
    if(!e){
      if(!nearby(plan,a,T,c,r.d-manners.ahead,r.d+manners.see,2))continue
      const q=place(plan,a,T,c,spot)
      if(!q.show)continue
      // Anyone within reach has a velocity for the rider to meet
      // (solids.js); anyone the two are closing on is watched.
      const gap=q.d-r.d
      if(!(abs(gap)<3&&abs(q.x-r.x)<3)&&!(q.k<.5&&closing(gap,r.speed*cos(r.yaw)-1.14*q.v)))continue
      e=enter(c,plan,i,a,q,T,dt||1/120)
      m.by.set(i,e);live.push(e)
    }
    notice(c,e,r,T)
  }
  plan.shift=was
}
// A skier leaves their plan: as they are this tick, with last tick's place
// for their velocity.
function enter(c,plan,i,a,q,T,dt){
  const e={i,a,s:q.s,lag:0,rate:1,off:0,voff:0,od:0,vod:0,y:q.sway,vy:0,xc:q.x-q.sway,k:q.k,psway:q.sway,acc:0,
    hold:false,side:0,goal:0,from:0,till:-1,seen:-9,stun:0,turn:0,f:null,rest:0,stay:false,
    x:q.x,d:q.d,yaw:q.yaw,roll:q.roll,speed:q.speed,vx:0,vd:0,bx:q.x,bd:q.d,down:false,r:undefined,phase:'',
    pose:[0,0,0,0],lay:0,lift:0,at:T}
  const p=place(plan,a,T-dt,c,spot2)
  e.vx=(q.x-p.x)/dt;e.vd=(q.d-p.d)/dt
  e.vy=(q.sway-p.sway)/dt
  return e
}
// Whether this rider is a threat to this skier, and what they do about it:
// stop their own turns and hold a line (e.hold), and ease that line away
// from where the rider will pass (e.goal, m from the middle of their own
// turns), by no more than manners.room (manners.round when it is they who
// come down on a slow rider), never back toward the rider and never
// across the rider's line. The side is chosen once.
// The rider gains on a skier `gap` m below them at w m/s (or, both
// negative, the skier gains on a slow rider below): near enough and soon
// enough to matter.
const closing=(gap,w)=>abs(gap)>=.3&&gap*w>0&&abs(w)>=manners.closing&&abs(gap)<=(gap>0?manners.see:manners.ahead)&&gap/w<=manners.soon
function notice(c,e,r,T){
  const gap=e.d-r.d
  if(abs(gap)<3&&abs(e.x-r.x)<3)e.seen=T
  if(e.f||e.stay||e.k>=.5)return
  const w=r.speed*cos(r.yaw)-e.vd
  if(!closing(gap,w))return
  e.seen=T
  const tau=gap/w
  // Where the rider crosses their height, as far as anyone can tell: as far
  // from the middle of the run as now (a rider follows the piste) but for
  // the sideways run of the next second; in metres from the middle of
  // their own turns where the two will be level, as e.goal is.
  const there=e.d+e.vd*tau
  const line=r.x-c.center(r.d)+sin(r.yaw)*r.speed*min(tau,1)-(e.xc-c.center(e.d))*c.half(there)/c.half(e.d)
  // Where they will be themselves: the line they hold, or would if they held now.
  const me=e.hold?e.goal:e.y+e.vy/manners.firm,miss=me-line
  if(abs(miss)>=manners.wide)return
  if(!e.hold){
    e.hold=true;e.from=e.goal=me
    // Away from the rider's line; dead in line, the way they are going
    // already, or else toward the middle of the run.
    e.side=abs(miss)>.25?sign(miss):abs(e.vy)>.3?sign(e.vy):sign(c.center(r.d)-r.x)||1
  }
  if(e.side*miss>-.3){
    const want=line+e.side*manners.keep,room=gap>0?manners.room:manners.round
    e.goal=e.side>0?max(e.goal,min(want,e.from+room)):min(e.goal,max(want,e.from-room))
    const mid=c.center(e.d)-e.xc,half=manners.edge*c.half(e.d)
    e.goal=clamp(e.goal,mid-half,mid+half)
  }
  e.till=T+manners.calm
}
// One tick for a skier who is off their plan. Returns true once they are
// back on it and can be forgotten.
function advance(c,plan,e,T,dt){
  const a=e.a
  e.at=T
  if(e.f)return fallen(c,plan,e,T,dt)
  if(e.stay)return false
  // Their own clock: stood still while they were down, it starts again
  // from a stand and then runs a little fast (or slow) until it is right.
  if(e.lag||e.rate!==1){
    const want=1+clamp(2*manners.catchUp*e.lag,-manners.catchUp,manners.catchUp)
    e.rate=e.rate<want?min(want,e.rate+dt/manners.away):want
    e.lag+=(1-e.rate)*dt
    if(abs(e.lag)<.005&&abs(e.rate-1)<.01){e.lag=0;e.rate=1}
  }
  const q=place(plan,a,T-e.lag,c,spot)
  // At the top or the bottom of their run they are out of sight, as planned.
  if(!q.show)return true
  const sway=q.sway,dsway=(sway-e.psway)/dt
  e.psway=sway;e.k=q.k;e.xc=q.x-sway
  if(e.hold&&T>e.till)e.hold=false
  if(e.hold){
    // Toward the line they hold: a sideways speed that falls away as they
    // near it, reached by a gentle push, or by a firmer check of the swing
    // they had (slowing sideways is the harder of the two).
    const w=manners.firm,want=2*w*(clamp(w*(e.goal-e.y),-manners.over,manners.over)-e.vy),lim=want*e.vy<0?manners.check:manners.push
    e.acc=clamp(want,-lim,lim)
    e.vy+=e.acc*dt;e.y+=e.vy*dt
    e.off=e.y-sway;e.voff=e.vy-dsway
  }else{
    // Back to their own turns: the same rule on what they are off by.
    const w=manners.back,want=2*w*(clamp(-w*e.off,-manners.over,manners.over)-e.voff),lim=want*e.voff<0?manners.check:manners.push
    e.acc=clamp(want,-lim,lim)
    e.voff+=e.acc*dt;e.off+=e.voff*dt
    e.y=sway+e.off;e.vy=dsway+e.voff
  }
  if(e.od||e.vod){
    const w=manners.back
    e.vod+=clamp(-w*w*e.od-2*w*e.vod,-manners.push,manners.push)*dt;e.od+=e.vod*dt
  }
  e.stun=max(0,e.stun-dt)
  e.turn*=exp(-1.5*dt)
  const px=e.x,pd=e.d
  let x=q.x+e.off,d=q.d+e.od
  // On the piste whatever they do, and out of anything solid.
  const mid=c.center(d),half=manners.edge*c.half(d),out=sign(e.off)
  if(out&&(x-mid)*out>half){
    // (No further than the edge; never back past where their plan has them.)
    x=out>0?max(q.x,mid+half):min(q.x,mid-half)
    e.off=x-q.x;e.y=sway+e.off
    if(e.voff*out>0){e.vy-=e.voff;e.voff=0}
  }
  q.x=x;q.d=d
  if((e.off||e.od)&&c.solids?.length)clearPath(q,c.solids)
  e.x=e.bx=q.x;e.d=e.bd=q.d
  e.vx=(e.x-px)/dt;e.vd=(e.d-pd)/dt
  // Facing the way they really go, leaning by how hard they really turn.
  const fast=max(2,1.14*q.v*e.rate)
  e.yaw=q.yaw-(q.v>.5?atan2(e.voff,fast):0)+e.turn
  const lean=clamp(-atan((e.hold?0:Math.tan(-q.roll))+e.acc/9.8),-.55,.55)
  e.roll+=(lean-e.roll)*clamp(dt*8)
  e.speed=q.speed*min(1,e.rate)
  // Bumped: the arms out for a moment.
  const arms=e.stun>0?sin(PI*clamp(e.stun/manners.stumble)):0
  e.pose[0]=arms;e.pose[1]=.1*arms;e.pose[2]=e.pose[3]=0;e.lay=0;e.lift=0;e.down=false;e.r=undefined;e.phase=''
  return !e.hold&&!e.lag&&e.rate===1&&T-e.seen>.3&&e.stun<=0&&abs(e.off)<.02&&abs(e.voff)<.05&&abs(e.od)<.02&&abs(e.turn)<.02
}
// The rider has run into skier i (solids.js meet, through scenery.js Lift):
// n is the way from them to the rider, w the m/s the two closed at. Under
// manners.down a stumble: the arms go out and they are pushed aside. From
// it they go down, by crash.js: a stand-in for physics.js's rider state
// (e.f) is begun here and stepped in fallen(). They slide off with their
// own velocity and half of what the two closed at, the skis stay on
// (never faster than manners.fast, no loose gear, no walk). Returns true
// if there is such a skier.
export function knock(c,i,r,nx,nd,w){
  const e=moods.get(c)?.by.get(i)
  if(!e||e.stay)return false
  if(e.f)return true
  if(w<manners.down){
    e.stun=manners.stumble
    const kick=-nx*w*manners.shove
    e.voff+=kick;e.vy+=kick
    return true
  }
  const ux=e.vx-.5*w*nx,ud=e.vd-.5*w*nd,v=min(hypot(ux,ud),manners.fast)
  // The way they were heading (the rider's sense of a heading: 0 down the hill).
  const h=PI-e.yaw,from=-(nx*sin(h)+nd*cos(h)),right=-(nx*cos(h)-nd*sin(h))
  const board=e.a.pose==='board',yaw=v>.3?atan2(ux,ud):h
  const f=e.f={x:e.x,d:e.d,y:c.heightAt(e.x,e.d),yaw,speed:v,board,falls:i,down:0,downSide:1,contact:true,wobble:0,
    switch:false,ice:0,spin:0,skid:0,turn:0,pitch:0,bank:0,vy:0,struck:-1,crash:null}
  // Struck from behind hard they are thrown forward over the ski fronts,
  // less hard (or from in front) they sit back; from the side they go
  // over onto the hip away from the rider.
  const dir=from>.6?(w>=manners.thrown?'front':'back'):from<-.6?'back':'side'
  crash.begin(f,sign(right)||1,{kind:'person',speed:v,dir})
  f.crash.gear.length=0;f.crash.over=false
  f.wobble=1
  // The figure faced their own way and now slides this way: eased, not jumped.
  e.turn=wrap(e.yaw-(PI-yaw))
  e.hold=false;e.stun=0;e.rest=manners.lie[0]+manners.lie[1]*hash(i,3)
  e.speed=0
  return true
}
// One tick for a skier who is down: crash.js runs them as physics.js runs
// the player (step, the body coming round against its slide, slide on the
// slope under it, then the move), kept on the piste and out of anything
// solid. Nobody presses a control for them: after lying still e.rest s a
// press of jump is fed in, and they get up unhurried (no control is held).
// Their own clock stands still meanwhile (e.lag grows).
function fallen(c,plan,e,T,dt){
  const f=e.f,s=f.crash,board=f.board
  crash.step(f,c,s.phase==='rest'&&s.t>=e.rest?press:idle,dt,nobody,null,false)
  e.lag+=dt
  if(!f.crash)return rejoin(c,plan,e,T,dt)
  f.skid+=(crash.skid(f)-f.skid)*(1-exp(-7.1*dt))
  f.wobble*=exp(-2.3*dt)
  const sy=sin(f.yaw),cy=cos(f.yaw)
  crash.slide(f,f.speed,(c.heightAt(f.x-sy*.45,f.d-cy*.45)-c.heightAt(f.x+sy*.45,f.d+cy*.45))/.9,dt)
  const px=e.x,pd=e.d
  let d=clamp(f.d+cy*f.speed*dt,1,c.length-4)
  const mid=c.center(d),half=max(.5,c.half(d)-.4)
  spot.x=clamp(f.x+sy*f.speed*dt,mid-half,mid+half);spot.d=d;spot.s=e.s
  if(c.solids?.length)clearPath(spot,c.solids)
  f.x=e.x=spot.x;f.d=e.d=spot.d;f.y=c.heightAt(f.x,f.d)
  e.vx=(e.x-px)/dt;e.vd=(e.d-pd)/dt
  e.turn*=exp(-8*dt)
  // A boarder's figure is the mirror of the player's (toes to its left).
  e.yaw=PI-(f.yaw+(board?-1:1)*f.skid)+e.turn
  e.speed=0;e.phase=s.phase
  sprawl(f,e)
  return false
}
// Up again and off: back onto their own plan without a jump. Their clock
// (e.lag) is moved to where the plan has them level with the spot they
// stand on, later or earlier than it stood; what is left sideways (e.off)
// and along the hill (e.od) eases away as they set off from a stand.
function rejoin(c,plan,e,T,dt){
  const f=e.f,a=e.a,span=c.length-42,at=L=>24+along(a,T-L,span)-f.d
  let L0=e.lag,g0=at(L0),L1=L0,hit=false
  const way=g0<0?-1:1
  for(let n=0;n<600&&g0;n++){
    L1=L0+way*.1
    const g1=at(L1)
    // (The bottom of their run comes first: no level spot.)
    if(abs(g1-g0)>40)break
    if(g0*g1<=0){hit=true;break}
    L0=L1;g0=g1
  }
  if(hit){
    for(let n=0;n<24;n++){const L=(L0+L1)/2,g=at(L);if(g*g0<=0)L1=L;else{L0=L;g0=g}}
    e.lag=(L0+L1)/2
  }
  const q=place(plan,a,T-e.lag,c,spot)
  e.f=null;e.down=false;e.r=undefined;e.phase='';e.lay=0;e.lift=0
  e.pose[0]=e.pose[1]=e.pose[2]=e.pose[3]=0
  e.x=e.bx=f.x;e.d=e.bd=f.d;e.vx=e.vd=0
  // Nowhere on their run to rejoin (they slid past the bottom of it): they
  // stand where they got up.
  if(!q.show){e.stay=true;e.yaw=PI-f.yaw;e.roll=0;e.speed=0;return false}
  e.off=f.x-q.x;e.od=f.d-q.d;e.voff=e.vod=0
  e.rate=0;e.hold=false;e.psway=q.sway;e.y=q.sway+e.off;e.vy=0;e.xc=q.x-q.sway;e.k=q.k
  e.turn=wrap(PI-f.yaw-q.yaw);e.yaw=PI-f.yaw;e.roll=0;e.speed=0;e.acc=0
  return false
}
// How a skier who is down is drawn. The crowd's figure has no bones: it
// folds at hip and knee, leans and bends at the hips and throws its arms
// out in the vertex shader (crowd-rig.js `fall`), and lies on a side by
// rolling over whole. Each row is [arms, sit, lean, bend, roll]; bend and
// roll are times the side they went down on (+ their own right). The same
// stations as crash.js pose(), blended on the same clocks.
const stand=[0,0,0,0,0]
export const lying={
  side:{reel:[1,.14,.05,-.15,.32],rest:[.12,.72,-.75,0,1.36],sit:[0,.9,.25,-.62,.75],push:[.15,.45,.8,-.12,.22]},
  back:{reel:[1,.3,-.35,0,0],rest:[.22,1,-1.05,0,.1],sit:[0,.9,.25,-.62,.75],push:[.15,.45,.8,-.12,.22]},
  forward:{reel:[1,.2,.55,0,.1],down:[.25,.6,1.05,0,.35],rest:[.12,.72,-.75,0,1.36],sit:[0,.9,.25,-.62,.75],push:[.15,.45,.8,-.12,.22]},
  // A board: on the knees over the toe edge, or sat behind the heel edge.
  // (The roll is over the toes whichever way they went: not times the side.)
  toe:{reel:[1,.15,.4,0,-.2],rest:[.2,.5,.3,0,-1.1],mid:[.1,.5,.55,0,-.5]},
  heel:{reel:[1,.3,-.3,0,.15],rest:[.35,1,-.45,0,.3],mid:[.1,.6,.5,0,.1]}
}
lying.tumble=lying.side
const row=[0,0,0,0,0],part=[0,0,0,0,0]
const blend=(a,b,t,o)=>{for(let i=0;i<5;i++)o[i]=mix(a[i],b[i],t);return o}
function sprawl(f,e){
  const s=f.crash,board=f.board,k=lying[s.kind]||lying.side,t=s.t,V=crash.values
  switch(s.phase){
    case 'grab':blend(stand,k.reel,.8*smooth(0,s.grab,t),row);break
    case 'fall':{
      const u=clamp(t/V.drop),v=u*u*(3-2*u)*u
      blend(blend(stand,k.reel,.8,part),k.down?blend(k.down,k.rest,smooth(0,1,s.round),row):k.rest,v,row)
      break
    }
    case 'up':{
      const u=clamp(t/s.span)
      if(board){if(u<.5)blend(k.rest,k.mid,smooth(0,.5,u),row);else blend(k.mid,stand,smooth(.5,1,u),row)}
      else if(u<.45)blend(k.rest,k.sit,smooth(0,.34,u),row)
      else if(u<.72)blend(k.sit,k.push,smooth(.45,.72,u),row)
      else blend(k.push,stand,smooth(.72,1,u),row)
      break
    }
    case 'turn':blend(stand,stand,0,row);break
    default:
      if(k.down)blend(k.down,k.rest,smooth(0,1,s.round),row)
      else blend(k.rest,k.rest,0,row)
      if(s.phase==='slide'){
        // The snow knocks a sliding body about, less as it slows.
        const a=clamp(f.speed/9)*smooth(0,.3,t),w=s.age*8.3+s.seed*9
        row[0]+=.25*a*(.5+.5*sin(w*1.6));row[2]+=.09*a*sin(w)
      }
  }
  const o=board?1:s.side>0?1:-1,p=e.pose
  p[0]=row[0];p[1]=row[1];p[2]=row[2];p[3]=row[3]*o
  e.lay=row[4]*o
  // Rolled over, the figure turns about the line between its feet: up by
  // half its width so the lower side lies on the snow, not under it.
  e.lift=.17*e.s*abs(sin(e.lay))
  // What the rider can run into now: the middle of the body where it lies,
  // not the boots. Up the figure from the feet, the way it went over.
  const laid=clamp(row[1]*1.4)*(s.phase==='grab'?0:1)
  const reach=board?0:laid*e.s*.55*sin(e.lay),behind=board?0:laid*e.s*(.3+.35*max(0,-sin(row[2])))*abs(cos(e.lay))
  e.bx=e.x-cos(e.yaw)*reach-sin(e.yaw)*behind
  e.bd=e.d-sin(e.yaw)*reach+cos(e.yaw)*behind
  e.down=laid>.5
  e.r=mix(.3,manners.body,laid)*e.s
  e.roll=e.lay
}
// Within this many metres of the camera everyone is drawn, whatever the
// detail (the cap still holds): anyone the rider can run into is seen.
export const close=40
// Distance q back along a polyline of [x,d] points from its first point.
export function walk(path,q){
  for(let i=1;i<path.length;i++){
    const [ax,ad]=path[i-1],[bx,bd]=path[i],L=Math.hypot(bx-ax,bd-ad)
    if(q<=L||i===path.length-1){
      const t=clamp(q/L)
      // Facing back toward the front of the queue (the first point).
      return {x:mix(ax,bx,t),d:mix(ad,bd,t),yaw:Math.atan2(ax-bx,bd-ad)}
    }
    q-=L
  }
}

// ---- drawing ----
const poses=['ski','board','walk']
// The lines the skiers on the piste leave in the snow: two thin ones for
// skis, one for a board, three scrapes side by side for a body sliding
// with its skis across. One mesh, a ring
// of `cap` flat quads on the snow: when it is full the oldest are written
// over. Laid from where each skier is drawn, a step at a time, so a line
// follows their turns, a move aside and a slide; anything further than 3 m
// in one go (the clock moved, a new run) starts a new line, not a streak.
export const trail={cap:[5000,10000,16000],step:1.5,gap:.12,ski:.07,board:.24,body:.17,lift:.022}
// The snow as it is drawn, not as it is ridden: alpine.js snowChunk lays
// rows 90/102 m apart from d = -28 (90/218 on a mogul field), 22 columns
// (44) either side of the middle of the piste, flat between them. A line
// laid on c.heightAt dips under that wherever the hill curves.
function across(c,x,d){
  const w=c.half(d),m=c.center(d),n=c.moguls?44:22,u=(x-m)/w*n,i=Math.floor(u)
  if(i<-n||i>=n)return c.heightAt(x,d)
  return mix(c.heightAt(m+w*i/n,d),c.heightAt(m+w*(i+1)/n,d),u-i)
}
export function snowAt(c,x,d){
  const step=90/(c.moguls?218:102),v=(d+28)/step,j=Math.floor(v)
  return mix(across(c,x,j*step-28),across(c,x,(j+1)*step-28),v-j)
}
export class Trails{
  constructor(parent,c,cap=trail.cap[2]){
    this.c=c
    this.cap=cap
    this.pos=new T.BufferAttribute(new Float32Array(cap*12),3).setUsage(T.DynamicDrawUsage)
    const index=new Uint32Array(cap*6)
    for(let i=0;i<cap;i++)index.set([4*i,4*i+1,4*i+2,4*i+2,4*i+1,4*i+3],6*i)
    const g=new T.BufferGeometry()
    g.setAttribute('position',this.pos)
    g.setIndex(new T.BufferAttribute(index,1))
    g.setDrawRange(0,0)
    // Shaded snow in a groove: unlit like the rider's own tracks (powder.js).
    const mat=new T.MeshBasicMaterial({color:0x7f93b4,opacity:c.m.snowing?.3:.5,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,side:T.DoubleSide})
    this.mesh=new T.Mesh(g,mat)
    this.mesh.frustumCulled=false
    this.mesh.renderOrder=3
    parent.add(this.mesh)
    // next: the quad written next; count: quads that hold a piece of line;
    // length: metres of line laid since the start (all of it, kept or not).
    // lo..hi: the stretch of the ring written since the GPU last took it
    // (all: the whole ring, once it has wrapped in that time).
    this.next=0;this.count=0;this.length=0;this.lo=-1;this.hi=-1;this.all=false;this.wrote=false;this.sent=false
    this.range={start:0,count:0}
    this.pos.onUpload(()=>{this.sent=true})
    this.by=new Map()
  }
  // Skier i (their place in the plan) is at x, d this frame, at time t.
  // `kind` is 0 on skis (two lines trail.gap either side), 1 on a board
  // (one line), 2 sliding on the snow (three scrapes trail.body apart);
  // s is their size.
  lay(i,x,d,s,kind,t){
    let k=this.by.get(i)
    if(!k)this.by.set(i,k={x,d,nx:0,nd:0,on:false,kind,t})
    const dx=x-k.x,dd=d-k.d,far=Math.hypot(dx,dd)
    if(t<k.t||far>3||kind!==k.kind){k.x=x;k.d=d;k.on=false;k.kind=kind;k.t=t;return}
    k.t=t
    if(far<trail.step)return
    // Across the way they went: the ends of each piece meet the last one's.
    const nx=dd/far,nd=-dx/far
    if(k.on){
      if(kind===1)this.quad(k,x,d,nx,nd,0,trail.board)
      else{
        const gap=(kind?trail.body:trail.gap)*s
        this.quad(k,x,d,nx,nd,-gap,trail.ski*s);this.quad(k,x,d,nx,nd,gap,trail.ski*s)
        if(kind)this.quad(k,x,d,nx,nd,0,trail.ski*s)
      }
      this.length+=far
    }
    k.x=x;k.d=d;k.nx=nx;k.nd=nd;k.on=true
  }
  quad(k,x,d,nx,nd,off,w){
    const p=this.pos.array,c=this.c,j=this.next*12,a=off-w/2,b=off+w/2
    let n=j
    for(let e=0;e<4;e++){
      const far=e>1,o=e%2?b:a,px=far?x+nx*o:k.x+k.nx*o,pd=far?d+nd*o:k.d+k.nd*o
      p[n++]=px;p[n++]=snowAt(c,px,pd)+trail.lift;p[n++]=-pd
    }
    if(this.sent){this.sent=false;this.lo=-1;this.all=false}
    this.wrote=true
    if(this.lo<0)this.lo=this.hi=this.next
    else if(this.next<this.lo)this.all=true
    else this.hi=this.next
    this.next=(this.next+1)%this.cap
    this.count=Math.min(this.cap,this.count+1)
  }
  // Hand what was written to the GPU: only that stretch of the ring, and
  // all of it since the last frame that was really drawn (an update with
  // no picture after it must not lose its pieces).
  flush(){
    if(!this.wrote)return
    this.wrote=false
    const u=this.pos.updateRanges
    u.length=0
    if(!this.all){this.range.start=this.lo*12;this.range.count=(this.hi-this.lo+1)*12;u.push(this.range)}
    this.pos.needsUpdate=true
    this.mesh.geometry.setDrawRange(0,this.count*6)
  }
}
export class Crowd{
  constructor(parent,c){
    this.root=new T.Group()
    parent.add(this.root)
    this.c=c
    this.plan=folkPlan(c)
    this.time=0
    this.trails=new Trails(this.root,c)
    this.meshes=Array.from({length:6},(_,i)=>batch(this.root,i%3,i>=3,caps[2][i%3],palette))
    this.o=new T.Object3D()
    this.ball=new T.Sphere(undefined,2.5)
    this.mats4=[]
    this.near=[]
    this.spot={}
    this.towed=[]
    this.setDetail(1)
  }
  setDetail(level){
    this.level=clamp(level|0,0,2)
    // Small far figures need no shadow on the weakest devices.
    for(const m of this.meshes)m.castShadow=this.level>0
    // Less of everyone's old lines is kept on the weakest devices. (A ring
    // that has already gone round keeps its size: only one that has not
    // can grow again.)
    const tr=this.trails,cap=trail.cap[this.level]
    if(cap<tr.cap||tr.count<tr.cap)tr.cap=cap
    if(tr.next>=tr.cap)tr.next=0
    tr.count=Math.min(tr.count,tr.cap)
  }
  // `riders` are extra people placed by the lifts this frame: [{x,y,d,yaw,pitch,roll,s,look,pose}].
  // `scene` is the layout of a story scene being filmed (cutscene.js), or null.
  update(t,d,riders=[],scene=null){
    this.time=t
    const c=this.c,{list}=this.plan,near=this.near,level=this.level,o=this.o
    if(scene!==this.scene){this.scene=scene;this.zones=scene?sceneZones(scene):null}
    const zones=this.zones
    near.length=0
    // Anyone the rider has disturbed (heed) is drawn as heed left them at
    // the last tick: where they moved over to, or lying where they fell.
    // The crowd's clock is that tick's while a run is on. Once the ticks
    // stop (the finish, a pause) someone who had only moved over skis on
    // by the frame clock with what they were off by; someone down stays down.
    const m=moods.get(c),by=m&&m.live.length?m.by:null,fresh=m&&Math.abs(t+(this.plan.shift||0)-onHill-m.clock)<1e-6
    let i=0,n=-1
    for(const a of list){
      n++
      const e=by&&by.get(n)
      if(!e&&a.tier>level&&!nearby(this.plan,a,t,c,d,d,close))continue
      const q=place(this.plan,a,e?t-e.lag:t,c,this.spot[i++]??={})
      q.i=n;q.fall=null;q.lift=0;q.mark=a.pose==='board'?1:0
      if(e){
        if(fresh||e.f||e.stay){q.x=e.x;q.d=e.d;q.yaw=e.yaw;q.roll=e.roll;q.speed=e.speed;q.show=true}
        else{q.x+=e.off;q.d+=e.od;q.yaw+=e.turn}
        if(e.pose[0]||e.pose[1]||e.pose[2]||e.pose[3]){q.fall=e.pose;q.lift=e.lift}
        if(e.down&&e.phase==='slide')q.mark=2
      }
      if(!q.show)continue
      if(zones&&a.type==='cruise'&&inside(zones,q.x,q.d))continue
      // Further behind the viewer counts more than ahead: the camera looks downhill.
      const k=q.d>=d?q.d-d:(d-q.d)*1.6
      if(k>260)continue
      q.phase=t*(a.type==='stroll'?4.48:a.type==='cruise'?2.42:1.62)+(a.lag!=null?-2.42*a.lag:n*4.13)
      q.build=a.type==='cruise'||a.type==='queue'||a.type==='stroll'?Math.sin(n*78.233+4):0
      q.k=k;q.pose=a.pose;q.look=a.look
      // Every skier on the piste leaves their lines behind them.
      if(a.type==='cruise')this.trails.lay(n,q.x,q.d,q.s,q.mark,t)
      near.push(q)
    }
    this.trails.flush()
    for(const r of riders)if(Math.abs(r.d-d)<260&&!(zones&&inside(zones,r.x,r.d))){r.k=Math.abs(r.d-d)*1.2;near.push(r)}
    near.sort((a,b)=>a.k-b.k)
    // Every candidate's matrix now; the camera picks from them in draw().
    near.forEach((q,j)=>{
      const p=poses.indexOf(q.pose),y=q.y??c.heightAt(q.x,q.d)
      // Skis and boards lie on the slope along the way the person faces.
      let pitch=q.pitch??0
      if(q.y==null&&p<2){
        const fx=Math.sin(q.yaw)*.8,fz=Math.cos(q.yaw)*.8
        pitch=-Math.atan2(c.heightAt(q.x+fx,q.d-fz)-c.heightAt(q.x-fx,q.d+fz),1.6)
      }
      let roll=q.roll||0
      if(q.fall&&q.lift){
        // Lying down they lie on the slope across them too.
        const rx=Math.cos(q.yaw)*.8,rd=Math.sin(q.yaw)*.8
        roll+=Math.atan2(c.heightAt(q.x+rx,q.d+rd)-c.heightAt(q.x-rx,q.d-rd),1.6)*Math.min(1,q.lift/.1)
      }
      o.position.set(q.x,y+(q.lift||0),-q.d)
      o.rotation.set(pitch,q.yaw,roll,'YXZ')
      const size=q.s||1,shape=q.build||0
      o.scale.set(size*(1+.095*shape),size*(1-.062*shape),size)
      o.updateMatrix()
      q.p=p
      q.m=(this.mats4[j]??=new T.Matrix4()).copy(o.matrix)
      q.at=(q.at??new T.Vector3()).set(q.x,y+1,-q.d)
    })
    this.draw(null)
  }
  // Up to the cap of each pose, nearest first, of those the camera sees.
  draw(seen){
    const n=[0,0,0],cap=caps[this.level]
    for(const m of this.meshes)m.count=0
    let budget=[3,7,12][this.level]
    for(const q of this.near){
      const p=q.p
      if(n[p]>=cap[p])continue
      if(seen){this.ball.center.copy(q.at);if(!seen.intersectsSphere(this.ball))continue}
      const distance=this.eye?this.eye.distanceTo(q.at):q.k
      const detailed=budget>0&&distance<[14,29,44][this.level]
      if(detailed)budget--
      person(this.meshes[p+(detailed?3:0)],q.m,q.look,q.phase??this.time,q.speed||0,q.fall?0:q.roll||0,q.s<.8?1:0,q.fall)
      n[p]++
    }
    flush(this.meshes)
    this.drawn=n
  }
}
