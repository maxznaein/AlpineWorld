import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse} from '../src/trails.js'
import {gondolaLine,cabinAt,cabins} from '../src/gondola.js'
import {cabinGroup} from '../src/gondola-view.js'
import {Platforms} from '../src/station-queue.js'

// Two minutes on a platform, 20 frames a second.
function watch(j,see,{skier=null,seconds=120}={}){
  const c=makeCourse(0,0,{},'free'),line=gondolaLine(c),p=new Platforms(new T.Group(),c,line),q=p.sides[j],st=q.st
  c.skier=skier&&{...line.at(st.s+st.dir*3,7.5)}
  for(let t=100;t<100+seconds;t+=.05){
    p.update(t,line.at(st.s).d,-1)
    const near=[]
    for(let i=0;i<cabins;i++){
      const tau=t+i*line.interval,at=cabinAt(line,tau,{}),full=cabinGroup(line,tau,i).count,n=p.cabin(i,at,full)
      assert.ok(n>=0&&n<=full&&full-n<=1)
      if(at.station===j)near.push({u:(at.s-st.s)*st.dir,l:at.l})
    }
    p.draw({intersectsSphere:()=>true},null)
    see(p,q,near,t)
  }
  return p
}
test('on both platforms nobody walks through a neighbour, a rail or a cabin',()=>{
  for(const j of [0,1]){
    let last=null
    const doors=new Set(),first=new Set()
    watch(j,(p,q,near)=>{
      const all=[...q.people,...q.friends],now=new Map(all.map(a=>[a.id,[a.u,a.l]]))
      if(q.swap)first.add(q.swap.child.id)
      all.forEach((a,i)=>{
        if(a.cabin>=0)doors.add(a.id)
        for(const b of all.slice(0,i))assert.ok(Math.hypot(a.u-b.u,a.l-b.l)>.7,`${a.id} and ${b.id} at ${a.u}`)
        if(a.u>5.6&&a.u<11.2)assert.ok(Math.abs(a.l-5.05)>.4)
        if(a.u>4.95)assert.ok(a.l<5.8)
        if(a.cabin<0&&a.u>-4)for(const k of near)if(Math.abs(k.u-a.u)<1.2)assert.ok(Math.abs(a.l-k.l)>.96+.35)
        const w=last?.get(a.id);if(w)assert.ok(Math.hypot(a.u-w[0],a.l-w[1])<.25,'nobody jumps')
      })
      last=now
    })
    assert.ok(doors.size>5)
    if(j)assert.ok(first.size>0,'a child went first')
  }
})
test('the player has the stair and the next cabin to themselves',()=>{
  const p=watch(1,(p,q,near,t)=>{if(t>110)for(const a of q.people)assert.ok(a.cabin<0&&(a.u<1.3||a.u>4.4))},{skier:true,seconds:40})
  assert.ok(p.short.size>0)
})
test('one batch is drawn at a time, and a jump of the clock puts everybody back in their place',()=>{
  const p=watch(1,p=>assert.ok(!p.near.count||!p.far.count),{seconds:5}),q=p.sides[1]
  p.update(5000,p.line.at(q.st.s).d,-1);p.draw({intersectsSphere:()=>true},null)
  assert.equal(q.people.length,8)
  p.update(5000,-500,-1);p.draw({intersectsSphere:()=>true},null)
  assert.equal(p.near.count+p.far.count,0)
})
