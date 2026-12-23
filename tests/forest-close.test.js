import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Forest,plantings,bare} from '../src/forest.js'
import {crownBudget,crownForm,leaderHeight} from '../src/tree-forms.js'
import {SnowField} from '../src/alpine.js'
import {makeCourse} from '../src/trails.js'

test('closed snow forms replace rather than add to a crown’s original index budget',()=>{
  for(let i=0;i<4;i++){
    const g=crownForm(i)
    try{
      assert.ok(g.index.count/3<=crownBudget[i])
      const cap=g.attributes.treeSurface.array,index=g.index.array
      assert.ok(cap.filter(x=>x===1).length>=100)
      const edges=new Map()
      for(let j=0;j<index.length;j+=3){
        const f=[index[j],index[j+1],index[j+2]]
        if(!cap[f[0]]){assert.ok(f.every(k=>cap[k]===0));continue}
        assert.ok(f.every(k=>cap[k]===1))
        for(let k=0;k<3;k++){
          const a=f[k],b=f[(k+1)%3],e=a>b?[b,a].join(':'):[a,b].join(':')
          edges.set(e,(edges.get(e)||0)+1)
        }
      }
      assert.ok([...edges.values()].every(n=>n===2),'solid snow packets have closed sides and ends')
    }finally{g.dispose()}
  }
  assert.ok(leaderHeight[3]+.08<leaderHeight[0],'the broken silhouette differs from its unbroken neighbor')
})

test('only the existing premium SnowField receives the local off-piste well map',()=>{
  const c=makeCourse(0,0,{},'free'),scene=new T.Scene()
  const assets=Object.fromEntries(['spruce','boughs','noise','sastrugi','cutSnow'].map(k=>[k,new T.Texture()]))
  for(const t of Object.values(assets))t.userData.shared=true
  const field=new SnowField(scene,c,assets),forest=new Forest(scene,c,assets)
  const compile=()=>{const s={uniforms:{},vertexShader:'#include <begin_vertex>',
    fragmentShader:'#include <color_fragment>\n#include <normal_fragment_maps>\n#include <opaque_fragment>'};field.material.onBeforeCompile(s);return s}
  try{
    assert.deepEqual(plantings(c),forest.sections.flatMap(q=>q.trees))
    const attachments=forest.root.children.slice(),low=compile()
    assert.doesNotMatch(low.fragmentShader,/treeWellMap/)
    assert.equal(forest.well,undefined)
    const d=182;field.update(d);field.setNearPeaks(true);forest.setDecorDetail(2);forest.update(0,d,'ultra')
    const {well}=forest
    assert.deepEqual(forest.root.children,attachments)
    const shader=compile()
    assert.equal(shader.uniforms.treeWellMap.value,well.texture)
    assert.match(shader.fragmentShader,/border>2\.14&&towLane<\.075/)
    const {x:left,y:start,z:iz,w:id}=well.rect, {width,height}=well.texture.image
    const record=forest.sections.flatMap(q=>q.trees).find(t=>!bare(t.tx)&&!t.solid&&t.h>3&&
      Math.abs(t.d-d)<5&&Math.abs(t.x-c.center(t.d))-c.half(t.d)>3.25&&
      (t.x-left)*iz>.04&&(t.x-left)*iz<.96)
    assert.ok(record,'a real rooted off-piste tree is in the local atlas')
    const X=Math.floor((record.x-left)*iz*width),Y=Math.floor((record.d-start)*id*height)
    assert.ok(well.pixels[Y*width+X]<51,'the dark basin is centered on the planted trunk')
    forest.setDecorDetail(0);field.setNearPeaks(false)
    const restored=compile()
    assert.equal(restored.fragmentShader,low.fragmentShader)
    assert.equal(restored.uniforms.treeWellMap,undefined)
    assert.equal(forest.well,null)
    assert.deepEqual(plantings(c),forest.sections.flatMap(q=>q.trees))
  }finally{
    forest.dispose();field.dispose()
    for(const t of Object.values(assets))t.dispose()
  }
})
