import test from 'node:test'
import assert from 'node:assert/strict'
import {clearPath} from '../src/folk.js'
import {shape,contact} from '../src/solids.js'
import {spawn,tick,still,step} from '../src/physics.js'
import {makeCourse} from '../src/trails.js'
test('the crowd clears signs, trees, netting, towers and rotated buildings',()=>{
  for(const kind of ['sign','tree','net','tower','building']){
    const obstacle=shape({kind,x:1,d:50,...(kind==='building'||kind==='net'?{hx:2,hz:.6,a:.43}:{r:.26})})
    const pos=clearPath({x:1.04,d:50,s:1},[obstacle])
    assert.equal(contact(obstacle,pos.x,pos.d,.42),null)
  }
})
test('glade trunk grazes deflect, a direct impact brings the skier down',()=>{
  for(const graze of [true,false]){
    const c=makeCourse(0,0,{},'free'),r=spawn(c,false)
    r.speed=14;r.yaw=0
    const t={x:r.x+(graze?.466:0),d:r.d+(graze?.19:.57),r:.2}
    c.trees=[t]
    tick(r,c,still(),step,false,()=>{})
    assert.equal(r.hits,1)
    assert.equal(!!r.crash,!graze)
    assert.ok(Math.hypot(r.x-t.x,r.d-t.d)>.48)
    if(graze)assert.ok(r.speed>11&&r.yaw<0)
  }
})
