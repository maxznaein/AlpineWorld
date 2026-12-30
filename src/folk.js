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
import {figure,baked,batch,person,flush,ADDED,company} from './crowd-rig.js'
import {vary,trait,dressed} from './crowd-people.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {PI,disposeTree} from './mesh.js'
import {random,clamp,smooth,mix,timed,isNewMountain} from './trails.js'
import {cable,dragLine,dragMaze,dragStep,operatorHut,taken,lags,sheave,towSpeed,HOOKED,speed as ropeSpeed} from './chairlift.js'
import {radius,wait,load} from './lift-plan.js'
import {kindOf} from './identity.js'
import {drawnGround} from './homestead.js'
import {flatten,dayOut,seated,where} from './crowd-mountain.js'
import {meet,part} from './crowd-talk.js'
import {deeds,feel} from './crowd-notice.js'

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
export const caps=[[7,2,5],[26,7,10],[44,12,24]]
// How somebody skis, kept above the shown-parts bits of look.w (crowd-rig.js poses it): a beginner's snowplough or slide on the heel edge, a racer's tuck,
// or an expert's clean carve. Without any of them they ski parallel and skid the end of each turn.
export const PLOUGH=16,TUCK=32,CARVE=48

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
// The three places on a chair.
const SEATS=[-.72,.06,.77]
// Compact preview for an unanimated chair outside the moving line.
export function passengers(){
  const seats=SEATS.map(x=>{
    const g=figure(3).translate(x,-2.45,0)
    g.deleteAttribute('joint')
    g.deleteAttribute('cut')
    return g
  })
  const all=mergeGeometries(seats)
  seats.forEach(g=>g.dispose())
  return all
}

// ---- where everyone is: pure functions of course and time ----

const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x))
export const hash=(a,b)=>{const r=random(a*7919+b*104729+13);r();return r()}
// Speed profile over one leg: eases in over a share `e` of it and out over `f`, linear in between.
function ease(u,e=.12,f=e){
  const v=1/(1-(e+f)/2)
  return u<e?v*u*u/(2*e):u>1-f?1-v*(1-u)*(1-u)/(2*f):v*(u-e/2)
}
// Every person the course can show. `tier` is the lowest detail level that
// draws them. Plan once per course; place() is called per frame. After dark
// (work.js afterDark: the night grooming job, co-op night shifts) the lifts
// are closed: nobody on the piste, at its side or in the queue, only the
// operator in the hut.
export function folkPlan(c,closed=!!c.m.dark,posts=!closed){
  if(c.open)return mountainPlan(c)
  const rng=random(c.seed*13+29),list=[];let more=[];const open=!closed&&openModes.includes(c.mode)
  const top=24,bottom=c.length-18,span=bottom-top,{nodes,side}=cable(c),line=dragLine(c)
  if(open){
    // Singles, pairs and threes, each with their own turn size, rhythm and speed.
    for(let g=0;g<15;g++){
      const size=[1,2,1,3,1,2][g%6],side=rng()<.5?-1:1,board=rng()<.28,af=.05+.07*rng()
      const group={side,af,band:.62+.16*rng(),wave:board?22+18*rng():12+16*rng(),v:5+5*rng(),ride:140+220*rng(),rest:7+9*rng(),d0:rng()*span,phase:rng()}
      // Three of them are a family, no quicker than the child.
      if(size===3)group.v=3.4+.2*group.v
      for(let m=0;m<size;m++){
        const band=clamp(group.band+(m%2?-.04:.04)*Math.sign(m),.5+af,.9-af)
        list.push({type:'cruise',pose:(m?rng()<.28:board)&&m<2?'board':'ski',tier:g<4?0:g<10?1:2,...group,band,back:2.4*m,edge:.9-.08*m,
          look:[jackets[Math.floor(rng()*10)],Math.floor(rng()*10),pantsOf[Math.floor(rng()*6)],15+(m===2?PLOUGH:group.v>8?CARVE:0)],scale:m===2?.66:1})
      }
    }
    // An itinerary is for a few who know their way.
    if(c.itinerary)list.length=4
    // A ski school on the green runs: an instructor in school red and five
    // small pupils following in the same tracks.
    if([0,4].includes(kindOf(c.mountain,c.route))){
      const school={side:rng()<.5?-1:1,af:.1,band:.7,wave:17,v:3.2,ride:170,rest:14,d0:rng()*span,phase:0}
      for(let m=0;m<6;m++)list.push({type:'cruise',pose:'ski',tier:m<3?0:1,...school,lag:m*.65625,back:2.1*m,edge:.9-.045*m,
        look:m?[kids[m%7],Math.floor(rng()*10),pantsOf[m%6],15+PLOUGH]:[SCHOOL,9,12,15+CARVE],scale:m?.62:1})
    }
    more=variety(c,span)
    // The last down the hill late in the day: two of the ski patrol, each with half the run, in wide slow turns from the middle to the edge.
    const hour=mood(c.m)
    // By day two of the patrol on their round, the first with the rescue sledge.
    if(hour!=='late'&&hour!=='evening'&&!c.itinerary)more.push(...withSledge(c))
    if(hour==='late')for(const side of [-1,1])more.push({type:'cruise',pose:'ski',tier:0,patrol:true,side,v:5,wave:54,af:.36,band:.52,ride:190,rest:8,d0:side-2,phase:side/4,back:0,edge:.9,look:[SCHOOL,9,12,15],scale:1})
  }
  // People standing in twos and threes just behind the netting: spectators
  // on a closed course, a rest on an open one.
  for(let d=150+80*rng(),k=0;d<c.length-40;d+=open?330+120*rng():240+80*rng(),k++){
    const side=rng()<.5?-1:1,n=2+(rng()<.4);let friend=null
    for(let j=0;j<n;j++){
      const dd=d+1.2*j+.3*rng(),x=c.center(dd)+side*(c.half(dd)+2.9+.7*j+.4*rng())
      if(nodes.some(p=>Math.hypot(x-p.x,dd+p.z)<9))continue
      if(line&&dd>line.d0-6&&dd<line.d1+12&&Math.abs(x-line.at(dd))<6)continue
      if(closed)continue
      const a={type:'stand',pose:'walk',tier:open?1+(k%2):k%3?0:1,x,d:dd,yaw:side>0?-PI/2:PI/2,turn:(rng()-.5)*1.1,
        look:[jackets[Math.floor(rng()*10)],Math.floor(rng()*10),pantsOf[Math.floor(rng()*6)],rng()<.5?15:7],scale:1}
      // The first two of every group are friends: turned most of the way to each other, talking in turns.
      if(j===1&&friend)for(const [p,q,say] of [[friend,a,1],[a,friend,-1]]){
        const to=Math.atan2(q.x-p.x,p.d-q.d)-p.yaw
        p.turn=.85*wrap(to);p.say=say
      }
      if(!j)friend=a
      list.push(a)
    }
  }
  // Someone walking between the ticket hut and the queue with skis on the
  // shoulder, outside the bottom station on the lift's side (lift-plan.js).
  const low=nodes.at(-1)
  if(!closed)list.push({type:'stroll',pose:'ski',tier:1,a:[low.x+side*5.2,-low.z+1.25],b:[low.x+side*12.4,-low.z+1.25],v:1.1,look:[4,6,13,15],scale:1})
  // The chair's operator at the panel in the hut, watching the gates.
  const hut=operatorHut(c,low)
  list.push({type:'stand',pose:'walk',tier:0,x:hut.x+side*.15,d:hut.d,y:hut.y,yaw:-side*PI/2,turn:0,look:[HIVIS,1,12,7],scale:1})
  if(line&&!closed){
    // Lifties at both ends of the drag lift, and the queue in its maze.
    const {d0,d1,at}=line
    list.push({type:'stand',pose:'walk',tier:0,x:at(d1)+2.6,d:d1+.6,yaw:-PI/2,turn:.3,look:[HIVIS,1,12,7],scale:1})
    list.push({type:'stand',pose:'walk',tier:1,x:at(d0)+2.6,d:d0-1.6,yaw:-PI/2,turn:-.3,look:[HIVIS,1,12,7],scale:1})
    // Those on their way to their bar, on it at first and off it at the top; those in the maze; and those coming to the end of it.
    const {per}=dragStep(c,line)
    for(let slot=0;slot<PLACES+3*per;slot++)list.push({type:'queue',pose:'ski',tier:slot%3,slot,scale:1,range:[d1-6,d1+9]})
    for(let k=0;k<per;k++)list.push({type:'queue',pose:'ski',tier:0,top:k,scale:1,range:[d0,d0+5]})
  }
  list.push(...more)
  // Only now: rocks and trees keep clear of the people of the day (keepClear()).
  const evening=posts&&mood(c.m)==='evening'
  // In a snowstorm the fewer, the more of the top third is open ground.
  const few=evening?1:[1,2,3,4,5,6].filter(i=>bleak(c,c.length*i/18)).length/6
  if(posts)list.splice(0,Infinity,...list.filter(a=>a.type==='stand'?a.look[0]===HIVIS||!evening&&!c.itinerary&&!bleak(c,a.d):outLate(a,few)))
  const still=list.filter(a=>a.type==='stand'),near=closed?[]:atTheBase(low,side,evening,posts&&scenery&&(taken=>roomOn(c,[],[...still,...taken])))
  const base=[...near,...posts?posted(c,low,side,[...still,...near.filter(a=>a.type==='stand')]):[]]
  list.push(...base.filter(a=>a.base&&!a.apart))
  // On race runs whoever stands at the finish is there for the race; a few of them have brought a bell.
  if(timed(c.mode)||c.mode==='cross')for(const a of base)if(a.base&&a.d>c.length-18&&!a.tool&&!a.hurt&&!a.kneel&&!(a.prop>6)&&a.type==='stand'){a.fan=hash(a.id,81);if(!a.prop&&a.pose==='walk'&&a.fan<.4){a.prop=12;a.menu=['look','stamp','look']}}
  list.forEach((a,i)=>a.i=i)
  // Whom each skier has to look out for (traffic()).
  const riders=list.filter(a=>a.type==='cruise'),groups=together(riders),out=goneBy(c),tow=line&&posts?dragged(c,line):null
  if(posts)rounds(groups,c,out,tow)
  for(const a of riders){
    a.others=riders.filter(b=>b.side===a.side&&b.d0!==a.d0)
    // The quicker they come, the sooner they move over. Numbers of their own, to run through them fast.
    a.far=Float64Array.from(a.others,b=>Math.max(1,(a.v-b.v)/6));a.who=Int32Array.from(a.others,b=>b.i)
  }
  // The chair queue goes by the chairs' clock and is out of a rider's reach (offpiste.js): drawn, but not asked about for collisions, like the people on the chairs.
  const waiting=base.filter(a=>!a.base||a.apart)
  waiting.forEach((a,k)=>a.i=list.length+k)
  return {list,groups,out,tow,waiting,line}
}
// The open mountain (crowd-mountain.js): to the metre less than half of the people of a single run, by the
// colour of each piste. They are the same people for the picture and for the rider to bump into.
const mountains=new WeakMap()
function mountainPlan(c){
  let all=mountains.get(c)
  if(!all){
    const flat=flatten(c),list=[]
    for(const [k,[level,many]] of Object.entries({green:.8,blue:.55,red:1.3,black:2.8}).entries())for(const a of variety({seed:c.seed+k,level},flat.metres(level)*many)) // the quicker they ski, the more of them it takes
      // Beginners keep to the green ones.
      if(level==='green'||a.lag!=null||a.v>=4)list.push({...a,d0:a.d0+1e5*k,level})
    list.push(...withSledge(c).map(a=>({...a,level:'blue'})))
    list.forEach((a,i)=>a.i=i)
    const groups=together(list),seen=new Map()
    for(const g of groups)g.level=g[0].level
    const tow=dayOut(groups,flat,{takes,seed:c.seed*23+41,unseen(s,side){
      const k=Math.round(s/6)*side
      if(!seen.has(k))seen.set(k,flat.shared(6*k*side,side)||hidden(flat,6*k*side,side))
      return seen.get(k)
    }})
    for(const a of list){
      a.tow=tow;a.others=list.filter(b=>b.side===a.side&&b.d0!==a.d0)
      a.far=Float64Array.from(a.others,b=>Math.max(1,(a.v-b.v)/6));a.who=Int32Array.from(a.others,b=>b.i)
    }
    mountains.set(c,all={list,groups,flat,out:flat.out})
  }
  return {...all,waiting:[],here:{x:0,d:0}}
}
// Whoever has come up the lane to a lift of an open mountain waits there for its next chair (open-lifts.js `lane`); all others are gone at the end of the way.
const standing=(plan,a,g,u,T)=>g.l.kind!=='gone'||(plan.flat?.lane&&g.l.lift?plan.flat.lane(g,a,u,T):u<1)
// How far they have closed up on those before them there (`n` as standing() gives it): shoulder to shoulder for a chair, one behind the other for a bar.
const closed=(a,l,u,n)=>l.lift&&n>0?(a.back-(l.abreast?.8:1.4)*(n-1))*smooth(.4,1,u):0
// Where everybody is on the mountain at time T, as {x,d}, the way {u,v} they go and how far from the viewer (plan.here), counted down the hill:
// their own track, without the room they make for each other. Beyond 350 m four pictures in a row share the work.
function around(plan,T,old=0){
  const {flat,list,here}=plan,r=plan.round??={T:NaN,turn:0,x:new Float64Array(list.length),d:new Float64Array(list.length),u:new Float64Array(list.length),v:new Float64Array(list.length),off:new Float64Array(list.length)}
  if(!(Math.abs(T-r.T)<=old)){
    const s=spreadOut(plan,flat,T)
    const all=!(Math.abs(T-r.T)<.2),turn=r.turn=r.turn+1&3
    r.T=T
    for(const a of list){
      const {i}=a
      if(!all&&Math.abs(r.off[i]-here.d)>350&&(i&3)!==turn)continue
      const {d,k,u,side,edge,g}=leg(a,clockOf(flat,a,T),own,s[i])
      const n=standing(plan,a,g,u,T)
      if(!n){r.x[i]=1e6;continue}
      flat.on=g.l
      const y=flat.half(d),p=where(g.l,d+closed(a,g.l,u,n),onto),x=a.side*y*across(a,d,k,y,side,edge)
      r.x[i]=p.x+x*p.v;r.d[i]=p.d-x*p.u;r.u[i]=p.u;r.v[i]=p.v
    }
  }
  for(let i=0;i<list.length;i++){const e=r.d[i]-here.d,w=r.x[i]-here.x;r.off[i]=here.d+(e<0?-1:1)*Math.sqrt(w*w+e*e)}
  return r.off
}
const onto={},rested={}
// The same rules as on every run (place()), on the way they ski, and from there to its place on the mountain.
function settle(plan,a,t,c,o){
  const {flat}=plan,g=stage(a,clockOf(flat,a,t+(plan.shift||0))),{l,was}=g
  flat.on=l
  place(plan,a,t,flat,o)
  const u=Math.min(1,(clockOf(flat,a,t+(plan.shift||0))-g.t0)/g.time),p=where(l,o.d+closed(a,l,u,+o.show),onto),x=o.x,s=o.d-l.from+a.back
  o.show=!!o.show
  o.across=x;o.u=p.u;o.v=p.v
  o.x=p.x+x*p.v;o.d=p.d-x*p.u;o.yaw-=Math.atan2(p.u,p.v)
  if(l.uphill)o.yaw-=wrap(o.yaw)*smooth(.75,1,u) // the way the chair or bar will take them
  if(was?.kind==='hut'&&s<14){
    // From where they stood at the hut, which they looked at, round to the way back.
    flat.on=was
    const d=was.from+was.ride-a.back,y=a.side*flat.half(d)*(was.edge-.02*(a.back>0)),q=where(was,d,rested),w=1-smooth(0,14,s)
    o.x=mix(o.x,q.x+y*q.v,w);o.d=mix(o.d,q.d-y*q.u,w);o.yaw+=wrap(Math.atan2(p.u,p.v)-Math.atan2(q.u,q.v))*smooth(5,0,s)
  }
  if(o.show&&c.solids?.length)clearPath(o,c.solids)
  return o
}
// Who is out on an evening under the lamps, or in a snowstorm on an open mountain (`few` 1): no class, few beginners and children,
// half of the others.
const outLate=(a,few)=>a.type!=='cruise'||hash(Math.floor(7*a.d0),91)<1-few*(a.lag!=null?1:a.look[3]>>4===1?.8:.5)
// Where a snowstorm blows over open ground nobody stays longer than they must. An overcast day has that weather too, without snow.
const bleak=(c,d)=>(c.m.snowing??c.m.weather===3)&&c.exposure(d)>.5
// The bottom station, all on the lift's side of the run, inside what keepClear() keeps clear: the queue for the chairs
// between its barriers, up to the red line (chairlift.js `wait`), and a group of friends where the snow is most level, unless it is
// too steep to stand on anywhere there. `u` is outward from the lift, `w` down the run.
const LANE=[[wait.x+.25,-wait.d],[16,-wait.d]],WAITING=7,APART=1.05
function atTheBase(low,side,evening,level){
  const at=(u,w)=>({x:low.x+side*u,d:-low.z+w}),out=[]
  for(let k=0;k<WAITING;k++)out.push({type:'lift',pose:'ski',tier:k<3?0:k<5?1:2,slot:k,scale:1,side,low})
  // Clear of the ropes, the hut, the queue and the way of the one with the skis; or where the bank is steep, between the lift and
  // the piste.
  const mid=at(10.2,-5.5),by=at(-9,-4),room=level&&level([[0,-6],[2.3,-7],[7,-2.3],[11,-2.3],[15,-2.3]].map(([u,w])=>({...at(u,w),wide:2}))),free=room?room(mid.x,mid.d,1.2,2,50)||room(by.x,by.d,1.2,1.2,50):mid
  if(!free)return out
  const [p,q,o]=[[-.8,.2],[.7,.6],[.1,-.8]].map(([u,w])=>({x:free.x+side*u,d:free.d+w})),to=(a,b)=>Math.atan2(b.x-a.x,a.d-b.d)
  // One reads the map to the others; one sees the skier with the skis arrive, and waves, if that is not behind them.
  for(const [m,a,b,look,menu] of [[0,p,q,[6,2,12,15],['map','map','talk']],[1,q,p,[2,7,14,15],['phone','stamp','talk']],[2,o,p,[8,4,13,7],['stamp','phone','talk']]])
    out.push({type:'stand',pose:'walk',tier:m<2?1:2,base:true,...a,yaw:to(a,b),turn:m===2?.5:0,look,scale:1,say:m===0?1:m===1?-1:0,menu:evening?COLD:menu,hail:m===1&&Math.abs(wrap(to(a,at(12.4,1.25))-to(a,b)))<2.1?at(12.4,1.25):null})
  return out
}
// The people who get on each chair, worked out as chairlift.js draws them on it: chair after chair comes over the loading line, `gap`
// seconds apart, with the people whose seats they are. So whoever has shuffled through the queue is on the next chair, in the
// same clothes. Counted from the start of the day and remembered; the same on every device.
function chairs(plan,c){
  if(plan.chairs)return plan.chairs
  const {total,length,side}=cable(c),n=Math.round(total/31),gap=total/n/ropeSpeed,on=length+PI*radius+load.d,first=Math.floor(-on/(total/n))-3
  const people=[],before=[0],when=e=>(on+e*total/n)/ropeSpeed
  const more=e=>{
    while(before.length<=e-first+1){
      const k=first+before.length-1,i=((-k)%n+n)%n,lap=Math.round((k+i)/n),h=hash(i,lap),mask=[0,1,2,4,3,6,5,7,7,3,6,2,7,5,1,4][Math.floor(h*16)]
      // Whoever has the seat furthest from the queue goes first.
      for(const j of side>0?[0,1,2]:[2,1,0])if(mask&1<<j){
        const id=i*3+j
        people.push({e:k,at:side*SEATS[j],look:[(jackets[Math.floor(hash(lap,i)*10)]+j*3)%10,(Math.floor(hash(i+lap,7)*10)+id)%10,12+id%4,15]})
      }
      before.push(people.length)
    }
    return before[e-first]
  }
  return plan.chairs={gap,when,more,people,next:t=>Math.floor((t*ropeSpeed-on)/(total/n))+1}
}
// scenery.js crowdSpots and sceneryPlan, which hands them over itself: this file is loaded before that one. Without them
// nobody is posted.
let scenery=null
export function lend(plans){scenery=plans}
// Kept per course: the drawn crowd and the one a rider can touch ask for the same. Trees are planted where somebody asks, in the
// 90 m pieces of forest.js, and without their height on the snow: the whole forest took most of the time of a plan.
const grounds=new WeakMap(),groundsOf=c=>{
  if(!grounds.has(c)){const keep=keepClear(c),plan=scenery.sceneryPlan(c,keep),clear=scenery.clearOf(c,plan,keep),trees=[];grounds.set(c,{poles:plan.sections.flatMap(q=>q.poles),houses:plan.sections.flatMap(q=>q.chalets),
    // As wide as they look: the skirt of a rock, the boughs of a tree.
    props:[...plan.sections.flatMap(q=>q.rocks.map(k=>({x:k.x,d:k.d,r:1.8*k.r}))),...scenery.propsOf(c,plan,[]).filter(p=>p.kind!=='rock')],
    // What stands between d0 and d1. A piece's last trees stand up to 1.2 m into the next.
    near(d0,d1){
      const out=[...this.props]
      for(let k=Math.max(0,Math.floor((d0+26.8)/90));k<=(d1+28)/90&&k*90<c.length+257;k++)
        out.push(...trees[k]??=scenery.plantings(c,clear,k*90-28,k*90-27,()=>0).filter(t=>!t.solid).map(t=>({x:t.x,d:t.d,r:.1+.14*t.h})))
      return out.filter(p=>p.d>d0&&p.d<d1)
    }})}
  return grounds.get(c)
}
// The nearest free place to (x,d) off the piste, clear of everything a rider can run into, `wide` metres more round it than one
// person needs; `snug` is right by the wall of a house.
function roomOn(c,taken,others){
  const nodes=cable(c).nodes,tow=dragLine(c),far=(q,x,d,m)=>Math.hypot(q.x-x,q.d-d)>m
  return (x,d,wide=0,edge=2,tries=90,snug=false)=>{
    const near=groundsOf(c).near(d-30,d+30)
    let best=null,least=.75,steep=0
    for(let k=0;k<tries;k++){
      const r=1.5*Math.ceil(k/10),a=k*TURN,px=x+r*Math.cos(a),pd=d+r*Math.sin(a),h=(u,v)=>floorOf(c)(px+u,-pd-v)
      if(Math.abs(px-c.center(pd))>c.half(pd)+edge+wide&&near.every(q=>snug&&q.hx?!contact({a:0,...q,ex:q.hx,ez:q.hz,rr:0},px,pd,.6+wide):far(q,px,pd,(q.r??Math.hypot(q.hx,q.hz))+.6+wide))
        &&[...others,...taken].every(q=>far(q,px,pd,.9+wide+(q.wide||0)))&&nodes.every(n=>Math.hypot(n.x-px,n.z+pd)>4.1+wide)
        &&!(tow&&(pd>tow.d0-3-wide&&pd<tow.d1+2.5+wide&&Math.abs(px-tow.at(pd)-.9)<1.3+wide||[tow.d0,tow.d1].some(d=>Math.hypot(px-tow.at(d)+3,pd-d-1)<3+wide))) // nor where people come and go round its huts
        // Where things stand, the most level snow round about, or none. Last, because it takes the longest.
        &&(steep=wide&&Math.hypot(h(1,0)-h(-1,0),h(0,1)-h(0,-1))+.012*r)<least){
        best={x:px,d:pd};least=steep
        if(!wide||snug)break
      }
    }
    return best
  }
}
const TURN=2.399
// Where that has somebody stand: the lift's attendants, those who wait at the finish and the ski school past
// it; and one more who sweeps between the barriers.
function posted(c,low,side,others){
  if(!scenery)return []
  const {spots}=scenery.crowdSpots(c),out=[],room=roomOn(c,out,others),add=(p,a)=>{
    const at=a.tool?p:room(p.x,p.d)
    if(at)out.push({type:'stand',pose:'walk',tier:1,base:true,x:at.x,d:at.d,yaw:p.ry,turn:0,scale:p.s||1,id:out.length*5.3+c.seed%97,...a})
  }
  const staff=(p,tool)=>add(p,{tier:0,tool,look:[HIVIS,1,12,7],menu:['work','work','look','work','wave']})
  spots.filter(p=>p.kind==='attendant').forEach(p=>staff(p,1))
  staff({x:low.x+side*8.2,d:-low.z-.7,ry:side*1.9},2)
  const race=timed(c.mode)||c.mode==='cross',people=spots.filter(p=>p.kind!=='attendant'&&p.kind!=='groomer'&&p.kind!=='cannon').slice(7)
  people.forEach((p,k)=>{
    if(k>4&&mood(c.m)==='evening')return // the school
    // The third stands with the first, so that somebody talks at the finish (crowd-talk.js).
    if(k===2)p={...p,x:people[0].x+.35,d:people[0].d+1.25,ry:people[0].ry}
    if(k<5)add(p,{...k%2||k>2?{}:{circle:-1},pose:race&&p.kind!=='carry'?'walk':'ski',foot:p.kind==='carry'?1:0,look:[jackets[(k*3+c.seed)%10],(k*7+c.seed)%10,pantsOf[(k+c.seed)%6],15],menu:p.kind==='carry'?['look','stamp']:['look','wave','phone','look','map']})
    // The teacher shows and waves, the small ones stamp their feet, look about and wave back.
    else if(k===5)add(p,{pose:'ski',look:[SCHOOL,9,12,15],say:-1,menu:['talk','talk','wave']})
    else add(p,{pose:'ski',tier:k<8?1:2,look:[kids[k%7],(k*3)%10,pantsOf[k%6],15],menu:['look','stamp','look','wave']})
  })
  life(c,out,room,scenery.crowdSpots(c).bench,others)
  // On race runs a small crowd on both sides of the last metres. Beyond where a rider can get (offpiste.js), so nobody can run into them: drawn only.
  if(race){
    const rng=random(c.seed*19+7)
    for(let k=0;k<16;k++){
      const s=k%2?1:-1,d=c.length-13+(k>>1)*2.1+rng(),at=room(c.center(d)+s*(c.half(d)+4.1+.8*rng()),d,0,3.95),child=rng()<.2
      if(at&&Math.abs(at.d-d)<4)out.push({type:'stand',pose:'walk',tier:k<8?1:2,base:true,apart:true,...at,yaw:-s*(PI/2+.5),turn:0,scale:child?.66:1,id:out.length*5.3+c.seed%97,
        look:[child?kids[k%7]:jackets[Math.floor(rng()*10)],Math.floor(rng()*10),pantsOf[Math.floor(rng()*6)],7],menu:['look','stamp','phone','look']})
    }
  }
  return out
}
// Round the chalets and huts, by the weather and the hour the course is made for: how many on a balcony, and what goes on in the snow.
const BUSY={sun:[3,['sledge','wax','snowman','photo','patrol']],early:[1,['wax','patrol','photo']],late:[2,['photo','sledge','wax','patrol']],
  snow:[1,['snowman','sledge','patrol','wax']],staff:[0,['patrol']],evening:[3,['round','round','round','patrol']]}
