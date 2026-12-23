import {test} from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse,mountains,random} from '../src/trails.js'
import {Relief,mapLine} from '../src/relief.js'
import {makePanorama,panoramaSvg,pointOnPiste,zoomBox,newPaperPose} from '../src/piste-map.js'
import {liftFor} from '../src/lifts.js'

const courses=mountains[0].all.map((_,i)=>makeCourse(0,i)),map=makePanorama(courses)
test('printed guide uses each real piste, metres, drop and lift kind without altering its identity',()=>{
  assert.deepEqual(map.routes.map(({id,name,distance,drop,kind})=>[id,name,distance,drop,kind]),courses.map(c=>[c.route,c.name,c.distance,c.drop,liftFor(c)]))
  for(const r of map.routes){
    const p=pointOnPiste(map,r.id,.5)
    assert.deepEqual(p,r.line[36])
    assert.ok(p.x>=0&&p.x<1000&&p.y>=0&&p.y<600)
    assert.deepEqual(pointOnPiste(map,r.id,-9),r.line[0])
    assert.deepEqual(pointOnPiste(map,r.id,3),r.line.at(-1))
  }
  assert.equal(pointOnPiste(map,800,0),null)
})
test('printed guide and legacy relief share the seeded terrain and shipped piste line geometry',()=>{
  const H=Relief.heightSampler(random(courses[0].seed+49)),longest=Math.max(...courses.map(c=>c.distance))
  for(const c of courses){
    const pt=mapLine(c,longest,72)[24],expected=map.proj(pt.x,pt.z),actual=pointOnPiste(map,c.route,1/3)
    assert.equal(H(pt.x,pt.z),map.H(pt.x,pt.z));assert.ok(Math.hypot(actual.x-expected.x,actual.y-expected.y)<1e-9)
  }
})
test('numbering and legible lanes extend past the seven shipped routes',()=>{
  const made=Array.from({length:20},(_,i)=>({...courses[i%7],route:i,name:'Ski '+i}))
  const larger=makePanorama(made)
  assert.equal(new Set(larger.routes.map(r=>r.line[0].x)).size,20)
  const svg=panoramaSvg(larger,{route:17,interactive:true})
  assert.equal((svg.match(/data-run-badge=/g)||[]).length,20)
  assert.equal((svg.match(/data-map-start="top:/g)||[]).length,20)
  assert.equal((svg.match(/data-map-start="lift:/g)||[]).length,20)
})
test('printed paper positions are deterministic; static ride overlay has no departure actions',()=>{
  const a=panoramaSvg(map),b=panoramaSvg(makePanorama(courses))
  assert.equal(a,b);assert.doesNotMatch(a,/data-map-start=/)
  assert.match(a,/data-panorama-world/);assert.match(a,/VALLEY VILLAGE/);assert.match(a,/HUT/)
})
test('zoom clamps to paper and restores full extents without changing a course',()=>{
  const pose=newPaperPose()
  assert.deepEqual(zoomBox(pose),[0,0,1000,600])
  assert.deepEqual(zoomBox(pose,9,-5,-9),[0,0,250,150])
  assert.deepEqual(zoomBox(pose,3,9999,9999),[666.7,400,333.3,200])
  assert.deepEqual(zoomBox(pose,-2),[0,0,1000,600])
})
