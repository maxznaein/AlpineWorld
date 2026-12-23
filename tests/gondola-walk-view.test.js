import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three'
import {makeCourse,mountains} from '../src/trails.js'
import {roamGates} from '../src/roam-gondola.js'
import {gondolaStairs} from '../src/gondola-stairs.js'
import {gondolaWalkShot,walkupAngle,walkupAngles} from '../src/gondola-walk-view.js'

const scene=(c,which,aspect)=>{
  const stops=roamGates(c),line=stops.line,st=line.stations[which==='lower'?1:0]
  const stairs=gondolaStairs(c,line,st)
  const r=stops[which].piste,cam=new PerspectiveCamera(64,aspect,.1,1000)
  cam.position.set(r.x,r.y+2.15,-r.d+3);cam.lookAt(r.x,r.y,-r.d)
  return {stops,st,cam,r,stairs}
}
test('no adjacent station walk reuses its angle, all 3 views also recur at each station',()=>{
  for(const seed of [0,17,539,31796582]){
    const visits=[new Set(),new Set()]
    let previous
    for(let i=0;i<12;i++){
      const next=walkupAngle(previous,seed)
      assert.ok(walkupAngles.includes(next))
      assert.notEqual(next,previous)
      visits[i%2].add(next);previous=next
    }
    assert.deepEqual(visits.map(s=>s.size),[3,3])
  }
})
test('each take starts from the actual camera and releases exactly to the normal chase',()=>{
  const c=makeCourse(),{cam,stops,stairs,r}=scene(c,'lower',1.55),old=cam.clone()
  const apply=gondolaWalkShot(cam,c,stops,'lower','landing',{stairs})
  apply(cam,0,r)
  assert.ok(cam.position.distanceTo(old.position)<1e-8)
  assert.ok(cam.quaternion.angleTo(old.quaternion)<1e-7)
  assert.equal(cam.fov,old.fov)
  apply(cam,1,r)
  cam.position.set(3,7,-35);cam.lookAt(7,5,-29);cam.fov=62
  const chase=cam.clone()
  apply(cam,.04,r,1)
  assert.ok(cam.position.distanceTo(chase.position)<1e-8)
  assert.ok(cam.quaternion.angleTo(chase.quaternion)<1e-7)
  assert.equal(cam.fov,chase.fov)
})
test('reduced motion holds one fixed framing after entry even if the skier moves or the take differs',()=>{
  const c=makeCourse(),{cam,stops,stairs,r}=scene(c,'upper',.57),other=cam.clone()
  const a=gondolaWalkShot(cam,c,stops,'upper','steps',{reducedMotion:true,stairs})
  const b=gondolaWalkShot(other,c,stops,'upper','landing',{reducedMotion:true,stairs})
  a(cam,1,r);const held=cam.clone()
  a(cam,9,{...r,x:r.x+5,y:r.y+1,d:r.d-4});b(other,2,r)
  for(const next of [cam,other]){
    assert.ok(next.position.distanceTo(held.position)<1e-8)
    assert.ok(next.quaternion.angleTo(held.quaternion)<1e-7)
    assert.equal(next.fov,held.fov)
  }
})
test('all three station views clear the bank and frame the whole stair climb in phone portrait and landscape',()=>{
  for(const [n,m] of mountains.entries())for(let route=0;route<m.all.length;route++){
    const c=makeCourse(n,route,{},'free')
    for(const which of ['lower','upper'])for(const aspect of [.46,1.63])for(const name of walkupAngles){
      const {stops,st,cam,stairs}=scene(c,which,aspect)
      const apply=gondolaWalkShot(cam,c,stops,which,name,{stairs})
      const ctx=`${m.name} ${route} ${which} ${aspect} ${name}`
      for(const stage of [1.1,1,1.4]){
        apply(cam,stage,stairs.lip)
        cam.updateMatrixWorld(true);cam.updateProjectionMatrix()
        const foot=new Vector3(stairs.snow.x,stairs.snow.y+.16,-stairs.snow.d)
        const head=new Vector3(stairs.lip.x,stairs.lip.y+1.86,-stairs.lip.d)
        for(const target of [foot,head]){
          const p=target.clone().project(cam)
          assert.ok(Math.abs(p.x)<.98&&Math.abs(p.y)<.98&&Math.abs(p.z)<1,`${ctx}: ${p.toArray()}`)
        }
        for(let i=0;i<18;i++){
          const p=cam.position.clone().lerp(foot,i/18)
          assert.ok(p.y>=c.heightAt(p.x,-p.z)+.035,`${ctx} ${i}/18 bank`)
        }
      }
    }
  }
})
