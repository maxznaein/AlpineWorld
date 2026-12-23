import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import '../src/scenery.js'
import {makeCourse} from '../src/trails.js'
import {Crowd,folkAt,place} from '../src/folk.js'

const near=(a,b)=>Math.hypot(a.x-b.x,a.d-b.d)
// A run with the drawn crowd and a rider moved by hand; `each` is called after every picture.
function ride(m,r,seconds,move,each,from=600){
  const c=makeCourse(m,r,{},'free'),crowd=new Crowd(new T.Group(),c),rider=c.skier={x:0,d:40,speed:12,yaw:0,down:0};crowd.setDetail(2)
  let last=new Map()
  for(let i=0;i<seconds*30;i++){
    const t=from+i/30;move(rider,i/30,c,crowd);crowd.update(t,rider.d)
    const now=new Map()
    for(const a of crowd.plan.list){
      const q=crowd.spot[a.i];if(a.type!=='cruise'||!q||q.at0!==t||!q.show)continue
      now.set(a.i,{x:q.x,d:q.d})
      const p=last.get(a.i);if(p&&Math.abs(q.d-p.d)<60)assert.ok(near(q,p)<1.2,`${a.i} jumped ${near(q,p)} m`)
    }
    last=now
    each(crowd,rider,t,c)
  }
  return {c,crowd}
}
for(const [m,r] of [[0,4],[3,0],[9,1]]){
  test(`mountain ${m}: somebody fast from behind gets a look over the shoulder, a beginner freezes, a head turns after them`,()=>{
    let glanced=0,froze=0,after=0
    // Twice: on one ride alone there may be no beginner near.
    for(const from of [600,800])ride(m,r,140,(q,t,c)=>{q.d=40+16*t%(c.length-80);q.x=c.center(q.d)+.5*c.half(q.d);q.speed=16},(crowd,q)=>{
      for(const a of crowd.plan.list){
        const p=crowd.spot[a.i];if(a.type!=='cruise'||!p?.show||Math.abs(p.d-q.d)>40)continue
        if(p.mind>.8&&p.speed>.5&&q.d<p.d-3&&Math.abs(p.eyes2)>1.3)glanced++
        if(p.fright>.5){froze++;assert.equal(a.look[3]>>4,1)}
        if(p.mind>.6&&q.d>p.d+4)after++
      }
    },from)
    assert.ok(glanced>20&&froze>10&&after>20,`${glanced} looks back, ${froze} frozen, ${after} looks after`)
  })
  test(`mountain ${m}: a rider who has fallen has somebody stop above them, look, and ride on once they are up`,()=>{
    let helped=0,on=0
    for(const from of [600,700,800]){
      let who=null
      ride(m,r,60,(q,t,c)=>{q.d=c.length*.55;q.x=c.center(q.d)-(from===700?.88*c.half(q.d):0);q.speed=0;q.down=t>5&&t<40?1:0},(crowd,q,t)=>{
        const h=crowd.c.held
        // The lowest of them, beside the rider (once at the edge of the run) and a little above; their friends stand further up.
        if(t-from>30&&t-from<39&&h.help){
          const a=(who=h.help.group).reduce((a,b)=>crowd.spot[b.i].d>crowd.spot[a.i].d?b:a),p=crowd.spot[a.i]
          if(h.rate[a.i]<.05){helped++;assert.ok(q.d-p.d>.4&&q.d-p.d<2&&Math.abs(q.x-p.x)>1.8&&Math.abs(q.x-p.x)<4&&p.speed<.1&&p.mind>.9,`${q.d-p.d} m above and ${q.x-p.x} beside, looks ${p.mind}`)}
        }
        if(who&&t-from>50){assert.ok(!h.help||h.help.over,'still waiting');if(crowd.spot[who[0].i].speed>.9)on++}
      },from)
    }
    assert.ok(helped>200&&on>50,`${helped} moments beside them, ${on} on the way again`)
  })
}
test('nobody sets off in front of a rider who is coming, and nobody waits for ever',()=>{
  let held=0,sets=0
  for(const [m,r] of [[0,0],[3,4],[9,0]]){
    const was=new Map()
    ride(m,r,80,(q,t,c)=>{q.d=40+12*t%(c.length-80);q.x=c.center(q.d);q.speed=12},(crowd,q,t)=>{
      for(const g of crowd.plan.groups){
        const a=g[0],p=crowd.spot[a.i],rate=crowd.c.held.rate[a.i];if(!p||p.at0!==t){was.delete(a.i);continue}
        if(p.speed<.01&&rate<.1)held++
        const gap=p.d-q.d
        if(was.get(a.i)<.01&&p.speed>.01&&p.speed<.2&&gap>0&&gap<200){sets++;assert.ok(gap>12*2.5||crowd.c.held.waited.get(a.i)>=11,`${a.i} set off ${gap.toFixed(0)} m below`)}
        was.set(a.i,p.speed)
      }
    })
  }
  assert.ok(held>100&&sets>0,`${held} waiting, ${sets} set off`)
})
test('nobody sits down out on the run where a jump lands or behind a crest',()=>{
  let sat=0
  for(const [m,r] of [[0,2],[3,2],[6,4],[9,1]]){
    const c=makeCourse(m,r,{},'free'),{plan}=new Crowd(new T.Group(),c)
    for(const a of plan.list.filter(a=>a.green&&a.m===a.clumsy))for(let t=0;t<2000;t+=4){
      const q=place(plan,a,t,c,{});if(!q.show||q.sit<.9||q.strap||!q.fell)continue
      sat++;assert.ok(!c.rolls.some(j=>q.d>j.d&&q.d<j.d+22),`${m}/${r}: ${a.i} at ${q.d}`)
    }
  }
  assert.ok(sat>50,`${sat}`)
})
test('somebody who has fallen looks up at a rider who stops, and waves them on or has a thumb up',()=>{
  const did={wave:0,thumb:0}
  for(const [m,r] of [[0,4],[3,0],[9,1]]){
    const c=makeCourse(m,r,{},'free'),crowd=new Crowd(new T.Group(),c),plan=crowd.plan;crowd.setDetail(2)
    for(const a of plan.list.filter(a=>a.m===a.clumsy)){
      let t0=0;for(let t=600;t<900&&!t0;t+=.5){const q=place(plan,a,t,c,{});if(q.fell&&q.sit>.5&&q.show)t0=t}
      if(!t0)continue
      const at=place(plan,a,t0,c,{});c.skier={x:at.x+4,d:at.d-4,speed:0,yaw:0,down:0};c.held=null
      for(let t=t0;t<t0+4;t+=1/30){crowd.update(t,at.d);const q=crowd.spot[a.i];for(const k in did)if(q[k]>.9&&q.mind>.9)did[k]++}
    }
  }
  assert.ok(did.wave>30&&did.thumb>30,JSON.stringify(did))
})
test('the one drawn and the one the rider could touch are the same, whatever the rider has them do',()=>{
  let n=0
  ride(3,0,40,(q,t,c)=>{q.d=60+10*Math.min(t,20)+10*Math.max(0,t-30);q.x=c.center(q.d)+.6*c.half(q.d);q.speed=t>20&&t<30?0:10;q.down=t>20&&t<30?1:0},(crowd,q,t,c)=>{
    for(const p of folkAt(c,t,q.d-20,q.d+20)){const s=crowd.spot[p.i];if(crowd.plan.list[p.i].type!=='cruise'||s.at0!==t)continue;n++;assert.ok(near(p,s)<.05,`${near(p,s)}`)}
  })
  assert.ok(n>300)
})
