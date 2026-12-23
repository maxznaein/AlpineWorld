// Which lift takes a rider back to the top of a run, and the pass that
// opens its gate. Pure: no DOM and no Three.js.
//
// Nursery slopes have a drag lift, a button on some mountains and a T-bar
// on others. The main pistes are served by the chair. The itineraries, and
// the top runs of the highest mountains, start from the gondola.
import {isNewMountain} from './trails.js'
export const liftNames={button:'Button lift',tbar:'T-bar',chair:'Chairlift',gondola:'Gondola'}
export const dragKind=c=>c.mountain%2?'tbar':'button'
export function liftFor(c){
  if(c.route===0||c.route===4||isNewMountain(c.mountain))return dragKind(c)
  if(c.itinerary||c.route===3||((c.route===2||c.route===11)&&c.m.summit>=3000))return 'gondola'
  return 'chair'
}

// The pass is a keepsake, not a gate: every lift is open from the first
// day. It counts what the rider has done and is upgraded as they ride.
export const tiers=[{name:'Day pass',rides:0},{name:'Week pass',rides:8},{name:'Season pass',rides:30},{name:'Lifetime pass',rides:100}]
const kinds=Object.keys(liftNames)
export function createPass(storage,peaks,key='alpineworld.pass.v1',now=()=>Date.now()){
  const ids=peaks.map(p=>p.id)
  let s={issued:0,rides:{},climbed:0,clean:0},saved=true
  try{
    const raw=storage.getItem(key)
    if(raw!=null){
      const v=JSON.parse(raw)
      if(!Number.isFinite(v.issued)||v.issued<0||!Number.isFinite(v.climbed)||v.climbed<0||typeof v.rides!=='object'||!v.rides)throw Error()
      const rides={}
      for(const id of ids){
        const r=v.rides[id]
        if(r==null)continue
        if(typeof r!=='object'||kinds.some(k=>r[k]!=null&&!(Number.isInteger(r[k])&&r[k]>=0)))throw Error()
        rides[id]=Object.fromEntries(kinds.map(k=>[k,r[k]||0]))
      }
      // Passes from before boarding was timed have no count of clean boardings.
      s={issued:v.issued,rides,climbed:v.climbed,clean:Number.isInteger(v.clean)&&v.clean>0?v.clean:0}
    }
  }catch{saved=false}
  function save(){
    try{storage.setItem(key,JSON.stringify(s));saved=true}catch{saved=false}
  }
  const total=()=>Object.values(s.rides).reduce((n,r)=>n+kinds.reduce((m,k)=>m+r[k],0),0)
  const tierOf=n=>tiers.findLast(t=>n>=t.rides)
  function view(){
    const n=total(),tier=tierOf(n),next=tiers[tiers.indexOf(tier)+1]||null
    // The number on the card comes from the moment it was first scanned.
    const number=s.issued?'AW '+String(1e6+s.issued%9e5|0).slice(1,4)+' '+String(1e6+(s.issued/9e5|0)%9e5).slice(-3):''
    return {number,issued:s.issued,total:n,climbed:Math.round(s.climbed),tier:tier.name,level:tiers.indexOf(tier),
      next:next?{name:next.name,left:next.rides-n}:null,
      resorts:ids.filter(id=>s.rides[id]),count:ids.length,
      by:Object.fromEntries(kinds.map(k=>[k,Object.values(s.rides).reduce((m,r)=>m+r[k],0)])),clean:s.clean,saved}
  }
  // One ride through the gate. Returns what the reader would show.
  function scan(peakId,kind,metres){
    if(!ids.includes(peakId)||!kinds.includes(kind)||!(metres>0&&metres<5000))return {ok:false}
    const before=tierOf(total()),first=!s.rides[peakId]
    if(!s.issued)s.issued=Math.max(1,Math.floor(now()))
    const r=s.rides[peakId]??=Object.fromEntries(kinds.map(k=>[k,0]))
    r[kind]++
    s.climbed+=metres
    save()
    const after=tierOf(total())
    return {ok:true,first,here:kinds.reduce((m,k)=>m+r[k],0),total:total(),tier:after.name,upgraded:after!==before}
  }
  // Got on first time and in time, without the liftie slowing the lift.
  function clean(){
    s.clean++
    save()
    return s.clean
  }
  return {view,scan,clean}
}
