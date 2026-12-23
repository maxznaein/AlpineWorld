// Headless fixed-step simulation and indexed-snow geometry probes; not a renderer or a GPU benchmark.
// Usage: node tools/robot-piste-audit.mjs [--only vento,arolla,tarnholt] [--route 0] [--out FILE] [--retry FIRST-PASS.json]
import {readFileSync,writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {performance} from 'node:perf_hooks'
import {makeCourse,mountains} from '../src/trails.js'
import {openCourse,lines} from '../src/open-mountain.js'
import {roamRide} from '../src/roam.js'
import {spawn,step,tick} from '../src/physics.js'
import {pilot} from '../src/goals.js'
import {shape,colliders} from '../src/solids.js'
import {sceneryPlan,propsOf,clearOf} from '../src/scenery.js'
import {plantings} from '../src/forest.js'
import {solidsOf} from '../src/signage.js'
import {snowRow,chunkRows,chunkSeams,seams} from '../src/alpine.js'

const blend=(a,b,t)=>a+(b-a)*t,round=(v,n=3)=>+v.toFixed(n),limit=(v,a,b)=>Math.max(a,Math.min(v,b)),f=Math.fround
const tolerance=.22,spacing=25
// Exact piecewise-linear height inside the two triangles emitted by snowChunk and groundTile.
// In a slanting cell the diagonal is NOT necessarily halfway across.
export function triangleHeight(a,b,t,x){
  if(!a||!b||a.length!==b.length||a.length<2||!(t>=0&&t<=1)||!Number.isFinite(x))return null
  const cross=(i,j,k)=>blend(a[i][k],b[j][k],t)
  const lo=cross(0,0,0),hi=cross(a.length-1,a.length-1,0),eps=8*Number.EPSILON*Math.max(1,Math.abs(lo),Math.abs(hi))
  if(x<lo-eps||x>hi+eps)return null
  x=limit(x,lo,hi)
  for(let j=1;j<a.length;j++){
    const i=j-1,left=cross(i,i,0),right=cross(j,j,0)
    if(right<=left||x<left||x>right)continue
    const dx=cross(j,i,0),dy=cross(j,i,1)
    const h=x<dx?blend(cross(i,i,1),dy,(x-left)/(dx-left)):right>dx?blend(dy,cross(j,j,1),(x-dx)/(right-dx)):dy
    return Number.isFinite(h)?h:null
  }
  return null
}
function snowSampler(c){
  if(c.open)return (x,d)=>{
    if(x< -1152||x>=1152||d< -768||d>=5376)return null
    const i=Math.floor(x),j=Math.floor(d),row=k=>[[i,f(c.heightAt(i,k))],[i+1,f(c.heightAt(i+1,k))]]
    return triangleHeight(row(j),row(j+1),d-j,x)
  }
  const all=seams(c),n=chunkRows(c),dz=90/n
  return (x,d)=>{
    const d0=Math.floor((d+28)/90)*90-28
    if(d0< -28||d0>=c.length+290)return null
    const j=limit(Math.floor((d-d0)/dz),0,n-1),near=chunkSeams(all,d0)
    const row=k=>{const D=d0+k*dz,X=c.center(D);return snowRow(c,D,near,X).map(([o,y])=>[f(X+o),f(y)])}
    return triangleHeight(row(j),row(j+1),limit((d-f(d0+j*dz))/(f(d0+(j+1)*dz)-f(d0+j*dz)),0,1),x)
  }
}
export function placement(delta,grounded=true){
  if(!Number.isFinite(delta))return 'noTriangle'
  return delta< -tolerance?'buried':delta>tolerance&&grounded?'floating':null
}
function evenly(list,n){return list.length<=n?list:Array.from({length:n},(_,i)=>list[Math.floor((i+.5)*list.length/n)])}
function category(){return {samples:0,noTriangle:0,buried:0,floating:0,maxAboveM:0,maxBelowM:0,examples:[]}}
function check(rec,type,x,d,y,h,grounded=true){
  rec.samples++
  const delta=h==null?NaN:y-h
  if(Number.isFinite(delta)){if(grounded)rec.maxAboveM=Math.max(rec.maxAboveM,round(delta));rec.maxBelowM=Math.max(rec.maxBelowM,round(-delta))}
  const flag=placement(delta,grounded)
  if(flag){rec[flag]++;if(rec.examples.length<8)rec.examples.push({type,flag,x:round(x),d:round(d),deltaM:Number.isFinite(delta)?round(delta):null})}
}
function sampleScenery(c,sample,trees,huts){
  const roots=category(),plainHuts=category()
  for(const v of evenly(trees,16)){
    const sink=Math.max(v.h*.044,.17),y=c.open?c.heightAt(v.x,v.d):v.y+sink
    check(roots,'tree root (sink restored)',v.x,v.d,y,sample(v.x,v.d))
  }
  const plain=huts.filter(h=>!h.tag&&!h.landmark&&!h.kind&&!h.piers&&Number.isFinite(h.y))
  for(const v of evenly(plain,8))check(plainHuts,'plain hut centre (sink restored)',v.x,v.d,v.y+.2,sample(v.x,v.d))
  return {treeRoots:roots,plainHuts}
}
const middle=(q,d)=>{const v=limit((d-q.from)/2,0,q.count-1.001),i=Math.floor(v);return blend(q.cx[i],q.cx[i+1],v-i)}
function ride(c,q,board,assist,sample,centre=false){
  const r=spawn(c,board),trip=q?roamRide(c):null,u={steer:0,tuck:false,brake:false,jump:false},prefs={gentle:true}
  if(q){Object.assign(r,{d:q.from+1,x:middle(q,q.from)});c.follow(r);r.y=r.ground=c.heightAt(r.x,r.d)}
  const done=()=>q?trip.atBase:r.ended,feet=category(),times=[],spikes=[]
  let last=-Infinity,air=0,penetrations=0,nonfinite=false,i=0
  const contactCheck=()=>{
    const h=sample(r.x,r.d)
    check(feet,'rider origin',r.x,r.d,r.y,h,r.contact)
    if(!r.contact)air++
    last=r.d
  }
  contactCheck()
  while(i<108000&&!done()){
    const start=performance.now()
    for(let k=0;k<2&&!done();k++,i++){
      if(q){const look=(12+r.speed*.7)*.8,want=Math.atan2((r.d<q.to?middle(q,Math.min(q.to,r.d+look)):110)-r.x,look)
        u.steer=limit((limit(want,-1.2,1.2)-r.yaw)*2.4,-1,1);u.brake=r.speed>{green:10,blue:12,red:15,black:15}[q.level];u.tuck=r.speed<4
        trip.step(r,u,step,assist,prefs)
      }else if(centre){
        // A second real run from the top when the gate-seeking bot stalled at a bank or props.
        // No rider teleports, checkpoints, velocity writes or disabled collisions.
        u.steer=r.crash?.phase?1:0;u.tuck=r.speed<3;u.brake=false;tick(r,c,u,step,true,undefined,prefs)
      }else{const steer=pilot(c,r);u.steer=steer??0;u.tuck=!r.contact||r.speed<2;tick(r,c,u,step,steer==null,undefined,prefs)}
    }
    const elapsed=performance.now()-start
    times.push(elapsed)
    if(elapsed>1000/60)spikes.push({d:round(r.d),ms:round(elapsed)})
    if(![r.x,r.d,r.y,r.speed].every(Number.isFinite)){nonfinite=true;break}
    if(r.y<c.heightAt(r.x,r.d)-tolerance)penetrations++
    if(r.d-last>=spacing||done())contactCheck()
  }
  times.sort((a,b)=>a-b);spikes.sort((a,b)=>b.ms-a.ms)
  const p=v=>round(times[Math.max(0,Math.ceil(times.length*v)-1)]||0,4)
  return {finished:done(),driver:q?'named-piste':centre?'centre-assist':'gate-pilot',board:board?'board':'skis',ticks:i,simSeconds:round(i*step,1),endD:round(r.d),falls:r.falls,forced:r.forced||0,nonfinite,physicsUndergroundPairs:penetrations,feet,airSamples:air,cpuPair:{pairs:times.length,p50ms:p(.5),p95ms:p(.95),maxMs:p(1),over16_67:spikes.length,over33_33:times.filter(v=>v>1000/30).length,worst:spikes.slice(0,5)}}
}
export function main(args){
  const arg=k=>args.includes(k)?args[args.indexOf(k)+1]:null,only=arg('--only')?.split(','),route=arg('--route'),out=arg('--out')
  const from=arg('--retry'),retry=from?new Set(JSON.parse(readFileSync(from,'utf8')).rides.filter(r=>!r.finished).map(r=>r.mountain+':'+r.route)):null
  const report={schema:1,pass:retry?'retry incomplete routes using centre-line assist':'first attempt',node:process.version,scope:'Generated race routes in default weather plus all 12 Tarnholt piste-to-base paths. Real 120 Hz physics and collision plans. Timings are wall time for pairs of pilot+physics substeps in Node, not GPU frame times. Geometry probes sample indexed near-snow maths every 25 m, at start and finish; 0.22 m limit. Tarnholt models 1 m near tiles, not live LOD availability. Prop centres only: up to 16 tree roots and 8 plain huts per course; Tarnholt shared scenery sampled once. No all-pixel hole, lift, complex structure, animation or render guarantee.',rides:[]}
  const keep=(name,j)=>(!retry||retry.has(name+':'+j))&&(!only||only.includes(name))&&(route==null||+route===j)
  for(const [n,m] of mountains.entries())for(const [j] of m.all.entries()){
    if(!keep(m.id,j))continue
    const start=performance.now(),c=makeCourse(n,j,{},'race'),plan=sceneryPlan(c),trees=plantings(c,clearOf(c,plan))
    c.solids=colliders(c,propsOf(c,plan,trees),solidsOf(c))
    const prepMs=round(performance.now()-start),sample=snowSampler(c)
    const scenery=sampleScenery(c,sample,trees,plan.sections.flatMap(s=>s.chalets))
    const row={mountain:m.id,route:j,name:c.name,prepMs,colliders:c.solids.length,scenery,...ride(c,null,(n+j)%2!==0,false,sample,!!retry)}
    report.rides.push(row);console.error(m.id,j,row.name,row.finished?'finished':'INCOMPLETE',row.ticks)
    if(out)writeFileSync(out,JSON.stringify(report))
  }
  const selected=lines.map((q,j)=>({q,j})).filter(({j})=>keep('tarnholt',j))
  if(selected.length){
    const start=performance.now(),c=openCourse(null,shape),sample=snowSampler(c),list=c.plan()
    const prepMs=round(performance.now()-start),scenery=sampleScenery(c,sample,list.trees,list.huts)
    for(const {q,j} of selected){
      const row={mountain:'tarnholt',route:j,name:q.name,colliders:c.solids.length,...(j===selected[0].j?{prepMs,scenery}:{}),...ride(c,q,j%2!==0,j%4>1,sample)}
      report.rides.push(row);console.error('tarnholt',j,row.name,row.finished?'finished':'INCOMPLETE',row.ticks)
      if(out)writeFileSync(out,JSON.stringify(report))
    }
  }
  if(!out)console.log(JSON.stringify(report,null,2))
  if(!report.rides.length||report.rides.some(r=>r.nonfinite||!r.finished))process.exitCode=1
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main(process.argv.slice(2))
