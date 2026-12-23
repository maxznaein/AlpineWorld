// Free roam: one long day on a mountain, lap after lap, once the story is
// won. Pure: no DOM and no Three.js. The game asks this module what hour
// it is, what has been skied and what the lifts carried, and nothing else.
//
// A day has five laps, one for each hour of the snow report. Every lap is
// an ordinary free ride underneath, so records and ghosts are never touched.
import {roamKey} from './config.js'
import {tick} from './physics.js'
import {hours,forecastSkies as skies,dayKey} from './day.js'
import {mountains} from './trails.js'
import {liftFor,liftNames} from './lifts.js'

export const logKey='alpineworld.roamlog.v1'
export const unlocked=storage=>{try{return storage.getItem(roamKey)==='1'}catch{return false}}
// A mountain's own weather, as the snow report would call it.
export const ownSky=m=>m.weather===3?2:0
// The lifts that leave from the bottom of a run: its own first. The chair
// and the gondola run from every base, a drag lift only beside its nursery slope.
export const liftsAt=c=>[...new Set([liftFor(c),'chair','gondola'])]
const kinds=Object.keys(liftNames)
const count=v=>Number.isInteger(v)&&v>=0&&v<1e9
const amount=v=>Number.isFinite(v)&&v>=0?v:0

// The snow field is already drawn for 290 m beyond the race gantry. Use its
// existing terrain and colliders, not a longer fake course (which would move
// chair plans, change off-piste bounds and invalidate their caches).
export const baseRunout=145
export function roamRide(course,emit=()=>{},ride=tick){
  let atBase=false,parked=false
  // A normal physics tick ends on this signal. In this mode it is a place
  // on the mountain, not a result: consume it before any audio or UI hears it.
  const relay=(name,value)=>{
    if(name!=='finish')emit(name,value)
  }
  return {
    get atBase(){return atBase},
    park(){parked=true},
    step(r,input,dt,assist,prefs){
      if(input.tuck&&!input.brake)parked=false
      const u=parked&&!input.brake?{...input,brake:true}:input
      // Beyond the base there is no next piste. Ease down to walking speed
      // before the outer limit of the rendered runout rather than falling
      // off the map. Outside that final stretch use the normal skiing model.
      const limit=course.length+baseRunout
      if(r.d>course.length)r.speed=Math.min(r.speed,Math.sqrt(2*6*Math.max(0,limit-r.d)))
      // The steering aid holds on to the piste. By a lift of the open mountain it lets go, or nobody could turn off to it.
      ride(r,course,u,dt,assist&&!course.byLift,relay,prefs)
      if(r.contact&&!r.crash&&u.brake&&r.speed===0)parked=true
      if(r.d>limit){
        r.d=limit
        const h=course.heightAt(r.x,r.d)
        r.y+=h-r.ground;r.ground=h;r.speed=0
      }
      if(!r.ended)return false
      r.ended=false;r.result=0
      if(atBase)return false
      atBase=true
      return true // tell the day log about this lap only once
    }
  }
}

// A gondola summit is a board for this mountain only, not the travel map.
export function summitTrailChoice(course,token){
  if(!course||typeof token!=='string')return null
  const [n,r]=token.split(',').map(Number)
  if(token!==n+','+r||n!==course.mountain||!Number.isSafeInteger(n)||!Number.isSafeInteger(r)||!mountains[n]?.all[r])return null
  return {n,r,keep:r===course.route}
}

export function loadLog(storage,key=logKey){
  try{
    const raw=storage.getItem(key)
    if(raw==null)return {days:0,runs:0,vertical:0,saved:true}
    const v=JSON.parse(raw)
    if(!v||typeof v!=='object'||!count(v.days)||!count(v.runs)||!count(v.vertical)||v.runs<v.days)throw Error()
    return {days:v.days,runs:v.runs,vertical:v.vertical,saved:true}
  }catch{return {days:0,runs:0,vertical:0,saved:false}}
}