const COLD=['pocket','talk','pocket','stamp','pocket']
export function mood({sky='',type,weather}){
  if(weather===5)return 'evening'
  if(type==='moon'||/Blizzard|storm/i.test(sky))return 'staff'
  if(/^First|Sunrise/.test(sky))return 'early'
  if(type==='snow')return 'snow'
  return type==='sunset'||/^Last/.test(sky)?'late':'sun'
}
function life(c,out,room,bench,others){
  const [full,acts]=BUSY[mood(c.m)],rng=random(c.seed*17+101),start=Math.floor(rng()*acts.length)
  const wear=(child=false)=>[child?kids[Math.floor(rng()*7)]:jackets[Math.floor(rng()*10)],Math.floor(rng()*10),pantsOf[Math.floor(rng()*6)],7]
  // Whoever came later has clothes of their own: one more turn of the dice, and everybody after them would be somebody else.
  const own=n=>[jackets[Math.floor(10*hash(c.seed+n,31))],Math.floor(10*hash(c.seed+n,32)),pantsOf[Math.floor(6*hash(c.seed+n,33))],7]
  const add=(a,look=wear(a.scale<.8))=>out.push({type:'stand',pose:'walk',tier:1,base:true,turn:0,scale:1,look,id:out.length*5.3+c.seed%97,...a})
  const facing=(p,q)=>Math.atan2(q.x-p.x,p.d-q.d),sunny=mood(c.m)==='sun'
  // On a bench: something hot to drink or a bowl of soup, and in between the face in the sun.
  const served=n=>{const soup=hash(n,83)<.5;return {prop:soup?14:5,menu:[soup?'eat':'sip',sunny?'bask':'look',soup?'eat':'sip',sunny?'bask':'wave']}}
  if(full){const y=c.heightAt(bench.x,bench.d);add({x:bench.x,d:bench.d,y,yaw:bench.ry,seat:.495,...served(c.seed)})}
  // Three friends in the light, some with a mug.
  const round=p=>{
    for(const m of [0,1,2]){
      const a=p.x+2.1*m,q={x:p.x+.66*Math.sin(a),d:p.d-.66*Math.cos(a)},cup=rng()<.45
      add({...q,yaw:facing(q,p),wide:.3,say:[1,-1,0][m],prop:cup?5:0,menu:cup?['talk','sip','pocket','sip']:COLD})
    }
  }
  // Whatever finds no room at one house has the first turn at the next; one patroller is enough.
  const turns=[...acts.slice(start),...acts.slice(0,start)]
  groundsOf(c).houses.forEach((h,n)=>{
    // Beside an itinerary, and in a snowstorm in the open, only the patrol.
    const calm=h.d<c.length&&(c.itinerary||bleak(c,h.d))
    const s=h.scale,yaw=h.yaw??.29,co=Math.cos(yaw),si=Math.sin(yaw),at=(u,v)=>({x:h.x+s*(u*co+v*si),d:h.d-s*(v*co-u*si)}),deck=h.landmark&&scenery.hutDesigns[h.landmark].deck
    // On the balcony that looks up the run: at the rail with a mug, two of them talking, or on the bench by the wall (homestead.js).
    const places=deck?[[-.62*deck[0],deck[2]-.5],[-.62*deck[0]+.85/s,deck[2]-.5],[.6*deck[0],deck[2]-.5]]:[[-1.75,2.98],[-1.75+.85/s,2.98],[2.4*(rng()<.5?-1:1),2.58]]
    const y=h.y+s*(deck?deck[3]+.13:1.16),many=calm?0:Math.min(full,Math.floor(rng()*(full+1.6)))
    for(let k=0;k<many;k++){
      const [u,v]=places[many===1&&!deck?2:k],sits=v===2.58,two=many>1&&k<2
      const p=at(u,v)
      if(sits&&k>0&&u<0||others.some(q=>Math.hypot(q.x-p.x,q.d-p.d)<.9))continue
      // A zero-width refuge porch has no third lookout spot. Do not pile
      // another guest onto an occupied step, or move them off its footing.
      const duplicate=deck?.[0]===0&&isNewMountain(c.mountain)&&out.some(q=>q.type==='stand'&&q.x===p.x&&q.d===p.d&&q.y===y)
      add({...p,y,yaw:yaw+(two?(k?-1:1)*.9:0),say:two?k?-1:1:0,seat:sits?.4*s:0,prop:rng()<.8||sits?5:0,tier:k?2:1,menu:two?['talk','sip','talk','look']:['sip','look','sip','wave'],...sits?served(h.x+k):{}})
      // Where the hill comes up through the terrace nobody stands: they would be in the snow.
      if(duplicate||c.heightAt(p.x,p.d)>y+.1)out.pop() // Keep the same seeded outfits and activities on the rest of the course.
    }
    // A mountain hut brings it to the table. These clothes: black trousers, no pack, no goggles over the eyes (crowd-people.js).
    if(deck?.[0]&&many&&[-.35,0,.5].every(u=>{const q=at(u*deck[0],deck[2]-1.12);return c.heightAt(q.x,q.d)<y+.1}))add({...at(-.35*deck[0],deck[2]-1.12),to:at(.5*deck[0],deck[2]-1.12),type:'haul',apart:true,range:[h.d-6,h.d+6],y,yaw,id0:7*n},[4,1,15,7])
    // In the snow nearby; past the finish the six houses stand close together, so by day at every other one.
    if(h.d>c.length&&n%2&&acts[0]!=='round')return
    const side=rng()<.5?-6.5:6.5;let act,p,wide
    for(act of calm?turns.filter(q=>q==='patrol'):turns){
      wide={sledge:3.4,snowman:1.7,photo:1.9,wax:1.2,patrol:2.1,round:1.2}[act]
      // A round stands right in the light of a window.
      for(const [u,v] of act==='round'?[[1.86,5.4],[-1.86,5.4],[5.5,0],[-5.5,0],[0,-5.5]]:[[side,3.5],[-side,3.5]]){const q=at(u,v);if(p??=room(q.x,q.d,wide,2,...act==='round'?[21,true]:[]))break}
      if(p)break
    }
    if(!p)return
    turns.splice(turns.indexOf(act),1)
    if(act!=='patrol')turns.push(act)
    const to=facing(p,{x:c.center(p.d),d:p.d}),by=(a,q)=>({x:p.x+q*Math.sin(a),d:p.d-q*Math.cos(a)}),first=out.length
    if(act==='patrol'){
      const red={torch:true,look:[SCHOOL,9,12,15]}
      // After dark, in a storm and off the pistes only the patrol is about.
      if(!full||calm||acts[0]==='round')add({...p,...red,yaw:to,tier:0,prop:9,bed:[1.05,0,0],menu:['look','stamp','wave','look']})
      else{
        // Somebody has hurt a knee and sits across the rescue sledge; one of the patrol kneels in front of them, the other is on the radio.
        // Side by side across the slope, so that nobody is above or below the others.
        const h=(u,v)=>c.heightAt(p.x+u,p.d+v),to=Math.atan2(h(-.5,0)-h(.5,0),h(0,.5)-h(0,-.5))
        const at=(u,yaw,a,look)=>add({x:p.x+u*Math.cos(to),d:p.d+u*Math.sin(to),yaw,...a},look)
        at(-1.05,to,{...red,tier:0,prop:9,bed:[1.05,0,0],menu:['radio','look','radio','wave']})
        at(.1,to+PI/2,{seat:.42,hurt:true,menu:['look','pocket','look']},own(n))
        at(.95,to-PI/2,{...red,kneel:1,menu:['work','work','look']},red.look)
      }
    }
    else if(act==='round')round(p)
    else if(act==='wax')add({...p,yaw:to,prop:10,bed:[0,0,.5],menu:['work','work','look','work']})
    else if(act==='photo'){
      const a=by(to+PI/2,1.7),b=by(to-PI/2,1.7)
      add({...a,yaw:facing(a,b),prop:6,menu:['film','film','look']})
      add({...b,yaw:facing(b,a),menu:['wave','look','wave','stamp']})
    }else if(act==='snowman'){
      const a=by(to,-.62),b=by(to+.5,.72)
      add({...a,yaw:to,scale:.66,prop:7,bed:[0,0,.92],menu:['work','look','work','wave']})
      add({...b,yaw:facing(b,p),scale:.6,menu:['work','work','stamp']})
    }else for(const m of [0,1])add({...p,type:'haul',yaw:0,m,r:2.6,range:[p.d-3,p.d+3],look:wear(m),id0:p.x*7+500,...m?{scale:.62,prop:8,seat:.3,bed:[0,0,0,0,0]}:{}})
    // The others keep off the whole of it. The new finish houses face
    // across the valley, so a ground guest there may start facing away.
    for(let k=first;k<out.length;k++){
      out[k].wide=wide-.6
      if(h.tag)out[k].villageGuest=true
    }
  })
}
// What those at the finish make of the rider (solids.js leaves them in c.skier): how much they are watching, and the seconds since
// somebody finished or fell within sight. It moves nobody, only heads and arms.
const SIGHT=170
function watchRace(c,t){
  const f=c.fans??={near:0,joy:-99,woe:-99,t,d:0,down:false},r=c.skier,dt=clamp(t-f.t,0,.2)
  if(t<f.t)f.joy=f.woe=-99
  f.t=t
  if(!r)return
  const to=c.length-r.d,down=r.down>0||!!r.crash
  if(to<=0&&f.d<c.length&&f.d>c.length-30)f.joy=t
  if(down&&!f.down&&to>-10&&to<SIGHT)f.woe=t
  f.d=r.d;f.down=down
  f.near+=((to>-25&&to<SIGHT&&r.speed>1?smooth(SIGHT,.6*SIGHT,to):0)-f.near)*(1-Math.exp(-2*dt))
}
function cheer(a,o,c,t){
  const f=c.fans,r=c.skier
  if(!f||!r)return
  // Not all at the same moment.
  const e=t-f.joy-.5*a.fan,w=t-f.woe-.15-.4*a.fan,joy=smooth(0,.35,e)*smooth(7,5.4,e),woe=smooth(0,.4,w)*smooth(4.6,3.4,w)*(1-joy),heed=Math.max(f.near,joy,woe),calm=1-heed
  if(heed<.01)return
  for(const k of ['read','stamp','wave','sip','pocket','fuss','bask'])o[k]*=calm
  o.talk=heed>.3?null:o.talk
  // The head goes with the rider, and the body when that is not enough.
  const to=wrap(Math.atan2(r.x-o.x,o.d-r.d)-o.yaw),swing=a.villageGuest?1.60:1.30
  const body=a.seat||a.y!=null?0:clamp(to-clamp(to,-.9,.9),-swing,swing)*heed
  o.yaw+=body;o.glance=mix(o.glance,clamp(to-body,-1.2,1.2),heed)
  const go=f.near*(1-joy)*(1-woe),free=!a.prop&&!o.foot,sticks=a.pose==='ski'
  if(a.prop===12){o.bell=Math.max(go,joy);o.woe=woe}
  else if(free&&!sticks&&a.fan<.8)o.clap=go
  else if(!o.foot)o.wave=Math.max(o.wave,go*smooth(-.2,.5,Math.sin(t*.9+40*a.fan)))
  if(free){o.cheer=joy;o.woe=woe}
  else if(a.prop!==12)o.wave=Math.max(o.wave,joy)
}
// Where the one with the skis is in going there and back, and when friends wave to each other.
// What people do while they wait: one thing for a while, then another, by a clock of their own. `id` is who they are.
const hailing=({h})=>smooth(ON+.8,ON+1.4,h)*smooth(ON+5,ON+4.2,h)
function strolled(a,t){
  const leg=Math.hypot(a.b[0]-a.a[0],a.b[1]-a.a[1])/a.v,cycle=2*leg+STAY+3.4,r=((t%cycle)+cycle)%cycle
  return {leg,r,h:r-leg,back:r-2*leg-STAY}
}
export function bide(o,t,id,menu){
  const long=9+5*trait(id*.713,71),u=t/long+trait(id*.713,72),n=Math.floor(u),f=(u-n)*long,w=smooth(.5,1.3,f)*smooth(long-.4,long-1.2,f)
  const what=menu[Math.floor(trait(id*.713+.37*n,73)*menu.length)]
  if(what==='phone'||what==='map'){o.read=w;o.prop=what==='map'?2:1}
  else if(what==='stamp')o.stamp=w
  else if(what==='work')o.work=w
  else if(what==='pocket')o.pocket=w
  else if(what==='radio'||what==='boot'||what==='cream'||what==='snack'||what==='selfie'){o.fuss=w;o.how=what}
  else if(what==='bask')o.bask=w
  else if(what==='eat')o.sip=w*smooth(.1,.7,Math.sin(1.7*f))
  else if(what==='film')o.film=w
  else if(what==='sip')o.sip=smooth(.8,2,f)*smooth(4.6,3.4,f)
  else if(what==='wave'){o.wave=smooth(.5,1,f)*smooth(4,3.4,f);o.glance=(trait(id,74)<.5?-1:1)*.8*o.wave}
  return what
}
const WAITERS=['phone','boot','look','map','snack','stamp','wave','cream','look','selfie','stamp']
// How long the one with the skis stays at the far end, and the skis are on after ON seconds: put down, one boot in, then the other.
const STAY=30,ON=6
const kit=(o,e)=>{o.foot=1-smooth(.2,1.6,e);o.left=1-smooth(2,3,e);o.right=1-smooth(3.4,4.4,e);o.apart=1-smooth(4.8,ON,e)}
// The rest of the public, by how well they ski and how hard the run is:
// beginners in a snowplough, more ski-school classes, good skiers linking
// short turns and a few very fast ones who come past everybody. Their own
// random stream, so the people above (and the rocks and trees kept clear of
// them) stay where they were.
const crowdOf={
  green:['beginner','class','good','beginner','fast','beginner','good'],
  blue:['beginner','good','class','beginner','fast','good','good'],
  red:['good','class','good','good','fast','good','beginner'],
  black:['good','fast','good','good'],
  itinerary:[]
}
const GAP=52
const withSledge=c=>[0,1].map(m=>({type:'cruise',pose:'ski',tier:1,sled:true,side:c.seed%2?1:-1,v:5.5,wave:38,af:.1,band:.68,ride:210,rest:9,d0:-3,phase:.3,back:5*m,edge:.9,look:[SCHOOL,9,12,15],scale:1}))
function variety(c,span){
  const rng=random(c.seed*31+7),out=[],mix=crowdOf[c.level],n=mix.length&&Math.round(span/GAP)
  const wear=(style=0)=>[jackets[Math.floor(rng()*10)],Math.floor(rng()*10),pantsOf[Math.floor(rng()*6)],15+style]
  let classes=0
  for(let g=0;g<n;g++){
    const kind=mix[g%mix.length],side=rng()<.5?-1:1,at={side,d0:(g+rng())*GAP,phase:rng(),edge:.9}
    // Every fourth group only on the highest detail; none at the lowest, beyond the ones close by.
    const tier=g%4===3?2:1,add=(a,m=0)=>out.push({type:'cruise',pose:'ski',tier,back:2.3*m,scale:1,...at,...a})
    if(kind==='beginner'){
      // Wide turns that wander, and a stop every forty metres or so.
      const slow={pose:hash(g,c.seed)<.35?'board':'ski',v:2.1+1.1*rng(),wave:20+8*rng(),af:.11+.02*rng(),band:.68+.06*rng(),wobble:.3,ride:30+30*rng(),rest:6+7*rng()}
      for(let m=0;m<1+(rng()<.45);m++)add({...slow,edge:.9-.07*m,look:wear(PLOUGH)},m)
    }else if(kind==='class'){
      // Classes of children on the easy runs, of grown-ups on the harder ones and every other time.
      const small=c.level!=='red'&&classes++%2===0,v=small?2.9:3.6,lead={v,wave:small?16.5:19,af:.1,band:.71,ride:150,rest:15}
      for(let m=0;m<6;m++)add({...lead,tier:m<4?1:2,back:2.2*m,lag:2.2*m/v,edge:.9-.045*m,
        look:m?small?[kids[(m+3)%7],Math.floor(rng()*10),pantsOf[m%6],15+PLOUGH]:wear(PLOUGH):[SCHOOL,9,12,15+CARVE],scale:m&&small?.62+.03*(m%3):1},m)
    }else if(kind==='good'){
      const board=rng()<.3,own={pose:board?'board':'ski',v:9+5*rng(),wave:board?24+10*rng():15+8*rng(),af:.06+.04*rng(),band:.66+.12*rng(),ride:260+200*rng(),rest:6+8*rng()}
      for(let m=0;m<1+(rng()<.4);m++)add({...own,mixed:true,phase:at.phase+.3*m,edge:.9-.07*m,look:wear(CARVE)},2*m)
    }else add({fast:true,v:16+4*rng(),wave:44+16*rng(),af:.07,band:.66+.08*rng(),ride:620+300*rng(),rest:5+4*rng(),look:wear(TUCK)})
  }
  return out
}
// Who is with whom. Everyone in a group sets off together, but not all are equally quick: those first at the next stop wait
// for the last one, and none leaves before they have had their rest together. A class rides as one, on its teacher's track.
function together(riders){
  const groups=new Map()
  for(const a of riders)groups.get(a.d0)?.push(a)??groups.set(a.d0,[a])
  for(const group of groups.values()){
    const first=group[0],school=first.lag!=null
    // Whoever films is well ahead of the others.
    const films=!school&&!first.sled&&hash(Math.floor(first.d0),5)<.5
    group.forEach((a,m)=>{
      if(!school&&m)a.v=first.v*(films?.9:1)*(1-.05*m)
      Object.assign(a,{m,size:group.length,like:first.i,lead:first.v,school,films:films&&!m})
    })
    const green=group.findLastIndex(a=>a.look[3]>>4===1),clumsy=school||first.fast?-1:green<0&&first.rest>=11?0:green
    // Time enough at a stop to get up again.
    if(clumsy>=0)for(const a of group){a.clumsy=clumsy;a.rest=Math.max(first.rest,11)}
    for(const a of group)a.green=green>=0
    first.tutor=school&&group[1]?.scale<.8
  }
  return [...groups.values()]
}
// Whether one of this group sits down or falls over instead of coming to a proper stop after ride `n`, a beginner often and a
// good skier once in a while; the others stop there for them. Only beginners do it out on the run.
const spill=(a,l,n)=>a.clumsy>=0&&!l.kind&&trait(n+.37*a.like,61)<(a.green?.35:.1)
// How far down they are, 0..1: over in the last 4 or 5 m of the ride, sliding on, and up again in time to brush off the
// snow before the group moves on.
const tipped=(a,l,r)=>r-(1-Math.sqrt(1.05/l.ride))*takes(a,l)
const spilt=(a,l,r)=>smooth(0,.45,tipped(a,l,r))*smooth(5,6.3,l.cycle-r)
// How they stand at a stop: toward each other.
const facing=a=>PI/2+(a.size<2?.5:a.school?a.m?.75:-1.1:a.m?.55:-.55)
// What they do at a stop, `r` seconds into leg `l` (number `n`), at time t: turned to each other to talk, one
// films those still on their way or points something out down the valley, a teacher talks to the class. Returns which way
// they face; o.see is where they look and o.heed how much. Angles are from straight up the hill, toward the middle.
function pause(a,{l,r,n},t,o){
  const left=l.cycle-r,all=r-l.last,here=smooth(0,1,all)*smooth(0,1,left),there=r-takes(a,l)
  let face=facing(a)
  o.see=o.heed=0
  // In the queue, facing the gate, one thing and another to pass the time.
  if(l.kind==='line'||l.kind==='gone'){if(bide(o,t,a.i,WAITERS)==='look'&&a.size>1)o.talk=here*Math.sin(t*.8+a.like)*(a.m?-1:1);for(const k of ['read','stamp','wave','fuss'])o[k]*=here;o.easy=here;return PI*.999}
  if(l.kind==='hut'&&a.pose==='ski'){
    // A drink at the hut: out of the skis, which stand in the snow beside them, closer together, and back into them to go on.
    const w=Math.min(all,left),cup=smooth(ON+.3,ON+1.1,w)
    if(w>0){kit(o,ON-w);o.hold=1;o.d+=.8*a.m*o.foot}
    if(cup){o.drink=cup;o.prop=5;bide(o,t,a.i,['sip','talk','look','sip']);o.sip*=cup}
    if(a.size>1){o.talk=here*Math.sin(t*.8+a.like)*(a.m?-1:1);face=a.m?2.7:.5}
  }else if(a.school){
    // The class listens; the teacher shows them where to go next.
    o.talk=a.m?-here:here
    if(!a.m){o.see=2.2;o.heed=o.point=smooth(3,4,all)*smooth(6.5,5.5,all)}
    // What comes next, the teacher first and then one after the other.
    o.drill=smooth(0,.7,all-(a.m?8+.35*a.m:6.8))*smooth(1.6,2.3,left)
  }else if(spill(a,l,n)){
    const me=a.m===a.clumsy
    o.talk=here*(me?-.8:.8)
    if(me)o.brush=smooth(5.4,4.9,left)*smooth(2.6,3.1,left)
    // The friend looks down at them until they are ready.
    else{o.see=a.m>a.clumsy?2.7:.3;o.heed=smooth(0,1,there)}
  }else if(a.size>1){
    const say=Math.sin(t*.8+a.like),shown=smooth(2,2.8,all)*smooth(6,5.2,all)*smooth(3.8,4.8,left)
    o.talk=here*(a.m?a.m===1?-say:Math.min(0,say)-.2:say)
    if(all<1.2){
      // Up the hill for those still coming.
      o.see=.12;o.heed=smooth(0,1.2,there)*smooth(1.2,0,all)
      if(!a.m&&a.pose==='ski'&&!a.films)o.wave=smooth(.8,1.6,there)*smooth(.6,-.2,all)
      if(a.films){o.film=o.heed;face=mix(face,.35,o.film)}
    }else if(shown){
      // One of them, not always the same, has seen something, and all look.
      o.see=2.75;o.heed=shown
      if(((n+a.like)%a.size+a.size)%a.size===a.m)o.point=shown
    }
  }
  // Where pistes part, one of them looks at the map first.
  if(l.kind==='choice'&&!a.m&&a.pose==='ski'){o.read=smooth(.6,1.4,all)*smooth(3,2.2,left);if(o.read){o.prop=2;o.wave=0;o.point*=1-o.read;o.film*=1-o.read}}
  // Boarders sit down in the snow for it, see to the binding of the back foot, and stand up with the others.
  if(a.pose==='board'&&!(a.m===a.clumsy&&spill(a,l,n))){
    o.sit=smooth(.9,2,there)*smooth(1.9,3,left);o.strap=o.sit*smooth(7.6,6.8,left)*smooth(3.2,3.8,left);o.film=0
  }
  // Up the hill over the shoulder before they set off.
  if(left<3){o.see=0;o.heed=smooth(3,2.2,left)*smooth(0,.5,left)}
  return face
}
// Nobody stops where those coming down cannot see them: just over a crest, or where a jump lands.
const sights=new WeakMap(),landing=(c,d)=>c.rolls.some(j=>d>j.d-3&&d<j.d+32)
// Whether the snow above hides somebody at the edge of the run, from the waist down, from a skier 25 to 45 m up the hill.
function hidden(c,d,side){
  const x=d=>c.center(d)+.9*side*c.half(d),y=c.heightAt(x(d),d)+1
  for(const far of [25,45]){
    if(d<far+5)continue
    const eye=c.heightAt(c.center(d-far),d-far)+1.6
    for(let q=4;q<far-3;q+=3)if(c.heightAt(mix(x(d),c.center(d-far),q/far),d-q)>mix(y,eye,q/far))return true
  }
  return false
}
// ---- a day on the hill ----
// Every group goes round all day on a plan of its own: over the brow behind the start, down the run from stop to stop, through
// the finish and away between the houses, and after a while (the lift) down from the top again. The hill hides where a
// round begins (TOP) and where it ends (goneBy()). A leg is a ride and the stop after it: `last` is when all of them are there and
// `cycle` when they go on; they stop at the edge of the run or a row further in, where nobody else ever does.
const TOP=-38
function goneBy(c){
  const L=c.length,up=(d,h)=>c.heightAt(c.center(d),d)+h
  for(let d=L+60;d<L+200;d+=4){
    const eyes=[L-4,L+6]
    if(eyes.every(e=>{for(let q=e+4;q<d;q+=4)if(up(q,0)>mix(up(e,2.5),up(d,2),(q-e)/(d-e)))return true}))return d+4
  }
  return L+200
}
// As wide as the snow is for people: past the finish the houses stand a little way in.
const lane=(c,d)=>c.half(d)-(d>c.length?6*smooth(c.length,c.length+16,d):0)
function rounds(groups,c,out,tow){
  const L=c.length,late=mood(c.m)==='late',long=mood(c.m)==='evening'?2.2:1,rng=random(c.seed*23+41),seen=sights.get(c)??sights.set(c,new Map()).get(c),taken=[0,1,2,3].map(()=>new Uint8Array(Math.ceil(out-TOP)+20))
  const poor=(d,side)=>{
    const k=Math.round(d/5)*side
    if(d<5||d>L-20)return false
    if(!seen.has(k))seen.set(k,landing(c,5*k*side)||hidden(c,5*k*side,side))
    return seen.get(k)
  }
  const find=(g,want,reach,most=Infinity,drink=false)=>{
    const {side,lag}=g[0],long=Math.max(...g.map(a=>a.back))+1.3
    for(let q=0;q<=reach;q+=1.5)for(const s of q?[1,-1]:[1])for(const rows of lag!=null||drink?[[0,1]]:[[0],[1]]){ // a class takes up both rows, and so do those with a drink
      const d=want+s*q,lo=Math.floor(d-long-TOP),hi=Math.ceil(d+1.3-TOP),of=rows.map(k=>taken[k+(side>0?2:0)])
      if(lo<0||d>most||of.some(row=>row.subarray(lo,hi).includes(1))||poor(d,side))continue
      for(const row of of)row.fill(1,lo,hi)
      return {d,edge:rows[0]?.87:1}
    }
  }
  // The houses right beside the run, with room for three groups at each.
  const huts=scenery?groundsOf(c).houses.map(h=>({d:h.d,side:h.x<c.center(h.d)?-1:1,off:Math.abs(h.x-c.center(h.d))-c.half(h.d),room:Math.round(3*long)})).filter(h=>h.d<L-40&&h.off<7):[]
  // Nobody stops right at a marker pole.
  if(scenery)for(const p of groundsOf(c).poles)taken[p.s>0?2:0].fill(1,Math.floor(p.d-1-TOP),Math.ceil(p.d+1-TOP))
  // As a run starts there is somebody by the first hut, somebody about to set off beside the start and somebody coming over the brow.
  const stage1=new Set(['hut','top','new'])
  // Where they leave the run for the drag lift nobody rests.
  const off=!late&&tow?.way?.leave
  if(off)for(const row of taken.slice(0,2))row.fill(1,Math.floor(off-14-TOP),Math.ceil(off+2-TOP))
  // Late in the day nobody is left above the patrol, who start just ahead of the player: when they come by at d.
  let sweep=null,patrol=null
  if(late)groups.sort((g,h)=>(h[0].patrol||0)-(g[0].patrol||0))
  for(const g of groups){
    if(g[0].patrol&&patrol){Object.assign(g[0],patrol);continue} // side by side
    const a=g[0],legs=[],near=huts.filter(h=>h.side===a.side&&h.room&&a.pose==='ski'&&!a.school&&!a.fast&&!a.patrol&&!a.sled)
    let from=TOP,at=0,hut=near[stage1.has('hut')?0:Math.floor(rng()*near.length)]
    const go=(to,rest,more)=>{
      // Now and then one of them has fallen behind.
      const ride=to-from,slow=g.at(-1),wait=g.length>1&&!a.school&&ride>60&&rng()<.4?Math.min(8,.3*ride/slow.v):0,last=takes(slow,{ride,wait})
      legs.push({from,ride,at,last,wait,cycle:last+rest,edge:1,...more});at+=last+rest;from=to
    }
    // Up again by the drag lift, but for the fast ones and those on a board; late in the day everybody goes home.
    const meet=off&&a.side<0&&!a.fast&&!a.sled&&g.every(b=>b.pose==='ski')&&find(g,off-16-20*rng(),40,off-12),last=meet?meet.d-40:L-40
    for(let next=from+(rng()<.4&&!a.fast?46+16*rng():a.ride*(.6+.8*rng()));;){
      // Once a round a drink at a hut on their side, if there is one.
      const drink=hut&&from<hut.d-25&&next>hut.d-.4*a.ride,want=drink?hut.d:next,p=want<last&&find(g,want,drink?8:.3*a.ride,Infinity,drink)
      if(want>=last)break
      if(p&&p.d>from+20){go(p.d,drink?long*(50+50*rng()):Math.max(a.clumsy<0?0:11,a.rest*(.8+.7*rng())),{edge:drink?.93:p.edge,kind:drink&&'hut'});if(drink)hut.room--}
      if(drink){hut=null;if(!p)continue} // no room: a rest further on, as ever
      next=Math.max(want,from)+a.ride*(.75+.5*rng())
    }
    // Most of the others stop once more between the houses past the finish, a few for their drink.
    const bar=!meet&&a.pose==='ski'&&!a.school&&!a.sled&&rng()<.35*long,p=meet||!a.fast&&!a.patrol&&rng()<.7&&find(g,bar?L+23+16*Math.floor(3*rng()):L+13+34*rng(),12,Infinity,bar)
    if(p)go(p.d,bar?long*(40+40*rng()):14+16*rng(),{edge:bar?.93:p.edge,kind:bar?'hut':'met'})
    if(!meet)go(out,5+10*rng(),{kind:'gone'})
    let start=onHill-rng()*at
    const first=legs[0].from+legs[0].ride<60?legs[0]:null,what=first?.kind||(first?'top':a.v>7?'new':'')
    const staged=stage1.delete(what)
    if(staged)start=onHill-(what==='hut'?first.last+8:what==='top'?first.cycle-7:-1)
    if(late){
      const end=legs.at(-1),down=end.at+end.last
      if(a.patrol){start=onHill-12;sweep??=d=>{const l=legs.find(l=>d<=l.from+l.ride)||end;return l.at+l.last*(d-l.from)/l.ride-12}}
      else{
        const least=Math.max(down/L*120,...legs.map(l=>l.at+(l===end?l.last:l.cycle)-sweep(l.from+l.ride)+12))
        start=onHill-Math.min(down,least+rng()*(down-least))
      }
      // The next round begins long after the patrol is down.
      const more=Math.max(0,onHill-start+1500-at);end.cycle+=more;at+=more
    }
    const plan={legs,lap:at,off:start,out}
    if(meet){
      Object.assign(plan,{trips:[],tow})
      tow.join({n:g.length,v:g.at(-1).v,legs,trips:plan.trips,rested:at,start:-onHill-rng()*(at+150),fix:staged?start:null,away:5+10*rng()})
    }
    for(const b of g)Object.assign(b,plan)
    if(a.patrol)patrol=plan
  }
}
// ---- up again by the drag lift ----
// On the green runs those on its side go up again by the drag lift: they gather at the edge of the run above it, glide over to the
// queue, go up on the bars as their turn comes, and off behind the top hut.
// People take the hangers in the order they queue: when hanger k is away boarded(k) of them are gone, and number `id` rides on
// hangerOf(id). LEAD seconds before it is there the gate lets them through, and those behind move up. The numbers that no group
// from the run has taken are anybody's, who come round from behind the lift's hut.
export const LEAD=4.2
const PLACES=11,PACE=1.05
export const boarded=(k,per)=>per*(k-Math.floor((k+1)/3))
export const hangerOf=(id,per)=>{const q=Math.floor(id/per);return q+1+Math.ceil(q/2)}
// What the one with that number wears, and whether it is a child.
export function dressedAs(id,o){
  const l=o.look??=[0,0,0,0]
  l[0]=jackets[Math.floor(hash(id,1)*10)];l[1]=Math.floor(hash(id,2)*10);l[2]=pantsOf[Math.floor(hash(id,3)*6)];l[3]=15
  o.s=hash(id,4)<.18?.66:1;o.torch=hash(id,5)<.4
  return o
}
// The snow as it is drawn, for those who stand or go where it is some way off the hill's own height.
const floors=new WeakMap(),floorOf=c=>floors.get(c)??floors.set(c,drawnGround(c)).get(c)
// The easiest line from the edge of the run to the end of the queue, back from the gate through the maze. None where the bank
// between them is too steep.
const ways=new WeakMap()
function wayTo(c,line){
  if(ways.has(c))return ways.get(c)
  const {d1,at}=line,x1=at(d1),snow=floorOf(c),props=scenery?groundsOf(c).near(d1-92,d1+10):[];let best=null,least=Infinity
  for(let d=d1-10;d>d1-90;d-=8){const a=[c.center(d)-c.half(d)+.3,d],size=p=>(p.r??Math.hypot(p.hx,p.hz))+.7,beside=props.filter(p=>p.x+size(p)>Math.min(a[0],x1-3.6)&&p.x-size(p)<Math.max(a[0],x1+3)&&p.d+size(p)>d);for(const via of [-1,1.4,3])for(const bend of [0,.3,.6]){
    const b=[x1+via,d1+8],way=[[x1-3.6,d1+8],b,...bend?[[mix(a[0],b[0],.5-.5*bend),mix(d,b[1],.5+.35*bend)]]:[],a]
    let y=snow(a[0],-d),climb=0,most=0,up=0,down=0,hits=props.some(p=>Math.hypot(p.x-a[0],p.d-d)<2)?2:0
    for(let i=way.length-1;i>0;i--){
      const [ax,ad]=way[i],[bx,bd]=way[i-1],L=Math.hypot(bx-ax,bd-ad),n=Math.ceil(2*L)
      for(let j=1;j<=n&&most<1.3&&up<.7&&down<.9;j++){
        const x=mix(ax,bx,j/n),q=mix(ad,bd,j/n),h=snow(x,-q),s=(h-y)*n/L
        climb=Math.max(0,climb+h-y);most=Math.max(most,climb);up=Math.max(up,s);down=Math.max(down,-s);y=h
        hits+=beside.some(p=>Math.hypot(p.x-x,p.d-q)<size(p))
        // Never along the track, nor through its attendant.
        if(q<d1+1.5&&Math.abs(x-at(q)-sheave)<1.7||Math.hypot(x-x1-2.6,q-d1-.6)<1.3)most=9
      }
    }
    const cost=2*most+up+.5*down+.15*hits
    if(cost<least&&most<1.3&&up<.7&&down<.9){least=cost;best=way}
  }}
  if(best){
    const leave=best.at(-1)[1],up=leave-14,path=[...dragMaze(c,line).path,[x1-4.6,d1+6.3],[x1-4.6,d1+7.2],...best,[c.center(up)-c.half(up)+.3,up]]
    best={leave,path,long:path.reduce((s,[x,d],i)=>i<path.length-1&&i?s+Math.hypot(x-path[i-1][0],d-path[i-1][1]):s,0)}
  }
  ways.set(c,best)
  return best
}
function dragged(c,line){
  const {step,per}=dragStep(c,line),{d0,d1,at}=line,x=at(d1),P=(u,w)=>[x-u,d1+w],groups=[],ours=new Set(),way=wayTo(c,line),time=way&&(way.long-PLACES*PACE)/4+2;let next=0
  return {line,step,per,L:d1-d0,way,time,mine:null,from:-Infinity,known:Infinity,
    hut:[...dragMaze(c,line).path,P(4.8,6),P(4.8,3),P(4.6,1.4),P(4.05,0),P(4.05,-1.1)],
    ours(id,T){this.more(T);return ours.has(id)},
    join(g){groups.push(g);g.ready=g.start+g.rested;this.known=-Infinity},
    // Whose turn is when: whoever is ready first takes the next numbers. Worked out in that order from long before the day's
    // first run, as far as somebody asks: `known` is when the first of them starts on a round not yet worked out.
    more(T){
      while(T>=this.known){
        const g=groups.reduce((a,b)=>b.ready<a.ready?b:a),{legs,n,start}=g,meet=legs.at(-1),from=meet.from+meet.ride,near=(way.leave-from)/g.v,go=near+.6
        // They leave their last stop so that they are at the queue as the last place in it gets free.
        let k=Math.ceil((g.ready+go+time+LEAD)/step)
        if(!taken(k))k++
        const id=Math.max(next,boarded(k-1,per)+PLACES-1),up=hangerOf(id-PLACES+1,per)*step-LEAD-time-start
        const end=hangerOf(id+n-1,per)*step+(this.L-3)/towSpeed+4+g.away-start
        next=per*Math.ceil((id+n)/per)
        for(let m=0;m<n;m++)ours.add(id+m)
        g.trips.push({start,legs:[...legs.slice(0,-1),{...meet,cycle:up-go-meet.at},{from,ride:way.leave-from,at:up-go,last:near,wait:0,cycle:go,edge:1,kind:'off'},
          // Whoever has been held up for longer than there is to wait goes down to the finish instead.
          {kind:'tow',from:way.leave,ride:0,at:up,last:0,wait:0,cycle:end-up,edge:1,id,slack:hangerOf(id,per)*step-LEAD-start-up-time-2}]})
        g.start+=end
        if(g.start<g.fix&&g.start+1.3*end>g.fix)g.start=g.fix
        g.ready=g.start+g.rested
        this.known=Math.min(...groups.map(g=>g.start))
      }
    }}
}
// How many metres back from the gate number `id` stands in the queue at time T, and how fast it moves up.
const line_={at:0,go:0}
function inLine({step,per},id,T){
  const f=(T+LEAD)/step,k=Math.floor(f),B=boarded(k,per),jump=B-boarded(k-1,per),w=smooth(0,.45,f-k)
  line_.at=PACE*(id-B+jump*(1-w));line_.go=jump?4*w*(1-w):0
  return line_
}
// On the way along a line of points, `q` metres back from its front and `gone` from where they set off: round the corners, and
// wider while they are quick.
function onWay(path,q,o,gone=9){
  const w=Math.min(mix(.45,2.4,smooth(14,19,q)),.05+.5*gone),a=walk(path,q-w),b=walk(path,q+w)
  o.x=(a.x+b.x)/2;o.d=(a.d+b.d)/2;o.yaw=Math.atan2(a.x-b.x,b.d-a.d)
}
// Those who wait stand still most of the time: no need to look for the place again.
function waitAt(a,path,q,o){
  const s=a.stands??={q:NaN,x:0,d:0,yaw:0}
  if(s.q===q){o.x=s.x;o.d=s.d;o.yaw=s.yaw}else{onWay(path,q,o);s.q=q;s.x=o.x;s.d=o.d;s.yaw=o.yaw}
}
// From the gate to the track by the wheel, up the hill behind the grip, and off to the left at the top, out of the way behind the
// hut; `e` seconds after the hanger leaves the bottom. The half of the T-bar goes by the number.
function onBar({line,per,L,step,mine,from},id,e,o){
  const {d0,d1,at}=line,seat=((id%per)+per)%per,side=sheave+(per>1?(seat?-.36:.36):0),s=e*towSpeed
  o.off=2;o.yaw=0
  if(e<0){
    const u=smooth(-LEAD,-LEAD+3.4,e)
    o.x=at(d1)+mix(-1.4,side,u);o.d=d1+mix(2.2+PACE*seat,0,u);o.yaw=1.1*Math.sin(PI*smooth(.1,1,u));o.shuffle=4*u*(1-u)
  }else if(s<L-3){o.x=at(d1-s)+side;o.d=d1-s+lags(s)}
  else{
    const x=at(d0),path=[[at(d0+3)+side,d0+3+lags(L)],[x+.55,d0+3.1],[x-.9,d0+2.3],[x-2.9,d0+1.95],[x-4.2,d0+1],[x-4.05,d0]],q=Math.max(0,s-L+3-.9*(1-seat))
    const a=walk(path,q),b=walk(path,q+.5)
    o.x=a.x;o.d=a.d;o.yaw=Math.atan2(b.x-a.x,a.d-b.d)*smooth(0,1,q);o.show=q<8
  }
  // Nobody where the player is: on their hanger, or where they stand waiting for it (boardview.js).
  if(hangerOf(id,per)===mine||s<from)o.show=false
}
// One of a group from the run on that way at time T, `t` by their own clock.
function byLift({tow},c,a,{l,t0},t,T,o){
  const {way,step,per,time}=tow,id=l.id+a.m,e=T-hangerOf(id,per)*step,u=clamp((t-t0-.7*a.m)/time)
  o.k=1;o.off=1
  if(e>-LEAD){onBar(tow,id,e,o);return}
  const s0=way.long+a.back,{at,go}=inLine(tow,id,T)
  if(u<1){
    const q=u=>mix(s0,at,ease(u,.12,.45)),s=q(u)
    onWay(way.path,s,o,s0-s)
    const v=(s-q(Math.min(1,u+.01)))/(.01*time),{x,d,yaw}=o
    // Into the bend with the whole body.
    if(v>1){onWay(way.path,s+1,o,s0-s);o.roll=clamp(Math.atan(v*v*wrap(o.yaw-yaw)/9.8),-.45,.45)}
    // From the edge, and round from where they stood.
    o.x=mix(x,c.center(d)-c.half(d)*(a.lag!=null?a.edge:l.edge-.02*(a.back>0)),1-smooth(0,a.lag!=null?16:6,s0-s));o.d=d
    o.yaw=mix(facing(a),yaw<0?yaw+2*PI:yaw,smooth(0,.1,u))
    o.speed=Math.min(1,v/4);o.shuffle=u>.5?smooth(1.8,.6,v):0;o.easy=1-smooth(.5,2.5,v)
  }else{
    waitAt(a,way.path,at,o)
    o.easy=1;o.shuffle=go;bide(o,T,id,WAITERS)
    for(const w of ['read','stamp','wave','fuss'])o[w]*=1-o.shuffle
    o.glance*=o.wave
  }
}
// How long one of them takes for the ride of a leg, never more than 70 m behind the first, and which leg they are on at time t: kept until it is over.
const takes=(a,l)=>Math.min(l.ride/a.v+(a.m&&a.m===a.size-1?l.wait:0),l.ride/a.lead+70/a.v)*(l.slow||1)||1e-9 // `slow`: so many times slower than they ski
function stage(a,t){
  if(a.on&&t>=a.on.t0&&t<a.on.t1)return a.on
  let {legs,trips}=a,round,start
  if(trips){
    // How long they wait at the last stop and when they are up again is different every time.
    a.tow.more(t)
    round=trips.length-1
    while(round&&trips[round].start>t)round--;
    ({start,legs}=trips[round])
  }else{round=Math.floor((t-a.off)/a.lap);start=a.off+round*a.lap}
  let i=legs.length-1
  while(i&&legs[i].at>t-start)i--
  let l=legs[i]
  if(l.slack<a.late)l=l.down??={...l,kind:'gone',ride:a.out-l.from,last:(a.out-l.from)/a.v}
  const t0=start+l.at
  return a.on={l,was:i?legs[i-1]:trips?.[round].was??legs.at(-1),n:(trips?.[round].n??round*legs.length)+i,t0,t1:t0+l.cycle,time:takes(a,l)}
}
// The hill's own rule: whoever comes from behind looks out for those below. They ease off behind someone slower, go by
// with room to spare and leave room for anyone resting at the edge. Worked out from where everybody's own track has them at
// this time, never from where anybody was before, so it is the same on every device. Sets o.x and o.d at time T, or `next`
// (1) a moment later, to see which way that takes them; returns whether anyone made a difference.
// Where everyone is along the run, worked out once for each moment from a table of plain numbers. Infinity for
// anybody who is not on their way down it.
function spreadOut(plan,c,T){
  let now=plan.now
  if(!now){
    now=plan.now={s:new Float64Array(plan.list.length).fill(Infinity),who:Int32Array.from(plan.list.filter(a=>a.type==='cruise'),a=>a.i)}
    now.of=new Float64Array(5*now.who.length)
  }
  const fell=(c.falls?.size||0)+1e4*(c.held?.n||0)
  // Somebody knocked over since?
  if(now.at!==T||now.c!==c||now.fell!==fell){
    now.at=T;now.c=c;now.fell=fell
    const {s,who,of}=now,falls=c.falls?.size,late=c.held?.late
    for(let k=0,j=0;k<who.length;k++,j+=5){
      const i=who[k],a=plan.list[i],t=falls?clockOf(c,a,T):late?T-late[i]:T
      a.late=T-t
      if(!(t>=of[j]&&t<of[j+1])){
        // Whoever leaves the run is in the others' way for a moment more.
        const g=stage(a,t),off=g.l.kind==='tow',near=off&&t<g.t0+LEAVES
        of[j]=off&&!near?g.t0+LEAVES:g.t0;of[j+1]=near?g.t0+LEAVES:g.t1;of[j+2]=g.time;of[j+3]=off&&!near?Infinity:g.l.from-a.back;of[j+4]=g.l.ride
      }
      s[i]=of[j+3]+of[j+4]*ease(Math.min(1,(t-of[j])/of[j+2]))
    }
  }
  return now.s
}
const BACK_OFF=3.5,PASS=1.9,SOON=.3,LEAVES=1.5,mate={},ahead={}
function track(plan,a,T,c,o,next=0){
  const soon=T+next*SOON,{d,k,u,side,edge,g}=leg(a,clockOf(c,a,soon),own)
  o.d=d;o.push=0
  // Where they stand is worked out once.
  if(u===1){o.x=g.x??=c.center(d)+a.side*lane(c,d)*mix(a.band,edge,side);return false}
  const half=lane(c,d),y=half*across(a,d,k,half,side,edge)
  o.x=c.center(d)+a.side*y
  if(k===1||g.l.file||!a.others.length)return false
  let left=0,right=0,back=0
  const {who,far:fars}=a,spread=spreadOut(plan,c,T)
  for(let j=0;j<who.length;j++){
    let dd=spread[who[j]]-d;const far=fars[j]
    if(dd>17*far+5||dd<-10*far-3)continue
    const b=a.others[j],slower=b.v<a.v
    leg(b,clockOf(c,b,soon),mate,next?undefined:spread[b.i])
    if(next)dd=mate.d-d
    // Nobody is there at the very top and bottom, where one of them starts again.
    const heed=(slower?1:mate.k)*smooth(0,25,Math.min(mate.d-TOP,plan.out-mate.d))*(mate.g.l.kind==='tow'?smooth(LEAVES,0,mate.r):1)
    if(!heed)continue
    if(slower&&a.lag==null)back=Math.max(back,heed*Math.min(BACK_OFF,.07*g.l.ride)*smooth(22,7,dd)*smooth(-13,3,dd))
    const w0=11*far,w=heed*smooth(5+w0,5,dd)*smooth(-3-w0,-3,dd)
    if(!w)continue
    // By the middle of the run, or outside of someone who keeps to the middle; anyone at rest is at the edge.
    const at=half*across(b,mate.d,mate.k,half,mate.side,mate.edge),inner=Math.min(0,at-PASS-y),outer=Math.max(0,at+PASS-y)
    const need=clamp(b.band<.62?mix(outer,inner,mate.k):inner,Math.min(0,.52*half-y),Math.max(0,.91*half-y))
    left=Math.min(left,need*w);right=Math.max(right,need*w)
  }
  if(!left&&!right&&!back)return false
  o.d-=back*(1-k);o.push=(left+right)*(1-k)
  const wide=lane(c,o.d),y1=wide*across(a,o.d,k,wide,side,edge)
  o.x=c.center(o.d)+a.side*clamp(y1+o.push,.5*wide,Math.max(.92*wide,y1))
  return true
}
// They look out for the rider too: they pick a side of them (solids.js leaves them in c.skier) and leave room, starting well
// before the rider is there. The side is kept per course for the whole pass, so the drawn skier and the one the rider could
// touch are the same. This much, like a knock, is between this rider and them; without a rider near nobody is moved.
const ROOM=2.5,LOOK=18
// Set while place() is asked about another moment than now (heed, further down, looks a tick back, a little ahead and up and
// down a skier's own clock, many times a tick): such a look leaves alone what is remembered between this rider and them (the
// side chosen for the pass, where someone cut off stands, a fall of an earlier run).
let peek=false
function giveWay(c,a,o,free,side){
  const x0=o.x,r=c.skier,passes=c.passes??=new Map(),dd=r?Math.abs(o.d-r.d):Infinity
  if(dd>LOOK+16){if(!peek)passes.delete(a.i);return}
  const wide=smooth(6,10,c.half(o.d)),look=LOOK+(a.look[3]>>4===1?0:wide*clamp(1.1*((r?.speed||0)-a.v-4),0,16)) // sooner when they come fast, but for a beginner and where there is no width to choose a side in
  if(dd>look){if(!peek)passes.delete(a.i);return}
  // The rider's place across the piste, carried round the bend to where this skier is.
  const mid=c.center(o.d),most=.9*c.half(o.d),x=r.x-c.center(r.d)+mid,room=(a.fast?ROOM:1.9)+.4*wide,fits=s=>Math.abs(x+s*room-mid)<most-1.5*wide // their turns go on meanwhile: room to spare at the edge
  let s=side||passes.get(a.i)
  // Where a rider's tick steps the crowd as well (heed, further down: every single run in play) the two rules work as one,
  // never one against the other. The room is measured from where the skier really is (`at`: heed may have taken their own
  // turns out and be holding a line, e.off m from the plan), not from where the plan's turn would have them. And one side
  // between the two for the pass: the side heed has them easing to already, if it has one, and not across the rider's line
  // for want of room at the edge (heed never crosses it). notice() takes the side kept here. (Someone who has just got up
  // from a fall stands where they lay, by the plan's own place until then: e.fit brings theirs in from nothing, no step.)
  const m=moods.get(c),e=m?.by.get(a.i),at=o.x+(e&&!e.f&&!e.gone?e.off*smooth(0,1,e.fit??1):0)
  if(!s){s=e?.hold&&e.who===r&&e.side||Math.sign(at-x)||-a.side;if(!m&&!fits(s))s=-s}
  if(!peek)passes.set(a.i,s)
  const edge=Math.max(most,Math.abs(o.x-mid))
  o.x=clamp(o.x+s*clamp(room-s*(at-x),0,4.5)*(1-smooth(5,look,dd))*free,mid-edge,mid+edge)
  o.shove=o.x-x0
}
// ---- knocked over ----
// A rider who runs into someone harder than KNOCK m/s puts them down: they
// slide on with the blow, lie for a moment and get up again, DOWN seconds
// in all, then carry on that much later along their own line. Kept per
// course by the crowd's clock, so the drawn person and the one the rider
// touches (two plans) are the same.
export const KNOCK=3,DOWN=4.6
const SLIDE=1.4,BACK=3
// Returns whether they went down. (vx, vd) is the rider's velocity.
// One name, two callers: by the crowd's clock (T a number: folkAt's .knock, and whoever no rider's tick has in hand), or
// for a skier heed has in hand, with the rider in T's place (or nobody: a body sliding into them) and the way and speed
// the two met at (bumped, further down; scenery.js Lift hands it to solids.js as c.knock).
export function knock(c,i,T,impact,vx,vd){
  if(typeof T!=='number')return bumped(c,i,T,impact,vx,vd)
  if(!(impact>KNOCK))return false
  const m=c.falls??=new Map()
  const old=m.get(i),v=Math.hypot(vx,vd)||1,L=clamp(impact*.45,1.2,5)
  // Already down, or only just up and back on their line.
  if(old&&T>=old.t0-1&&T<old.t0+DOWN+BACK)return false
  m.set(i,{t0:T,late:old&&T>=old.t0?old.late+DOWN:0,sx:vx/v*L,sd:Math.max(vd/v,.2)*L,side:vx<0?-1:1,spin:1.6+impact*.12})
  return true
}
// The fall in progress for person a at crowd time T, if any. A run started
// again is a new day: falls from later in the old one are forgotten.
function fallOf(c,a,T){
  const m=c.falls,hit=m&&m.get(a.i)
  if(!hit)return null
  if(T<hit.t0-1){if(!peek)m.delete(a.i);return null}
  return hit
}
// Their own clock: stopped while they are down.
const lateBy=(hit,T)=>hit?hit.late+clamp(T-hit.t0,0,DOWN):0
const clockOf=(c,a,T)=>T-(c.falls?lateBy(fallOf(c,a,T),T):0)-(c.held?c.held.late[a.i]:0)
// ---- minding the rider ----
// What the rider makes people do takes time out of their own day, and a group keeps together: `rate` is how fast the clock of
// each person goes (1 as ever, 0 stopped) and `late` how far behind it is by now. Like a knock this is between this rider and
// them, kept per course, so that the one drawn and the one the rider could touch are the same.
//  - a beginner freezes in the plough when somebody comes at them fast from behind;
//  - nobody sets off into the way of a rider coming down, or below a jump while one is on the way to it;
//  - whoever can be there first comes over to a rider who has fallen, stops just above and beside them, where the camera
//    sees them, and goes on once they are up.
const ABOVE=1,BESIDE=2.2,WAIT=12,HURRY=4,BACK_TO=22
// How far they have left their own track for that, at d: 0, all of it when they are there, and 0 again BACK_TO m further on.
const over=(h,d)=>smooth(h.from,h.d-ABOVE-1,d)*(1-smooth(h.d+1,h.d+BACK_TO,d))
const aside=q=>q?.across??q?.x // on the open mountain, as seated() has the rider
// Somebody the rider cuts off, on High and Ultra (`lively`): they wobble, brake, stand across the hill where they are, shake their head
// (crowd-notice.js) and ski on after STOP seconds. Once in a while each, and not everybody.
const STOP=3.6,AGAIN=30
function cutOff(h,g,s,spots,r,T){
  for(const b of g){
    const q=spots[b.i],gap=r.d-s[b.i],past=T-(h.cut.get(b.i)?.t??-99)
    if(!q||past<AGAIN||q.down||!(gap>.3&&gap<Math.max(3,.55*b.v))||!(Math.abs(q.shove)>1)||r.jump>1.5||h.rate[b.i]<1)continue
    // They were there first: the rider came across, or by and in front of them.
    if(!(Math.abs(Math.sin(r.yaw))*r.speed>2.2||r.speed>b.v+2)||hash(b.i,Math.floor(T/AGAIN))>.75)continue
    for(const e of g){const p=spots[e.i];h.cut.set(e.i,{t:T,d:s[e.i],me:e===b,shift:p?.shove||0,back:0,side:Math.sign(wrap((p?.yaw??PI)+(e.pose==='board'?1.25:0)-PI))||1})}
    return
  }
}
// One of the friends whom heed (further down) has down in the snow, or late by its own clock after a fall, is not yet past
// when their plan is: the way over to the rider is kept for them until they are, so that nobody steps aside as it is dropped.
const lagging=(c,h)=>{
  const by=moods.get(c)?.by
  if(by?.size)for(const b of h.group){const e=by.get(b.i);if(e&&!e.gone&&!e.stay&&(e.f||e.lag)&&e.d<=h.d+BACK_TO)return true}
  return false
}
export function mindRider(plan,c,T,spots=[],lively=false){
  let h=c.held
  if(!h||T<h.T-1||T>h.T+1)h=c.held={T,n:(h?.n||0)+1,late:new Float64Array(plan.list.length),rate:new Float64Array(plan.list.length).fill(1),waited:new Map(),lip:new Map(),busy:false,help:null,up:0,cut:new Map()}
  const dt=clamp(T-h.T,0,.1),r=c.skier
  // Whoever is late, or early, has made up for it in the queue, where their place goes by this clock alone, or while the whole
  // group is out of sight between two rounds; whoever is later than that keeps the rest.
  if((plan.tow||plan.flat)&&Math.floor(T)!==Math.floor(h.T))for(const g of plan.groups)if(h.late[g[0].i]){
    const {l,t0,t1}=stage(g[0],T-h.late[g[0].i]),gone=l.kind==='gone'
    // Each by their own clock: whoever was knocked over is later still.
    if((gone?t1-T<4:l.kind==='tow'&&T>t0+plan.tow.time+4)&&g.every(b=>clockOf(c,b,T)>t0+(gone?takes(b,l):plan.tow.time+4))){for(const b of g){h.late[b.i]=Math.max(0,T-t1);h.rate[b.i]=1}h.n++}
  }
  // While nobody is held up, a look round some fifteen times a second will do.
  if(!dt||!h.busy&&T>h.T&&T-h.T<.06)return
  h.T=T
  // Where they were in the last picture is near enough, and worked out already.
  const last=plan.now,s=last?.c===c&&T-last.at<.1&&T>=last.at?last.s:spreadOut(plan,c,T),there=r&&!r.ended,down=there&&(r.down>0||!!r.crash),v=there?r.speed:0
  h.up=down?0:h.up+dt
  // Where a rider who is still sliding will come to rest.
  const slide=down?v*v/10:0,rest=down?r.d+slide:0,x1=down?r.x+Math.sin(r.yaw)*slide:0,help=h.help
  if(help){
    help.t+=dt
    if(down&&!help.over){if(h.rate[help.group[0].i]>.1){help.x=x1;help.d=rest}}
    // The rider goes first.
    else if(h.up>1&&(r?.d>help.d+14||h.up>7))help.over=true
    if(help.t>50)help.over=true
    if(help.over&&s[help.group.at(-1).i]>help.d+BACK_TO&&!lagging(c,help)||help.t>90)h.help=null
  }else if(down){
    // Whoever is there first, with room enough to come across and stop; on the inner side of a rider at the edge of the run.
    const out=(x1-c.center(rest))/c.half(rest)
    let soon=20
    for(const g of plan.groups){
      const a=g[0],low=Math.max(...g.map(b=>s[b.i])),gap=rest-low-ABOVE,x=aside(spots[a.i])
      if(a.school||!(x!=null)||gap<a.v*a.v/8||gap<3+1.1*Math.abs(x-x1)||gap>150||g.some(b=>s[b.i]<TOP+8||h.rate[b.i]<1))continue
      const t=clockOf(c,a,T),{l,t0}=stage(a,t),at=t-t0,time=gap/a.v+(at>l.last?(l.cycle-at)/HURRY:0)
      // Not if they stop on the way there.
      if(at<=l.last&&at/l.last>.05&&gap>l.ride*(1-ease(Math.min(1,at/l.last)))-6)continue
      if(time<soon){soon=time;h.help={group:g,who:new Set(g.map(b=>b.i)),side:Math.abs(out)>.6?Math.sign(out):Math.sign(x1-x)||a.side,x:x1,d:rest,from:Math.max(low,rest-30),t:0}}
    }
  }
  // Nothing to mind: a rider who stands or is not there, and everybody at their own pace.
  if(v<=3&&!h.help&&!h.busy)return
  h.busy=false
  for(const g of plan.groups){
    const a=g[0],gap=s[a.i]-(r?r.d:-1e9),late=h.rate[a.i]!==1
    if(gap===Infinity){for(const b of g)h.rate[b.i]=1;continue} // on the lift
    if(!late&&(gap>90||gap<-40&&h.help?.group!==g))continue
    let goal=1
    const t=clockOf(c,a,T),{l,t0}=stage(a,t),at=t-t0
    if(h.help?.group===g&&!h.help.over){
      const left=h.help.d-ABOVE-Math.max(...g.map(b=>s[b.i]))
      goal=at>=l.last?HURRY:Math.min(1.25,Math.sqrt(8*Math.max(0,left))/a.v)
    }else if(at>=l.last){
      const waited=h.waited.get(a.i)||0
      // The lip of the jump they rest below, if any.
      if(!h.lip.has(a.i))h.lip.set(a.i,c.rolls.find(j=>s[a.i]>j.d&&s[a.i]<j.d+60)?.d)
      if(v>3&&l.cycle-at<1.2&&waited<WAIT&&gap>-2&&(gap<4.5*v||h.lip.get(a.i)>r.d-30&&h.lip.get(a.i)<r.d+90)){goal=0;h.waited.set(a.i,waited+dt)}
    }else{
      h.waited.delete(a.i);h.lip.delete(a.i)
      if(lively&&!down&&!a.school&&!a.sled&&r)cutOff(h,g,s,spots,r,T)
      const cut=h.cut.get(a.i)
      if(T-cut?.t<STOP){goal=0;cut.d=s[a.i]}
      if(!a.school)for(const b of g){
        const gap=s[b.i]-(r?r.d:-1e9),close=v-b.v
        if(b.look[3]>>4===1&&gap>1&&close>4&&gap<2.3*close&&Math.abs((aside(spots[b.i])??1e9)-r.x)<5)goal=.25
      }
    }
    const was=h.rate[a.i],now=Math.min(at>=l.last?HURRY:1.25,was+clamp(goal-was,-dt*(at>=l.last?9:8/a.v),dt*(at>=l.last?9:3.5/a.v))),lost=dt*(1-now)
    if(now===1&&was===1)continue
    h.busy=true
    for(const b of g){h.rate[b.i]=now;h.late[b.i]+=lost}
    h.n++
  }
}
// What rocks and trees keep clear of (scenery.js, forest.js): the bottom
// station's gates, huts, queue lanes and the walker's path, the drag-lift
// maze, and the people standing at the piste side. Boxes are [x0,x1,d0,d1].
// Always the daytime plan, so a run keeps the same rocks and trees at night.
export function keepClear(c){
  const {nodes,side}=cable(c),low=nodes.at(-1),top=nodes[0],{list,line}=folkPlan(c,false,false),boxes=[side>0?[low.x-3.5,low.x+14,-low.z-7.5,-low.z+4]:[low.x-14,low.x+3.5,-low.z-7.5,-low.z+4]]
  // The foot of every tower, and the top station's attendant beside it (scenery.js crowdSpots).
  for(const p of nodes)boxes.push([p.x-1.2,p.x+1.2,-p.z-1.2,-p.z+1.2])
  boxes.push([Math.min(top.x,top.x+side*5.6),Math.max(top.x,top.x+side*5.6),-top.z-3.6,-top.z+1.2])
  if(line){const x=line.at(line.d1);boxes.push([x-6,x+4,line.d1-2,line.d1+8])}
  return {boxes,spots:list.filter(a=>a.type==='stand'&&a.y==null&&!a.base).map(({x,d})=>({x,d}))}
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
  if(c.open)return settle(plan,a,t,c,o)
  o.show=true;o.rises=1;o.roll=0;o.speed=0;o.down=0;o.s=a.scale||1;o.y=undefined;o.turn=0;o.talk=null;o.lie=0;o.lift=0;o.skid=0;o.glance=0;o.point=0;o.film=0;o.heed=0;o.sit=0;o.brush=0;o.strap=0;o.slide=false;o.clap=0;o.bell=0;o.cheer=0;o.woe=0;o.thumb=0;o.fright=0;o.fell=0;o.mind=0;o.cut=-1;o.sway=0;o.v=0
  o.off=0;o.drill=0;o.haul=0;o.fuss=0;o.bowl=0;o.bask=0;o.toast=0;o.tray=0;o.kneel=0;o.stamp=0;o.read=0;o.pocket=0;o.wave=0;o.shuffle=0;o.crouch=0;o.halt=0;o.foot=0;o.apart=0;o.left=0;o.right=0;o.clock=t;o.tool=0;o.work=0;o.drink=0;o.hold=0;o.sip=0;o.seat=0;o.cam=0;o.tow=0;o.ride=0;o.bed=null
  if(a.type==='cruise'&&!a.base)o.easy=0 // only a queue stands easy
  const T=t+(plan.shift||0),hit=fallOf(c,a,T)
  if(a.type==='cruise'||a.type==='stroll'){t=clockOf(c,a,T);a.late=T-t}
  const on=a.type==='cruise'?stage(a,t):null
  if(on?.l.kind==='tow')byLift(plan,c,a,on,t,T,o)
  else if(on){
    const style=a.look[3]>>4,busy=track(plan,a,T,c,o),{d:d1,k,u,l,n,r,side,edge}=own,{x,d}=o,half=k<1?lane(c,d):1,speed=u===1?0:a.v/(on.l.slow||1)*Math.min(1,u/.12,(1-u)/.12+.05)
    // The way their own track runs there; with others about, and how fast they are making room (not worth it far from the
    // viewer: Crowd.update() says where that is, o.eye).
    let dx=0
    if(k<1){const q=d+.6,wide=lane(c,q);dx=c.center(q)+a.side*wide*across(a,q,k,wide,side,edge)-c.center(d)-a.side*half*across(a,d,k,half,side,edge)}
    if(busy&&!(Math.abs(d-o.eye)>90)){track(plan,a,T,c,ahead,1);dx+=.6*a.side*(ahead.push-o.push)/(.4+Math.max(0,ahead.d-d))}
    const help=c.held?.help?.who.has(a.i)?c.held.help:null
    if(help){
      // Each friend a little further out; and up to the rider whoever else is in front.
      const mid=c.center(help.d),most=.95*c.half(help.d),to=clamp(help.x-help.side*(BESIDE+1.1*a.m),mid-most,mid+most)-x,w=over(help,d1)
      dx+=to*(over(help,d1+.6)-w);o.x+=to*w;o.d=mix(d,d1,w)
    }
    o.speed=Math.min(1,speed/4)
    // A beginner on a board is down on the heel edge with it across the hill, drifting one way and then the other.
    const slides=style===1&&a.pose==='board',travel=slides?PI-1.35+.3*Math.sin(2*PI*(d/a.wave+a.phase)):Math.atan2(dx,-.6)
    // Stopped: turned toward the piste or each other. On a board the body faces across it.
    const twist=a.pose==='board'?1.25:0,rest=-a.side*(k>.6?pause(a,{l,r,n},t,o):PI/2)-twist,swing=wrap(rest-PI)-wrap(travel-PI)
    // Round by way of straight down the hill, whichever way they face.
    o.yaw=k>.999?rest+.08*Math.sin(t*.37+a.d0):travel+swing*smooth(.6,1,k)
    if(k===1&&o.heed)o.glance=clamp(wrap(-a.side*o.see-o.yaw-twist),-1.5,1.5)*o.heed
    // Lean into the turn by the lateral acceleration. Tight turns ask for more than anyone has: all of it scaled down, not
    // cut off, so they roll from edge to edge and do not flip.
    const turn=o.turn=2*turnsBy(a,d),most=Math.min(.75,speed*speed/9.8*sway(a,half,d)*half*(2*PI/waveAt(a,d))**2)*(1-k)
    // No two turns alike: each is taken a little early or late, and leaned into more or less. The track stays the same.
    o.roll=most?a.side*clamp(Math.atan(most*Math.sin(PI*(turn+.26*vary(a.like,turn,1))))*(.85+.28*vary(a.like,turn,2)),-.55,.55):0
    const f=turn-Math.floor(turn)
    // The tails of an ordinary skier slide out toward the end of a turn and are gathered in again for the next.
    o.skid=style===0&&most?smooth(.35,.75,f)*(1-smooth(.8,1,f))*(1-k)*Math.min(1,u/.12):0
    if(o.skid)o.yaw-=a.side*(Math.floor(turn)&1?-1:1)*.34*o.skid
    if(slides)o.roll=(.2+.05*Math.sin(t*1.7+a.i))*smooth(0,.12,u)*(1-smooth(.88,1,u))*(1-smooth(.6,1,k))
    o.halt=smooth(.88,.94,u)*(1-smooth(.985,1,u))
    if(u>.5&&a.m===a.clumsy&&spill(a,l,n)){
      const f=spilt(a,l,r)
      if(f){
        // Down on the seat, or right over on one side.
        // After a moment there they sit up, and beat the snow off the jacket.
        const g=tipped(a,l,r),over=a.pose==='board'||trait(n+.37*a.like,62)<.5?0:smooth(3.3,2.4,g)
        o.sit=f*(1-over);o.lie=(trait(n,63)<.5?-1:1)*PI/2*f*over;o.lift=.2*o.s*f*over
        o.brush=Math.max(o.brush,smooth(3.5,4,g)*smooth(6.4,7.2,l.cycle-r));o.slide=g<1.3
        o.down=1;o.roll*=1-f;o.speed*=1-f;o.skid=0
      }
      if(tipped(a,l,r)>0)o.fell=1
    }
    o.show=standing(plan,a,on,u,T)
    // In front of the small ones their teacher skis backwards for part of the way, with both hands out to them.
    if(a.tutor&&u>.25&&u<.6){const w=smooth(.25,.25+4/on.l.ride,u)*smooth(.6,.6-4/on.l.ride,u);o.yaw+=a.side*PI*w;o.roll*=1-2*w;o.skid=0;o.drill=.75*w}
    if(a.sled&&!a.m){o.bed=a.bed??=[0,0,-1.8];o.prop=9;o.haul=1}
    if(on.l.step&&u<1)o.shuffle=Math.min(1,8*u*(1-u))
    // From one side to the other: is anybody left?
    if(a.patrol&&k<.5)o.glance=Math.sin(t*.6)
    // Braking for the rider's sake, or stopped: across the hill, to look down at them; a beginner stays in the plough.
    const rate=c.held?c.held.rate[a.i]:1
    if(rate<1&&k<1){
      o.speed*=rate;o.roll*=rate*rate;o.skid*=rate;o.halt=Math.max(o.halt,4*rate*(1-rate))
      if(help){
        const w=smooth(.6,.05,rate)
        o.yaw+=w*wrap(help.side*(PI/2+.45)-(a.pose==='board'?1.25:0)-o.yaw)
      }else if(style===1)o.fright=smooth(1,.5,rate)
    }
    // Cut off: a wobble, and stopped across the hill where they are; only once they ski again do they come back to their own track.
    const cut=c.held?.cut.get(a.i),e=cut?T-cut.t:-1
    let held=0
    if(e>=0&&k<1&&d1-cut.d<22){
      held=1-smooth(6,20,d1-cut.d)
      if(!help)o.yaw+=smooth(.6,.05,rate)*wrap((twist?PI/2+.15:PI+cut.side*1.4)-o.yaw)
      if(cut.me){
        const w=smooth(0,.12,e)*smooth(1.7,.6,e);o.cut=e
        o.roll+=.2*w*Math.sin(10*e);o.yaw+=.13*w*Math.sin(7*e);o.fright=Math.max(o.fright,w)
      }
    }
    // Beginners manage only part of the way.
    o.shove=0
    if(k<1&&held<1)giveWay(c,a,o,(1-k)*(1-held)*(style===1?.6:1),help?-help.side:0)
    if(held){
      if(rate===0&&!peek){const at=cut.at??=[o.x+cut.shift,o.d];cut.shift=at[0]-o.x;cut.back=at[1]-o.d} // stands still, whoever they would be making room for
      o.x+=cut.shift*held;o.d+=cut.back*held
    }
    o.k=k
    o.sway=k<1?a.side*half*(across(a,d,k,half,side,edge)-mix(a.band,edge,side)):0
    // (Their pace along the run as they really make it: a group keeps to its first, the clock of someone held up runs slow.)
    o.v=u===1?0:on.l.ride/on.time*Math.min(1,u/.12,(1-u)/.12+.05)*rate
  }else if(a.type==='stand'){
    o.x=a.x;o.d=a.d;o.y=a.y;o.yaw=a.yaw+a.turn+(a.say?.06:.18)*Math.sin(t*.29+a.x)
    // Who has the word, -1..1, by the clock the two share.
    o.talk=a.say?a.say*Math.sin(t*.9+(a.base?0:a.i-(a.say<0))):null
    if(a.base){
      o.foot=a.foot||0;o.tool=a.tool||0;o.prop=a.tool?2+a.tool:a.prop||0;o.drink=a.prop===5?1:0;o.cam=a.prop===6?1:0;o.seat=a.seat||0;o.bed=a.bed||null;o.kneel=a.kneel||0;o.bowl=a.prop===14?1:0
      if(a.bed)o.yaw=a.yaw
      if(!/talk|pocket/.test(bide(o,t,a.id??a.look[0]*7+a.look[1],a.menu)))o.talk=null
      if(a.fan!=null)cheer(a,o,c,t)
      // Their friend has the skis on over there and looks round.
      const s=a.hail&&plan.list.find(b=>b.type==='stroll')
      if(s){
        const w=hailing(strolled(s,t+(plan.shift||0)))
        if(w){o.read*=1-w;o.stamp*=1-w;o.talk=null;o.wave=w;o.glance=clamp(wrap(Math.atan2(a.hail.x-a.x,a.d-a.hail.d)-o.yaw),-1.4,1.4)*w}
      }
    }
  }else if(a.type==='haul'){
    if(a.to){
      // Along the terrace with a tray, seven seconds with the guests at either end, and back.
      const {x,d}=a.to,leg=Math.hypot(x-a.x,d-a.d)/.8,half=leg+7,u=(t+(plan.shift||0)+a.id0)%(2*half),v=u%half,back=u>=half,way=Math.atan2(x-a.x,a.d-d)+(back?PI:0),q=Math.min(1,v/leg),there=v-leg
      o.x=mix(a.x,x,back?1-q:q);o.d=mix(a.d,d,back?1-q:q);o.y=a.y;o.speed=.6*smooth(0,.3,v)*smooth(leg,leg-.3,v);o.prop=16;o.tray=1
      o.yaw=way+wrap(a.yaw-way)*smooth(0,.8,there)+wrap(way+PI-a.yaw)*smooth(6.1,6.9,there)
      return o
    }
    // Round and round in the snow, the child on the sledge behind; a rest after every round.
    const {r}=a,round=2*PI*r,T=round+9,u=(t+(plan.shift||0)+a.id0)%T,go=Math.min(u,round),w=(round*smooth(0,1,go/round)*.35+go*.65-(a.m?1.5:0))/r
    o.x=a.x+r*Math.cos(w);o.d=a.d+r*Math.sin(w);o.yaw=Math.atan2(-Math.sin(w),-Math.cos(w))
    const rest=smooth(round-.6,round+.6,u)*smooth(T,T-1,u)
    if(a.m){o.seat=a.seat;o.bed=a.bed;o.prop=a.prop;o.ride=1;o.wave=rest*smooth(round+2,round+3,u)*smooth(T-2,T-3,u)}
    else{o.tow=1;o.speed=1-rest;o.glance=-1.2*rest}
  }else if(a.type==='stroll'){
    // There with the skis on the shoulder, into them, a wave to the friends by the hut, out of them again and back.
    const {leg,r,h,back}=strolled(a,t),q=r<leg?r/leg:h<=STAY?1:Math.max(0,1-(r-leg-STAY)/leg),home=smooth(.2,3.2,back)
    const e=Math.min(h,STAY-h)
    o.speed=r<leg?smooth(0,.4,r)*smooth(leg,leg-.4,r):h>STAY&&back<0?smooth(STAY,STAY+.4,h)*smooth(0,-.4,back):0
    o.x=mix(a.a[0],a.b[0],q);o.d=mix(a.a[1],a.b[1],q)
    // Round on the skis in small steps; at the other end on foot.
    const round=smooth(14,20,h)
    o.shuffle=h>0&&h<STAY?Math.min(1,4*round*(1-round)):0
    o.yaw=Math.atan2(a.b[0]-a.a[0],a.a[1]-a.b[1])+PI*(round+home)
    o.foot=1
    if(e>0){
      kit(o,e)
      const f=plan.list.find(b=>b.hail)
      o.wave=f?hailing({h}):0
      o.glance=f?o.wave*clamp(wrap(Math.atan2(f.x-o.x,o.d-f.d)-o.yaw),-1.4,1.4):0
    }
  }else if(a.type==='queue'){
    // The queue moves up one place (two for a T-bar) each time someone takes a hanger.
    // Each number keeps its slot from beginning to end, so that nobody changes places with another.
    const {tow}=plan,{step,per,L}=tow,up=a.top==null?0:Math.floor((T-(L-3)/towSpeed)/step),N=PLACES+3*per
    const first=boarded(Math.floor((T+LEAD)/step),per)-2*per,id=o.who=a.top==null?first+((a.slot-first)%N+N)%N:boarded(up-1,per)+a.top
    const e=T-hangerOf(id,per)*step,come=T+LEAD-hangerOf(id-PLACES+1,per)*step
    // Between both ends they are the lift's (chairlift.js riders()); those from the run are there themselves.
    o.show=!tow.ours(id,T)&&(a.top==null?e*towSpeed<Math.max(HOOKED,tow.from)&&come>-4:taken(up))
    o.look=a.look??=[0,0,0,0];dressedAs(id,o)
    if(e>-LEAD){const {show}=o;onBar(tow,id,e,o);o.show&&=show}
    else{
      const {at,go}=inLine(tow,id,T),u=smooth(-4,2.5,come),s=at+8*(1-u)
      waitAt(a,tow.hut,s,o)
      o.off=1
      // A place forward in small slides of the skis; in between they pass the time.
      o.shuffle=u<1?4*u*(1-u):go
      bide(o,T,id,WAITERS);for(const k of ['read','stamp','wave','fuss'])o[k]*=1-o.shuffle
    }
  }else if(a.type==='lift'){
    const {gap,when,more,people,next}=chairs(plan,c),e=next(Math.max(0,t))
    // Some chairs go up empty.
    for(let k=1;people.length<=more(e+1)+a.slot;k++)more(e+1+k)
    const first=more(e),rank=o.who=first+a.slot,me=people[rank],{low,side}=a,left=when(e)-t,GO=Math.min(6.4,gap-.6)
    const world=(u,w)=>{o.x=low.x+side*u;o.d=-low.z+w}
    a.look=me.look
    const go=GO-left-.9*a.slot
    if(me.e===e&&go>0){
      // Out onto the loading line, one after the other, side by side as they will sit; and as the chair comes up behind
      // them they sit down on it, and are the chair's own from there (chairlift.js loaded()).
      const [w0]=LANE,to=[load.x+me.at,-load.d],away=Math.hypot(to[0]-w0[0],to[1]-w0[1]),from=a.slot*APART,u=smooth(0,4,go),q=u*(away+from)-from,p=q<0?walk(LANE,-q):walk([w0,to],q)
      world(p.x,p.d)
      o.yaw=Math.atan2(side*(to[0]-w0[0]),w0[1]-to[1])*(1-smooth(.6,1,u))
      o.shuffle=1-smooth(.85,1,u)
      o.crouch=smooth(.35,0,left)
    }else{
      // Up to where those before them stood, one after the other; somebody new comes in behind the last.
      const goes=left<GO?more(e+1):first,slot=rank-goes,moved=left<GO?more(e+1)-first:0,k=me.e===e?0:smooth(.9*moved+.3*slot,.9*moved+.3*slot+2,GO-left)
      const n=a.slot-WAITING+first-more(Math.max(e-1,0)),since=gap-left-.9*n,late=n>=0?(9.6-a.slot*APART)*(1-smooth(0,3,since)):0
      // The end of the lane is out in the open: they grow up there.
      o.show=n<0||since>0;if(n>=0)o.rises=smooth(0,.5,since)
      const q=(me.e===e?a.slot:slot+moved*(1-k))*APART+late
      const p=walk(LANE,q),b=walk(LANE,q+.3)
      world(p.x,p.d)
      o.yaw=Math.atan2(side*(p.x-b.x),b.d-p.d)+.35*Math.sin(rank*1.7+t*.11)
      o.shuffle=Math.max(moved?4*k*(1-k):0,late?smooth(0,.6,late):0)
      bide(o,t,rank%997,WAITERS)
      for(const w of ['read','stamp','wave','fuss'])o[w]*=1-o.shuffle
      o.glance*=o.wave
    }
  }
  if(hit&&T>=hit.t0){
    // Thrown the way the rider was going, easing to a stop; the offset is
    // walked off again once they are up.
    const q=T-hit.t0,go=(1-(1-Math.min(1,q/SLIDE))**2)*(1-smooth(DOWN,DOWN+BACK,q))
    o.x+=hit.sx*go;o.d+=hit.sd*go
    if(q<DOWN){
      // Sat up again before they get to their feet.
      const up=1-smooth(DOWN-1.1,DOWN,q),down=Math.min(1,q/.3)*up,over=smooth(2.9,2.15,q)
      o.lie=hit.side*PI/2*down*over;o.lift=.2*o.s*down*over;o.sit=down*(1-over);o.fell=1
      o.yaw+=hit.side*hit.spin*go*up
      o.roll=0;o.speed=0;o.down=q<SLIDE?2:1
    }
  }
  // Resolve against the same objects for both rendering and rider contact.
  if(o.show&&a.type!=='stand'&&a.type!=='lift'&&o.off<2&&c.solids?.length)clearPath(o,c.solids)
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
// Where a skier is on their way from stop to stop at time t: d, how far down the run; u, how much of this ride is done; k, 0 in
// the turns .. 1 at a stop; side, the same but 0 if they stop out on the run. And the stop they come from or, from half way, go to:
// its leg l, its number n, how far out it is, and r, the seconds since that leg began.
const own={}
function leg(a,t,o,d){
  const g=o.g=stage(a,t),u=o.u=Math.min(1,(t-g.t0)/g.time),before=u<.5,l=o.l=before?g.was:g.l
  o.n=g.n-before;o.r=before?l.cycle:t-g.t0
  o.d=d??g.l.from-a.back+g.l.ride*ease(u)
  // Off to the side for the stop, back into the turns after it.
  o.k=u===1||g.l.step?1:Math.max(smooth(1-.2,1,u),1-smooth(0,.2,u)) // in a queue they keep to their file
  o.side=a.green&&spill(a,l,o.n)?0:o.k
  o.edge=a.lag!=null&&!l.file?a.edge:l.edge-.02*(a.back>0)
  return o
}
// Good skiers do not ski a sine: MIX metres of longer and longer turns and back to short ones, never shorter than their own, and
// none of them further across the run than `af` allows. How long a turn is at d, and how many they have made by then.
const MIX=130
const waveAt=(a,d)=>a.mixed?a.wave/(.75+.25*Math.cos(2*PI*d/MIX)):a.wave
const turnsBy=(a,d)=>(a.mixed?.75*d/a.wave+.25*MIX/(2*PI*a.wave)*Math.sin(2*PI*d/MIX):d/a.wave)+a.phase
// Where the run is wide their turns are no wider than their length allows.
const sway=(a,half,d)=>Math.min(a.af,.11*waveAt(a,d)/half)
// How far from the middle of the run their own track has them at d, as a share of its half width.
function across(a,d,k,half,side,edge){
  const h=2*PI*turnsBy(a,d),w=(Math.sin(h)+(a.wobble?a.wobble*Math.sin(.37*h+9*a.phase):0))*(1-k)
  return mix(a.band,edge,side)+sway(a,half,d)*w
}
// Whether a person can be anywhere near d0..d1 (m metres either side) at
// time t without placing them: a skier by spreadOut(), the queue and the
// walker by the stretch of hill they keep to.
function nearby(plan,a,t,c,d0,d1,m){
  const T=t+(plan.shift||0),hit=fallOf(plan.flat??c,a,T)
  if(hit)m+=6
  if(a.type==='cruise'){
    if(plan.flat){const d=plan.round.off[a.i];return d>=d0-m-6&&d<=d1+m+6}
    const d=spreadOut(plan,c,T)[a.i]
    if(d<Infinity){m+=BACK_OFF;return d>=d0-m&&d<=d1+m}
  }
  if(a.type==='stand')return a.d>=d0-m&&a.d<=d1+m
  if(a.type==='lift')return -a.low.z>=d0-m-4&&-a.low.z<=d1+m+4
  const [lo,hi]=a.range??=a.type==='stroll'?[Math.min(a.a[1],a.b[1]),Math.max(a.a[1],a.b[1])]:a.type==='cruise'?[plan.line.d0-2,plan.line.d1+9]:[-Infinity,Infinity]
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
  // (Only a single run has anybody heed has in hand: on the open mountain nobody is stepped by a rider's tick.)
  const {list,flat}=plan,m=flat?null:moods.get(c),by=m&&m.live.length&&Math.abs(t+shift-onHill-m.clock)<1e-6?m.by:null
  if(flat){Object.assign(plan.here,{x:c.at.x,d:(d0+d1)/2});flat.skier=seated(c,c.skier);around(plan,t+shift,.1)}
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
    // Still sliding from the blow: the rider who hit them goes with them, not into them again.
    if(q.show&&q.d>=d0&&q.d<=d1&&q.down<2)found.push({x:q.x,d:q.d,s:q.s,i,...flat&&{u:q.u,v:q.v}})
  }
  // solids.js tells the crowd who was hit, and how hard.
  found.knock=(i,impact,vx,vd)=>{
    if(!flat)return knock(c,i,t+shift,impact,vx,vd)
    const {u,v}=found.find(p=>p.i===i)
    return knock(flat,i,t+shift,impact,vx*v-vd*u,vx*u+vd*v)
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
// place() for a look at another moment than now (`peek`, by giveWay above).
const peeked=(plan,a,t,c,o)=>{peek=true;try{return place(plan,a,t,c,o)}finally{peek=false}}
const moods=new WeakMap(),idle={steer:0,brake:false,tuck:false,jump:false},press={steer:0,brake:false,tuck:false,jump:true},nobody=()=>{},spot2={},threats=[]
const {abs,sin,cos,atan,atan2,hypot,min,max,sign,exp}=Math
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
  if(plan.flat)return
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
      if(!q.show||q.off||q.foot||q.down)break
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
  const p=peeked(plan,a,T-tick,c,spot2)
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
const turns=(c,a,d,k)=>{const half=lane(c,d);return sway(a,half,d)*half*(1-k)}
function swing(c,e){
  const w=2*PI*1.14*e.v/waveAt(e.a,e.d)
  return max(manners.check,turns(c,e.a,e.d,e.k)*w*w)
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
  const p=peeked(plan,e.a,T-e.lag+tau,c,spot2),there=p.d,mine=p.x-p.sway-c.center(there),vx=sin(r.yaw)*r.speed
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
  const reach=e.hold?0:turns(c,e.a,e.d,e.k)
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
  // Main's own rule for the rider (giveWay, in place()) moves them over too and keeps the side it took for the whole pass:
  // that side is theirs here as well, so the two add up and never pull against each other.
  const kept=r===c.skier&&c.passes?.get(e.i)
  if(kept)side=kept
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
  // (How much of where they are off their plan main's own moving over counts: giveWay. All of it but just after a fall.)
  if(e.fit<1)e.fit=min(1,e.fit+dt/manners.away)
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
    if(!e.lag&&e.rate===1||!peeked(plan,a,T,c,spot2).show)return true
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
    if(e.own<1)e.own=min(1,e.own+dt*min(1/manners.again,1.14*e.v/waveAt(a,e.d)))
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
function bumped(c,i,r,nx,nd,w){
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
  // (Main's people come over the brow from above the start and ski on past the finish: knocked down out there, they lie where they fell.)
  const to=f.d+cy*f.speed*dt
  let d=clamp(to,min(1,f.d),max(c.length-4,f.d))
  // (Held there they are not sliding along the run either: without this crash.js has them slide on the spot for seconds, snow flying.)
  if(d!==to)f.speed*=abs(sy)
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
      if(!q.show||q.off||q.foot||q.down)continue
      x=q.x;d=q.d;s=q.s
    }
    const dx=e.bx-x,dd=e.bd-d,reach=e.r+.3*s,far=hypot(dx,dd)
    if(far>=reach||far<1e-6)continue
    if(!o){o=enter(c,plan,j,a,place(plan,a,T,c,spot),T);m.by.set(j,o);m.live.push(o)}
    const nx=dx/far,nd=dd/far,ux=sin(f.yaw)*f.speed,ud=cos(f.yaw)*f.speed,wn=(ux-o.vx)*nx+(ud-o.vd)*nd
    if(wn<-.3){
      bumped(c,j,null,nx,nd,-wn)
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
  const f=e.f,a=e.a,at=L=>peeked(plan,a,T-L,c,spot2).d-f.d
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
  if(past||!q.show||q.off||q.foot){e.stay=true;e.yaw=PI-f.yaw;e.roll=0;e.speed=0;return false}
  e.off=e.mid=f.x-q.x;e.od=f.d-q.d;e.voff=e.vmid=e.vod=0;e.own=1;e.proll=q.roll;e.qx=q.x
  e.rate=0;e.fit=0;e.hold=false;e.psway=q.sway;e.y=q.sway+e.off;e.vy=0;e.xc=q.x-q.sway;e.k=q.k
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
const row=[0,0,0,0,0],partial=[0,0,0,0,0]
const blend=(a,b,t,o)=>{for(let i=0;i<5;i++)o[i]=mix(a[i],b[i],t);return o}
function sprawl(f,e){
  const s=f.crash,board=f.board,k=lying[s.kind]||lying.side,t=s.t,V=crash.values
  switch(s.phase){
    case 'grab':blend(stand,k.reel,.8*smooth(0,s.grab,t),row);break
    case 'fall':{
      const u=clamp(t/V.drop),v=u*u*(3-2*u)*u
      blend(blend(stand,k.reel,.8,partial),k.down?blend(k.down,k.rest,smooth(0,1,s.round),row):k.rest,v,row)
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
// Further off, those of a higher detail are drawn as far as `reach` and the others as far as SIGHTED, and nobody pops up: they grow
// over the last third of the way.
export const close=40
const reach=[64,96,0],SIGHTED=260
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
// All the same shape from the start, which keeps everything that reads them quick.
const somebody=()=>({drill:0,crouch:0,haul:0,fuss:0,how:'',bowl:0,bask:0,toast:0,tray:0,kneel:0,who:undefined,with:0,word:0,mouth:0,toward:0,lower:0,show:true,rises:1,roll:0,speed:0,down:0,s:1,y:undefined,turn:0,talk:null,lie:0,lift:0,skid:0,glance:0,point:0,film:0,sit:0,brush:0,stamp:0,read:0,pocket:0,torch:false,off:0,prop:0,wave:0,shuffle:0,strap:0,clap:0,bell:0,cheer:0,woe:0,slide:false,halt:0,scrape:0,foot:0,apart:0,left:0,right:0,clock:0,base:false,extra:false,post:false,easy:0,tilt:0,tool:0,work:0,drink:0,hold:0,grow:1,sip:0,seat:0,cam:0,tow:0,ride:0,bed:null,heed:0,see:0,d:0,x:0,push:0,yaw:0,k:0,
  across:undefined,u:0,v:1,at0:0,eye:0,phase:0,build:0,tall:0,pose:'',look:null,carve:0,room:false,p:0,m:null,stood:false,posed:false,rowed:0,rise:0,h:0,at:null,row:null,high:1,bare:false,eyes:0,notice:0,mind:0,minds:0,eyes2:0,over:false,shoulder:1,greet:0,thumb:0,fright:0,back:0,from:0,nerve:0,guard:0,whistle:0,call:0,met:-99,mood:0,snowed:-99,shake:0,cut:-1,shove:0,alert:0,fell:0,nod:0,id:0,was:'',now:0,onx:NaN,ond:NaN,hill:0,faced:NaN,slope:0,drawn:0,i:undefined,fall:null,edge:0,mark:0})
const poses=['ski','board','walk']
// Nearest first. For so few this takes a tenth of the time of sort().
const queue=(near,q)=>{let j=near.length;for(;j&&near[j-1].k>q.k;j--)near[j]=near[j-1];near[j]=q}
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
function snowAcross(c,x,d){
  const w=c.half(d),m=c.center(d),n=c.moguls?44:22,u=(x-m)/w*n,i=Math.floor(u)
  if(i<-n||i>=n)return c.heightAt(x,d)
  return mix(c.heightAt(m+w*i/n,d),c.heightAt(m+w*(i+1)/n,d),u-i)
}
export function snowAt(c,x,d){
  const step=90/(c.moguls?218:102),v=(d+28)/step,j=Math.floor(v)
  return mix(snowAcross(c,x,j*step-28),snowAcross(c,x,(j+1)*step-28),v-j)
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
    // (Off again another way after a stand: the piece starts square to its own way, not twisted round from the last one's.)
    if(k.on&&nx*k.nx+nd*k.nd<.26){k.nx=nx;k.nd=nd}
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
    this.all=[...this.plan.list,...this.plan.waiting]
    this.run=this.plan.flat??c // what they ski on
    this.time=0
    const evening=mood(c.m)==='evening'
    // Everyone's lines in the snow, on a single run (snowAt is the snow of a piste as it is drawn; the open mountain has other snow).
    this.trails=c.open?null:new Trails(this.root,c)
    this.meshes=[0,0,1,2].map((k,i)=>batch(this.root,k,i>0,caps[2][k]+(k?0:caps[2][2]),palette,evening)) // from afar everybody, then skiers, boarders and those on foot close by
    this.spare=batch(this.root,0,false,caps[2][0]+caps[2][2],palette,evening);this.spare.castShadow=false
    this.o=new T.Object3D()
    this.ball=new T.Sphere(undefined,2.5)
    this.mats4=[]
    this.near=[]
    this.spot=[]
    this.towed=[]
    if(c.open){
      // Everybody who is further off: one small figure in the colour of their jacket.
      this.dots=new T.InstancedMesh(baked(palette.map((_,i)=>i?'#3c4352':'#ffffff'),[0,1,1,15],0,undefined,0,0),new T.MeshLambertMaterial({vertexColors:true}),this.all.length)
      this.dots.frustumCulled=false;this.dots.setColorAt(0,new T.Color());this.root.add(this.dots)
      this.high=new Float64Array(this.all.length).fill(NaN);const tones=palette.map(k=>new T.Color(k));this.tints=this.all.map(a=>dressed(a.look,a.scale<.8,0,tones).steady.subarray(16,19)) // the same jacket as close by
    }
    // Those who have something to say to each other stay where they are, with whoever stands within reach (gather()).
    const still=this.plan.list.filter(a=>a.type==='stand'&&!a.tool),near=(a,b)=>Math.hypot(a.x-b.x,a.d-b.d)
    for(const a of still)if(a.say&&a.circle==null)for(const b of still.filter(b=>b.circle==null&&near(a,b)<2.6&&Math.abs((a.y??0)-(b.y??0))<.5).sort((p,q)=>near(a,p)-near(a,q)).slice(0,3))b.circle=a.i
    this.circles=new Map()
    this.setDetail(1)
  }
  setDetail(level){
    this.level=clamp(level|0,0,2)
    // Small far figures need no shadow on the weakest devices.
    for(const m of this.meshes)m.castShadow=this.level>0
    // Less of everyone's old lines is kept on the weakest devices.
    this.trails?.resize(trail.cap[this.level])
  }
  // `riders` are extra people placed by the lifts this frame: [{x,y,d,yaw,pitch,roll,s,look,pose}].
  // `scene` is the layout of a story scene being filmed (cutscene.js), {past} where nobody skis beyond that (boardview.js), or null.
  update(t,d,riders=[],scene=null){
    const dt=t-this.time
    this.time=t
    const c=this.c,list=this.all,near=this.near,level=this.level
    if(scene!==this.scene){this.scene=scene;this.zones=scene?.home?sceneZones(scene):null}
    const zones=this.zones,past=scene?.past??Infinity
    near.length=0
    watchRace(c,t)
    const now=t+(this.plan.shift||0),{flat,here}=this.plan
    if(flat){here.x=c.at.x;here.d=d;flat.skier=seated(c,c.skier)}
    // How far off, counted down the hill; on the open mountain also across it.
    const off=flat?(x,e)=>(e<0?-1:1)*Math.hypot(x-here.x,e):(x,e)=>e
    const lively=c.decor>0
    mindRider(this.plan,this.run,now,this.spot,lively)
    if(lively&&c.skier)deeds(c.deeds??={},c.skier,now)
    this.last=d>c.length-35
    // Anyone the rider has disturbed (heed) is drawn as heed left them at
    // the last tick: where they moved over to, or lying where they fell.
    // The crowd's clock is that tick's while a run is on. A frame that
    // comes `late` s after it (a fast screen draws some frames between
    // two ticks) has them on by that much like everyone else: their plan
    // at the frame's time with what they were off it by at the tick, the
    // turn and lean of it too. Once the ticks stop (the finish, a pause)
    // someone who had only moved over skis on like that, their own turns
    // and lean coming back over a second; someone down stays down.
    const heeded=flat?null:moods.get(c),by=heeded&&heeded.live.length?heeded.by:null,late=heeded?now-onHill-heeded.clock:0,fresh=Math.abs(late)<1e-6
    const ebb=Math.exp(-2.5*Math.abs(late)),drift=clamp(late,0,1/60)
    const cut=!(dt>=0&&dt<.5),odd=this.odd=~this.odd&1,along=flat?around(this.plan,now,level?0:.045):spreadOut(this.plan,c,now)
    for(let i=0;i<list.length;i++){
      // Most are a long way off: 260 m is kept below, with room for what place() adds.
      const s=along[i],a=list[i],en=by&&by.get(a.i)
      // (Whoever heed has in hand is where it left them, not where the plan has them by now.)
      if(!en&&s<Infinity&&(s<d-170||s>d+268))continue
      // The added finish crowd costs processor time the smaller machines have no room for.
      if(a.apart&&!(c.decor>0))continue
      if(a.type==='stand'&&(a.d<d-175||a.d>d+272))continue
      // Passed over before the full sums of place(): beyond the 260 m kept below, with room for what place() adds.
      const extra=a.tier>level
      if(!en&&(extra?!nearby(this.plan,a,t,c,d,d,reach[level]):s===Infinity&&!nearby(this.plan,a,t,c,d-163,d+260,12)))continue
      const q=this.spot[a.i]??this.meet(a)
      // Far off, every other frame is enough: nobody gets further than a pixel or so in one. Whoever was not in the last
      // picture can wait longer, those who stay where they are longest. The queues never: there one takes over from another,
      // and from the riders on the lift, on the spot.
      const queues=a.type==='queue'||a.type==='lift'
      const far=Math.abs(off(q.x,q.d-d)),since=t-q.at0
      if(en||!(since>0&&!queues&&(far>90&&since<.03&&(a.i+odd&1)||since<(a.type==='stand'?.2:far>25?.06:.03)&&this.drawn&&q.drawn!==this.frame))){
        q.eye=flat?far>90?Infinity:NaN:d;q.at0=t
        const k0=c.skier?Math.abs(q.d-c.skier.d):Infinity
        place(this.plan,a,en?t-en.lag:t,c,q)
        q.fall=null;q.edge=0;q.mark=a.pose==='board'?1:0
        if(en){
          if(en.gone)q.show=false
          else if(fresh||en.f||en.stay){
            q.x=en.x;q.d=en.d;q.yaw=en.yaw;q.roll=en.roll;q.speed=en.speed;q.show=true
            // (A body sliding goes on sliding for the part of a tick the frame is late by.)
            if(!fresh&&en.f){q.x+=en.vx*drift;q.d+=en.vd*drift}
          }else{q.x+=en.dx;q.d+=en.dd;q.yaw+=en.dyaw*ebb;q.roll+=en.droll*ebb;q.speed*=Math.min(1,en.rate)}
          if(en.pose[0]||en.pose[1]||en.pose[2]||en.pose[3]){q.fall=en.pose;q.lift=en.lift;q.edge=en.lean}
          // Down by heed's rule they are drawn by it alone, not also as a spill their plan may have them in just then (place());
          // a body that slides throws up its snow as ever (puff, below). They fell all the same, for what they make of the
          // rider after (mind(): the nod up, waved on or a thumb up).
          if(en.f){q.fell=1;q.lie=0;q.sit=0;q.brush=0;q.slide=en.phase==='slide'&&en.f.speed>1;if(!q.fall)q.lift=0}
          // (And down for everything else here: no spray, no looking round, no talk, posed afresh every picture.)
          if(en.down){q.down=1;if(en.phase==='slide')q.mark=2}
        }
        if(k0<(a.type==='cruise'||lively?45:26)||q.minds>.01)this.mind(q,a,clamp(since,0,.1))
      }
      // Whoever has to come or go in view grows or shrinks for a moment, and so does whoever is one too many (draw()).
      q.fade=cut?1:clamp((q.fade??1)+(!q.show||q.over?-2.5:2.5)*dt,0,1)
      if(!q.show&&(cut||a.slot>=0&&a.type==='queue'||!(q.fade&&q.drawn===this.frame))){
        if(queues)q.fade=1
        continue
      }
      if(a.type==='cruise'&&q.d>past||zones&&(a.type==='cruise'||a.type==='lift'||a.base)&&inside(zones,q.x,q.d))continue
      // Further behind the viewer counts more than ahead: the camera looks downhill.
      const e=off(q.x,q.d-d),k=e>=0?e:-1.6*e,most=extra?reach[level]:SIGHTED
      if(k>most)continue
      q.grow=smooth(most,most-.33*most,k)*(q.d>this.plan.out-15&&a.type==='cruise'?smooth(this.plan.out,this.plan.out-15,q.d):1)*q.rises
      q.phase=t*(a.type==='stroll'||a.type==='haul'?4.48:a.type==='cruise'?2.42:1.62)+(a.lag!=null?-2.42*a.lag:(q.who??a.i)*4.13)
      q.k=k;q.pose=a.pose;q.look=a.look;q.carve=a.type==='cruise'?a.v*q.speed:0;q.scrape=a.look[3]>>4===1?.4:.7*q.halt
      // Every skier on the piste leaves their lines behind them.
      if(this.trails&&a.type==='cruise'&&q.show&&!q.off)this.trails.lay(a.i,q.x,q.d,q.s,q.mark,t)
      queue(near,q)
    }
    this.trails?.flush()
    for(const r of riders){
      r.k=r.d>=d?r.d-d:(d-r.d)*1.6
      if(r.k>SIGHTED||zones&&inside(zones,r.x,r.d))continue
      r.grow=smooth(SIGHTED,.67*SIGHTED,r.k);r.phase=t*1.62+r.id*4.13;r.fade=cut?1:clamp((r.fade??1)+(r.over?-2.5:2.5)*dt,0,1);queue(near,r)
    }
    this.gather(t,d,clamp(dt,0,.1))
    const frame=this.frame=(this.frame|0)+1
    near.forEach((q,j)=>{
      if(q.pose!==q.was){q.was=q.pose;q.now=poses.indexOf(q.pose)}
      q.p=q.now
      q.m=this.mats4[j]??=new T.Matrix4()
      // Far off, a pose does for two frames (crowd-rig.js); it is theirs still if they had it in the last one.
      q.stood=q.posed=false
      if(!(q.k>(c.decor>0?45:22)&&q.rowed&&frame+q.id&1&&q.drawn===frame-1&&!q.down&&!q.fall))q.rowed=0
      // Snow thrown up while they slide, if the world lent its puff (powder.js, as the trees shed theirs).
      if((q.down===2||q.slide)&&this.puff&&!(this.puffs=(this.puffs|0)+1&3))this.puff(q.x,this.stand(q)+.25,-q.d,2)
      // Quick skiers near the camera throw the same lit snow as the player (SnowFlow.scatter).
      // On High and Ultra the slow ones too: a snowplough scrapes all the way, and everybody brushes off their speed at the end.
      else if(q.carve>(c.decor>0?1:4)&&!q.down&&q.k<60&&this.spray)
        this.spray({x:q.x,d:q.d,y:this.stand(q),yaw:q.yaw,speed:q.carve,edge:-q.roll/.55,lean:-q.roll/.55,carve:Math.abs(q.roll)/.55,slip:Math.min(1,.35*Math.abs(q.roll)/.55+.65*(q.skid||0)+(c.decor>0?q.scrape:0)),contact:true,scale:q.s||1},dt*3,q.p===1) // x3: at their speed one share is a few flakes
    })
  }
  // Who of those close by stands with whom, for a talk (crowd-talk.js).
  gather(t,d,dt){
    const {circles,c}=this
    circles.clear()
    for(const q of this.near){
      const a=this.all[q.id]
      if(this.spot[q.id]!==q)continue // up on a lift
      // Friends and the first of a class; in a queue most who have come in twos.
      const key=Math.abs(q.d-d)>28||q.down||q.speed||q.shuffle>.1||q.alert>.3?null:a.type==='cruise'?a.size>1&&a.m<3?a.like:null:a.type==='stand'?a.circle:a.type==='queue'||a.type==='lift'?hash(q.who>>1,9)<.6?(a.type==='lift'?1e6:2e6)+(q.who>>1):null:null
      if(key==null)part(q,dt)
      else circles.get(key)?.push(q)??circles.set(key,[q])
    }
    for(const [key,all] of circles){
      all.sort((p,q)=>p.id-q.id)
      const [q]=all,a=this.all[q.id],kind=a.on?.l.kind
      if(all.length<2||all.some(p=>Math.hypot(p.x-q.x,p.d-q.d)>6)){for(const q of all)part(q,dt);continue}
      const place=key>=1e6||kind==='line'||a.base&&a.id==null?'queue':a.school||all.some(p=>p.look[0]===SCHOOL)?'school':a.type==='cruise'?kind==='hut'?'hut':'piste':!a.base?'piste':q.d<c.length-20?'hut':q.d>c.length+12?'village':'finish'
      meet(key,place,t,all.map(q=>({id:q.who??q.id,x:q.x,d:q.d,y:this.stand(q),yaw:q.yaw,size:q.s,look:q.look,act:q})),this.level>0) // the weakest devices keep the plain talk of place()
    }
  }
  // What stays the same about somebody.
  meet(a){
    const q=this.spot[a.i]=somebody()
    q.build=a.type==='cruise'||a.type==='queue'||a.type==='lift'||a.type==='stroll'?Math.sin(a.i*78.233+4):0
    q.tall=a.type==='stand'&&a.y!=null?0:Math.sin(a.i*37.719+1)
    q.base=a.type==='lift'||a.type==='stroll'||!!a.base;q.easy=a.type==='queue'||q.base&&a.pose==='ski'?1:0
    q.extra=q.base;q.post=a.id!=null
    q.id=a.i;if(a.i<this.plan.list.length)q.i=a.i;q.torch=!!a.torch||a.type==='cruise'&&hash(a.i,93)<.4
    return q
  }
  // Heads and hands for the rider's sake: they move nobody, so only the drawn ones have them.
  mind(q,a,dt){
    const r=this.c.skier,alert=q.alert=this.c.decor>0&&r&&!r.ended?feel(q,a,r,this.c.deeds,this.time+(this.plan.shift||0),dt):0
    // Standing by, with the rider going slowly: nothing to look round for.
    if(!alert&&q.minds<.01&&!q.fell&&!q.speed&&r&&r.speed<4&&!(r.down>0||r.crash))return
    let want=0,call=0
    const dx=r?r.x-q.x:99,dd=r?r.d-q.d:99
    if(r&&!r.ended&&Math.abs(dx)<(a.type==='cruise'||alert?45:9)){
      const far=Math.sqrt(dx*dx+dd*dd)
      if(q.lie===0){
        const own=a.type==='cruise'&&q.k<1?a.v*q.speed:0,close=r.speed-own,twist=a.pose==='board'?1.25:0,down=r.down>0||!!r.crash
        q.eyes2=wrap(Math.atan2(dx,-dd)-q.yaw-twist)
        // Over one shoulder or the other: it stays the same one while they look.
        if(q.minds>.05&&Math.abs(q.eyes2)>1.6&&q.eyes2*q.shoulder<0)q.eyes2=1.6*q.shoulder
        else q.shoulder=Math.sign(q.eyes2)||1
        if(own&&dd<0){const soon=-dd/Math.max(.1,close);if(close>3.5&&Math.abs(dx)<20)want=smooth(3.6,3,soon)*smooth(.7,1.3,soon)}
        // Past close by: after them.
        else if(close>4&&Math.abs(dx)<9)want=smooth(26,14,far)*(own?1:smooth(-14,-7,dd))
        // Down to one who lies in the snow, up from there to one who stands.
        q.nod=down?.5*smooth(9,2.5,far):q.fell?-.3*smooth(12,4,far):0
        if(down&&far<45&&((this.run.held?.rate[a.i]??1)<.6||!q.speed))want=1
        if(q.fell){
          if(far<11&&r.speed<1.8&&!down)q.greet=Math.min(9,(q.greet||0)+dt)
          else if(far>16)q.greet=0
          if(q.greet>0){want=1;call=smooth(.7,1.2,q.greet)*smooth(3.9,3.3,q.greet)*(1-Math.min(1,2*q.speed))}
        }else q.greet=0
      }
    }
    want=Math.max(want,alert)
    if(!want&&q.minds<.01)return
    if(alert){q.eyes2+=q.shake;q.nod+=.3*q.guard}
    q.minds+=(want-q.minds)*(1-Math.exp(-7*dt));q.mind=q.minds
    if(call){
      // Waved on, or a thumb up: "I'm all right".
      if(trait(a.i,65)<.5)q.wave=Math.max(q.wave,call);else{q.thumb=call;q.prop=call>.3?13:0}
      q.brush*=1-call;q.strap*=1-call
    }
  }
  // The snow under someone and their matrix, worked out once an update and only for those draw() asks for.
  // Off the piste the snow is drawn between columns metres apart, up to half a metre off the hill's own height: those who wait
  // there stand on the snow as drawn (homestead.js).
  snow(x,d){return (this.floor??=floorOf(this.c))(x,-d)}
  stand(q){
    if(!q.stood){
      q.stood=true
      q.rise=(q.lift||0)+(q.down||q.p===0||q.fall&&q.lift?0:.17*Math.abs(Math.sin(q.roll||0))) // (knocked over by heed's rule: up by their own lift, half their width as they roll onto a side)
      // The hill is not measured again under somebody who has not moved.
      if(q.y==null&&!(Math.abs(q.x-q.onx)<.01&&Math.abs(q.d-q.ond)<.01)){q.onx=q.x;q.ond=q.d;q.hill=q.base||q.off?this.snow(q.x,q.d):this.c.heightAt(q.x,q.d);q.faced=NaN}
      q.h=(q.y??q.hill)+q.rise // the low edge of a leaning board stays on the snow; a skier's own legs see to it (crowd-pose.js)
      q.at=(q.at??new T.Vector3()).set(q.x,q.h+1,-q.d)
    }
    return q.h
  }
  matrix(q){
    if(q.posed)return q.m
    q.posed=true
    const {c,o}=this,ground=(x,d)=>q.base||q.off?this.snow(x,d):c.heightAt(x,d)
    // Skis and boards lie on the slope along the way the person faces.
    let pitch=q.pitch??0
    if(q.y==null&&(q.p<2||q.ride)){
      this.stand(q)
      if(!(Math.abs(q.yaw-q.faced)<.02)){
        const fx=Math.sin(q.yaw)*.8,fz=Math.cos(q.yaw)*.8
        // From afar the snow under them does for the tails.
        const ahead=ground(q.x+fx,q.d-fz)
        q.slope=-(q.k>60?Math.atan2(ahead-q.hill,.8):Math.atan2(ahead-ground(q.x-fx,q.d+fz),1.6));q.faced=q.k>60?NaN:q.yaw
      }
      pitch=q.slope
    }
    // What stands beside them lies on its own bit of snow, whatever the slope; what they pull does so all the way.
    if(q.bed&&(q.haul||q.bed.length===3)){
      const s=q.s||1,co=Math.cos(q.yaw),si=Math.sin(q.yaw),[u,,v]=q.bed,p=q.haul?pitch:0,at=(du,dv)=>ground(q.x+s*(u+du)*co+s*(v+dv)*si,q.d-s*(v+dv)*co+s*(u+du)*si)
      const flat=q.prop===10?.3:1 // a wax bench is dug in level
      q.bed[3]=flat*Math.atan2(at(0,-.5)-at(0,.5),s)-p;q.bed[4]=flat*Math.atan2(at(.5,0)-at(-.5,0),s)-(q.haul?q.roll:0);q.bed[1]=((at(0,0)-this.stand(q))/s+v*Math.sin(p))/Math.cos(p)-(q.prop===9?.09:0)
    }
    o.position.set(q.x,this.stand(q),-q.d)
    if(q.foot)pitch*=1-q.foot
    q.tilt=q.easy?pitch:0
    let roll=(q.roll||0)+(q.lie||0)
    if(q.fall&&q.lift){
      // Lying down they lie on the slope across them too.
      const rx=Math.cos(q.yaw)*.8,rd=Math.sin(q.yaw)*.8
      roll+=Math.atan2(ground(q.x+rx,q.d+rd)-ground(q.x-rx,q.d-rd),1.6)*Math.min(1,q.lift/.1)
    }
    o.rotation.set(pitch,q.yaw,roll,'YXZ')
    // Stocky to slight, short to tall.
    const size=(q.s||1)*(q.grow??1)*(q.fade??1),shape=q.build||0,tall=q.tall||0
    o.scale.set(size*(1+.095*shape),size*(1-.05*shape+.055*tall),size*(1+.05*shape))
    o.updateMatrix()
    return q.m.copy(o.matrix)
  }
  // Draw calls so far, the shadows' too.
  opened(){
    let n=0
    for(const m of [...this.meshes,this.spare]){
      const f=m.userData.crowd.finest
      if(m.count)n+=m.castShadow?2:1
      if(f?.userData.next)n+=f.castShadow?2:1
    }
    return n
  }
  // Up to the cap of each pose, nearest first, of those the camera sees. chairlift.js calls it for every picture.
  draw(seen){
    const n=[0,0,0],cap=caps[this.level]
    for(const m of this.meshes)m.count=0
    this.spare.count=0
    let budget=[3,7,20][this.level]
    // Below the finest level, and from afar at every level, everybody is drawn from the skiers' batch: those on foot without
    // their skis, boarders on the board that others carry there (crowd-rig.js). At the finish and for the ones added to the
    // bottom station only the far one is opened.
    // At the finest level the posted ones, and everybody at the finish, open at the most the finest skiers (with their shadow) and `spare`, a
    // far batch without one. (A batch that casts at one time and not at another is drawn a frame late by three.js.)
    const thrifty=this.level<2,open=k=>this.meshes[k].count||this.meshes[k].userData.crowd.finest?.userData.next
    const late=q=>thrifty?q.extra:q.post
    for(const q of [...this.near.filter(q=>!late(q)),...this.near.filter(late)]){
      this.stand(q)
      if(seen){this.ball.center.copy(q.at);if(!seen.intersectsSphere(this.ball)){q.over=false;q.fade=1;continue}}
      // One more comes near than there may be: whoever is furthest off then grows smaller for a moment, and back again.
      // Not on the drag lift close by: the bar would lean with nobody on it.
      q.over=n[q.p]>=cap[q.p]&&!(q.off===2&&q.k<close)
      if(q.over&&!(q.drawn>=this.frame-1&&q.fade>0)){q.fade=0;continue}
      const distance=this.eye?this.eye.distanceTo(q.at):q.k
      let detailed=budget>0&&distance<[14,29,44][this.level]
      const kind=()=>{const p=thrifty||this.last||!detailed||q.post&&!open(3)?0:q.p;q.bare=q.p===2&&!p;return p}
      let p=kind()
      q.room=!thrifty&&(q.post||this.last)
      if(thrifty){
        if(detailed&&(q.extra||this.last)&&!open(1))detailed=false
      }else if(q.room){
        // More of the finest rather than a batch of the next ones; past those, the far body.
        if(detailed&&!this.meshes[p+1].count&&(this.root.userData.finest|0)>=ADDED){detailed=false;p=kind()}
      }
      if(detailed){
        budget--
        // Where the rider is from where they face; nobody looks behind them, or takes notice from afar.
        const r=this.c.skier
        q.notice=0
        if(r&&!q.down){
          const dx=r.x-q.x,dd=r.d-q.d,far=Math.hypot(dx,dd)
          if(far<16&&far>.1){q.eyes=wrap(Math.atan2(dx,-dd)-q.yaw-(p===1?1.25:0));q.notice=smooth(16,9,far)*smooth(2.1,1.5,Math.abs(q.eyes))}
        }
      }
      // Never more batches at once than this: past it, one that is open already.
      if(!open(detailed?p+1:0)&&this.opened()>=[4,10,14][this.level]){
        if(detailed?!p&&open(0):open(1))detailed=!detailed
        else if(open(detailed?1:0)){p=0;q.bare=q.p===2}
        else{q.fade=0;continue}
      }
      let mesh=this.meshes[detailed?p+1:0]
      const apart=q.room&&!detailed&&!mesh.count
      if(apart)mesh=this.spare
      if(apart&&company.now||mesh.count>=mesh.instanceMatrix.count){q.fade=0;continue}
      person(mesh,this.matrix(q),q.look,q.phase??this.time,q.speed||0,q.fall?q.edge||0:q.roll||0,q.s<.8?1:0,q.fall||Math.abs(q.lie||0)/(PI/2),q.lie||0,q.turn||0,q.talk,q)
      n[q.p]++;q.drawn=this.frame
    }
    flush(this.meshes);flush([this.spare])
    if(company.now)company.now--
    this.drawn=n
    if(this.dots&&(this.level||this.moved!==this.plan.round.T))this.distant(seen) // on the weakest devices they move every third picture
  }
  // Whoever is not drawn above, wherever they are on the mountain (700 m off on the weakest devices). Beyond 400 m they get no smaller: a pixel or two is as little as one can see.
  distant(seen){
    const {dots,all,high,frame,c}=this,{x,d,u,v}=this.plan.round,at=dots.instanceMatrix.array,cloth=dots.instanceColor.array,{here}=this.plan,ex=this.eye?.x??here.x,ed=this.eye?-this.eye.z:here.d
    let n=0
    this.moved=this.plan.round.T
    for(let i=0;i<all.length;i++){
      const q=this.spot[i],size=1-(q?.drawn===frame?(q.grow??1)*(q.fade??1):0),dx=x[i]-ex,dd=d[i]-ed,far=Math.sqrt(dx*dx+dd*dd)
      if(x[i]>1e5||size<=0||far<close||far>700&&!this.level)continue
      // The hill is measured again every few frames, the further off the fewer.
      if(high[i]!==high[i]||(i+frame)%(far<350?2:far<800?4:8)===0)high[i]=c.terrain(x[i],d[i])
      this.ball.center.set(x[i],high[i],-d[i])
      if(this.level&&seen&&!seen.intersectsSphere(this.ball))continue
      const s=size*all[i].scale*Math.max(1,far/400),k=16*n,j=3*n++,tint=this.tints[i]
      at[k]=at[k+10]=-s*v[i];at[k+8]=s*u[i];at[k+2]=-s*u[i];at[k+5]=s;at[k+12]=x[i];at[k+13]=high[i];at[k+14]=-d[i];at[k+15]=1
      cloth.set(tint,j)
    }
    dots.count=n;dots.instanceMatrix.needsUpdate=dots.instanceColor.needsUpdate=true
  }
}
// The people of the open mountain, for the game where a mountain has its Lift (scenery.js): drawn, and there for the rider to meet, by the run clock.
export class MountainPeople{
  constructor(parent,c){
    const crowd=new Crowd(parent,c),{plan}=crowd
    this.chairs={crowd,setDetail:level=>crowd.setDetail(level)};this.course=c;plan.shift=onHill
    c.people=this.people=(d0,d1,run)=>{const t=this.t||0;if(run!=null)this.run=run;return folkAt(c,t,d0,d1,2,run==null?plan.shift:run+onHill-t)}
    // Just before each picture, with its own camera, as chairlift.js has it.
    if(!parent.userData.drawHooks){
      const set=parent.userData.drawHooks=new Set(),before=parent.onBeforeRender
      parent.onBeforeRender=function(...a){before.apply(this,a);for(const f of set)f(...a)}
    }
    const seen=new T.Frustum(),pv=new T.Matrix4()
    this.hooks=parent.userData.drawHooks
    this.hooks.add(this.hook=(r,scene,cam)=>{crowd.eye=cam.position;crowd.draw(seen.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)))})
  }
  update(t,d,air,scene=null){
    if(this.run!==this.ran){this.ran=this.run;this.chairs.crowd.plan.shift=this.run+onHill-t}
    this.t=t;this.chairs.crowd.update(t,d,[],scene)
  }
  dispose(){this.hooks.delete(this.hook);if(this.course.people===this.people)delete this.course.people;disposeTree(this.chairs.crowd.root)}
}
