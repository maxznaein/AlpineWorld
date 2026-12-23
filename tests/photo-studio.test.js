import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3, Color, HemisphereLight, DirectionalLight} from 'three'
import {clearPhotoPath, focusBlur, underPhotoLight} from '../src/photo-studio.js'
const field=(heightAt=()=>0,view=[])=>({heightAt,solids:{view}})

test('a dolly cannot tunnel through an intervening chalet, even when its destination is clear',()=>{
  const rock={x:0,d:5,r:1,h:3},c=field(()=>0,[rock]),s={x:0,y:1.4,z:0}
  const stop=clearPhotoPath(c,s,{x:0,y:1.4,z:-12})
  assert.ok(-stop.z>3 && -stop.z<=3.68)
  assert.deepEqual(s,{x:0,y:1.4,z:0});assert.deepEqual(rock,{x:0,d:5,r:1,h:3})
  assert.equal(clearPhotoPath(c,{...s,y:5},{x:0,y:5,z:-12}).z,-12)
})
test('a camera inside a convex cabin may exit it; a near-side step respects a terrain ridge',()=>{
  assert.equal(clearPhotoPath(field(()=>0,[{x:0,d:0,r:3,h:3}]),{x:0,y:1,z:0},{x:7,y:1,z:0}).x,7)
  const c=field((x,d)=>d>3&&d<4?4:0)
  const v=clearPhotoPath(c,{x:0,y:1,z:0},{x:0,y:1,z:-8})
  assert.ok(-v.z<=3 && -v.z>2.5)
  const uphill=clearPhotoPath(c,{x:0,y:1,z:0},{x:0,y:3,z:-8})
  assert.ok(-uphill.z<=3 && -uphill.z>2.5,'rising lens still stops before a taller crest')
})
test('camera lift volumes have a bottom; the skier can frame from beneath a cable',()=>{
  const lift=[{x:0,d:5,r:.55,top:5,bottom:3}],c=field()
  for(const [y,stops] of [[1,false],[4,true],[6,false]]){
    const p=clearPhotoPath(c,{x:0,y,z:0},{x:0,y,z:-9},lift)
    assert.equal(p.z===-9,!stops)
  }
})
test('depth-of-field is zero on the selected subject plane and grows to the selected cap',()=>{
  assert.equal(focusBlur(6,6,10),0)
  assert.equal(focusBlur(1,6,10),10)
  assert.ok(focusBlur(60,6,10)>8)
  assert.equal(focusBlur(15,6,0),0)
})
function lit(){
  const w={c:{m:{weather:0,summit:2667}},sky:{sun:new DirectionalLight(0xeeeeaa,2.7),dayFill:new HemisphereLight(0xaaffff,0xccaa66,1.23),material:{uniforms:{topCol:{value:new Color(.17,.36,.38)},sunDir:{value:new Vector3(.2,.7,-.3)}}}},scene:{fog:{color:new Color(0xaabbcc)}}}
  w.sky.sun.position.set(2,7,3);w.sky.sun.target.position.set(-1,5,2);return w
}
const sample=w=>[w.sky.sun.color.getHex(),w.sky.sun.intensity,...w.sky.sun.position,w.sky.dayFill.color.getHex(),w.sky.dayFill.intensity,w.sky.dayFill.groundColor.getHex(),w.sky.material.uniforms.topCol.value.getHex(),...w.sky.material.uniforms.sunDir.value,w.scene.fog.color.getHex()]
test('time-of-day shifts actual lights and sun direction, not a photograph overlay, then restores',()=>{
  const w=lit(),before=sample(w),take=h=>underPhotoLight(w,h,()=>sample(w))
  assert.deepEqual(take('original'),before)
  const first=take('0'),noon=take('2'),late=take('4')
  assert.notDeepEqual(first,noon);assert.notDeepEqual(noon,late);assert.notEqual(first[2],late[2]);assert.deepEqual(sample(w),before)
})
test('webgl/render exceptions cannot leave the original scene relit',()=>{
  const w=lit(),before=sample(w);assert.throws(()=>underPhotoLight(w,'2',()=>{throw Error('no frame')}),/no frame/);assert.deepEqual(sample(w),before)
})
