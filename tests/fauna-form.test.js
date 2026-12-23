import test from 'node:test'
import assert from 'node:assert/strict'
import {Group} from 'three'
import {FaunaForms} from '../src/fauna-form.js'

test('five off-piste animals share one draw, fit beside tracks, and vanish without shadow draws',()=>{
  const scene=new Group(),forms=new FaunaForms(scene),m=forms.mesh
  const put=(kind,pose)=>forms.animal({kind,pose,x:3,y:7,z:-19,angle:1,time:3})
  forms.begin()
  for(const kind of ['deer','deer','hare','dog','rescueDog'])assert.ok(put(kind,'stand'))
  forms.end()
  assert.equal(scene.children.length,1);assert.ok(m.isInstancedMesh&&m.visible)
  assert.equal(m.castShadow,false);assert.ok(m.count*m.geometry.index.count/3+64*12<14000)
  const before=m.count
  assert.equal(put('missing','stand'),false);assert.equal(m.count,before)
  while(put('deer','walk')){} // If a caller exceeds its site quota, omit whole figures.
  assert.ok(m.count<=m.instanceMatrix.count)
  forms.begin();forms.end();assert.equal(m.visible,false)
  forms.dispose();assert.equal(scene.children.length,0)
})
test('silhouettes, poses and phase change real vertices, deterministically, without invalid transforms',()=>{
  const f=new FaunaForms(new Group())
  function pose(kind,pose,time=.4){
    f.begin();assert.ok(f.animal({kind,pose,time,x:1,y:8,z:-27,angle:.3}));f.end()
    const a=[...f.mesh.instanceMatrix.array.subarray(0,f.mesh.count*16)]
    assert.ok(a.every(Number.isFinite));return a
  }
  for(const species of ['chamois','goat','deer','camelid']){
    assert.notDeepEqual(pose(species,'stand'),pose(species,'graze'))
    assert.notDeepEqual(pose(species,'walk'),pose(species,'walk',1.4))
  }
  assert.notDeepEqual(pose('hare','stand'),pose('hare','bolt'))
  assert.notDeepEqual(pose('dog','sit'),pose('dog','lie'))
  assert.notDeepEqual(pose('rescueDog','greet'),pose('rescueDog','greet',1.6))
  assert.deepEqual(pose('goat','graze'),pose('goat','graze'))
  f.dispose()
})
