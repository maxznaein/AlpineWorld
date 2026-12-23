import test from 'node:test'
import assert from 'node:assert/strict'
import {Atmosphere,SnowField} from '../src/alpine.js'
import {makeCourse} from '../src/trails.js'
import {Scene,Texture,Raycaster,Vector3} from 'three'
import {dryScreen,cliffBreaks} from '../src/fracture-outcrop.js'
import {rockForm,rockMaterial,stones} from '../src/rock-forms.js'

test('fallen wedges keep the original boulder intact and inside its collision footprint',()=>{
  const s={x:3,y:3,z:5,r:2,scale:[1,.8,1.2],tilt:0,axis:1,box:{min:[1,1.5,3],max:[5,4.5,7]}}
  const g=(x,z)=>2.6+.07*(x-3)-.13*(z-5)
  const base=rockForm(s,6,stones.cairn,g),near=rockForm(s,6,stones.cairn,g,true)
  assert.deepEqual(near,rockForm(s,6,stones.cairn,g,true),'stable camera-independent debris')
  for(const attr of ['P','N','Q','E','I'])assert.deepEqual(near[attr].slice(0,base[attr].length),base[attr])
  assert.equal((near.I.length-base.I.length)/3,39,'three 13-triangle broken wedges')
  for(let i=base.P.length;i<near.P.length;i+=3){
    const [x,y,z]=near.P.slice(i,i+3)
    assert.ok(x>=s.box.min[0]&&x<=s.box.max[0]&&z>=s.box.min[2]&&z<=s.box.max[2]&&y<=s.box.max[1])
    assert.ok(y>g(x,z)-.05&&y<g(x,z)+.6,'rests on sloping ground')
    const n=near.N.slice(i,i+3);assert.ok(Math.abs(Math.hypot(...n)-1)<1e-6)
  }
  assert.deepEqual(rockForm({...s,r:.95},5,stones.isvel,g,true),rockForm({...s,r:.95},5,stones.isvel,g),'no chips on small rocks')
})
test('near terrain joints and shelf snow stay off the piste, cheaper rungs and touch devices',()=>{
  assert.equal(dryScreen({matchMedia:()=>({matches:true})}),false)
  assert.equal(dryScreen({navigator:{maxTouchPoints:5},matchMedia:()=>({matches:false})}),false)
  const scene=new Scene(),c=makeCourse(7,7),maps=Object.fromEntries(['noise','sastrugi','cutSnow','range'].map(k=>[k,new Texture()]))
  const field=new SnowField(scene,c,maps),sky=new Atmosphere(scene,c,maps,'ultra')
  const source=()=>{const s={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <color_fragment>'};field.material.onBeforeCompile(s);return s.fragmentShader}
  try{
    const low=source();assert.doesNotMatch(low,/beddingBreak/)
    for(const tier of [1,2]){sky.setDecorDetail(tier);assert.ok(source().includes(cliffBreaks))}
    const oldMedia=Object.getOwnPropertyDescriptor(globalThis,'matchMedia')
    Object.defineProperty(globalThis,'matchMedia',{configurable:true,value:()=>({matches:true})})
    try{
      assert.doesNotMatch(source(),/beddingBreak/,'a forced Ultra touch device keeps its existing terrain shader')
      const mat=rockMaterial(c,0xffffff),s={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <color_fragment>'}
      try{mat.onBeforeCompile(s);assert.doesNotMatch(s.fragmentShader,/beddingBreak/)}finally{mat.dispose()}
    }finally{if(oldMedia)Object.defineProperty(globalThis,'matchMedia',oldMedia);else delete globalThis.matchMedia}
    sky.setDecorDetail(0);assert.equal(source(),low)
    assert.match(cliffBreaks,/border>12\..*towLane<\.01.*rockMask>\.015/)
    assert.doesNotMatch(cliffBreaks,/\bsnow\s*[+*\-]?=/)
  }finally{field.dispose();sky.dispose();Object.values(maps).forEach(t=>t.dispose())}
})
test('Cairn slabs are one render-only ridge batch, attached outside the ski corridor',()=>{
  const scene=new Scene(),c=makeCourse(7,7),maps=Object.fromEntries(['noise','sastrugi','cutSnow','range'].map(k=>[k,new Texture()]))
  const field=new SnowField(scene,c,maps),sky=new Atmosphere(scene,c,maps,'ultra')
  const solids=c.solids,heights=[-8,0,8].map(offset=>c.heightAt(c.center(1618)+offset,1618))
  try{
    sky.setDecorDetail(2);field.update(1618)
    let carved=0,buried=0
    const ray=new Raycaster()
    const q=field.sections.find(q=>q.d<=1618&&q.d+90>1618),g=q.ridge.geometry,a=g.attributes
    assert.equal(q.g.children.length,2);assert.equal(q.ridge.material,field.material)
    for(const i of g.index.array)if(a.cond.getX(i)<-.5){
      carved++
      const x=a.position.getX(i),y=a.position.getY(i),z=a.position.getZ(i)
      assert.ok(Math.abs(x-c.center(-z))-c.half(-z)>=58.49)
      if(carved%17===1){
        ray.set(new Vector3(x,y+25,z),new Vector3(0,-1,0))
        const rock=ray.intersectObject(q.ridge,false).find(hit=>a.cond.getX(hit.face.a)>=0)
        assert.ok(rock,'there is parent terrain directly beneath the plate')
        const height=y-rock.point.y;assert.ok(height>=-.12&&height<=1.53,'shallow cover, not a floating block')
        if(height<0)buried++
      }
      const {center,radius}=g.boundingSphere
      assert.ok(Math.hypot(x-center.x,y-center.y,z-center.z)<=radius+.001)
    }
    assert.ok(buried>0,'the bottom edge is anchored beneath the ridge')
    assert.ok(carved>100&&carved<2500,'modest local triangle budget')
    assert.strictEqual(c.solids,solids)
    assert.deepEqual([-8,0,8].map(offset=>c.heightAt(c.center(1618)+offset,1618)),heights)
    sky.setDecorDetail(0);assert.equal(q.ridge.visible,false)
  }finally{field.dispose();sky.dispose();Object.values(maps).forEach(t=>t.dispose())}
})
