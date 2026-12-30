import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse} from '../src/trails.js'
import {SnowField} from '../src/alpine.js'

test('a phone has the ridges beside the piste in its own plain rock, built before the ride',()=>{
  const map=()=>new T.DataTexture(new Uint8Array(4),1,1)
  const field=new SnowField(new T.Scene(),makeCourse(0,1),{noise:map(),sastrugi:map(),cutSnow:map()},true)
  field.setRidges(true)
  for(const _ of field.buildSections(true)){}
  assert.ok(field.sections.length>5&&field.sections.every(q=>q.ridge?.visible))
  assert.equal(field.material.defines.NEAR_PEAKS,undefined,'not the dear rock of High')
  assert.ok(field.sections.every(q=>q.ridge.geometry.index.count/3<4000))
  field.setRidges(false)
  assert.ok(field.sections.every(q=>!q.ridge.visible))
})
