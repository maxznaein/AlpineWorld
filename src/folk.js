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
import * as T from 'three'
import {contact} from './solids.js'
import {Parts,PI} from './mesh.js'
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

const skin='#d9a27f',dark='#1c1f24',lens='#2b3440',steel='#8f99a3'
// Feet at the origin, facing +z, about 1.75 m tall standing.
function headOn(b,x,y,z,lean=0){
  b.add(new T.CylinderGeometry(.091,.067,.182,5).scale(.94,1,1.13),skin,x,y,z,lean)
   .add(new T.IcosahedronGeometry(1,0).scale(.132,.112,.149),keys.helmet,x,y+.082,z-.01,lean)
   .block('#36668a',x,y+.016,z+.092,.17,.069,.052,0,lean)
}
function arm(b,c,a,e,h,glove=dark){b.bar(c,.055,a,e,.05,4).bar(c,.048,e,h,.045,4).block(glove,h[0],h[1],h[2],.08,.09,.1)}
export function skierFigure(){
  const b=new Parts(),{jacket:J,pants:P,gear:G}=keys
  for(const s of [-1,1]){
    const x=s*.12
    b.block(G,x,.015,.1,.085,.025,1.62).block(G,x,.045,.94,.085,.025,.14,0,-.5)
     .block(dark,x,.1,0,.11,.17,.28)
     .bar(P,.068,[x,.16,.02],[x*1.05,.52,.2],.075,5).bar(P,.08,[x*1.05,.52,.2],[s*.1,.88,-.02],.09,5)
    arm(b,J,[s*.22,1.36,.12],[s*.29,1.13,.3],[s*.3,1,.45])
    b.bar(steel,.011,[s*.3,1.02,.45],[s*.37,.04,-.2],.011,3)
  }
  b.block(P,0,.9,-.02,.34,.18,.22).block(J,0,1.15,.06,.42,.5,.27,0,.32)
  headOn(b,0,1.5,.19,.2)
  return b.geo()
}
// Sideways on the board: toes to +x, travelling to +z.
export function boarderFigure(){
  const b=new Parts(),{jacket:J,pants:P,gear:G}=keys
  b.block(G,0,.02,0,.28,.03,1.48).block(G,0,.045,.76,.28,.03,.12,0,-.45).block(G,0,.045,-.76,.28,.03,.12,0,.45)
  for(const s of [-1,1]){
    const z=s*.24
    b.block(dark,.02,.1,z,.28,.15,.13)
     .bar(P,.07,[0,.16,z],[.15,.5,z*1.06],.078,5).bar(P,.082,[.15,.5,z*1.06],[0,.86,s*.1],.09,5)
    arm(b,J,[0,1.36,s*.2],[.1,1.16,s*.43],[.12,1.02,s*.58])
  }
  b.block(P,0,.9,0,.22,.18,.34).block(J,.03,1.14,0,.27,.5,.42,0,0,0,-.18)
  headOn(b,.06,1.49,.03)
  return b.geo()
}
// Upright on foot: lifties, people waiting and anyone carrying skis (prop).
export function walkerFigure(){
  const b=new Parts(),{jacket:J,pants:P,prop:Q}=keys
  for(const s of [-1,1]){
    b.block(dark,s*.11,.08,.03,.12,.16,.28).bar(P,.082,[s*.11,.14,0],[s*.105,.9,0],.09,5)
  }
  arm(b,J,[-.23,1.42,0],[-.27,1.13,.04],[-.28,.88,.08])
  // Right hand up on the skis over the shoulder.
  arm(b,J,[.23,1.42,0],[.3,1.36,.2],[.24,1.55,.12])
  b.block(P,0,.92,0,.34,.18,.22).block(J,0,1.19,0,.42,.56,.26)
  headOn(b,0,1.6,0)
  for(const x of [.18,.25])b.block(Q,x,1.6,.05,.08,.028,1.68,0,-.38)
  return b.geo()
}
// Three seated passengers for a chair (left, middle, right, as in chair()),
// each jacket keyed separately so one instance shows three people.
export function passengers(){
  const b=new Parts(),{jacket:J,pants:P,gear:G,helmet:H,skin,dark,ski}=keys,lens=dark
  for(const [x,c] of [[-.72,J],[.06,G],[.77,H]]){
    b.block(P,x,-2.03,.02,.4,.13,.3).block(c,x,-1.73,-.1,.42,.52,.24)
    b.block(skin,x,-1.33,-.05,.15,.18,.17).block(dark,x,-1.25,-.06,.2,.12,.22).block(lens,x,-1.31,.04,.16,.06,.04)
    for(const s of [-1,1]){
      const u=x+s*.12
      b.bar(P,.075,[u,-2.02,.0],[u,-2.04,.45],.07,5).bar(P,.065,[u,-2.04,.45],[u,-2.38,.52],.06,5)
       .block(dark,u,-2.4,.58,.11,.14,.26)
       .block(ski,u,-2.49,.62,.085,.025,1.62,0,-.1)
      arm(b,c,[x+s*.21,-1.55,-.08],[x+s*.25,-1.82,.08],[x+s*.15,-1.93,.32],dark)
    }
  }
  return b.geo()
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
  const top=24,bottom=c.length-18,span=bottom-top,{nodes}=cable(c),line=dragLine(c)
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
      for(let m=0;m<6;m++)list.push({type:'cruise',pose:'ski',tier:m<3?0:1,...school,back:2.1*m,edge:.9-.045*m,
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
  // Someone walking between the ticket hut and the queue with skis on the shoulder.
  const low=nodes.at(-1)
  if(!closed)list.push({type:'stroll',pose:'walk',tier:1,a:[low.x+4.4,-low.z-2.7],b:[low.x+11.8,-low.z-2.7],v:1.1,look:[4,6,13,15],scale:1})
  // The chair's operator at the panel in the hut, watching the gates.
  const hut=operatorHut(c,low)
  list.push({type:'stand',pose:'walk',tier:0,x:hut.x+.15,d:hut.d,y:hut.y,yaw:-PI/2,turn:0,look:[HIVIS,1,12,7],scale:1})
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
  const low=cable(c).nodes.at(-1),{list,line}=folkPlan(c,false),boxes=[[low.x-3.5,low.x+14,-low.z-7.5,-low.z+4]]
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
export function place(plan,a,t,c,o={}){
  o.show=true;o.roll=0;o.s=a.scale||1;o.y=undefined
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
    o.x=x;o.d=d
    const travel=Math.atan2(dx,-.6)
    // Stopped: turned half toward the piste, chatting.
    const rest=a.side>0?-PI/2-.5:PI/2+.5
    o.yaw=k>.999?rest+.25*Math.sin(t*.37+a.d0):travel+(rest-travel)*smooth(.6,1,k)
    // Lean into the turn by the lateral acceleration.
    const curve=(at(d+1.2)-2*x+at(d-1.2))/1.44
    o.roll=clamp(-Math.atan(speed*speed*curve/9.8),-.55,.55)
    o.show=s>8&&s<span-8
    o.k=k
  }else if(a.type==='stand'){
    o.x=a.x;o.d=a.d;o.y=a.y;o.yaw=a.yaw+a.turn+.18*Math.sin(t*.29+a.x)
  }else if(a.type==='stroll'){
    // There and back with a pause at each end.
    const L=Math.hypot(a.b[0]-a.a[0],a.b[1]-a.a[1]),leg=L/a.v,cycle=2*leg+6,r=t%cycle
    const q=r<leg?r/leg:r<leg+3?1:r<2*leg+3?1-(r-leg-3)/leg:0
    o.x=mix(a.a[0],a.b[0],q);o.d=mix(a.a[1],a.b[1],q)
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
// and always drawn.
const plans=new WeakMap(),spot={},found=[]
export function folkAt(c,t,d0,d1,level=2,shift=0){
  let plan=plans.get(c)
  if(!plan)plans.set(c,plan=folkPlan(c))
  plan.shift=shift
  found.length=0
  const list=plan.list
  for(let i=0;i<list.length;i++){
    const a=list[i]
    if(a.tier>level||!nearby(plan,a,t,c,d0,d1,1))continue
    const q=place(plan,a,t,c,spot)
    if(q.show&&q.d>=d0&&q.d<=d1)found.push({x:q.x,d:q.d,s:q.s,i})
  }
  return found
}
// Where the skiers' clock stands as a run starts: well into the day, so the
// groups are spread through their rides, not all pushing off together.
export const onHill=600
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
export class Crowd{
  constructor(parent,c){
    this.root=new T.Group()
    parent.add(this.root)
    this.c=c
    this.plan=folkPlan(c)
    this.mats=folkMaterials()
    const build=[skierFigure,boarderFigure,walkerFigure]
    this.meshes=poses.map((p,i)=>folkMesh(this.root,build[i](),this.mats,caps[2][i]))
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
  }
  // `riders` are extra people placed by the lifts this frame: [{x,y,d,yaw,pitch,roll,s,look,pose}].
  // `scene` is the layout of a story scene being filmed (cutscene.js), or null.
  update(t,d,riders=[],scene=null){
    const c=this.c,{list}=this.plan,near=this.near,level=this.level,o=this.o
    if(scene!==this.scene){this.scene=scene;this.zones=scene?sceneZones(scene):null}
    const zones=this.zones
    near.length=0
    let i=0
    for(const a of list){
      if(a.tier>level&&!nearby(this.plan,a,t,c,d,d,close))continue
      const q=place(this.plan,a,t,c,this.spot[i++]??={})
      if(!q.show)continue
      if(zones&&a.type==='cruise'&&inside(zones,q.x,q.d))continue
      // Further behind the viewer counts more than ahead: the camera looks downhill.
      const k=q.d>=d?q.d-d:(d-q.d)*1.6
      if(k>260)continue
      q.build=a.type==='cruise'||a.type==='queue'||a.type==='stroll'?Math.sin(list.indexOf(a)*78.233+4):0
      q.k=k;q.pose=a.pose;q.look=a.look
      near.push(q)
    }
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
      o.position.set(q.x,y,-q.d)
      o.rotation.set(pitch,q.yaw,q.roll||0,'YXZ')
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
    for(const q of this.near){
      const p=q.p,m=this.meshes[p]
      if(n[p]>=cap[p])continue
      if(seen){this.ball.center.copy(q.at);if(!seen.intersectsSphere(this.ball))continue}
      m.setMatrixAt(n[p],q.m)
      m.geometry.attributes.look.array.set(q.look,n[p]*4)
      n[p]++
    }
    this.meshes.forEach((m,p)=>{
      m.count=n[p]
      m.instanceMatrix.needsUpdate=true
      m.geometry.attributes.look.needsUpdate=true
    })
    this.drawn=n
  }
}
