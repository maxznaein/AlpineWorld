import test from 'node:test'
import assert from 'node:assert/strict'
import {cable} from '../src/chairlift.js'
import {makeCourse,mountains} from '../src/trails.js'
test('chair line loops continuously with safe snow clearance on all courses',()=>{
  for(let n=0;n<mountains.length;n++)for(let r=0;r<mountains[n].runs.length;r++)for(const tuning of [{},{pitch:125,bends:135}]){
    const c=makeCourse(n,r,tuning,r===3?'cross':'bumps')
    const line=cable(c)
    let prev=line.sample(0).point
    for(let i=1;i<=1500;i++){
      const {point:p}=line.sample(line.total*i/1500)
      assert.ok(p.distanceTo(prev)<.8)
      // Low over the snow at either end, where people get on and off; out on the line over their heads.
      const over=p.y-c.heightAt(p.x,-p.z),out=Math.min(-p.z-line.plan.from,line.plan.to+p.z)
      assert.ok(over>(out>26?4.5:2.4),`${n}/${r}: ${over.toFixed(2)} m over the snow ${out.toFixed(0)} m from the wheel`)
      prev=p
    }
    assert.ok(prev.distanceTo(line.sample(0).point)<1e-6)
  }
})
