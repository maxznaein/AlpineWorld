// The far land round the open mountains: a picture of its own each (art/skyline.cpp, art/skyline.py), laid out as the sky shader reads it.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {openMountains} from '../src/open-firnhallow.js'
import {shape} from '../src/solids.js'

test('every open mountain has its own skyline, see-through where the sky is',()=>{
  const names=openMountains.map(map=>map.openCourse(null,shape).m.skyline)
  assert.equal(new Set(names).size,openMountains.length)
  for(const name of names){
    const b=readFileSync(new URL(`../public/assets/${name}.webp`,import.meta.url))
    assert.equal(b.toString('ascii',8,16),'WEBPVP8X');assert.ok(b[20]&16,name)
    assert.deepEqual([b.readUIntLE(24,3)+1,b.readUIntLE(27,3)+1],[2048,768])
  }
})
test('the valley sides reach their summits before the ground ends: a slope cut off while it still climbs has teeth',()=>{
  for(const map of openMountains){
    const c=map.openCourse(null,shape)
    for(const s of [-1,1])for(let d=100;d<map.length;d+=60){
      let top=-Infinity,at=0
      for(let x=900;x<=1536;x+=12){const y=c.heightAt(s*x,d);if(y>top){top=y;at=x}}
      assert.ok(at<1480&&c.heightAt(s*1536,d)<top-60,`${map.id}: still climbing at ${s*at}, ${d}`)
    }
  }
})
