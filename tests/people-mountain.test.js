import test from 'node:test'
import assert from 'node:assert/strict'
import {openCourse,lines} from '../src/open-mountain.js'
import {folkPlan,place} from '../src/folk.js'

const spots=(c,T,plan=folkPlan(c))=>plan.list.map(a=>{const o=place(plan,a,T,c,{});return o.show?[o.x,o.d,a.on.l.kind||'ski']:null})

test('everybody on the open mountain is at the same place for every player, wherever that player is and however often it opens',()=>{
  const a=openCourse(null),first=spots(a,600)
  spots(a,1500)
  const b=openCourse(null);b.follow({x:-100,d:3000})
  assert.ok(JSON.stringify(spots(b,600))===JSON.stringify(first))
  assert.ok(JSON.stringify(spots(b,1500))===JSON.stringify(spots(openCourse(null),1500)))
})

test('they take the lifts, ski every piste, stop at junctions, have a drink and queue; nobody leaps or leaves the snow',()=>{
  const c=openCourse(null),plan=folkPlan(c),seen=new Set(),kinds=new Set()
  let before=[]
  for(let T=600;T<1800;T+=.5){
    if(T%60>=20)continue // twenty seconds out of every minute
    const now=spots(c,T,plan)
    now.forEach((p,i)=>{
      const a=plan.list[i]
      if(!p){kinds.add(a.on.l.kind);return}
      assert.ok(Number.isFinite(p[0])&&Number.isFinite(p[1]))
      kinds.add(p[2]);if(p[2]==='ski'){const n=c.nearest(p[0],p[1]);if(n.q&&n.edge<0)seen.add(n.q.n)}
      const q=T%60?before[i]:null
      if(q)assert.ok(Math.hypot(p[0]-q[0],p[1]-q[1])<20,`${a.i} at ${T}: ${q} to ${p}`)
    })
    before=now
  }
  assert.deepEqual([...seen].sort((a,b)=>a-b),lines.map(q=>q.n))
  assert.deepEqual([...kinds].sort(),['choice','gone','hut','line','ski'] /* gone: up in a lift */)
})
