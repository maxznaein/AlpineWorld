import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse} from '../src/trails.js'
import {SeasonDecor,seasonKey,seasonSites} from '../src/season.js'

test('decorations follow the calendar: December, and the last week of October',()=>{
  const on=(m,d)=>seasonKey(new Date(2026,m-1,d,12))
  assert.deepEqual([on(11,30),on(12,1),on(12,31),on(1,1),on(10,23),on(10,24),on(10,31),on(11,1)],[null,'christmas','christmas',null,null,'halloween','halloween',null])
  assert.equal(seasonKey(new Date(NaN)),null)
})

test('one stands by the first and one by the last chalet, never near the piste, and leaves nothing behind',()=>{
  const c=makeCourse(0,0,{},'free'),chalet=(d,off)=>({kind:'chalet',x:c.center(d)+c.half(d)+off,y:c.heightAt(c.center(d),d),d,scale:1,yaw:.3})
  const sites=seasonSites(c,[chalet(900,14),chalet(500,15),chalet(100,14),chalet(20,-3),{...chalet(10,20),kind:'hut'}],()=>7)
  assert.equal(sites.length,2)
  assert.ok(sites[0].d===100&&sites[1].d===900)
  for(const {ground:[x,y,z]} of sites){assert.equal(y,7);assert.ok(x-c.center(-z)-c.half(-z)>=2)}
  const scene=new T.Scene(),decor=new SeasonDecor(scene),date=new Date(2026,11,24)
  assert.equal(decor.update({enabled:true,date,quality:'ultra',sites}).draws,2)
  decor.update({enabled:true,date:new Date(2027,1,1),quality:'ultra',sites})
  assert.equal(scene.children.length,0)
})
