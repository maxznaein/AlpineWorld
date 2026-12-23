// Two chairs/cabin places, in a direct Free Ride room only. All positions and
// times are chosen on the host; packets name a lift, never a rider or a pose.
import {makeCourse} from './trails.js'
import {parseDay} from './day.js'
import {liftPlan} from './lift-plan.js'
import {roamGates} from './roam-gondola.js'
import {courseMountain} from './friend-mountains.js'

// Times belong to the native route on the selected map, not to its family.
const lengthMs={chair:22000,gondola:30000},openMs={
  tarnholt:{gondola:45000,crest:36000,larch:32000,drag:24000},
  firnhallow:{gondola:45000,firn:36000,rim:30000,timber:38000,drag:24000},
  merrowfell:{gondola:45000,crown:36000,fell:36000,cape:32000,drag:24000}
}
const reach={gondola:[46,14],chair:[22,7],button:[20,4]}
const stations=new WeakMap(),durations=c=>c?.open?openMs[courseMountain(c)?.id]||{}:lengthMs
const waitMs=60000,grace=120000
const fail=m=>{throw Object.assign(new Error(m),{tag:'wait',status:409})}
const invalid=()=>{throw Object.assign(new Error('Invalid shared lift update.'),{tag:'invalid'})}
const badKind=(k,c)=>typeof k!=='string'||!Object.hasOwn(durations(c),k)
const ongoing=r=>(!r?.course?.open||!!courseMountain(r.course))&&r?.course?.mode==='free'&&r.starts>0&&!r.waiting&&!r.resort
const armed=(r,t)=>ongoing(r)&&r.starts<=t
const cache=new WeakMap()
// Lifts already run here. Give the queue a generous piste-side catchment so
// boarding does not require skiing off a groomer or through a closed wall.
export function liftStops(c){
  if(c.open){
    const map=courseMountain(c);if(!map)return {}
    if(!stations.has(map))stations.set(map,Object.fromEntries(map.lifts.map(({id,name,kind,board:[at,x],leave:[d,exitX]})=>
      [id,{at,x,exit:{d,x:exitX},reach:reach[kind],name,kind}])))
    return stations.get(map)
  }
  let s=cache.get(c);if(s)return s
  const p=liftPlan(c),g=roamGates(c)
  const exitD=Math.min(c.length-2,p.from+8)
  s={chair:{at:p.to,x:c.center(p.to)+p.side*(c.half(p.to)-1.5),exit:{d:exitD,x:c.center(exitD)+p.side*Math.max(0,c.half(exitD)-4)}},
     gondola:{at:g.lower.piste.d,x:g.lower.piste.x,exit:g.upper.piste}}
  cache.set(c,s);return s
}
export function nearFriendLift(pose,stop){
  if(!pose||!stop)return false
  const dx=pose[1]-stop.x,dd=pose[2]-stop.at
  // Match the real station gate (OpenLifts.near); the solo shortcut from
  // anywhere in the village runout is deliberately not a shared gate.
  if(stop.reach)return dx>-stop.reach[1]&&Math.hypot(dx,dd)<stop.reach[0]
  return Math.abs(dd)<=26&&Math.abs(dx)<=11
}
function openReady(p,stop){
  const v=p?.pose
  return !p?.result&&nearFriendLift(v,stop)&&Number.isFinite(v[5])&&v[5]>=0&&v[5]<=5.5&&
    Number.isFinite(v[15])&&v[15]>=0&&v[15]<.035
}
export function summitSeat(c,kind,i){
  const p=liftStops(c)[kind].exit
  if(c.open){const x=p.x+(i===0?-.46:.46);return {x,d:p.d,y:c.heightAt(x,p.d)}}
  const x=Math.max(c.center(p.d)-c.half(p.d)+1.1,Math.min(c.center(p.d)+c.half(p.d)-1.1,p.x))+(i===0?-.46:.46)
  return {x,d:p.d,y:c.heightAt(x,p.d)}
}
const plain=x=>x&&typeof x==='object'&&!Array.isArray(x)
const integer=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b
function cleanRide(x,room){
  if(!plain(x)||!ongoing(room)||!integer(x.id,1,1000000)||x.round!==room.round||badKind(x.kind,room.course)||
    !Array.isArray(x.seats)||x.seats.length<1||x.seats.length>2||new Set(x.seats).size!==x.seats.length||
    !x.seats.every(s=>room.players.some(p=>p.slot===s))||
    !integer(x.opened,room.starts,room.clock)||!integer(x.started,0,room.clock+1500)||
    (x.started===0?(x.until!==0||x.seats.length!==1):
      (x.started<x.opened||x.seats.length!==2||x.until!==x.started+durations(room.course)[x.kind]))||
    typeof x.terminal!=='boolean'||(room.course.open&&x.terminal))invalid()
  return {id:x.id,round:x.round,kind:x.kind,seats:[...x.seats],opened:x.opened,started:x.started,until:x.until,terminal:x.terminal}
}
export const liftFeature={
  ops:['liftBoard','liftCancel','liftUnload'],
  create(){
    let round=0,ride=null,done=new Set(),serial=0,course=null,exits=new Map()
    return ({data,reply:r,now})=>{
      const custom=liftFeature.ops.includes(data.op),me=r.players.find(p=>p.slot===r.self)
      if(ride&&['nextCourse','rematch'].includes(data.op)&&now<=(ride.started?ride.until+grace:ride.opened+waitMs))fail('Wait for the shared lift, or leave its queue first.')
      if(round!==r.round||!ongoing(r)){round=r.round;ride=null;done.clear();course=null;exits.clear()}
      if(ride&&((!ride.started&&now>ride.opened+waitMs)||(ride.started&&now>ride.until+grace)||
        ride.seats.some(s=>!r.players.some(p=>p.slot===s))||(!ride.started&&(r.players.filter(p=>p.active).length<2||ride.seats.some(s=>!r.players.some(p=>p.slot===s&&p.active)))))){ride=null;done.clear()}
      if(ride&&!ride.started&&r.course.open&&!openReady(r.players.find(p=>p.slot===ride.seats[0]),liftStops(r.course)[ride.kind])){
        ride=null;done.clear()
      }
      for(const [slot,e] of exits)if(now-e.at>grace||!r.players.some(p=>p.slot===slot))exits.delete(slot)
      if(custom&&!armed(r,now))fail('Shared lifts are only available during a friend Free Ride.')
      if(data.op==='liftBoard'){
        if(badKind(data.kind,r.course))invalid()
        if(ride&&(ride.kind!==data.kind||ride.started))fail('Another lift is boarding or on the rope.')
        if(!me?.active||r.players.filter(p=>p.active).length<2)fail('Wait for a friend to join the room.')
        if(ride&&ride.terminal!==!!me.result)fail('Join at the same station, or meet at the finish.')
        if(r.course.open){
          if(!openReady(me,liftStops(r.course)[data.kind]))fail('Slow down on the snow at this lift’s lower station first.')
        }else if(!me.result){
          course??=makeCourse(r.course.n,r.course.r,r.course.tuning,'free',parseDay(r.course.day||''))
          if(!nearFriendLift(me.pose,liftStops(course)[data.kind]))fail('Ski to the lower lift station first.')
        }
        if(!ride){ride={round:r.round,id:++serial,kind:data.kind,seats:[r.self],opened:now,started:0,until:0,terminal:!!me.result};done.clear()}
        else if(!ride.seats.includes(r.self)){
          ride={...ride,seats:[...ride.seats,r.self],started:now+900,until:now+900+durations(r.course)[ride.kind]}
        }
      }else if(data.op==='liftCancel'){
        if(!ride||data.rideId!==ride.id||ride.started||!ride.seats.includes(r.self))fail('That boarding request is no longer open.')
        ride=null;done.clear()
      }else if(data.op==='liftUnload'){
        const previous=exits.get(r.self)
        if(previous?.reply.id===data.rideId)return {friendLift:ride&&{...ride,seats:[...ride.seats]},liftExit:{...previous.reply}}
        if(!ride?.started||data.rideId!==ride.id||!ride.seats.includes(r.self)||now<ride.until)fail('The lift has not reached the upper station.')
        const first=!done.has(r.self);done.add(r.self)
        const released={id:ride.id,kind:ride.kind,seat:ride.seats.indexOf(r.self)}
        exits.set(r.self,{at:now,reply:released})
        if(done.size===2)ride=null
        return {friendLift:ride&&{...ride,seats:[...ride.seats]},liftExit:released,...(first?{liftJustUnloaded:true}:{})}
      }else if(ride&&(data.op==='gameStart'||(data.op==='regroup'&&(ride.seats.includes(r.self)||(r.course.open&&ride.seats.includes(data.slot))))||
        (r.course.open&&['poleOffer','poleAccept'].includes(data.op)&&ride.seats.includes(r.self)))){
        fail('Get off the lift before starting another activity.')
      }
      return {friendLift:ride&&!done.has(r.self)?{...ride,seats:[...ride.seats]}:null}
    }
  },
  check(raw,r){
    const ride=raw.friendLift==null?null:cleanRide(raw.friendLift,r)
    const ex=raw.liftExit
    if(ex!=null&&(!plain(ex)||!ongoing(r)||!integer(ex.id,1,1000000)||badKind(ex.kind,r.course)||!integer(ex.seat,0,1)))invalid()
    return {friendLift:ride,...(ex?{liftExit:{id:ex.id,kind:ex.kind,seat:ex.seat}}:{})}
  }
}
// Called after an authenticated, successful unload. A friend may already have
// a finish in this round. Only their own consumed lift seat can clear it and
// enable fresh downhill updates. A skipped/forged unload reaches neither row.
export function releaseLiftSeat(next){
  const r=next.reply
  if(r.liftJustUnloaded!==true)return
  delete r.liftJustUnloaded
  const row=next.state.people.find(p=>p.slot===r.self),view=r.players.find(p=>p.slot===r.self)
  row.pose=row.result=null
  view.pose=view.result=view.song=null
}
