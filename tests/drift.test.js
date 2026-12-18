import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse,mountains} from '../src/trails.js'
import {spawn,step,still,tick} from '../src/physics.js'
import {pilot} from '../src/goals.js'
import {parseDay} from '../src/day.js'

const {abs,max,floor}=Math
const kinds=[[false,4],[true,4],[false,0],[true,0]]
const name=(n,route,board,tech)=>mountains[n].id+' '+route+(board?' board':' skis')+' stage '+tech
// Hands off with the steering aid: the worst sideways travel against the
// piste centre line over any 100 m, and the worst heading against the trail.
function handsOff(c,board,tech){
  const r=spawn(c,board),u=still();r.tech=tech
  const off=[];let head=0
  for(let i=0;i<90000&&!r.ended;i++){
    tick(r,c,u,step,true)
    const k=floor(r.d/5)
    if(off[k]===undefined)off[k]=r.x-c.center(r.d)
    if(r.d>100&&r.d<c.length-40&&r.contact)head=max(head,abs(r.yaw-c.direction(r.d)))
  }
  let per100=0
  for(let k=12;k+20<off.length-8;k++)if(off[k]!==undefined&&off[k+20]!==undefined)per100=max(per100,abs(off[k+20]-off[k]))
  return {per100,head,ended:r.ended}
}
// Ride hands off to d0, steer for a moment, let go, and watch the skis come
// back to the trail: how long until they run with it, how far they swing
// past it, how fast they still turn two seconds on, and how far the rider
// then wanders across the piste.
function release(c,board,tech,s,T,d0){
  const r=spawn(c,board),u=still();r.tech=tech
  let t0=-1,t1=-1,last=0,calm=0,settle=-1,over=0,sign=0,rate=0,o2=0,o5=null,edge=0
  for(let i=0;i<90000&&!r.ended;i++){
    if(t0<0&&r.d>=d0)t0=r.time
    const on=t0>=0&&r.time<t0+T
    u.steer=on?s:0
    tick(r,c,u,step,true)
    const e=r.yaw-c.direction(r.d),de=(e-last)/step;last=e
    if(on)sign=Math.sign(e)
    if(t0<0||on)continue
    if(t1<0)t1=r.time
    const t=r.time-t1,o=r.x-c.center(r.d)
    edge=max(edge,abs(o)/c.half(r.d))
    if(t<4)over=max(over,-sign*e)
    if(abs(e)<.03&&abs(de)<.05){calm+=step;if(calm>=.5&&settle<0)settle=t-.5}else calm=0
    if(t>=2&&t<2+step*1.5){rate=abs(de);o2=o}
    if(t>=5){o5=o;break}
  }
  return {settle:settle<0?99:settle,over,rate,wander:o5===null?99:abs(o5-o2),edge}
}

test('Hands off with the steering aid the rider holds a line down every piste on every mountain',()=>{
  for(let n=0;n<mountains.length;n++)for(const route of [0,2,4])for(const [board,tech] of kinds){
    const c=makeCourse(n,route,{},'free'),s=handsOff(c,board,tech),who=name(n,route,board,tech)
    assert.ok(s.ended,who+' finishes')
    assert.ok(s.per100<4.5,who+' drifts '+s.per100.toFixed(2)+' m across the piste in 100 m')
    assert.ok(s.head<.11,who+' runs '+s.head.toFixed(3)+' rad off the trail')
  }
})

test('Let go of a turn and the skis run straight along the trail again, without swinging back across',()=>{
  const days=[null,parseDay('0-4'),parseDay('3-3')]
  for(const n of [0,1,3,4,6,8])for(const day of days)for(const [board,tech] of kinds){
    const c=makeCourse(n,0,{},'free',day),who=name(n,0,board,tech)+(day?' '+day.hour+'-'+day.sky:'')
    for(const [s,T,d0] of [[.6,.4,260],[-1,.3,520]]){
      const q=release(c,board,tech,s,T,d0)
      // Out on the edge of the piste the aid eases the rider back in.
      if(q.edge>.6)continue
      assert.ok(q.settle<1.6,who+' '+s+': straight after '+q.settle.toFixed(2)+' s')
      assert.ok(q.over<.04,who+' '+s+': swings '+q.over.toFixed(3)+' rad past the trail')
      assert.ok(q.rate<.04,who+' '+s+': still turning at '+q.rate.toFixed(3)+' rad/s')
      assert.ok(q.wander<1.6,who+' '+s+': wanders '+q.wander.toFixed(2)+' m')
    }
  }
})

test('The reference rider still makes the gates of a slalom at the top two stages',()=>{
  // The rider the story is checked with: it aims for each gate with the aid on.
  let misses=0,gates=0
  for(let n=0;n<mountains.length;n++)for(const board of [false,true])for(const tech of [3,4]){
    const c=makeCourse(n,1,{},'slalom',n?null:parseDay('3-4')),r=spawn(c,board),u=still();if(tech<4)r.tech=tech
    for(let i=0;i<90000&&!r.ended;i++){u.steer=pilot(c,r)??0;tick(r,c,u,step,true)}
    assert.ok(r.ended)
    if(!n)assert.equal(r.index-r.passes,0,'Falcon Ridge slalom'+(board?' on a board':' on skis')+' at stage '+tech)
    misses+=r.index-r.passes;gates+=c.gates.length
  }
  // 16 of 1664 at 1dec5d8, before the aid learned to hold a line.
  assert.ok(misses<=16,misses+' of '+gates+' gates missed')
})
