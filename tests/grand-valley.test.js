import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Texture} from 'three'
import {Atmosphere} from '../src/alpine.js'
import {mountains,makeCourse} from '../src/trails.js'

const assets={range:new Texture(),noise:new Texture()}
assets.range.image={width:64,height:32}

test('every resort has bounded premium valley geometry behind the course, without modifying gameplay terrain or fog',()=>{
  for(let n=0;n<mountains.length;n++){
    const c=makeCourse(n,0,{},'free',{hour:1,sky:0}),s=new Scene()
    const a=new Atmosphere(s,c,assets,'ultra')
    const p=[0,100,c.length*.6,c.length].map(d=>c.heightAt(c.center(d),d))
    try{
      const fog=s.fog,base=fog.color.toArray(),density=fog.density
      a.setDecorDetail(0)
      assert.ok(!a.grandValley&&!a.grandCloud)
      a.setDecorDetail(n%2?1:2)
      const v=a.grandValley
      assert.ok(v.visible&&v.isMesh&&!v.castShadow&&!v.receiveShadow)
      assert.equal(v.geometry.groups.length,0)
      assert.ok(v.geometry.index.count/3<4450)
      const xyz=v.geometry.attributes.position,marks=v.geometry.attributes.basinMark
      const types=new Set()
      for(let i=0;i<xyz.count;i++){assert.ok(-xyz.getZ(i)>=c.length+90);types.add(marks.getX(i))}
      assert.deepEqual([...types].sort(),[0,1,2,3,4])
      assert.equal(a.ranges.children.length,2)
      for(const ring of a.ranges.children)assert.equal(ring.geometry.index.count/3,5760)
      assert.equal(s.fog,fog)
      assert.equal(s.fog.density,density)
      assert.deepEqual(s.fog.color.toArray(),base)
      assert.deepEqual([0,100,c.length*.6,c.length].map(d=>c.heightAt(c.center(d),d)),p)
      a.setDecorDetail(0);assert.ok(!v.visible&&!a.ranges.visible)
      a.setDecorDetail(2);assert.equal(a.grandValley,v)
      let disposed=false
      v.geometry.addEventListener('dispose',()=>disposed=true)
      a.dispose()
      assert.ok(disposed)
    }finally{
      if(a.root.parent)a.dispose()
    }
  }
})

test('existing alpine storm optics do not get a competing valley or cloud bank',()=>{
  for(const n of [0,4,12,mountains.length-1]){
    const c=makeCourse(n,0,{},'free',{hour:1,sky:6}),s=new Scene()
    const a=new Atmosphere(s,c,assets,'ultra')
    try{
      a.setDecorDetail(2)
      assert.ok(!a.grandValley)
      assert.equal(a.grandCloud.summitCloud.value.z,0)
      assert.equal(a.ranges.children.length,2)
    }finally{a.dispose()}
  }
})
