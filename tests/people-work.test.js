import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse} from '../src/trails.js'
import {folkPlan,place} from '../src/folk.js'
import '../src/scenery.js'

const plan=(m,q)=>{const c=makeCourse(m,q,{},'free');c.decor=1;return {c,p:folkPlan(c)}}

test('a class does the exercise after its teacher, who skis backwards in front of the small ones',()=>{
  const {c,p}=plan(1,4),teacher=p.list.find(a=>a.tutor),pupil=p.list.find(a=>a.like===teacher.i&&a.m===1)
  let first=0,second=0,back=0
  for(let t=0;t<600;t+=.2){
    const o=place(p,teacher,t,c),q=place(p,pupil,t,c)
    if(o.speed<.1&&o.drill>.9&&!first)first=t
    if(q.speed<.1&&q.drill>.9&&first&&!second)second=t
    if(o.speed>.5&&o.drill>.7){
      // Down the hill, with the face up it.
      const n=place(p,teacher,t+.1,c);assert.ok(n.d>o.d);assert.ok(-Math.cos(o.yaw)<0,`${t} ${o.yaw}`);back++
    }
  }
  assert.ok(first&&second>first&&second<first+3,`${first} ${second}`);assert.ok(back>20)
})

test('two of the patrol go their round by day, the first with the rescue sledge',()=>{
  const {c,p}=plan(1,4),two=p.list.filter(a=>a.sled)
  assert.equal(two.length,2)
  for(let t=5;t<200;t+=5){const [a,b]=two.map(a=>({...place(p,a,t,c)}));if(a.show)assert.ok(a.haul===1&&a.prop===9&&!b.haul&&b.prop!==9)}
  const late=plan(5,0) // evening on Boreal
  assert.equal(late.p.list.filter(a=>a.sled).length,0)
})
