import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {openMountains} from '../src/open-firnhallow.js'
import {shape} from '../src/solids.js'
import {laidLine} from '../src/lift-plan.js'
import {stationFinish} from '../src/open-station-finish.js'
for(const map of openMountains){
  test(map.name+': both ends match the real lift plan, with bounded, distance-gated crew details',()=>{
    const course=map.openCourse(null,shape),plain=new T.MeshLambertMaterial({vertexColors:true}),root=new T.Group(),stops=[],
      old=JSON.stringify(map.lifts),forms=[]
    for(const line of map.lifts){
      const [d1,x1]=line.from,[d0,x0]=line.to,x=d=>x0+(x1-x0)*(d-d0)/(d1-d0)
      const chair=line.kind==='chair'&&laidLine(line,course.terrain),l={...line,d0,d1,x,view:chair&&{course:Object.create(course,{chair:{value:chair}}),track:{nodes:chair.nodes.map(p=>({...p,z:-p.d}))}}}
      for(const d of [d0,d1]){const m=new T.Mesh(new T.BoxGeometry(),plain);m.visible=true;root.add(m);stops.push({l,d,m,initial:m.geometry})}
    }
    const lifts={course,plain,root,stops}
    stationFinish(lifts,false)
    assert.equal(lifts.crewFinish,undefined);assert.ok(stops.every(s=>s.m.geometry===s.initial))
    const selected=stops.filter(q=>q.l.kind!=='gondola')
    for(const q of selected){
      course.at.x=q.l.x(q.d);course.at.d=q.d
      for(const t of stops)t.m.visible=t!==q
      stationFinish(lifts,true);const close=q.overlay.geometry
      assert.ok(q.overlay.visible&&close.index.count/3<960,'one small near batch')
      assert.ok(close.attributes.position.array.every(Number.isFinite))
      course.at.x+=80;stationFinish(lifts,true)
      assert.notEqual(q.overlay.geometry,close);assert.ok(q.overlay.geometry.index.count<close.index.count)
      q.m.visible=true;stationFinish(lifts,true);assert.ok(!q.overlay.visible)
      assert.ok(q.m.geometry!==q.initial&&q.m.geometry.index.count/3<450,'one distant mesh in the existing slot')
    }
    for(const q of selected)for(const g of Object.values(q.forms)){let count=0;g.addEventListener('dispose',()=>count++);forms.push(()=>count)}
    stationFinish(lifts,false);stationFinish(lifts,false)
    assert.ok(forms.every(n=>n()===1));assert.ok(stops.every(q=>q.m.geometry===q.initial&&!q.overlay))
    assert.equal(root.children.length,stops.length);assert.equal(JSON.stringify(map.lifts),old)
    for(const q of stops.filter(q=>q.l.kind==='gondola'))assert.equal(q.forms,undefined)
  })
}
