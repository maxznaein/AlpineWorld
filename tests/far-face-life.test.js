import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {faceWeather} from '../src/far-face-life.js'
import {makeCourse} from '../src/trails.js'

test('a snow release is rare, slow, deterministic and absent in storm, night, scant snow or calm',()=>{
  const c=makeCourse(6,0,{},'free'),read=(t,quiet=false,course=c)=>faceWeather(new T.Vector4(),course,t,null,quiet)
  const first=30+(c.seed>>>0)%77,period=257+(c.seed>>>0)%107
  assert.equal(read(first-1).x,-1);assert.equal(read(first+11).x,.5)
  assert.equal(read(first+22).x,-1);assert.equal(read(first+period+11).x,.5)
  assert.equal(read(first+11,true).w,0)
  for(const m of [{snow:0},{weather:3},{weather:5}])
    assert.equal(read(first+11,false,{...c,m:{...c.m,...m}}).x,-1)
})
test('first chair inversion burns off; sunset face light takes its phase from the local visual day',()=>{
  const c=makeCourse(0,0,{},'free',{hour:0,sky:0}),f=new T.Vector4()
  assert.equal(faceWeather(f,c,47,null,false).y,1)
  assert.deepEqual(faceWeather(f,c,52,{morning:0,late:.8},false).toArray().slice(1,3),[0,.8])
  assert.deepEqual(faceWeather(f,c,52,null,true).toArray(),[-1,0,0,0])
})
