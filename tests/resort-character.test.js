import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Atmosphere, SnowField, resortCharacter} from '../src/alpine.js'
import {mountains,makeCourse} from '../src/trails.js'

function fixture(c,fn){
  const scene=new T.Scene(),assets={}
  for(const k of ['noise','sastrugi','cutSnow','range'])assets[k]=new T.Texture()
  const field=new SnowField(scene,c,assets),sky=new Atmosphere(scene,c,assets,'high')
  try{fn(sky,field)}
  finally{field.dispose();sky.dispose();for(const a of Object.values(assets))a.dispose()}
}
const shader=mat=>{
  const s={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <color_fragment>#include <normal_fragment_maps>#include <aomap_fragment>#include <opaque_fragment>'}
  mat.onBeforeCompile(s);return s
}
test('two distant landforms use separately anchored depths, with no new low-tier draws or local shadow',()=>{
  const c=makeCourse(0,0,{},'free')
  fixture(c,(s,field)=>{
    const heights=[40,89,120].map(d=>c.heightAt(c.center(d),d)),solids=c.solids
    const terrain=field.sections[1].g.children[0].geometry
    const stable=new Float32Array(terrain.attributes.position.array)
    s.setDecorDetail(0)
    assert.equal(s.ranges,undefined,'ordinary mobile settings never allocate the distant layers')
    s.setDecorDetail(1)
    assert.equal(s.ranges.visible,true)
    const extent=mesh=>{
      const p=mesh.geometry.attributes.position
      let lo=Infinity,hi=0,top=-Infinity,bottom=Infinity
      for(let i=0;i<p.count;i++){
        const d=-p.getZ(i)-.53*c.length, r=Math.hypot(p.getX(i),d)
        lo=Math.min(lo,r);hi=Math.max(hi,r);top=Math.max(top,p.getY(i));bottom=Math.min(bottom,p.getY(i))
      }
      return {lo,hi,top,bottom}
    }
    assert.equal(s.ranges.children.length,2)
    const [far,near]=s.ranges.children,outer=extent(far),inner=extent(near)
    assert.ok(inner.lo>790&&outer.lo>1.35*inner.lo&&outer.hi>inner.hi)
    assert.ok(outer.top-outer.bottom>90&&inner.top-inner.bottom>90,'both are sculpted solids, not a flat image')
    assert.ok([far,near].every(m=>m.material.depthTest&&m.material.depthWrite&&!m.castShadow))
    assert.ok(far.renderOrder<near.renderOrder)
    s.update(9,{x:0,y:-27,d:235},true)
    s.update(12,{x:11,y:-70,d:418},true)
    assert.deepEqual(extent(near),inner,'moving the rider does not carry the landform with the camera')
    assert.deepEqual(terrain.attributes.position.array,stable)
    assert.equal(c.solids,solids)
    assert.deepEqual([40,89,120].map(d=>c.heightAt(c.center(d),d)),heights)
    s.setDecorDetail(0);assert.equal(s.ranges.visible,false)
    s.setDecorDetail(2);assert.equal(s.ranges.children[0],far,'quality changes reuse geometry')
  })
})

test('each resort has a distinct anchored landform, rock palette, lighting and canopy treatment',()=>{
  const c=makeCourse(0,0),patterns=new Set(),settings=Object.values(resortCharacter)
  for(const field of ['range','stone','joints','sun','air','forest']){
    assert.equal(new Set(settings.map(q=>JSON.stringify(q[field]))).size,mountains.length)
  }
  for(const {id} of mountains)fixture({...c,length:355,m:{...c.m,id}},s=>{
    // Hold seed, route and climate constant to check authored form, not the
    // selection of a different game seed or a different texture atlas.
    s.setDecorDetail(1)
    const y=s.ranges.children[1].geometry.attributes.position
    patterns.add(Array.from({length:15},(_,i)=>Math.round(y.getY(y.count/2+i*8))).join(','))
  })
  assert.equal(patterns.size,mountains.length)
})

test('the Vento upper-terminal change is a rock colour bound to the real wheel, not a change to snow',()=>{
  const vento=makeCourse(0,0)
  fixture(vento,(s,f)=>{
    assert.doesNotMatch(shader(f.material).fragmentShader,/float pad=smoothstep/)
    s.setDecorDetail(2)
    const sh=shader(f.material),source=sh.fragmentShader,at=source.indexOf('if(upperRock.w>0.')
    assert.ok(at>source.indexOf('vec3 snow='))
    const local=source.slice(at,source.indexOf('// Dead grass',at))
    assert.match(local,/rock=mix\(rock,cut,pad/)
    assert.doesNotMatch(local,/rockMask\s*=|\bsnow\s*=|transformed/)
    assert.deepEqual(sh.uniforms.upperRock.value.toArray(),[vento.lift.T.x,vento.lift.T.d,vento.lift.ox,vento.lift.od])
  })
  fixture(makeCourse(3,0),(s,f)=>{
    s.setDecorDetail(2)
    assert.equal(shader(f.material).uniforms.upperRock.value.w,-1,'other resorts cannot enter the terminal material branch')
  })
})
