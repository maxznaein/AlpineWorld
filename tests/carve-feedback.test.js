import test from 'node:test'
import assert from 'node:assert/strict'
import {cleanCarve,ride} from '../src/audio-mix.js'
import {carvePulse} from '../src/input.js'
const r={speed:17,contact:true,edge:.56,load:1.42,carve:.7,slip:.09,skid:.02,brake:0,snowFeel:{groomed:.9,ice:0,soft:0}}
test('a clean edge in the pilot sharpens, but a skid or a brake does not',()=>{
  assert.ok(cleanCarve(r)>.4)
  assert.ok(ride(r).carve[1]>ride({...r,snowFeel:null}).carve[1])
  for(const other of [{slip:.4},{contact:false},{brake:.9},{skid:.5},{load:1},{snowFeel:null}]){
    const sample={...r,...other}
    assert.equal(cleanCarve(sample),0)
    assert.deepEqual(ride(sample).carve,ride({...sample,snowFeel:null}).carve)
  }
})
test('rumble supports one short pulse per edge, mute settings, and absent hardware',()=>{
  const pulses=[],pad={vibrationActuator:{playEffect:(name,params)=>{pulses.push([name,params]);return Promise.reject(Error('not supported'))}}},state={}
  assert.equal(carvePulse(r,pad,{calm:true},state,0),false)
  assert.equal(carvePulse(r,pad,{rumble:false},state,0),false)
  assert.equal(carvePulse(r,{}, {},state,0),false)
  assert.equal(carvePulse(r,pad,{},state,0),true)
  assert.equal(carvePulse(r,pad,{},state,300),false)
  assert.equal(carvePulse({...r,slip:1},pad,{},state,500),false)
  assert.equal(carvePulse({...r,edge:-r.edge},pad,{},state,501),true)
  assert.equal(pulses.length,2)
  assert.ok(pulses.every(([kind,p])=>kind==='dual-rumble'&&p.duration<45&&p.strongMagnitude===0&&p.weakMagnitude<.31))
})