export function createRoam(storage,key=logKey){
  const log=loadLog(storage,key)
  let day=null,last=null
  const peak=n=>Number.isInteger(n)&&mountains[n]?n:0
  const skyAt=n=>day.own?ownSky(mountains[n]):day.sky
  function begin({n=0,sky=null}={}){
    const own=!(Number.isInteger(sky)&&skies[sky])
    day={n:peak(n),own,sky:own?0:sky,hour:0,laps:[],lifts:Object.fromEntries(kinds.map(k=>[k,0])),vertical:0,top:0,falls:0,packs:new Map()}
    day.sky=skyAt(day.n)
    last={n:day.n,sky:own?null:sky}
    return view()
  }
  function view(){
    if(!day)return {on:false,totals:totals()}
    const h=hours[Math.min(day.hour,hours.length-1)]
    return {on:true,n:day.n,hour:day.hour,sky:day.sky,own:day.own,day:dayAt(day.n),clock:h.clock,label:h.label,weather:skies[day.sky].label,
      laps:day.laps.length,left:hours.length-day.hour,over:day.hour>=hours.length,vertical:day.vertical,top:day.top,falls:day.falls,
      lifts:{...day.lifts},rides:kinds.reduce((n,k)=>n+day.lifts[k],0)}
  }
  // The snow report for the lap about to be ridden, on this or another mountain.
  const dayAt=n=>day?dayKey({hour:Math.min(day.hour,hours.length-1),sky:skyAt(peak(n))}):''
  // A roam may wander: the clock keeps running, the weather is the new mountain's.
  function go(n){
    if(!day)return
    day.n=peak(n);day.sky=skyAt(day.n);last.n=day.n
  }
  // One run finished, top to bottom. The clock moves on an hour. Returns
  // true when that was the last lift of the day.
  function lap({n=day?.n,r=0,drop=0,top=0,falls=0}={}){
    if(!day||day.hour>=hours.length)return true
    day.laps.push({n:peak(n),r,hour:day.hour,drop:Math.round(amount(drop))})
    day.vertical+=Math.round(amount(drop))
    day.top=Math.max(day.top,amount(top))
    day.falls+=Math.floor(amount(falls))
    day.hour++
    return day.hour>=hours.length
  }
  function lift(kind){
    if(!day||!kinds.includes(kind)||day.hour>=hours.length)return false
    day.lifts[kind]++
    return true
  }
  // The rider's own marks stay on a piste all day: the pack built on an
  // earlier lap is handed to the same run at a later hour, a little faded
  // by everyone else's skis, and more when it is snowing. Overnight the
  // groomer wipes the slate.
  function snow(id,fresh){
    if(!day)return fresh
    const kept=day.packs.get(id)
    if(kept){kept.settle(skies[day.sky].id==='snow'?.6:.25);return kept}
    fresh.settle(1)
    day.packs.set(id,fresh)
    return fresh
  }
  const totals=()=>({days:log.days,runs:log.runs,vertical:log.vertical,saved:log.saved})
  // Close the day and add it to the all-time log. A day with no run
  // finished leaves nothing behind.
  function finish(){
    if(!day)return null
    const d=day
    day=null
    if(d.laps.length){
      log.days++;log.runs+=d.laps.length;log.vertical+=d.vertical
      try{storage.setItem(key,JSON.stringify({days:log.days,runs:log.runs,vertical:log.vertical}));log.saved=true}catch{log.saved=false}
    }
    return {runs:d.laps.length,laps:d.laps,vertical:d.vertical,top:d.top,falls:d.falls,lifts:d.lifts,rides:kinds.reduce((n,k)=>n+d.lifts[k],0),
      peaks:[...new Set(d.laps.map(l=>l.n))],from:hours[0].clock,until:hours[Math.max(0,Math.min(d.hour,hours.length)-1)].clock,
      full:d.hour>=hours.length,totals:totals()}
  }
  return {
    get on(){return !!day},
    open:()=>unlocked(storage),
    begin,again:()=>begin(last||{}),view,dayAt,go,lap,lift,snow,finish,totals,
    // Leave without a summary. Whatever was skied still counts.
    stop(){finish()}
  }
}
