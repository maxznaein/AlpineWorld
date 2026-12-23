import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Texture} from 'three'
import {Atmosphere,SnowField} from '../src/alpine.js'
import {makeCourse} from '../src/trails.js'

test('premium ridge incisions stay in old bounds and out of the SnowField join',()=>{
  const assets=Object.fromEntries(['range','noise','sastrugi','cutSnow'].map(k=>[k,new Texture()]))
  assets.range.image={width:64,height:32}
  const compiled=mat=>{
    const x={uniforms:{},vertexShader:'#include <begin_vertex>',
      fragmentShader:'#include <color_fragment>\n#include <normal_fragment_maps>\n#include <opaque_fragment>\n#include <fog_fragment>'}
    mat.onBeforeCompile(x)
    return x.fragmentShader
  }
  try{
    for(const mountain of [0,3,6]){
      const course=makeCourse(mountain,0,{},'free',{hour:1,sky:0}),scene=new Scene()
      const field=new SnowField(scene,course,assets),sky=new Atmosphere(scene,course,assets,'ultra')
      try{
        field.update(300)
        const g=field.sections.find(q=>q.d<300&&q.d+90>=300)
        const base=g.g.children[0],positions=base.geometry.attributes.position,index=base.geometry.index
        const courseY=course.heightAt(course.center(302),302),physics=course.solids
        sky.setDecorDetail(0)
        assert.equal(g.ridge,undefined)
        assert.doesNotMatch(compiled(field.material),/float exposedFog=/)
        sky.setDecorDetail(2)
        assert.equal(sky.ranges.children.length,2)
        for(const r of sky.ranges.children){
          assert.equal(r.material.uniforms.rangeRidgeMid.value,.53*course.length)
          assert.equal(r.geometry.attributes.position.count,288*11)
          assert.equal(r.geometry.index.count,288*10*6)
        }
        field.update(300)
        const ridge=g.ridge,geo=ridge.geometry,pos=geo.attributes.position,uv=geo.attributes.uv,stockBound=geo.boundingSphere
        assert.ok(ridge&&geo.index.count>9000)
        const span=base.geometry.attributes.uv,cast=base.geometry.attributes.normal
        const rows=102,cols=positions.count/(rows+1)
        const sideSize=pos.count/2,outer=-span.getX(0)-span.getY(0)
        for(let i=0;i<pos.count;i++){
          const distance=Math.hypot(pos.getX(i)-stockBound.center.x,pos.getY(i)-stockBound.center.y,pos.getZ(i)-stockBound.center.z)
          assert.ok(distance<=stockBound.radius+.005)
          if(i%(sideSize)<rows+1){
            const j=i%sideSize,k=j*cols+(i<sideSize?0:cols-1)
            assert.ok(Math.abs(Math.abs(uv.getX(i))-uv.getY(i)-outer)<.001)
            assert.deepEqual([pos.getX(i),pos.getY(i),pos.getZ(i)],[positions.getX(k),positions.getY(k),positions.getZ(k)])
            const n=geo.attributes.normal
            assert.deepEqual([n.getX(i),n.getY(i),n.getZ(i)],[cast.getX(k),cast.getY(k),cast.getZ(k)])
          }
        }
        assert.equal(base.geometry.attributes.position,positions)
        assert.equal(base.geometry.index,index)
        assert.equal(course.heightAt(course.center(302),302),courseY)
        assert.equal(course.solids,physics)
        assert.match(compiled(field.material),/if\(border>58\.5&&towLane<\.950\)/)
        sky.setDecorDetail(0)
        assert.equal(ridge.visible,false)
        assert.doesNotMatch(compiled(field.material),/float exposedFog=/)
      }finally{field.dispose();sky.dispose()}
    }
  }finally{for(const t of Object.values(assets))t.dispose()}
})
