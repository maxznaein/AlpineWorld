import {spawn,tick,step} from './physics.js'
import {clamp} from './trails.js'
const {atan2,max,hypot,atan,floor,sin,cos}=Math
// The reference rider every medal is measured against. It aims at the
// next gate or along the open lane of a tree run, never tucks and never
// brakes, so a rider who does both well can beat it. It rides the 2.8
// unassisted steering (classic), so medal times did not move in 2.9.
export const classic=Object.freeze({classic:true})
export function pilot(c,r){
  // Down in the snow (crash.js) it presses to get up and walks to its skis.
  if(r.crash)return 1
  if(c.lane)return clamp(atan2(c.lane(r.d+13)-r.x,13)*2.4-r.yaw*1.5,-1,1)
  const gate=c.gates[r.index]
  return gate?clamp(atan2(gate.x-r.x,max(3,gate.d-r.d))*1.6-r.yaw*.38,-1,1):null
}
const cache=new Map(),clock=()=>performance.now()
const parKey=(c,board)=>[c.seed,c.mode,+board,...Object.values(c.tuning),c.dayKey||''].join('.')
// The reference ride a slice at a time: run(until) rides on until the clock
// passes `until` and says whether it is down; done() is its result.
export function ride(c,board){
  // Par is the clean line: the same whether or not this course has its scenery's solids (solids.js) loaded.
  // Copied without reading its getters: the lift plan (c.lift) costs a slice on its own and is not ridden.
  const r=spawn(c,board),u={steer:0},clean=Object.defineProperties({},{...Object.getOwnPropertyDescriptors(c),solids:{value:null,writable:true,enumerable:true},people:{value:null,writable:true,enumerable:true}})
  let i=0
  return {run(until=Infinity){
    // Fifteen minutes: the longest greens take ten in fresh snow.
    while(i<108000&&!r.ended){
      const steer=pilot(c,r)
      u.steer=steer??0
      tick(r,clean,u,step,steer===null,undefined,classic)
      if(++i%32===0&&clock()>until)return false
    }
    return true
  },done:()=>r.ended?r.result:0}
}
export function par(c,board){
  const key=parKey(c,board)
  if(!cache.has(key)){const g=ride(c,board);g.run();cache.set(key,g.done())}
  return cache.get(key)
}
// Whether targets() answers without a reference ride.
export const targetsKnown=(c,board)=>c.mode==='free'||c.mode==='park'||cache.has(parKey(c,board))

