import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene, Texture } from 'three'
import { Atmosphere } from '../src/alpine.js'
import { makeCourse, mountains } from '../src/trails.js'
import { craterRings, craterCorners } from '../src/crater-mesh.js'

function fixture(m,day,run){
  const c=makeCourse(m,0,{},'free',day),scene=new Scene()
  const assets={range:new Texture(),noise:new Texture()}
  assets.range.image={width:64,height:32}
  const a=new Atmosphere(scene,c,assets,'ultra')
  try{run(a,c,scene)}
  finally{a.dispose();for(const value of Object.values(assets))value.dispose()}
}

test('the Ember Bowl has a breached, excavated world-space rim, built on premium fair days only',()=>{
  const k=mountains.findIndex(m=>m.id==='karnvoss')
  fixture(k,null,(a,c,scene)=>{
    const fog=scene.fog, all=[0,80,481,c.length].map(d=>c.heightAt(c.center(d),d))
    a.setDecorDetail(0)
    assert.equal(a.caldera,undefined)
    assert.equal(a.material.defines.EMBER_RELIEF,undefined)
    a.setDecorDetail(1)
    const mesh=a.caldera,geo=mesh.geometry
    assert.ok(mesh.visible&&mesh.isMesh&&!mesh.castShadow)
    assert.ok(geo.index.count/3<=13000)
    assert.equal(a.ranges.children.length,2)
    const p=geo.attributes.position
    const centre=mesh.material.uniforms.calderaCentre.value
    assert.ok(centre.z < -c.length)
    // The floor of the bowl, the highest of the lip toward the piste and of the wall behind, and how the flank rises and falls
    // from rib to gully on one ring half way down.
    let floor=-Infinity,front=-Infinity,back=-Infinity;const ring=[]
    for(let i=0;i<p.count;i++){
      assert.ok(-p.getZ(i)>c.length*.7)
      const x=p.getX(i)-centre.x,z=p.getZ(i)-centre.z,y=p.getY(i)-centre.y,r=Math.hypot(x/1750,z/1170)
      assert.ok(y>=0&&y<1300)
      if(r<.1)floor=Math.max(floor,y)
      if(z>189&&Math.abs(x)<182)front=Math.max(front,y)
      if(z<-215)back=Math.max(back,y)
      if(Math.abs(r-craterRings[27])<1e-4)ring.push(y)
    }
    assert.ok(back>front+158,JSON.stringify({floor,front,back}))
    assert.ok(back>floor+270)
    assert.equal(ring.length,craterCorners)
    const ribs=ring.filter((y,i)=>y>ring.at(i-3)+8&&y>ring[(i+3)%ring.length]+8).length
    assert.ok(ribs>8,`ribs ${ribs}`)
    assert.equal(a.material.uniforms.calderaCentre,mesh.material.uniforms.calderaCentre)
    assert.equal(scene.fog,fog)
    assert.deepEqual([0,80,481,c.length].map(d=>c.heightAt(c.center(d),d)),all)
    a.setDecorDetail(0);assert.equal(mesh.visible,false)
    a.setDecorDetail(2);assert.equal(a.caldera,mesh)
    assert.equal(mesh.visible,true)
  })
  fixture(k,{hour:1,sky:6},a=>{
    a.setDecorDetail(2);assert.equal(a.caldera,undefined)
    assert.equal(a.material.defines.EMBER_RELIEF,undefined)
    assert.equal(a.grandCloud.summitCloud.value.z,0)
  })
})

test('winding valley has separate river banks, water and roads in the same bounded terrain draw',()=>{
  for(const key of ['kestrel','lumiere','vambril','purliven','karnvoss']){
    fixture(mountains.findIndex(m=>m.id===key),null,(a,c)=>{
      a.setDecorDetail(2)
      const {material,geometry}=a.grandValley
      const marks=geometry.attributes.basinMark, roles=new Set()
      for(let i=0;i<marks.count;i++)if(marks.getX(i)===1)
        roles.add(Math.round(marks.getY(i)*100))
      assert.deepEqual([...roles].sort(),[35,46,72,88])
      assert.equal(geometry.groups.length,0)
      assert.ok(geometry.index.count/3<4450)
      assert.equal(material.uniforms.basinAir,a.grandCloud.basinAir)
    })
  }
})
