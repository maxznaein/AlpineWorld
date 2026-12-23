import test from 'node:test'
import assert from 'node:assert/strict'
import {Group} from 'three'
import {makeCourse} from '../src/trails.js'
import {cabinGroup,GondolaLift,cabinShell} from '../src/gondola-view.js'
import {gondolaLine,through} from '../src/gondola.js'

test('cabin groups vary on the way up and most downhill cabins are empty',()=>{
  const line=gondolaLine(makeCourse()),up=[],down=[]
  for(let lap=0;lap<30;lap++)for(let i=0;i<22;i++){
    const t=lap*line.cycle
    const entry=cabinGroup(line,t+1,i)
    up.push(entry.count);down.push(cabinGroup(line,t+line.rope+through+1,i).count)
    assert.deepEqual(cabinGroup(line,t+line.rope-1,i),entry)
  }
  assert.deepEqual([...new Set(up)].sort(),[0,1,2,3,4,5,6])
  assert.ok(down.filter(n=>n===0).length>down.length*.65)
})

test('seven slot attributes cover shell and six rider-equipment slots at both levels',()=>{
  for(const fine of [true,false]){
    const g=cabinShell(fine)
    assert.deepEqual([...new Set(g.getAttribute('cabinSlot').array)].sort(),[0,1,2,3,4,5,6])
    g.dispose()
  }
})

test('cabin occupancy stays in the existing opaque batch and does not add meshes',()=>{
  const lift=new GondolaLift(new Group(),makeCourse())
  for(const level of [0,1]){
    lift.setDetail(level);lift.update(21,lift.line.T.d);lift.draw(null)
    assert.equal(lift.root.children.filter(o=>o.isInstancedMesh&&o.visible).length,level?2:1)
    assert.equal(lift.cabins.geometry.getAttribute('cabinLoad'),lift.cabinLoad)
    for(let k=0;k<lift.n;k++)assert.equal(lift.cabinLoad.getX(k),lift.loads[k*2])
  }
  lift.dispose()
})
