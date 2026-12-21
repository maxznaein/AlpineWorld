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
// vx, vd (m/s), down, r and (while they are down) h, how high a grown
// person is as they are now (m; times s for theirs).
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
      if(a.tier<=level&&!e.gone&&e.bd>=d0&&e.bd<=d1)found.push({x:e.bx,d:e.bd,s:e.s,i,vx:e.vx,vd:e.vd,down:e.down,r:e.r,h:e.h})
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
  closing:3,     // m/s: nobody moves over for a rider behind who gains on them by less than this,
  creep:.8,      // m/s: nor round one below whom they gain on by less than this (they can see that one)
  stopping:.95,  // how far into pulling up at the side (place() k) a skier still answers; past it they are as good as stood
  soon:3,        // s: nor for a rider who is further off than this
  wide:3.5,      // m: nor if the rider's line passes further off than this
  keep:2,        // m: the room between centres a skier wants from the rider's line
  room:1.4,      // m: the most they move over from the line they were on for a rider coming from behind
  round:2.4,     // m: and the most they go round a slow rider below them (theirs to avoid: they can see them)
  firm:2.5,      // 1/s: how firmly they take the new line (the sideways speed they want is this times how far off it they are)
  over:1.5,      // m/s: the fastest they move over
  push:2.5,      // m/s2: the hardest they push sideways to get there
  check:5,       // m/s2: the hardest they check a sideways swing they already have, unless their own turns pull harder (swing, below)
  calm:1,        // s after the rider is no longer a threat before they go back to their own turns
  back:1.6,      // 1/s: how firmly they come back to their planned line
  again:1,       // s: the least their own turns take to come back in from nothing (else one turn's length of their run)
  edge:.93,      // share of the half width nobody is moved beyond,
  clear:1,       // m: nor nearer the edge of the piste than this (its poles stand up to 0.44 m inside it)
  berm:1.2,      // m: the last of that a sliding body is slowed over (the soft snow pushed to the side of a piste)
  most:18,       // m/s: the most anyone is ever said to move at (solids.js meets them by their velocity)
  skip:2.5,      // s: the longest the run clock can go on without a tick (rescue.js loads a casualty for 1.9) before it is a new run
  down:4,        // m/s closing: from this a skier who is hit goes down; under it they stumble
  thrown:7,      // m/s closing: from behind at this they go forward over the ski fronts; under it they sit back
  fast:12,       // m/s: the most a skier slides off at (under crash.js values.release: the skis stay on)
  stumble:.6,    // s a skier who was only bumped has the arms out
  shove:.4,      // share of the closing speed a bump pushes them aside at
  lie:[1.6,1.2], // s lying still before they start to get up: least and spread (nobody presses for them)
  away:2,        // s from standing to their own pace again
  catchUp:.15,   // share faster (or slower) than planned they ski until they are back on their own clock
  body:.5,       // m: the radius a body lying in the snow is hit at (times their size), about its middle
  flat:.35,      // s over which someone hit again in the snow goes from how they were to flat
  sight:270      // m: beyond this from the rider nobody is drawn (Crowd: 260 m below, 162 above)
}
const moods=new WeakMap(),idle={steer:0,brake:false,tuck:false,jump:false},press={steer:0,brake:false,tuck:false,jump:true},nobody=()=>{},spot2={},threats=[]
const {abs,sin,cos,atan,atan2,hypot,min,max,sign,exp}=Math
const wrap=a=>((a+PI)%(2*PI)+2*PI)%(2*PI)-PI
function moodOf(c){
  let m=moods.get(c)
  if(!m)moods.set(c,m={clock:-9,by:new Map(),live:[],eye:NaN})
  return m
}
// Everyone on this course who is off their plan just now, as heed left
// them (tests, and anything that wants to look): [{i, x, d, yaw, roll,
// speed, vx, vd, off, lag, hold, down, phase, pose}]. Read only.
export const moved=c=>moods.get(c)?.live||[]
// The furthest from the middle of the piste anyone who is off their plan
// goes, on their feet or sliding on the snow: one line for both, so
// nobody is moved as they change from the one to the other.
const bound=(c,d)=>{const h=c.half(d);return max(.5,min(manners.edge*h,h-manners.clear))}
// One tick of the crowd's answer to this rider, at run time `run` (the
// rider's r.time). Steps everyone who is off their plan from the last
// call's clock to this one (not at all if this is the same tick again),
// then looks at who should answer this rider now. A clock that went back,
// or on by more than manners.skip, is a new run: everyone is on plan. One
// that ran on by less with no tick (rescue.js, loading the sled) is
// stepped through a sixtieth at a time: who was lying there goes on
// getting up.
export function heed(c,run,r){
  let plan=plans.get(c)
  if(!plan)plans.set(c,plan=folkPlan(c))
  const m=moodOf(c),T=run+onHill,list=plan.list,was=plan.shift,live=m.live
  let dt=run-m.clock
  if(dt<0||dt>manners.skip){m.by.clear();live.length=0;dt=0}
  m.clock=run
  if(r)m.eye=r.d
  plan.shift=0
  for(let left=dt;left>1e-9;){
    const h=left>1/60+1e-9?1/60:left
    left-=h
    const at=left>1e-9?T-left:T
    for(let j=live.length-1;j>=0;j--){
      const e=live[j]
      if(advance(c,plan,m,e,at,h)){m.by.delete(e.i);live.splice(j,1)}
    }
  }
  // Who there is to answer: the rider, and anybody lying in the snow or
  // sliding down it (the skiers above can see them as they see a rider
  // who has stopped).
  threats.length=0
  if(r&&!r.ended)threats.push(r)
  for(const e of live)if(e.f&&e.down)threats.push(e.as)
  if(threats.length)for(let i=0;i<list.length;i++){
    const a=list[i]
    if(a.type!=='cruise')continue
    let e=m.by.get(i),q=null
    for(let k=0;k<threats.length&&!e;k++){
      const th=threats[k],mine=th===r
      if(!nearby(plan,a,T,c,th.d-manners.ahead,mine?th.d+manners.see:th.d,2))continue
      q??=place(plan,a,T,c,spot)
      if(!q.show)break
      // Anyone within reach of the rider has a velocity for the rider to
      // meet (solids.js); anyone the two are closing on is watched.
      const gap=q.d-th.d
      if(!(mine&&abs(gap)<3&&abs(q.x-th.x)<3)&&!(q.k<manners.stopping&&closing(gap,th.speed*cos(th.yaw)-1.14*q.v)))continue
      e=enter(c,plan,i,a,q,T)
      m.by.set(i,e);live.push(e)
    }
    if(!e)continue
    if(threats[0]===r&&abs(e.d-r.d)<3&&abs(e.x-r.x)<3){
      e.seen=T
      // Nobody comes back onto a rider who is standing where they would
      // be: what they moved over by is kept (the line held where they are)
      // until the rider has gone.
      if(e.off&&!e.f&&!e.stay&&!e.gone&&r.speed<manners.closing&&hypot(e.x-e.off-r.x,e.d-e.od-r.d)<manners.keep){
        if(!e.hold){e.hold=true;e.who=r;e.side=0;e.from=e.goal=rest(e)}
        e.till=T+manners.calm
      }
    }
    // One thing at a time: whoever they would be level with soonest.
    let who=null,best=Infinity
    for(let k=0;k<threats.length;k++){
      const th=threats[k]
      if(th.e===e)continue
      const t=soon(e,th)
      if(t<best){best=t;who=th}
    }
    if(who)notice(c,plan,e,who,T,best)
  }
  // (Nothing is kept of who was looked at: a rider, a course.)
  threats.length=0
  plan.shift=was
}
// A skier leaves their plan: as they are this tick, with their velocity
// from where the plan had them a tick (1/120 s) before, however long ago
// the last tick was. At the very top of their run there is no before:
// they are going down the hill at their own pace.
const tick=1/120
function enter(c,plan,i,a,q,T){
  const e={i,a,s:q.s,lag:0,rate:1,off:0,voff:0,od:0,vod:0,y:q.sway,vy:0,xc:q.x-q.sway,k:q.k,psway:q.sway,acc:0,
    mid:0,vmid:0,own:1,v:q.v,check:manners.check,proll:q.roll,qx:q.x,
    hold:false,who:null,side:0,goal:0,from:0,till:-1,seen:-9,stun:0,turn:0,f:null,rest:0,stay:false,gone:false,lean:0,out:0,
    x:q.x,d:q.d,yaw:q.yaw,roll:q.roll,speed:q.speed,vx:0,vd:0,bx:q.x,bd:q.d,down:false,r:undefined,h:undefined,phase:'',
    pose:[0,0,0,0],lay:0,lift:0,was:[0,0,0,0,0],ease:0,hits:0,at:T,dx:0,dd:0,dyaw:0,droll:0,as:null}
  // (What the others see of them once they are down: see heed.)
  e.as={x:q.x,d:q.d,speed:0,yaw:0,e}
  e.check=swing(c,e)
  const p=place(plan,a,T-tick,c,spot2)
  if(p.show){went(e,p.x,p.d,tick);e.vy=(q.sway-p.sway)/tick}
  else e.vd=1.14*q.v
  return e
}
// How hard a skier checks a sideways swing they have (m/s2): manners.check,
// or as hard as their own turns pull at their hardest if that is more
// (turns of a.af * half width either side, a.wave m long, at their pace:
// on a wide bowl that is many times manners.check). Checked no harder
// than they turn anyway, a swing ends within half the width of their own
// turns: they finish the turn they are in, and never coast across the
// piste for want of leave to stop.
function swing(c,e){
  const w=2*PI*1.14*e.v/e.a.wave
  return max(manners.check,e.a.af*c.half(e.d)*(1-e.k)*w*w)
}
// Where a skier comes to rest across the piste if they begin to hold a
// line now (m from the middle of their own turns): what the swing they
// have carries them, checked to manners.over at e.check and eased out
// from there (advance).
const rest=e=>{const v=abs(e.vy);return e.y+sign(e.vy)*(min(v,manners.over)/manners.firm+max(0,v*v-manners.over*manners.over)/(2*e.check))}
// Their velocity, for the rider to meet them by (solids.js meet): what
// they moved by this tick. Never more than a skier can do.
function went(e,px,pd,dt){
  let vx=(e.x-px)/dt,vd=(e.d-pd)/dt
  const v=hypot(vx,vd)
  if(v>manners.most){vx*=manners.most/v;vd*=manners.most/v}
  e.vx=vx;e.vd=vd
}
// The rider gains on a skier `gap` m below them at w m/s (or, both
// negative, the skier gains on a slow rider below): near enough and soon
// enough to matter.
const closing=(gap,w)=>abs(gap)>=.3&&gap*w>0&&abs(w)>=(gap>0?manners.closing:manners.creep)&&abs(gap)<=(gap>0?manners.see:manners.ahead)&&gap/w<=manners.soon
// How soon skier e and this rider (or body in the snow) are level, if the
// two are closing and e is skiing: s, or Infinity.
function soon(e,r){
  if(e.f||e.stay||e.gone||e.k>=manners.stopping)return Infinity
  const gap=e.d-r.d,w=r.speed*cos(r.yaw)-e.vd
  return closing(gap,w)?gap/w:Infinity
}
// What a skier does about a rider they will be level with in tau s: stop
// their own turns and hold a line (e.hold), and ease that line away from
// the rider (e.goal, m from the middle of their own turns), by no more
// than manners.room (manners.round when it is they who come down on a slow
// rider or a body).
// Nobody behind can be seen, and a rider turns: where they will pass is
// somewhere between where they are across the piste now (a rider follows
// the piste) and where the next second of their way across it takes
// them. A skier gives way only when the whole of that stretch is to one
// side of where they are, and then away from it.
// While it lies across them (the rider is crossing behind) they hold the
// line they have and move no further. With a rider dead behind and going
// straight they go on the way they are swinging already; with no swing
// the rider is given the wide side of the piste: they ease toward their
// own edge if there is a metre of room there, and if not they hold. The
// side is chosen again every tick from where the skier really is, so if
// the rider comes past on the side they were easing to, they ease back.
// They never move toward where the rider is or is heading. Someone
// already pulling up at the side gives way only further to that side.
function notice(c,plan,e,r,T,tau){
  e.seen=T
  if(e.who!==r){e.who=r;e.hold=false}
  // Both measured from the middle of the run, in metres from the middle of
  // the skier's own turns where the two will be level (by their plan: it
  // may be taking them to the side to stop), as e.goal is.
  const p=place(plan,e.a,T-e.lag+tau,c,spot2),there=p.d,mine=p.x-p.sway-c.center(there),vx=sin(r.yaw)*r.speed
  // Keeping their place on the piste, and that with one more second of
  // the way they are going across it.
  const now=r.x-c.center(r.d)-mine,then=now+(vx-(c.center(r.d+1)-c.center(r.d-1))*.5*cos(r.yaw)*r.speed)*min(tau,1)
  const lo=min(now,then),hi=max(now,then)
  // Where they will be themselves: the line they hold, or would if they
  // held now; and where they are (where they could stop).
  const me=e.hold?e.goal:rest(e),at=e.y+e.vy*abs(e.vy)/(2*e.check)
  // A rider whose line is well clear of all of it, their own turns
  // included (reach m either side of the middle of them), is no reason
  // to do anything.
  const reach=e.hold?0:e.a.af*c.half(e.d)*(1-e.k)
  if(min(me,at,-reach)-hi>=manners.wide||lo-max(me,at,reach)>=manners.wide)return
  const mid=c.center(e.d)-e.xc
  // (Their plan can have them further out than anyone is moved to: a line
  // held out there is theirs to keep, e.out m beyond the bound.)
  const fresh=!e.hold
  if(fresh){e.hold=true;e.side=0;e.out=max(0,abs(e.x-c.center(e.d))-bound(c,e.d))}
  const half=bound(c,e.d)+e.out
  if(fresh)e.from=e.goal=clamp(me,min(mid-half,e.y),max(mid+half,e.y))
  const own=sign(-mid)||1
  let side=at-hi>.3?1:lo-at>.3?-1:0
  if(!side&&hi-lo<.6){
    // (Within a ski length of dead behind: the side they chose is kept.)
    const m=(lo+hi)/2
    if(e.side)side=e.side
    else if(abs(at-m)>.15)side=sign(at-m)
    else if(abs(e.vy)>.3)side=sign(e.vy)
    else if((own>0?mid+half-at:at-mid+half)>=1)side=own
  }
  // Pulling up at the side with a rider behind, the only way they give is
  // further to the side: the rider has the piste.
  if(side===-own&&e.d>r.d&&e.k>.5)side=0
  if(side){
    e.side=side
    const want=(side>0?hi:lo)+side*manners.keep,room=e.d>r.d?manners.room:manners.round
    e.goal=side>0?max(e.goal,min(want,e.from+room)):min(e.goal,max(want,e.from-room))
  }else if(e.side*(e.goal-at)>0)e.goal=at   // (crossing behind them: no further over than where they can stop)
  e.goal=clamp(e.goal,min(mid-half,e.y),max(mid+half,e.y))
  e.till=T+manners.calm
}
// The hardest a skier pushes sideways (m/s2) when they want `want` and
// are going v: manners.push to gather speed, `check` (e.check: swing,
// above) to lose it, and no more of the check than brings them to a stop
// this tick (past that it is a push the other way).
const firmly=(want,v,dt,check)=>want*v<0?min(check,max(manners.push,abs(v)/dt)):manners.push
// One tick for a skier who is off their plan. Returns true once they are
// back on it and can be forgotten.
function advance(c,plan,m,e,T,dt){
  const a=e.a
  e.at=T
  if(e.f)return fallen(c,plan,m,e,T,dt)
  // Stood where they got up, below the bottom of their run, for as long
  // as the rider could see them or where their plan has them by now.
  if(e.stay){
    const p=place(plan,a,T,c,spot)
    return !(abs(e.d-m.eye)<=manners.sight)&&!(p.show&&abs(p.d-m.eye)<=manners.sight)
  }
  // Their own clock: stood still while they were down, it starts again
  // from a stand and then runs a little fast (or slow) until it is right.
  if(e.lag||e.rate!==1){
    const want=1+clamp(2*manners.catchUp*e.lag,-manners.catchUp,manners.catchUp)
    e.rate=e.rate<want?min(want,e.rate+dt/manners.away):want
    e.lag+=(1-e.rate)*dt
    if(abs(e.lag)<.005&&abs(e.rate-1)<.01){e.lag=0;e.rate=1}
  }
  const q=place(plan,a,T-e.lag,c,spot)
  // At the top or the bottom of their run they are out of sight, as
  // planned. One whose own clock is late or early stays out of sight by
  // that clock, wherever the plan would have them by now, and comes out
  // at the top as late as they went in; once both are out of sight they
  // are the plan again.
  if(!q.show){
    if(!e.lag&&e.rate===1||!place(plan,a,T,c,spot2).show)return true
    e.gone=true;e.hold=false;e.off=e.voff=e.od=e.vod=e.turn=e.stun=e.acc=e.mid=e.vmid=0;e.own=1;e.down=false;e.r=e.h=undefined
    return false
  }
  const back=e.gone,qx=q.x,qd=q.d
  e.gone=false
  const sway=q.sway,dsway=back?0:(sway-e.psway)/dt
  e.psway=sway;e.k=q.k;e.xc=q.x-sway;e.v=q.v*e.rate
  e.check=swing(c,e)
  if(back){e.y=sway;e.vy=0;e.proll=q.roll}
  if(e.hold&&T>e.till)e.hold=false
  // (All but stood at the side: no further over than where they can stop.)
  if(e.hold&&q.k>=manners.stopping)e.goal=e.y+e.vy*abs(e.vy)/(2*e.check)
  if(e.hold){
    // Toward the line they hold: a sideways speed that falls away as they
    // near it, reached by a gentle push, or by a firmer check of the swing
    // they had (firmly, above: slowing sideways is the harder of the two).
    const w=manners.firm,want=2*w*(clamp(w*(e.goal-e.y),-manners.over,manners.over)-e.vy),lim=firmly(want,e.vy,dt,e.check)
    e.acc=clamp(want,-lim,lim)
    e.vy+=e.acc*dt;e.y+=e.vy*dt
    // (None of their own turns in it: e.own. The middle of what they do
    // is where they are.)
    e.own=0;e.mid=e.y;e.vmid=e.vy
  }else{
    // Back to their own turns. A skier who held a line is not thrown back
    // into the turn the plan is in by now: their turns come back in from
    // nothing (e.own, 0..1) over one turn's length of their run, never in
    // less than manners.again s, about a middle (e.mid, from the plan's
    // own) that eases back by the same rule as the hold. (No faster
    // sideways than they are going at all: setting off from a stand after
    // a fall they do not step across the hill first.)
    if(e.own<1)e.own=min(1,e.own+dt*min(1/manners.again,1.14*e.v/a.wave))
    const w=manners.back,most=manners.over*min(1,e.rate),want=2*w*(clamp(-w*e.mid,-most,most)-e.vmid),lim=firmly(want,e.vmid,dt,e.check)
    e.acc=clamp(want,-lim,lim)
    e.vmid+=e.acc*dt;e.mid+=e.vmid*dt
    const y=e.mid+smooth(0,1,e.own)*sway
    e.vy=(y-e.y)/dt;e.y=y
  }
  // How much of the plan's own turns they are making (and of its lean).
  const own=e.hold?0:smooth(0,1,e.own)
  e.off=e.y-sway;e.voff=e.vy-dsway
  if(e.od||e.vod){
    const w=manners.back
    e.vod+=clamp(-w*w*e.od-2*w*e.vod,-manners.push,manners.push)*dt;e.od+=e.vod*dt
  }
  e.stun=max(0,e.stun-dt)
  e.turn*=exp(-1.5*dt)
  const px=e.x,pd=e.d
  let x=q.x+e.off,d=q.d+e.od
  // On the piste whatever they do: no further out than `bound` (and the
  // e.out more they had when they began to hold a line or went down, as
  // long as they keep it), never back past where their plan has them, and
  // brought in from where they were no faster than they move over, so
  // there is never a step. What they had toward the edge is lost.
  const mid=c.center(d),out=sign(x-mid),edge=bound(c,d)
  e.out=min(e.out,max(0,(x-mid)*out-edge))
  const half=edge+e.out
  if((x-mid)*out>half&&(x-q.x)*out>0){
    // (Where they were: as far beyond that line as they were, where the
    // piste is as wide as it is here. Down a piste that narrows they come
    // in with the line, however fast it does.)
    const lim=manners.over*dt,was=mid+out*(edge+(px-c.center(pd))*out-bound(c,pd))
    x=out>0?max(q.x,mid+half,min(x,was-lim)):min(q.x,mid-half,max(x,was+lim))
    e.off=x-q.x;e.y=sway+e.off;e.mid=e.y-own*sway
    if(e.vy*out>0){e.vy=0;e.voff=-dsway}
    if(e.vmid*out>0)e.vmid=0
  }
  // And out of anything solid, from where they are: what that takes is
  // kept as part of what they are off by, so they slide round it and ease
  // back, not thrown from one side of it to the other.
  if((e.off||e.od)&&c.solids?.length){
    q.x=x;q.d=d
    clearPath(q,c.solids)
    const ax=q.x-x,ad=q.d-d
    if(ax||ad){
      e.off+=ax;e.y+=ax;e.mid+=ax;e.od+=ad
      if(e.vmid*ax<0)e.vmid=0
      if(e.hold&&e.vy*ax<0){e.vy=0;e.voff=-dsway}
      if(e.vod*ad<0)e.vod=0
      x=q.x;d=q.d
    }
  }
  e.x=e.bx=x;e.d=e.bd=d
  if(back){e.vx=0;e.vd=1.14*q.v*e.rate}else went(e,px,pd,dt)
  // Facing the way they really go: turned from the plan's own heading by
  // the angle between the way the plan moves across the hill (pvx m/s,
  // from its place a tick ago) and the way they do, at their pace down it.
  const fast=max(2,1.14*e.v),pvx=back?0:(qx-e.qx)/dt
  e.qx=qx
  e.yaw=q.yaw-(q.v>.5?atan2(pvx+e.voff,fast)-atan2(pvx,fast):0)+e.turn
  // Leaning by how hard they really turn: their share of the plan's own
  // turns at the pace they make (a turn at half the pace pulls a quarter
  // as hard: setting off after a fall there is next to none), and their
  // own push. That share of each change in the plan's lean is theirs at
  // once, the rest is eased: back on their plan they lean as it does,
  // however quickly it goes from edge to edge.
  const share=own*min(1,e.rate*e.rate),lean=clamp(-atan(share*Math.tan(-q.roll)+e.acc/9.8),-.55,.55)
  const had=e.roll+share*(q.roll-e.proll)
  e.roll=back?lean:clamp(had+(lean-had)*clamp(dt*8),-.6,.6)
  e.proll=q.roll
  e.speed=q.speed*min(1,e.rate)
  // What they are off their plan by as drawn, for a frame that comes
  // between two ticks (Crowd.update).
  e.dx=x-qx;e.dd=d-qd;e.dyaw=wrap(e.yaw-q.yaw);e.droll=e.roll-q.roll
  // Bumped: the arms out for a moment.
  const arms=e.stun>0?sin(PI*clamp(e.stun/manners.stumble)):0
  e.pose[0]=arms;e.pose[1]=.1*arms;e.pose[2]=e.pose[3]=0;e.lay=0;e.lift=0;e.lean=0;e.ease=0;e.down=false;e.r=e.h=undefined;e.phase=''
  // Forgotten once they are the plan again in every way that shows: where
  // they are, how they move, which way they face and how they lean.
  return !e.hold&&!e.lag&&e.rate===1&&T-e.seen>.3&&e.stun<=0&&abs(e.off)<.02&&abs(e.voff)<.05&&abs(e.od)<.02&&abs(e.vod)<.05&&abs(e.turn)<.02&&abs(e.roll-q.roll)<.02
}
// The rider has run into skier i (solids.js meet, through scenery.js Lift):
// n is the way from them to the rider, w the m/s the two closed at. Under
// manners.down a stumble: the arms go out and they are pushed aside. From
// it they go down, by crash.js: a stand-in for physics.js's rider state
// (e.f) is begun here and stepped in fallen(). They slide off with their
// own velocity and half of what the two closed at, the skis stay on
// (never faster than manners.fast, no loose gear, no walk). Returns true
// if there is such a skier. (A body sliding into them does the same:
// bowl, below.)
// Someone already in the snow, or on the way down to it, is not a post
// either: under manners.down a bump is nothing to them, from it they are
// shoved along the snow with half of what the two closed at, flat again
// if they had begun to get up, to lie still and get up afresh. One who
// was all but on their feet again goes down from their feet as before.
const going=s=>s.phase==='grab'||s.phase==='fall'||s.phase==='roll'||s.phase==='slide'
export function knock(c,i,r,nx,nd,w){
  const e=moods.get(c)?.by.get(i)
  if(!e||e.stay||e.gone)return false
  const g=e.f
  if(g&&w<manners.down)return true
  if(g&&(e.down||going(g.crash))){
    const s=g.crash,ux=sin(g.yaw)*g.speed-.5*w*nx,ud=cos(g.yaw)*g.speed-.5*w*nd,was=g.yaw
    g.speed=min(hypot(ux,ud),manners.fast)
    // (Sent another way, the figure comes round to it: eased, as below.)
    if(g.speed>.3){g.yaw=atan2(ux,ud);e.turn+=wrap(g.yaw-was)}
    // Eased from how they were drawn (sprawl): the snow throws a body
    // about more the faster it slides, and one who was sitting up is flat.
    keep(e)
    if(!going(s)){
      // Flat again, and the whole of lying still and getting up to do
      // again.
      s.phase='slide';s.t=0;s.press=0;s.slid=0;s.across=0;s.stopped=false
      e.rest=manners.lie[0]+manners.lie[1]*hash(i,3+ ++e.hits)
    }
    return true
  }
  if(w<manners.down){
    // (Bumped again with the arms already out: they stay out, from where they are.)
    e.stun=max(e.stun,manners.stumble-e.stun)
    const kick=-nx*w*manners.shove
    e.vmid+=kick;e.vy+=kick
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
  // The figure faced their own way and now slides this way, and was leant
  // into a turn: both eased away, not dropped. (Nor are arms that a bump
  // a moment ago threw out: e.stun runs on, sprawl.) One who was getting
  // up from an earlier fall goes from how they were, eased the same.
  e.turn=wrap(e.yaw-(PI-yaw))
  if(g)keep(e);else e.lean=e.roll
  e.out=max(0,abs(e.x-c.center(e.d))-bound(c,e.d))
  e.hold=false;e.rest=manners.lie[0]+manners.lie[1]*hash(i,3+(g?++e.hits:e.hits))
  e.speed=0
  return true
}
// How the figure is drawn just now is kept (e.was), to ease from over
// manners.flat s (e.ease): hit again, nothing of it jumps.
function keep(e){
  const p=e.pose,w=e.was
  w[0]=p[0];w[1]=p[1];w[2]=p[2];w[3]=p[3];w[4]=e.lay
  e.ease=manners.flat
}
// One tick for a skier who is down: crash.js runs them as physics.js runs
// the player (step, the body coming round against its slide, slide on the
// slope under it, then the move), kept on the piste and out of anything
// solid. Nobody presses a control for them: after lying still e.rest s a
// press of jump is fed in, and they get up unhurried (no control is held).
// Their own clock stands still meanwhile (e.lag grows).
function fallen(c,plan,m,e,T,dt){
  const f=e.f,s=f.crash,board=f.board
  crash.step(f,c,s.phase==='rest'&&s.t>=e.rest?press:idle,dt,nobody,null,false)
  e.lag+=dt
  e.stun=max(0,e.stun-dt);e.ease=max(0,e.ease-dt)
  if(!f.crash)return rejoin(c,plan,e,T,dt)
  f.skid+=(crash.skid(f)-f.skid)*(1-exp(-7.1*dt))
  f.wobble*=exp(-2.3*dt)
  let sy=sin(f.yaw),cy=cos(f.yaw)
  crash.slide(f,f.speed,(c.heightAt(f.x-sy*.45,f.d-cy*.45)-c.heightAt(f.x+sy*.45,f.d+cy*.45))/.9,dt)
  // No further out than anyone on their feet (bound; e.out more where they
  // went down further out than that, until they have slid inside it). The
  // side of a piste is soft snow, not a wall: over the last manners.berm
  // of it what the body has left toward the edge is taken off it evenly,
  // so it comes round to run along the edge and is the slower for it.
  const o=f.x-c.center(f.d),side=sign(o),left=bound(c,f.d)+e.out-abs(o),vo=sy*f.speed*side
  if(vo>0&&left<manners.berm){
    const vx=sy*f.speed-side*min(vo,vo*vo/(2*max(left,.05))*dt),vd=cy*f.speed
    f.speed=hypot(vx,vd)
    if(f.speed>.05){f.yaw=atan2(vx,vd);sy=sin(f.yaw);cy=cos(f.yaw)}
  }
  const px=e.x,pd=e.d
  let d=clamp(f.d+cy*f.speed*dt,1,c.length-4)
  const mid=c.center(d),half=bound(c,d)+e.out
  spot.x=clamp(f.x+sy*f.speed*dt,mid-half,mid+half);spot.d=d;spot.s=e.s
  e.out=min(e.out,max(0,abs(spot.x-mid)-bound(c,d)))
  if(c.solids?.length)clearPath(spot,c.solids)
  f.x=e.x=spot.x;f.d=e.d=spot.d
  e.turn*=exp(-8*dt)
  e.lean*=exp(-7*dt)
  // A boarder's figure is the mirror of the player's (toes to its left).
  e.yaw=PI-(f.yaw+(board?-1:1)*f.skid)+e.turn
  e.speed=0;e.phase=s.phase
  sprawl(f,e)
  if(f.speed>.5)bowl(c,plan,m,e,T,dt)
  f.y=c.heightAt(f.x,f.d)
  went(e,px,pd,dt)
  const b=e.as
  b.x=e.bx;b.d=e.bd;b.speed=f.speed;b.yaw=f.yaw
  return false
}
// A body still sliding against the others on the piste, as the rider
// against them (solids.js meet): they touch at the body's own radius and
// their .3 m; from manners.down m/s between the two the one run into goes
// down as well (knock), under it they stumble. The body gives up what it
// closed at (half of it, if they went down with it) and is kept out of
// them. Two bodies both down are left to themselves.
function bowl(c,plan,m,e,T,dt){
  const f=e.f,list=plan.list
  for(let j=0;j<list.length;j++){
    const a=list[j]
    if(a.type!=='cruise'||j===e.i)continue
    let o=m.by.get(j),x,d,s
    if(o){
      if(o.f||o.gone)continue
      x=o.x;d=o.d;s=o.s
    }else{
      if(!nearby(plan,a,T,c,e.bd,e.bd,2))continue
      const q=place(plan,a,T,c,spot2)
      if(!q.show)continue
      x=q.x;d=q.d;s=q.s
    }
    const dx=e.bx-x,dd=e.bd-d,reach=e.r+.3*s,far=hypot(dx,dd)
    if(far>=reach||far<1e-6)continue
    if(!o){o=enter(c,plan,j,a,place(plan,a,T,c,spot),T);m.by.set(j,o);m.live.push(o)}
    const nx=dx/far,nd=dd/far,ux=sin(f.yaw)*f.speed,ud=cos(f.yaw)*f.speed,wn=(ux-o.vx)*nx+(ud-o.vd)*nd
    if(wn<-.3){
      knock(c,j,null,nx,nd,-wn)
      const k=o.f?.5:1,vx=ux-k*wn*nx,vd=ud-k*wn*nd,was=f.yaw
      f.speed=hypot(vx,vd)
      // (Sent another way, the figure comes round to it: eased, as in knock.)
      if(f.speed>.05){f.yaw=atan2(vx,vd);e.turn+=wrap(f.yaw-was)}
    }
    const pen=reach-far
    f.x+=nx*pen;f.d+=nd*pen;e.x=f.x;e.d=f.d;e.bx+=nx*pen;e.bd+=nd*pen
  }
}
// Up again and off: back onto their own plan without a jump. Their clock
// (e.lag) is moved to where the plan has them level with the spot they
// stand on, later or earlier than it stood; what is left sideways (e.off)
// and along the hill (e.od) eases away as they set off from a stand.
function rejoin(c,plan,e,T,dt){
  const f=e.f,a=e.a,span=c.length-42,at=L=>24+along(a,T-L,span)-f.d
  let L0=e.lag,g0=at(L0),L1=L0,hit=false,past=false
  const way=g0<0?-1:1
  for(let n=0;n<600&&g0;n++){
    L1=L0+way*.1
    const g1=at(L1)
    // (The bottom of their run comes first: no level spot.)
    if(abs(g1-g0)>40){past=true;break}
    if(g0*g1<=0){hit=true;break}
    L0=L1;g0=g1
  }
  if(hit){
    for(let n=0;n<24;n++){const L=(L0+L1)/2,g=at(L);if(g*g0<=0)L1=L;else{L0=L;g0=g}}
    e.lag=(L0+L1)/2
  }
  const q=place(plan,a,T-e.lag,c,spot)
  e.f=null;e.down=false;e.r=e.h=undefined;e.phase='';e.lay=0;e.lift=0;e.lean=0;e.ease=0;e.stun=0
  e.pose[0]=e.pose[1]=e.pose[2]=e.pose[3]=0
  e.x=e.bx=f.x;e.d=e.bd=f.d;e.vx=e.vd=0
  e.dx=e.dd=e.dyaw=e.droll=0
  // Nowhere on their run to rejoin (they slid to the bottom of it, where
  // the plan has nobody in sight, or past it): they stand where they got
  // up (advance: until nobody can see them).
  if(past||!q.show){e.stay=true;e.yaw=PI-f.yaw;e.roll=0;e.speed=0;return false}
  e.off=e.mid=f.x-q.x;e.od=f.d-q.d;e.voff=e.vmid=e.vod=0;e.own=1;e.proll=q.roll;e.qx=q.x
  e.rate=0;e.hold=false;e.psway=q.sway;e.y=q.sway+e.off;e.vy=0;e.xc=q.x-q.sway;e.k=q.k
  e.turn=wrap(PI-f.yaw-q.yaw);e.yaw=PI-f.yaw;e.roll=0;e.speed=0;e.acc=0
  e.dx=e.off;e.dd=e.od;e.dyaw=e.turn;e.droll=-q.roll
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
  // Hit again in the snow: from how they were drawn then (keep).
  if(e.ease>0){
    const u=smooth(0,1,1-e.ease/manners.flat),w=e.was
    for(let i=0;i<4;i++)p[i]=mix(w[i],p[i],u)
    e.lay=mix(w[4],e.lay,u)
  }
  // Arms a bump threw out a moment before the fall come in as they would
  // have (advance), under whatever the fall does with them.
  if(e.stun>0)p[0]=max(p[0],sin(PI*clamp(e.stun/manners.stumble)))
  // Rolled over, the figure turns about the line between its feet: up by
  // half its width so the lower side lies on the snow, not under it.
  e.lift=.17*e.s*abs(sin(e.lay))
  // What the rider can run into now: the middle of the body where it lies,
  // not the boots. Up the figure from the feet, the way it went over.
  const laid=clamp(p[1]*1.4)*(s.phase==='grab'?0:1)
  const reach=board?0:laid*e.s*.55*sin(e.lay),behind=board?0:laid*e.s*(.3+.35*max(0,-sin(p[2])))*abs(cos(e.lay))
  e.bx=e.x-cos(e.yaw)*reach-sin(e.yaw)*behind
  e.bd=e.d-sin(e.yaw)*reach+cos(e.yaw)*behind
  e.down=laid>.5
  e.r=mix(.3,manners.body,laid)*e.s
  // How high they are as drawn, for a rider in the air (solids.js), as a
  // grown person: the hips (.885 m standing, .70 lower sat right down)
  // and the .8 m above them leant over, rolled onto the side, and there
  // the width of the shoulders (.34 m). Standing 1.7 m, on a side .53,
  // sat back .6, sitting up 1 m.
  e.h=(.885-.7*p[1]+.8*cos(p[2]))*abs(cos(e.lay))+.34*abs(sin(e.lay))
  // (The lean they had into their turn goes over the first moments.)
  e.roll=e.lay+e.lean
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
// A piece is `step` m long on the straight; where the line bends by more
// than `bend` (the sine of the angle: 5 degrees) it is cut as short as
// `turn`, so a turn is a curve and not a row of corners; on a mogul field
// no piece is longer than `bump`, so it lies on the bumps and not through
// them. Each line is soft at its edges (`soft`: how solid it is across its
// width, read as a texture). It is a shadow, not paint: the snow under it
// is drawn darker and a little bluer (`color` is what it is multiplied by
// where the line is solid, `opacity` how much of that), so a line is a
// groove in any light: in sun, in shade, at dusk and under the lamps at
// night it is darker than the snow beside it. While snow is falling the
// lines are in soft new snow: `snow` times as wide, and fainter.
export const trail={cap:[5000,10000,16000],step:1.5,turn:.5,bend:.087,bump:.6,gap:.12,ski:.09,board:.26,body:.17,lift:.022,snow:1.6,
  color:0x9bb0e1,opacity:[.62,.4],soft:[0,.5,.95,1,1,.95,.5,0]}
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
    // Across each piece 0..1 (the same for every piece, written once).
    const uv=new Float32Array(cap*8)
    for(let i=0;i<cap;i++)uv.set([0,0,1,0,0,1,1,1],8*i)
    const g=new T.BufferGeometry()
    g.setAttribute('position',this.pos)
    g.setAttribute('uv',new T.BufferAttribute(uv,2))
    g.setIndex(new T.BufferAttribute(index,1))
    g.setDrawRange(0,0)
    const n=trail.soft.length,px=new Uint8Array(n*4)
    for(let i=0;i<n;i++)px.set([255,255,255,Math.round(255*trail.soft[i])],4*i)
    const map=new T.DataTexture(px,n,1,T.RGBAFormat)
    map.magFilter=map.minFilter=T.LinearFilter
    map.needsUpdate=true
    // The snow under each line is multiplied by the colour (three.js
    // MultiplyBlending with premultiplied alpha: what is there times
    // mix(1, colour, alpha)), not painted over, with no tone mapping of
    // its own; in fog it fades out (the fog's share comes off its alpha,
    // not onto its colour). Every piece is laid facing up, so one side
    // and one pass draw it.
    // (Snow falling: as powder.js Tracks reads it.)
    const snowing=c.m.snowing??c.m.weather===3
    const mat=new T.MeshBasicMaterial({color:trail.color,map,opacity:trail.opacity[snowing?1:0],transparent:true,depthWrite:false,
      blending:T.MultiplyBlending,premultipliedAlpha:true,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2})
    mat.onBeforeCompile=s=>{
      s.fragmentShader=s.fragmentShader.replace('#include <fog_fragment>',`#ifdef USE_FOG
  #ifdef FOG_EXP2
    gl_FragColor.a*=exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);
  #else
    gl_FragColor.a*=1.-smoothstep(fogNear,fogFar,vFogDepth);
  #endif
#endif`)
    }
    mat.customProgramCacheKey=()=>'folktrail'
    this.wide=snowing?trail.snow:1
    this.step=c.moguls?trail.bump:trail.step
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
    // (k.nx, k.nd lie across the last piece: along them is the sine of the bend.)
    if(far<this.step&&!(k.on&&far>=trail.turn&&Math.abs(dx*k.nx+dd*k.nd)>trail.bend*far))return
    // Across the way they went: the ends of each piece meet the last one's.
    const nx=dd/far,nd=-dx/far
    if(k.on){
      const w=this.wide
      if(kind===1)this.quad(k,x,d,nx,nd,0,trail.board*(1+(w-1)*.3))
      else{
        const gap=(kind?trail.body:trail.gap)*s
        this.quad(k,x,d,nx,nd,-gap,trail.ski*s*w);this.quad(k,x,d,nx,nd,gap,trail.ski*s*w)
        if(kind)this.quad(k,x,d,nx,nd,0,trail.ski*s*w)
      }
      this.length+=far
    }
    k.x=x;k.d=d;k.nx=nx;k.nd=nd;k.on=true
  }
  quad(k,x,d,nx,nd,off,w){
    const p=this.pos.array,c=this.c,j=this.next*12,a=off-w/2,b=off+w/2
    let n=j,sum=0
    for(let e=0;e<4;e++){
      const far=e>1,o=e%2?b:a,px=far?x+nx*o:k.x+k.nx*o,pd=far?d+nd*o:k.d+k.nd*o,y=snowAt(c,px,pd)
      p[n++]=px;p[n++]=y+trail.lift;p[n++]=-pd
      sum+=y
    }
    // Over a bump the snow between a piece's ends stands higher than a
    // flat piece laid from end to end: the piece is lifted by what its
    // middle would be under, so no part of a line is drawn beneath the snow.
    const mx=(k.x+x)/2+(k.nx+nx)/2*off,md=(k.d+d)/2+(k.nd+nd)/2*off,under=snowAt(c,mx,md)-sum/4
    if(under>0)for(let e=0;e<4;e++)p[j+3*e+1]+=under
    if(this.sent){this.sent=false;this.lo=-1;this.all=false}
    this.wrote=true
    if(this.lo<0)this.lo=this.hi=this.next
    else if(this.next<this.lo)this.all=true
    else this.hi=this.next
    this.next=(this.next+1)%this.cap
    this.count=Math.min(this.cap,this.count+1)
  }
  // A ring of another size (the detail level changed): the newest lines
  // are the ones kept, in the order they were laid, oldest first from the
  // start of the ring, so it is still the oldest that is written over next.
  resize(cap){
    cap=Math.min(cap,this.pos.count/4)
    if(cap===this.cap)return
    const n=Math.min(this.count,cap),p=this.pos.array
    // (Laid out in order from quad `first`; nothing to move if that is 0.)
    const first=((this.next-n)%this.cap+this.cap)%this.cap
    if(n&&first){
      const old=p.slice(0,this.cap*12)
      for(let i=0;i<n;i++){const j=(first+i)%this.cap*12;p.set(old.subarray(j,j+12),i*12)}
      this.all=true;this.wrote=true;this.sent=false;this.lo=0;this.hi=n-1
    }
    this.cap=cap;this.count=n;this.next=n%cap
    this.mesh.geometry.setDrawRange(0,n*6)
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
    // Less of everyone's old lines is kept on the weakest devices.
    this.trails.resize(trail.cap[this.level])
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
    // The crowd's clock is that tick's while a run is on. A frame that
    // comes `late` s after it (a fast screen draws some frames between
    // two ticks) has them on by that much like everyone else: their plan
    // at the frame's time with what they were off it by at the tick, the
    // turn and lean of it too. Once the ticks stop (the finish, a pause)
    // someone who had only moved over skis on like that, their own turns
    // and lean coming back over a second; someone down stays down.
    const m=moods.get(c),by=m&&m.live.length?m.by:null,late=m?t+(this.plan.shift||0)-onHill-m.clock:0,fresh=Math.abs(late)<1e-6
    const fade=Math.exp(-2.5*Math.abs(late)),drift=clamp(late,0,1/60)
    let i=0,n=-1
    for(const a of list){
      n++
      const e=by&&by.get(n)
      if(!e&&a.tier>level&&!nearby(this.plan,a,t,c,d,d,close))continue
      const q=place(this.plan,a,e?t-e.lag:t,c,this.spot[i++]??={})
      q.i=n;q.fall=null;q.lift=0;q.edge=0;q.mark=a.pose==='board'?1:0
      if(e){
        if(e.gone)q.show=false
        else if(fresh||e.f||e.stay){
          q.x=e.x;q.d=e.d;q.yaw=e.yaw;q.roll=e.roll;q.speed=e.speed;q.show=true
          // (A body sliding goes on sliding for the part of a tick the frame is late by.)
          if(!fresh&&e.f){q.x+=e.vx*drift;q.d+=e.vd*drift}
        }else{q.x+=e.dx;q.d+=e.dd;q.yaw+=e.dyaw*fade;q.roll+=e.droll*fade;q.speed*=Math.min(1,e.rate)}
        if(e.pose[0]||e.pose[1]||e.pose[2]||e.pose[3]){q.fall=e.pose;q.lift=e.lift;q.edge=e.lean}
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
      person(this.meshes[p+(detailed?3:0)],q.m,q.look,q.phase??this.time,q.speed||0,q.fall?q.edge||0:q.roll||0,q.s<.8?1:0,q.fall)
      n[p]++
    }
    flush(this.meshes)
    this.drawn=n
  }
}
