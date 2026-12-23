import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse} from '../src/trails.js'
import {folkPlan,place} from '../src/folk.js'
import '../src/scenery.js'

const plan=(m,q)=>{const c=makeCourse(m,q,{},'free');c.decor=1;return {c,p:folkPlan(c)}}

test('people who wait see to their boots, put on sun cream, eat something and take a picture of themselves; one thing at a time',()=>{
  const {c,p}=plan(1,4),seen=new Set()
  for(let t=0;t<300;t+=3)for(const a of p.list){
    const o=place(p,a,t,c)
    if(!o.show||!o.fuss)continue
    if(o.fuss>.9)seen.add(o.how)
    assert.ok(o.speed<.35&&!(o.read>.5)&&!(o.wave>.5),`${a.type} ${o.how} ${o.speed}`)
  }
  assert.deepEqual(['boot','cream','selfie','snack'].filter(k=>!seen.has(k)),[])
})

test('on the terrace of a mountain hut somebody brings what they ordered, from one end to the other without a leap',()=>{
  let found=0
  for(let m=9;m<12;m++)for(let q=0;q<12;q+=3){
    const {c,p}=plan(m,q)
    for(const a of p.waiting.filter(a=>a.to)){
      found++;let was=null,far=0
      for(let t=0;t<60;t+=.1){
        const o={...place(p,a,t,c)}
        if(was){assert.ok(Math.hypot(o.x-was.x,o.d-was.d)<.12);assert.ok(Math.abs(Math.atan2(Math.sin(o.yaw-was.yaw),Math.cos(o.yaw-was.yaw)))<.6)}
        far=Math.max(far,Math.hypot(o.x-a.x,o.d-a.d));was=o;assert.equal(o.tray,1)
      }
      assert.ok(Math.abs(far-Math.hypot(a.to.x-a.x,a.to.d-a.d))<.1)
    }
  }
  assert.ok(found)
})
test('nobody on a terrace is stuck in the snow of the hill beside it',()=>{
  for(const [m,r] of [[0,2],[5,1],[8,1],[9,0],[12,2]]){
    const c=makeCourse(m,r,{},'free'),plan=folkPlan(c)
    for(const a of [...plan.list,...plan.waiting])if(a.type==='stand'&&a.y!=null)assert.ok(c.heightAt(a.x,a.d)<a.y+.12,`${m} ${r} ${Math.round(a.d)}`)
  }
})
