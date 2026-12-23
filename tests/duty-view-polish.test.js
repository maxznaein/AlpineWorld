import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse} from '../src/trails.js'
import {DutyRun} from '../src/duties.js'
import {DutyView} from '../src/duty-view.js'
import {roles} from '../src/resort.js'

const course=makeCourse(0,0,{},'free')
const rider={x:.26,y:-11,d:50,yaw:.2,pitch:.04,bank:-.1,jump:.32,speed:6}
const make=kind=>{
  const scene=new T.Group(),run=new DutyRun(course,kind,1),view=new DutyView(scene,course,run)
  return {scene,run,view}
}
const total=view=>view.root.children.reduce((n,m)=>n+(m.geometry.index?.count??m.geometry.attributes.position.count)/3,0)
const eq=(p,q)=>assert.ok(p.distanceTo(new T.Vector3(...q))<1e-9)
test('Eco/Medium duty models stay below the shipped geometry budget, with one batch for all marker bodies',()=>{
  const baselines={scout:[696,6],supplies:[324,1],survey:[1496,1]}
  for(const [kind,[triangles,draws]] of Object.entries(baselines)){
    const {view,scene}=make(kind),initial=total(view),low=view.models.map(o=>o.m.geometry)
    assert.ok(initial<triangles,kind)
    assert.ok(view.root.children.length<=draws,kind)
    for(const rung of [4,2,3]){
      view.frame({rung},0,rider)
      assert.equal(total(view),initial)
      assert.ok(view.models.every((o,i)=>o.high===null&&o.m.geometry===low[i]))
    }
    view.frame({rung:0},0,rider)
    const high=view.models.map(o=>o.high)
    assert.ok(total(view)>initial)
    view.frame({rung:2},0,rider)
    assert.ok(view.models.every((o,i)=>o.m.geometry===low[i]))
    view.frame({rung:0},0,rider)
    assert.ok(view.models.every((o,i)=>o.m.geometry===high[i]),'geometry reused after returning to Ultra')
    let disposed=0
    for(const g of [...low,...high])g.addEventListener('dispose',()=>disposed++)
    view.dispose()
    assert.equal(disposed,low.length+high.length)
    assert.equal(scene.children.length,0)
  }
})
test('each patrol status aspect keeps its original anchor and live colour across preset changes',()=>{
  const {run,view}=make('scout')
  const status=[1,-1,0],colors=['#58e08a','#ff5a4d',roles.scout.color]
  for(let i=0;i<status.length;i++)run.posts[i].passed=status[i]
  view.frame({rung:4},0,rider)
  view.frame({rung:0},0,rider)
  for(const [i,p] of run.posts.entries()){
    const lamp=view.lamps[i]
    eq(lamp.position,[p.x,course.heightAt(p.x,p.d)+2.82,-p.d])
    assert.equal(lamp.material.color.getHexString(),colors[i].slice(1))
  }
  // The visible tip points toward the same checked half of the piste on
  // both metre signs, even after all three bodies are batched together.
  const {position:p,normal}=view.models[0].m.geometry.attributes
  for(const post of run.posts){
    const verts=[]
    const ground=course.heightAt(post.x,post.d)
    for(let j=0;j<p.count;j++)if(Math.abs(p.getZ(j)+post.d-.033)<.002&&normal.getZ(j)>.9)
      verts.push([post.side*(p.getX(j)-post.x),p.getY(j)-ground])
    assert.ok(verts.length>=6)
    const [x,y]=verts.sort((a,b)=>b[0]-a[0])[0]
    assert.ok(Math.abs(x-(-.42+.15))<.0001)
    assert.ok(Math.abs(y-2.2)<.0001)
  }
  assert.deepEqual(run.posts.map(p=>p.passed),status)
  view.dispose()
})
test('survey hardware keeps every pace and both original piste-edge ground anchors',()=>{
  const {view}=make('survey')
  const a=view.models[0].m.geometry.attributes.position
  for(let d=60;d<course.length-40;d+=55)for(const side of [-1,1]){
    const x=course.center(d)+side*course.half(d)*.72,y=course.heightAt(x,d)
    assert.ok(Array.from({length:a.count},(_,i)=>i).some(i=>Math.abs(a.getX(i)-x)<1e-4&&Math.abs(a.getY(i)-y)<1e-4&&Math.abs(a.getZ(i)+d)<1e-4),`no original flag anchor at ${d}, ${side}`)
  }
  view.dispose()
})
test('the delivery harness follows the same actor, including yaw, bank and first-person/down rules',()=>{
  const {view}=make('supplies'),w={rung:2,cameraMode:'follow',riderScale:.83}
  assert.equal(view.frame(w,.016,rider),false)
  const model=view.crate
  eq(model.position,[rider.x-Math.sin(rider.yaw)*.24,rider.y+1.16*.83+rider.jump,-rider.d+Math.cos(rider.yaw)*.24])
  assert.deepEqual(model.rotation.toArray(),[rider.pitch,-rider.yaw,rider.bank,'YXZ'])
  assert.equal(model.visible,true)
  w.cameraMode='eyes';view.frame(w,.016,rider);assert.equal(model.visible,false)
  w.cameraMode='follow';view.frame(w,.016,{...rider,down:1});assert.equal(model.visible,false)
  view.dispose()
})
test('all three pupils keep their original spaced tracks on the snow, in one batch',()=>{
  const {view}=make('school'),{mesh}=view.class,m=new T.Matrix4()
  assert.equal(view.root.children.length,1)
  view.frame({rung:2},.016,rider)
  assert.equal(mesh.count,0)
  for(let i=1;i<24;i++)view.frame({rung:2},.016,{...rider,x:rider.x+i*.03,d:rider.d+i*1.5})
  assert.equal(mesh.count,3)
  for(let i=0;i<3;i++){
    const at=view.trail.length-1-(5+i*4),[x,d]=view.trail[at],u=x+Math.sin(d*.21+i*2)*.35
    mesh.getMatrixAt(i,m)
    assert.ok(new T.Vector3().setFromMatrixPosition(m).distanceTo(new T.Vector3(u,course.heightAt(u,d)+.01,-d))<1e-4)
  }
  view.dispose()
})
