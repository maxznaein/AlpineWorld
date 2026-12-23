import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import '../src/scenery.js'
import {makeCourse} from '../src/trails.js'
import {Crowd,folkPlan,knock,mindRider,mood,place} from '../src/folk.js'
import {Chairlift,lags,sheave} from '../src/chairlift.js'
import {drawnGround} from '../src/homestead.js'

const skiers=plan=>plan.list.filter(a=>a.type==='cruise')
// Whether the hill hides somebody at d from the player just past the finish, or they are too far off to matter.
const outOfSight=(c,d)=>{
  const up=(q,h)=>c.heightAt(c.center(q),q)+h,e=c.length+6
  for(let q=e+4;q<d;q+=2)if(up(q,0)>up(e,2.5)+(up(d,1.5)-up(e,2.5))*(q-e)/(d-e))return true
  return d>c.length+180
}
test('people have a day of their own: from stop to stop, a drink at the hut, friends past the finish, the lift; nobody comes or goes where they can be seen',()=>{
  const did=new Set()
  for(const [m,r] of [[0,0],[3,4],[1,0]]){
    const c=makeCourse(m,r,{},'free'),plan=folkPlan(c),{line}=plan.tow??{},was=new Map(),man=line&&{x:line.at(line.d1)+2.6,d:line.d1+.6}
    assert.ok(outOfSight(c,plan.out),`${m}:${r}`)
    for(let t=600;t<1300;t+=.5)for(const a of skiers(plan)){
      const o=place(plan,a,t,c,{}),b=was.get(a),l=a.on.l
      if(o.show&&o.k===1)did.add(l.kind||'rest')
      if(o.off===2)did.add('lift')
      // On the way to the queue nobody comes near the bars or the attendant.
      if(o.off===1)assert.ok((o.d>line.d1+1.5||Math.abs(o.x-line.at(o.d)-sheave)>1.2)&&Math.hypot(o.x-man.x,o.d-man.d)>1.2,`${m}:${r} ${a.i} at ${(o.x-man.x).toFixed(1)},${(o.d-man.d).toFixed(1)} of the attendant`)
      if(l.kind==='hut'&&o.k===1){
        // Skis off and a mug in the hand; the skis are on again when they go.
        if(o.sip>.8)did.add('sip')
        if(o.drink===1)assert.equal(o.foot,1)
      }else assert.ok(!o.drink)
      if(b&&b.show!==o.show){
        const p=o.show?o:b,hut=line&&Math.hypot(p.x-line.at(line.d0)+4,p.d-line.d0)<1.5
        assert.ok(p.d<-25||p.d>plan.out-15||hut,`${m}:${r} ${a.i} ${o.show?'came':'went'} at ${p.d.toFixed(0)} of ${c.length}`)
      }
      was.set(a,{show:o.show,x:o.x,d:o.d})
    }
  }
  for(const what of ['rest','met','hut','sip','lift'])assert.ok(did.has(what),`nobody did: ${what}`)
})
test('whoever rides up on the drag lift is behind a bar, also when a run has set the clock',()=>{
  for(const [m,r] of [[0,0],[3,4]]){
    const c=makeCourse(m,r,{},'free'),L=new Chairlift(new T.Group(),c),{plan}=L.crowd,{line}=plan;let up=0
    plan.shift=587.3
    for(let t=20;t<400;t+=5)for(const a of skiers(plan)){
      const o=place(plan,a,t,c,{});if(o.off!==2||o.d<line.d0+6||o.d>line.d1-4)continue
      up++
      const near=Math.min(...Array.from({length:L.drag.count},(_,i)=>{const s=L.drag.along(t,i);return Math.abs(line.d1-s+lags(s)-o.d)}))
      assert.ok(near<.05,`${a.i} is ${near.toFixed(1)} m from a bar`)
    }
    assert.ok(up>20)
  }
})
test('where one takes over from another nobody is missing, or small, for a single picture',()=>{
  const c=makeCourse(3,0,{},'free'),L=new Chairlift(new T.Group(),c),{crowd}=L,{line}=crowd.plan,matrix=crowd.matrix.bind(crowd)
  const {low,side}=crowd.plan.waiting.find(a=>a.type==='lift'),top={x:line.at(line.d0+3)+sheave,d:line.d0+3+lags(9)};let drawn
  crowd.matrix=q=>{const m=matrix(q);drawn.push({x:q.x,d:q.d,size:Math.hypot(...m.elements.slice(4,7)),child:q.s<.8});return m}
  // Off the drag lift at the top, and in the queue for the chairs.
  for(const [d,level,here] of [[line.d0-70,0,p=>Math.hypot(p.x-top.x,p.d-top.d)<1],[-low.z-40,2,p=>Math.abs(side*(p.x-low.x)-9)<5&&Math.abs(p.d+low.z+2.1)<.5]]){
    let last=[],seen=0;L.setDetail(level)
    for(let t=600;t<640;t+=1/60){
      drawn=[];L.update(t,d,t);L.draw(null)
      for(const p of last)if(here(p)&&p.size>.2){seen++;assert.ok(drawn.some(q=>Math.hypot(q.x-p.x,q.d-p.d)<.8&&q.size>p.size-.2),`gone at ${t.toFixed(2)} from ${p.x.toFixed(1)},${p.d.toFixed(1)}`)}
      if(last.length)for(const q of drawn)if(here(q))assert.ok(q.size<.3||last.some(p=>Math.hypot(q.x-p.x,q.d-p.d)<.8),`there at ${t.toFixed(2)}, ${q.x.toFixed(1)},${q.d.toFixed(1)}`)
      if(level)for(const q of drawn)if(here(q))assert.ok(!q.child,'no children in the queue for the chairs')
      last=drawn
    }
    assert.ok(seen>30)
  }
})
test('friends keep together, and wait for the slow one',()=>{
  let apart=0,wide=0,waved=0
  for(const [m,r] of [[0,1],[4,2]]){
    const c=makeCourse(m,r,{},'free'),plan=folkPlan(c),groups=new Map()
    for(const a of skiers(plan))if(!a.school&&a.size>1)(groups.get(a.like)??groups.set(a.like,[]).get(a.like)).push(a)
    assert.ok(groups.size>8)
    // Here and there one has fallen well behind.
    assert.ok([...groups.values()].filter(g=>g[0].legs.some(l=>l.wait>3)).length>3)
    for(let t=600;t<1100;t+=1)for(const g of groups.values()){
      const P=g.map(a=>place(plan,a,t,c,{}));if(!P.every(o=>o.show&&!o.off))continue
      const d=Math.max(...P.map(o=>o.d))-Math.min(...P.map(o=>o.d))
      wide=Math.max(wide,d);if(P.every(o=>o.k===1))apart=Math.max(apart,d)
      if(P[0].k===1&&P[0].wave>.8&&P.some(o=>o.k<1))waved++
    }
  }
  assert.ok(apart<8,`${apart.toFixed(0)} m apart at a stop`)
  assert.ok(wide<85,`${wide.toFixed(0)} m apart on the way`)
  // The first one down looks up the hill and waves.
  assert.ok(waved>50)
})
test('late in the day the patrol comes down last, side by side',()=>{
  for(const m of [2,8,11])for(let r=0;r<7;r++){
    const c=makeCourse(m,r,{},'free');assert.equal(mood(c.m),'late')
    const plan=folkPlan(c),all=skiers(plan),two=all.filter(a=>a.patrol);assert.equal(two.length,2)
    let end=0
    for(let t=600;t<1500;t+=1){
      const P=two.map(a=>place(plan,a,t,c,{}));if(!P.some(o=>o.show))break
      assert.ok(Math.abs(P[0].d-P[1].d)<12);end=Math.max(end,P[0].d)
      const last=Math.min(P[0].d,P[1].d)
      if(last>c.length)continue
      for(const a of all){const o=a.patrol?null:place(plan,a,t,c,{});if(o?.show)assert.ok(o.d>last-3,`${m}:${r} somebody at ${o.d.toFixed(0)} behind the patrol at ${last.toFixed(0)}`)}
    }
    assert.ok(end>c.length)
  }
})
test('one too many to draw: they shrink away and grow up again, nobody is gone at once',()=>{
  const c=makeCourse(0,4,{},'free'),rider=c.skier={x:0,d:40,speed:12,yaw:0,down:0}
  let full=0
  for(const level of [0,1]){
    const crowd=new Crowd(new T.Group(),c);let was=new Map();crowd.setDetail(level)
    for(let i=0;i<40*30;i++){
      rider.d=700+12*i/30;rider.x=c.center(rider.d);crowd.update(600+i/30,rider.d);crowd.draw(null)
      const now=new Map()
      for(const q of crowd.near)if(q.drawn===crowd.frame&&crowd.plan.list[q.id]?.type==='cruise')now.set(q,q.grow*q.fade)
      if(!level&&crowd.drawn[0]>=7)full++
      for(const [a,b] of [[now,was],[was,now]])if(i)for(const [q,size] of a)if(!b.has(q))assert.ok(size<.3,`${q.id} ${a===now?'came':'went'} at size ${size.toFixed(2)}`)
      for(const [q,size] of now)assert.ok(Math.abs(size-(was.get(q)??size))<.3,`${q.id} from ${was.get(q)} to ${size}`)
      was=now
    }
  }
  assert.ok(full>60)
  // Whoever the rider comes up to is there in full.
  let close=0
  const big=new Crowd(new T.Group(),c)
  for(let i=0;i<30*30;i++){
    rider.d=100+12*i/30;rider.x=c.center(rider.d);big.update(600+i/30,rider.d);big.draw(null)
    if(i>30)for(const q of big.near)if(q.drawn===big.frame&&q.d>rider.d&&q.d<rider.d+50&&big.plan.list[q.id]?.type==='cruise'){close++;assert.ok(q.fade>.9,`${q.id} is ${(q.d-rider.d).toFixed(0)} m ahead at size ${q.fade.toFixed(2)}`)}
  }
  assert.ok(close>300)
  // Nobody skis through the station a boarding is shown at.
  for(const [past,most] of [[Infinity,c.length+60],[c.length-18,c.length-18]]){
    let far=0;for(let t=700;t<760;t++){big.update(t,c.length+20,[],{past});for(const q of big.near)if(big.plan.list[q.id]?.type==='cruise')far=Math.max(far,q.d)}
    assert.ok(past<Infinity?far<=most:far>c.length,`somebody at ${far.toFixed(0)} of ${c.length}`)
  }
  // Never more than a batch holds, not even with the camera somewhere else from one picture to the next.
  const f=makeCourse(0,0,{},'free'),many=new Crowd(new T.Group(),f)
  for(const level of [0,1,2]){
    many.setDetail(level);many.update(660+level,f.length);many.near.push(...many.near.map(q=>({...q})))
    many.draw(null);many.near.reverse();many.draw(null)
    for(const m of many.meshes)assert.ok(m.count<=m.instanceMatrix.count)
  }
})
test('the same moment is the same whenever it is asked for, and two groups never stand in one place for a drink',()=>{
  for(const [m,r,T0] of [[1,0,832.94],[4,4,797.83],[0,2,800]]){
    const c=makeCourse(m,r,{},'free'),asked=folkPlan(c),fresh=folkPlan(c),spots=[]
    for(const a of skiers(asked))place(asked,a,T0+5,c,{})
    for(const a of skiers(fresh)){
      const p=place(asked,asked.list[a.i],T0,c,{}),q=place(fresh,a,T0,c,{})
      assert.ok(Math.hypot(p.x-q.x,p.d-q.d)<1e-6,`${m}:${r} ${a.i} is ${Math.hypot(p.x-q.x,p.d-q.d).toFixed(2)} m from where they were`)
    }
    for(let t=600;t<1200;t+=9){
      const at=skiers(fresh).map(a=>[a,place(fresh,a,t,c,{})]).filter(([a,o])=>o.show&&o.drink>.5)
      for(const [a,p] of at)for(const [b,q] of at)if(a.like<b.like)assert.ok(Math.hypot(p.x-q.x,p.d-q.d)>1,`${m}:${r} ${a.i} and ${b.i} at ${p.d.toFixed(0)}`)
    }
  }
})
test('those who came to a fallen rider and are ahead of their day still go up to the top on their bar',()=>{
  const c=makeCourse(4,0,{},'free'),plan=folkPlan(c),g=plan.groups.find(g=>g[0].trips),a=g[0];place(plan,a,700,c,{})
  let T=700;while(a.on.l.kind!=='tow')place(plan,a,T+=1,c,{})
  const {t0}=a.on,early=20
  mindRider(plan,c,T=t0-early-1);for(const b of g)c.held.late[b.i]=-early
  for(let was=null;T<t0+200&&!(was&&!was.show);T+=1/30){
    mindRider(plan,c,T);const o=place(plan,a,T,c,{})
    if(was)assert.ok(Math.abs(o.d-was.d)<2,`from ${was.d.toFixed(0)} to ${o.d.toFixed(0)}`)
    was={d:o.d,show:o.show}
  }
  assert.equal(c.held.late[a.i],0)
  // Everybody held up for longer than they are out of sight between two rounds: they make up for it there, never on the way.
  const own=makeCourse(4,0,{},'free'),day=folkPlan(own),was=new Map()
  mindRider(day,own,T=700);own.held.late.fill(20)
  let falls=0
  for(;T<1300;T+=.2){
    // The last of some groups are knocked over as well, twice.
    if(T>701+9*falls&&falls<2){falls++;for(const g of day.groups)if(g.length>1&&g[0].i%3===0&&was.get(g.at(-1))?.show)knock(own,g.at(-1).i,T,5,0,8)}
    mindRider(day,own,T)
    for(const b of skiers(day)){
      const o=place(day,b,T,own,{}),p=was.get(b)
      if(p?.show&&!p.off&&p.d<day.out-2-b.back)assert.ok(Math.abs(o.d-p.d)<8,`${b.i} from ${p.d.toFixed(0)} to ${o.d.toFixed(0)} at ${T.toFixed(1)}`)
      was.set(b,{d:o.d,show:o.show,off:o.off})
    }
  }
  assert.ok(skiers(day).filter(b=>own.held.late[b.i]<10).length>20)
})
test('the three friends by the chairlift stand on snow that is nearly level, and wave at nobody behind them',()=>{
  let groups=0,waves=0
  for(const [m,r] of [[0,5],[1,4],[1,5],[4,5],[6,4],[6,6],[7,2],[10,3],[10,5]]){
    const c=makeCourse(m,r,{},'free'),snow=drawnGround(c),friends=folkPlan(c).list.filter(a=>a.hail!==undefined),y=friends.map(a=>snow(a.x,-a.d)),w=friends.find(a=>a.hail)
    if(friends.length)groups++
    assert.ok(!y.length||Math.max(...y)-Math.min(...y)<.7,`${m}:${r} ${y}`)
    if(w){waves++;const x=w.hail.x-w.x,z=w.d-w.hail.d;assert.ok((Math.sin(w.yaw)*x+Math.cos(w.yaw)*z)/Math.hypot(x,z)>-.52,`${m}:${r}`)}
  }
  assert.ok(groups>3&&waves,`${groups} ${waves}`)
})
