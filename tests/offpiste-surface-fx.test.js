import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse} from '../src/trails.js'
import {openCourse,lines} from '../src/open-mountain.js'
import {ride} from '../src/audio-mix.js'
import {offpisteSound,bankSnowShader,bankGrainShader} from '../src/offpiste-surface-fx.js'

function skier(c,d,side=6){
  const x=c.center(d)+c.half(d)+side,snow=c.surface(x,d,{})
  return {...snow,x,d,snow,contact:true,speed:15,edge:.45,sink:.08,load:1.1,slip:.16,carve:.48}
}
test('the cold, thawed and fresh bank at actual ride locations produce distinct existing sounds',()=>{
  for(const [m,day,d,key] of [[1,null,435,'ice'],[0,{hour:1,sky:3},100,'slush'],[3,null,180,'hush']]){
    const c=makeCourse(m,0,{},'free',day),r=skier(c,d),unchanged=structuredClone(r)
    const orig=ride(r),a=offpisteSound(c,r),now=ride(a)
    assert.deepEqual(r,unchanged);assert.equal(offpisteSound(c,r),a)
    assert.ok(now[key][0]>orig[key][0],key+' layer grows in its own snow')
    assert.ok(now[key][0]>Math.max(...['ice','slush','hush'].filter(k=>k!==key).map(k=>now[k][0])),key+' dominates')
    assert.deepEqual(now.wind,orig.wind);assert.deepEqual(now.gale,orig.gale)
  }
})
test('the groomed pistes and their margins use the identical rider and sound inputs',()=>{
  const c=makeCourse(1,0,{},'free')
  for(const side of [-c.half(435),-1,0,1.6]){
    const r=skier(c,435,side);r.off=1 // a drifting old off-piste value cannot leak across the edge
    assert.equal(offpisteSound(c,r),r)
    assert.deepEqual(ride(offpisteSound(c,r)),ride(r))
  }
  for(const rider of [{contact:false},{down:1},{crash:{}},{speed:0}]){
    const r=Object.assign(skier(c,435),rider)
    assert.equal(offpisteSound(c,r),r)
  }
  const r=skier(c,435)
  assert.equal(offpisteSound({...c,mode:'race'},r),r)
  assert.equal(offpisteSound({...c,tow:{d0:r.d-2,d1:r.d+2,at:()=>r.x-.9}},r),r)
})
test('Tarnholt reads the nearest ribbon, including a different branch from the followed piste',()=>{
  const c=openCourse()
  for(const q of lines){
    const i=Math.floor(q.count/2),d=q.from+i*2,x=q.cx[i]
    if(Math.abs(x-c.center(d))-c.half(d)<5||c.border(x,d)>0)continue
    const r={...skier(c,d),x,off:1}
    assert.equal(offpisteSound(c,r),r)
    return
  }
  assert.fail('expected an actual second groomed branch away from the followed centerline')
})
test('the bank appearance reuses the snow shader inputs without geometry, extra samples or animated flash',()=>{
  assert.match(bankSnowShader,/border>1\.8/);assert.match(bankSnowShader,/1\.-towLane/)
  for(const s of [bankSnowShader,bankGrainShader])assert.doesNotMatch(s,/texture2D|sampler|uniform|time|discard|gl_FragDepth/)
})
