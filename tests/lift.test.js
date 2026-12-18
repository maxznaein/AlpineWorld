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
      assert.ok(p.y-c.heightAt(p.x,-p.z)>4.5)
      prev=p
    }
    assert.ok(prev.distanceTo(line.sample(0).point)<1e-6)
  }
})