// Reference rides a screen is waiting for, ridden in the background a slice
// at a time, so no screen ever waits on one (boards.js, home.js, main.js).
// `start()` makes the job ({run(until), done()}) when its turn comes;
// `live()` says whether whoever asked still wants it, and a ride nobody
// wants any more is let go. The promise has what done() gives.
export const slice=10
const jobs=new Map()
let timer=0
export function soon(key,start,live=()=>true){
  let job=jobs.get(key)
  if(!job)jobs.set(key,job={start,run:null,wants:[]})
  const p=new Promise((ok,no)=>job.wants.push({live,ok,no}))
  timer||=setTimeout(work,0)
  return p
}
function work(){
  const until=clock()+slice
  timer=0
  for(const [key,job] of jobs){
    job.wants=job.wants.filter(w=>w.live())
    if(!job.wants.length){jobs.delete(key);continue}
    try{
      job.run||=job.start()
      if(!job.run.run(until))break
      const v=job.run.done()
      jobs.delete(key)
      for(const w of job.wants)w.ok(v)
    }catch(e){jobs.delete(key);for(const w of job.wants)w.no(e)}
    if(clock()>=until)break
  }
  if(jobs.size)timer=setTimeout(work,20)
}
// par(), in the background.
export function parSoon(c,board,live){
  if(targetsKnown(c,board))return Promise.resolve()
  const key=parKey(c,board)
  return soon('par.'+key,()=>{const g=ride(c,board);return {run:g.run,done:()=>{cache.set(key,g.done())}}},live)
}
export const medalNames=['Gold','Silver','Bronze']
// Gold, silver and bronze: seconds to beat, or points to reach in the park.
export function targets(c,board){
  if(c.mode==='free')return null
  if(c.mode==='park'){
    // The big kicker at the end counts as two jumps; the terrain park
    // (park.js) says what its lines and pipe are worth. Gold wants style on
    // any line; plain, the large line is about silver, the small one bronze.
    const jumps=(c.layout?.jumps??c.rolls.length)+(c.kicker?2:0)
    return [jumps*330,jumps*200,jumps*60]
  }
  const t=par(c,board)
  return t?[t*.965,t*1.05,t*1.18]:null
}
export function medal(c,board,value){
  const t=value>0?targets(c,board):null
  if(!t)return -1
  return t.findIndex(goal=>c.mode==='park'?value>=goal:value<=goal)
}
// A saved best run is replayed from its ten-per-second trace.
export const validTrace=t=>Array.isArray(t)&&t.length>20&&t.length<=9000&&t.every(p=>Array.isArray(p)&&p.length===5&&p.every(Number.isFinite))
export function ghostState(trace,time,c,out={}){
  const f=time*10,i=floor(f)
  if(i<0||i+1>=trace.length)return null
  const a=trace[i],b=trace[i+1],t=f-i,at=k=>(a[k]+(b[k]-a[k])*t)/100
  const x=at(0),d=at(1),y=at(2),ground=c.heightAt(x,d)
  out.x=x;out.d=d;out.y=max(y,ground);out.yaw=a[3]/100+atan2(sin((b[3]-a[3])/100),cos((b[3]-a[3])/100))*t;out.edge=out.lean=at(4)
  out.speed=hypot(b[0]-a[0],b[1]-a[1])/10
  out.jump=max(0,y-ground);out.contact=out.jump<.05
  out.pitch=-atan((c.heightAt(x,d-.45)-c.heightAt(x,d+.45))/.9)
  out.bank=0;out.time=time;out.tuck=out.brake=out.land=0
  out.press=Math.abs(out.edge)*.7
  return out
}
// Seconds ahead of (negative) or behind the saved run at the same point.
export function gap(trace,r,state){
  let i=state.i||0
  while(i+1<trace.length&&trace[i+1][1]<=r.d*100)i++
  state.i=i
  if(i+1>=trace.length)return null
  const a=trace[i][1],b=trace[i+1][1]
  return r.time-(i+(b>a?(r.d*100-a)/(b-a):0))/10
}

// Compare both traces at the first named landmark, not at the same clock
// time. Lateral x is skier's right, and speed comes from the recorded
// planar displacement around the crossing, never from an assumed line.
export function lineLandmark(c){
  return c?.sections?.find(p=>typeof p.name==='string'&&Number.isFinite(p.d)&&p.d>=55&&p.d<c.length-20)??null
}
export function lineCrossing(trace,d){
  const mark=d*100
  for(let i=1;i<trace.length;i++){
    const a=trace[i-1],b=trace[i],span=b[1]-a[1]
    if(span<=0||a[1]>mark||b[1]<mark)continue
    const h=trace[max(0,i-2)],k=trace[Math.min(trace.length-1,i+1)],width=Math.min(trace.length-1,i+1)-max(0,i-2)
    if(!width)return null
    return {x:(a[0]+(b[0]-a[0])*(mark-a[1])/span)/100,speed:hypot(k[0]-h[0],k[1]-h[1])/(10*width)}
  }
  return null
}
export function lastLineCue(previous,trace,mark,state){
  if(!mark||!previous||state.done)return null
  const current=lineCrossing(trace,mark.d)
  if(!current)return null
  state.done=true
  const side=Math.round(current.x-previous.x),speed=Math.round((current.speed-previous.speed)*3.6)
  const route=side?Math.abs(side)+' m farther '+(side>0?'right':'left'):'similar line'
  const pace=speed?Math.abs(speed)+' km/h '+(speed>0?'faster':'slower'):'similar speed'
  return mark.name+': '+route+', '+pace+' than last time.'
}
