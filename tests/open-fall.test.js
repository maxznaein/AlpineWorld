// A fall against a hut, a rock or a tree on an open mountain: the rider gets up where they lie.
import test from 'node:test'
import assert from 'node:assert/strict'
import {openMountains} from '../src/open-firnhallow.js'
import {shape} from '../src/solids.js'
import {spawn,step} from '../src/physics.js'
import {roamRide} from '../src/roam.js'

test('getting up beside something solid, nobody is put down again tens of metres away',()=>{
  const c=openMountains.find(m=>m.name==='Firnhallow').openCourse(null,shape)
  for(const assist of [true,false]){
    const r=spawn(c,false);Object.assign(r,{x:73,d:4367,yaw:0,speed:16,contact:true});c.follow(r);r.y=r.ground=c.heightAt(r.x,r.d)
    const trip=roamRide(c);let fell=0,jump=0,up=0
    for(let i=0;i<120*20&&up<240;i++){
      const x=r.x,d=r.d;trip.step(r,{tuck:!!r.crash,steer:0},step,assist,{})
      if(r.crash)fell=1;else if(fell)up++
      jump=Math.max(jump,Math.hypot(r.x-x,r.d-d))
    }
    assert.ok(fell&&up,'fell and got up')
    assert.ok(jump<2,`moved ${jump.toFixed(0)} m in one tick`)
  }
})
