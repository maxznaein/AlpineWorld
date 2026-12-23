import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,Matrix4,Vector3} from 'three'
import {FaunaForms} from '../src/fauna-form.js'
import {makeCourse} from '../src/trails.js'
import {drawnGround} from '../src/homestead.js'

const skin=new FaunaForms(new Group()),show=(kind,options={})=>{
  skin.begin();assert.ok(skin.animal({kind,x:0,y:0,z:0,time:0,...options}));skin.end()
  return skin.mesh
}
// Recover the actual uploaded ring centre, in world coordinates, not a separate test pose.
function ring(part,row){
  const m=new Matrix4(),tex=skin.texture,i=(part*tex.image.width+row*3)*4
  skin.mesh.getMatrixAt(part,m)
  return new Vector3().fromArray(tex.image.data,i).applyMatrix4(m)
}
test('continuous hide runs from rump through neck to nose; close and far parts and species differ',()=>{
  const m=show('chamois',{near:true,snow:.75}),close=m.count,coat=m.geometry.attributes.furType
  assert.equal(coat.getY(0),.75);assert.ok(ring(0,11).z-ring(0,0).z>1.4)
  const muzzle=ring(0,11).y
  show('chamois',{lower:.5});const half=ring(0,11).y
  show('chamois',{pose:'graze',lower:1});assert.ok(ring(0,11).y<half&&half<muzzle)
  const tip=kind=>{show(kind);let j=0;while(coat.getX(j)!==3)j++;return ring(j,11)}
  assert.ok(tip('ibex').z<tip('chamois').z-.26);assert.ok(tip('goat').y>tip('chamois').y)
  assert.ok(show('chamois',{near:false}).count<close)
  assert.equal(coat.getZ(0),0);assert.equal(coat.getY(0),0)
})
test('weight-bearing hooves and paws meet the actual sloping snow and planted feet keep their world position',()=>{
  const ground=(x,z)=>29+.23*x-.19*z,angle=.7,scale=.84
  for(const kind of ['deer','dog','hare']){
    const draw=(dist,pose)=>{
      const x=5+Math.sin(angle)*dist,z=2+Math.cos(angle)*dist
      return show(kind,{x,y:ground(x,z),z,angle,scale,travel:dist,ground,pose})
    }
    draw(0,'stand')
    for(let i=1;i<=4;i++){
      const p=ring(i,11);assert.ok(Math.abs(p.y-ground(p.x,p.z))<.015,kind+' toe '+i)
    }
    const pose=kind==='hare'?'bound':kind==='dog'?'trot':'walk',foot=kind==='hare'?3:1
    draw(.03,pose);const a=ring(foot,11);draw(.06,pose);const b=ring(foot,11)
    assert.ok(a.distanceTo(b)<1e-5,kind+' stance slid '+a.distanceTo(b))
  }
  const surface=drawnGround(makeCourse(1,0,{},'free')),x=-3.021528188,z=-184.96584147
  const sample={x,y:surface(x,z),z,angle:-.97522188998894,time:4.5,phase:5.880364,lower:1}
  // Same support under all four feet; without the rise beyond them the nose would be buried.
  show('ibex',{...sample,ground:(a,b)=>surface(a,b)-(Math.hypot(a-x,b-z)>.7?1:0)})
  const buried=ring(0,11),toes=[1,2,3,4].map(k=>ring(k,11))
  assert.ok(buried.y-surface(buried.x,buried.z)<-.1)
  show('ibex',{...sample,ground:surface})
  const nose=ring(0,11);assert.ok(Math.abs(nose.y-surface(nose.x,nose.z)-.02)<1e-5)
  for(let i=0;i<4;i++)assert.ok(toes[i].distanceTo(ring(i+1,11))<1e-7)
})
test('five near figures fit one real material draw; lower resolution silhouettes retain working feet',()=>{
  skin.begin();for(const kind of ['deer','deer','dog','rescueDog','hare'])assert.ok(skin.animal({kind,x:0,y:0,z:0,near:true}))
  skin.end();const m=skin.mesh
  assert.equal(m.material.isMeshStandardMaterial,true);assert.equal(m.count*m.geometry.index.count/3,11656)
  assert.equal(m.castShadow,false);assert.equal(m.geometry.attributes.furType.getZ(0),1)
  for(const kind of ['ibex','goat','hare','deer','chamois','dog']){show(kind,{near:false});assert.ok(m.count>=5);assert.ok(Number.isFinite(ring(4,11).y))}
})
