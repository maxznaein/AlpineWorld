import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse} from '../src/trails.js'
import {SnowField,bindForestWell} from '../src/alpine.js'
import {propsOf} from '../src/scenery.js'
import {colliders} from '../src/solids.js'
import {solidsOf} from '../src/signage.js'

test('premium bank deposit relief comes from the existing downwind rock and tree poses; lower terrain is identical',()=>{
  const c=makeCourse(0,0,{},'free',{hour:2,sky:0}),scene=new T.Scene()
  const maps=Object.fromEntries(['noise','sastrugi','cutSnow'].map(k=>[k,new T.Texture()]))
  c.solids=colliders(c,propsOf(c),solidsOf(c))
  const unchanged=JSON.stringify(c.solids),before=Object.fromEntries(Object.entries(c.solids).slice(-2))
  const w=new SnowField(scene,c,maps)
  const shader=()=>{
    const s={uniforms:{},vertexShader:'#include <begin_vertex>',
      fragmentShader:'#include <color_fragment>\n#include <normal_fragment_maps>\n#include <aomap_fragment>\n#include <opaque_fragment>'}
    w.material.onBeforeCompile(s)
    return s
  }
  try{
    w.update(200);const lite=shader();assert.doesNotMatch(lite.fragmentShader,/bankPowder/)
    assert.equal(w.bankPowder,undefined)
    w.setNearPeaks(true)
    const oldGeo=w.sections.map(q=>q.g.children[0].geometry)
    const [x,d]=[c.wind.dx,-c.wind.dz]
    for(const kind of ['rock','tree']){
      const real=c.solids.filter(o=>o.kind===kind&&o.d>90&&o.d<c.length-90&&o.h>.5&&o.R>.42&&
        Math.abs(o.x-c.center(o.d))-c.half(o.d)>2.5)
      assert.ok(real.length>4,'multiple actual visual source props')
      const source=real.find(o=>{
        const ca=Math.cos(o.a),sa=Math.sin(o.a)
        const front=o.rr+Math.abs(x*ca+d*sa)*o.ex+Math.abs(x*sa-d*ca)*o.ez
        const length=Math.max(1.25,Math.min(4.8,.96+1.15*front+(kind==='rock'?.32:.089)*o.h))
        const head=Math.max(.18,Math.min(2.45,front*.56))
        const go=head+.29*length
        w.update(o.d)
        const {data,rect,texture}=w.bankPowder
        const R=texture.image
        const sample=(xx,dd)=>data[Math.floor((dd-rect.y)*rect.w*R.height)*R.width+Math.floor((xx-rect.x)*rect.z*R.width)]
        return sample(o.x+x*go,o.d+d*go)>70&&
          sample(o.x-x*(front+.25),o.d-d*(front+.25))<15
      })
      assert.ok(source,'the selected '+kind+' creates a lee deposit, not a circular halo')
    }
    const well=new T.Texture(),rect=new T.Vector4(.0,.0,1.,1.)
    bindForestWell(scene,well,rect)
    const s=shader()
    assert.equal(s.uniforms.treeWellMap.value,well);assert.equal(s.uniforms.treeWellRect.value,rect)
    assert.equal(s.uniforms.bankPowderAtlas.value,w.bankPowder.texture)
    assert.match(s.fragmentShader,/border>1\.18&&towLane<\.10/)
    assert.match(s.fragmentShader,/sunOnSnow=max\(vec3\(0\.\),sunOnSnow-skyFill\)/)
    assert.deepEqual(w.sections.map(q=>q.g.children[0].geometry),oldGeo)
    assert.equal(JSON.stringify(c.solids),unchanged)
    assert.deepEqual(Object.fromEntries(Object.entries(c.solids).slice(-2)),before)
    w.setNearPeaks(false)
    assert.equal(w.bankPowder,null);assert.equal(shader().fragmentShader,lite.fragmentShader)
    assert.equal(shader().uniforms.bankPowderAtlas,undefined)
    well.dispose()
  }finally{
    w.dispose()
    for(const m of Object.values(maps))m.dispose()
  }
})
