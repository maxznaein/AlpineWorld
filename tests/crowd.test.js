import test from 'node:test'
import assert from 'node:assert/strict'
import {crowdSpots} from '../src/scenery.js'
import {cable} from '../src/chairlift.js'
import {makeCourse} from '../src/trails.js'
import {people} from '../src/people.js'
test('resort extras stay off the piste and clear of the lift bullwheels',()=>{
  for(let n=0;n<6;n++)for(let r=0;r<3;r++)for(const tuning of [{},{pitch:125,bends:135}]){
    const c=makeCourse(n,r,tuning,'bumps'),{nodes}=cable(c),{spots,sign}=crowdSpots(c)
    const {hut,bench}=crowdSpots(c)
    for(const [k,o] of Object.entries({sign,hut,bench}))assert.ok(Math.abs(o.x-c.center(o.d))>c.half(o.d)+2.5,`${n}/${r} ${k} on piste`)
    for(const p of [nodes[0],nodes.at(-1)])assert.ok(Math.hypot(hut.x-p.x,hut.d+p.z)>5,`${n}/${r} hut in bullwheel`)
    assert.deepEqual(crowdSpots(c).spots,spots)
    for(const s of spots){
      assert.ok(people[s.kind])
      assert.ok(Math.abs(s.x-c.center(s.d))>c.half(s.d)+2.5,`${n}/${r} ${s.kind} on piste`)
      for(const p of [nodes[0],nodes.at(-1)])assert.ok(Math.hypot(s.x-p.x,s.d+p.z)>3.6,`${n}/${r} ${s.kind} in bullwheel`)
    }
  }
})
test('baked figures stay light enough for distant extras',()=>{
  for(const [k,{p,c,i}] of Object.entries(people)){
    assert.equal(p.length,c.length*3,k)
    assert.ok(i.every(n=>n<c.length),k)
    assert.ok(i.length/3<1600,k)
  }
})
test('bend safety nets sit outside the piste on every course',async()=>{
  const {bendEdges}=await import('../src/scenery.js')
  for(let n=0;n<6;n++)for(let r=0;r<3;r++){
    const c=makeCourse(n,r)
    for(const run of bendEdges(c,0,c.length))for(const p of run)assert.ok(Math.abs(p.x-c.center(p.d))>c.half(p.d)+.5)
  }
})
test('beginner drag lift stays off the piste and clear of resort extras',async()=>{
  const {dragLine}=await import('../src/chairlift.js')
  for(let n=0;n<6;n++){
    assert.equal(dragLine(makeCourse(n,1)),null)
    const c=makeCourse(n,0),line=dragLine(c),{spots,hut,bench}=crowdSpots(c)
    for(let d=line.d0;d<=line.d1;d+=2)assert.ok(c.center(d)-c.half(d)-line.at(d)>=5.9,`${n} line on piste at ${d}`)
    for(const s of [...spots,hut,bench])if(s.d>line.d0-3&&s.d<line.d1+3)assert.ok(Math.abs(s.x-line.at(s.d))>2.5,`${n} ${s.kind||'prop'} under the T-bar`)
  }
})
