import {spawn,tick,step} from './physics.js'
import {clamp} from './trails.js'
const {atan2,max,hypot,atan,floor}=Math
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
const cache=new Map()
export function par(c,board){
  const key=[c.seed,c.mode,+board,...Object.values(c.tuning),c.dayKey||''].join('.')
  if(!cache.has(key)){
    // Par is the clean line: the same whether or not this course has its scenery's solids (solids.js) loaded.
    const r=spawn(c,board),u={steer:0},clean={...c,solids:null,people:null}
    for(let i=0;i<40000&&!r.ended;i++){
      const steer=pilot(c,r)
      u.steer=steer??0
      tick(r,clean,u,step,steer===null,undefined,classic)
    }
    cache.set(key,r.ended?r.result:0)
  }
  return cache.get(key)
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
export const validTrace=t=>Array.isArray(t)&&t.length>20&&t.length<=3600&&t.every(p=>Array.isArray(p)&&p.length===5&&p.every(Number.isFinite))
export function ghostState(trace,time,c,out={}){
  const f=time*10,i=floor(f)
  if(i<0||i+1>=trace.length)return null
  const a=trace[i],b=trace[i+1],t=f-i,at=k=>(a[k]+(b[k]-a[k])*t)/100
  const x=at(0),d=at(1),y=at(2),ground=c.heightAt(x,d)
  out.x=x;out.d=d;out.y=max(y,ground);out.yaw=at(3);out.edge=out.lean=at(4)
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
