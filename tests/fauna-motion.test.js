import test from 'node:test'
import assert from 'node:assert/strict'
import {animalMotion} from '../src/wild-animals.js'
import {animalSites} from '../src/fauna-sites.js'

test('alert precedes locomotion; gait phase is measured in metres actually travelled',()=>{
  const s={kind:'deer',x:0,d:9,yaw:0,dx:4,dd:3,phase:0,fledAt:2}
  const at=t=>animalMotion(s,t,t*6.5+2,2,{},false)
  assert.deepEqual([at(.06).pose,at(.06).x,at(.06).d],['alert',0,9])
  assert.ok(at(.07).alert>at(.01).alert);assert.ok(at(.07).lower<at(.01).lower);assert.equal(at(.16).lower,0)
  for(const t of [.15,.4,.9]){const m=at(t);assert.equal(m.pose,'walk');assert.ok(Math.abs(Math.hypot(m.x,m.d-9)-m.travel)<1e-10)}
  assert.deepEqual([at(1).x,at(1).d,at(1).pose],[4,12,'stand'])
  const h={...s,kind:'hare',fledAt:undefined}
  assert.equal(animalMotion(h,0,3,32,{},false).pose,'upright')
  h.fledAt=2;assert.equal(animalMotion(h,.5,3,2,{},false).pose,'bound')
})
test('a patroller dog only trots on its bounded out-and-back; turns with planted feet',()=>{
  const s={kind:'rescueDog',x:0,d:10,yaw:0,phase:0,roamX:2}
  const at=t=>animalMotion(s,0,t,20,{x:0,d:1},false)
  for(const t of [19.2,20.5,22.2,23.5]){const m=at(t);assert.equal(m.pose,'trot');assert.ok(m.x>0&&m.x<2)}
  assert.deepEqual([at(21.2).x,at(21.8).x],[2,2]);assert.notEqual(at(21.2).angle,at(21.8).angle)
  assert.deepEqual([at(24.6).x,at(24.6).travel],[0,4])
  assert.equal(animalMotion(s,0,20,3,{x:2,d:10},true).x,0)
  assert.notEqual(animalMotion({...s,roamX:0},0,20,20,{},false).pose,'trot')
})
test('Swiss ibex use the same established slots as the other Alpine ungulates',()=>{
  const c={seed:7,length:1200,center:()=>0,half:()=>12,heightAt:()=>0,m:{country:'Italy'}}
  const it=animalSites(c,[]),ch=animalSites({...c,m:{country:'Switzerland'}},[])
  assert.ok(it.some(s=>s.kind==='chamois'))
  assert.deepEqual(it.map(s=>s.kind==='chamois'?{...s,kind:'ibex'}:s),ch)
  assert.deepEqual(it.map(s=>s.kind==='chamois'?{...s,kind:'goat'}:s),animalSites({...c,m:{country:'Canada'}},[]))
})
test('all animal and hoof-print batches together stay under the Ultra draw and triangle cap',async()=>{
  const {Group}=await import('three'),{FaunaForms}=await import('../src/fauna-form.js'),{featherGeometry}=await import('../src/wild-feathers.js')
  const parent=new Group(),forms=new FaunaForms(parent),g=featherGeometry('kea')
  forms.begin()
  for(const kind of ['deer','deer','hare','dog','rescueDog'])assert.ok(forms.animal({kind,x:0,y:0,z:0,near:true}))
  forms.end()
  assert.equal(parent.children.length,1)
  const shells=forms.mesh.count*forms.mesh.geometry.index.count/3,allBirds=8*g.index.count/3
  const max=parent.children.length+1+1 // one unshadowed flock and one batch of 28 split hoofprints
  assert.ok(max<=4&&shells+allBirds+28*48<=40000)
  forms.dispose();g.dispose()
})

test('Glacier View: distant ibex keep all four hoof tips on the drawn snow, not a flat root plane',async()=>{
  const {Scene,PerspectiveCamera,Vector3,Matrix4}=await import('three'),{makeCourse}=await import('../src/trails.js')
  const {drawnGround}=await import('../src/homestead.js'),{Animals}=await import('../src/wild-animals.js')
  const c=makeCourse(1,0,{},'free'),ground=drawnGround(c),x=-3.021528188,d=184.96584147,z=-d
  const w={c,scene:new Scene(),time:3,rung:0,mode:'ride',camera:new PerspectiveCamera(50,1,.1,400),scenery:{ground}}
  w.camera.position.set(x+34,ground(x,z)+4,z);w.camera.lookAt(x,ground(x,z)+.65,z)
  const a=new Animals(w,[{kind:'ibex',x,d,yaw:.35}]);a.update(w,null,true)
  const f=a.forms;assert.equal(f.mesh.geometry.attributes.furType.getZ(0),0)
  for(let k=1;k<=4;k++){
    const m=new Matrix4();f.mesh.getMatrixAt(k,m)
    const tex=f.texture.image,p=new Vector3().fromArray(tex.data,(tex.width*k+11*3)*4).applyMatrix4(m)
    assert.ok(Math.abs(p.y-ground(p.x,p.z))<.015,'far hoof '+k)
  }
  a.dispose()
})
