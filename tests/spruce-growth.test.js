import test from 'node:test'
import assert from 'node:assert/strict'
import {random} from '../src/trails.js'
import {spruceGrowth} from '../src/spruce-growth.js'
import {crownForm} from '../src/tree-forms.js'
import {Forest} from '../src/forest.js'
import {makeCourse} from '../src/trails.js'
import {Scene,Texture} from 'three'

test('spruces carry missing or shortened arms, uneven ages, branch pitches and uneven snow',()=>{
  const layouts=[]
  for(let t=0;t<4;t++){
    const make=()=>{const arms=[];spruceGrowth(t,.16,.93,1,.86,1.5,random(1901+t),(...p)=>arms.push(p));return arms}
    const a=make(),pitch=a.map(p=>p[3]),layers=a.filter(v=>v[0]>.23&&v[0]<.70)
    assert.deepEqual(a,make());assert.ok(a.length>40&&a.length<145)
    assert.ok(layers.some(v=>v[2]<.055)&&layers.some(v=>v[2]>.13),'stubs and complete lower branches')
    assert.ok(Math.min(...pitch)<-.08&&Math.max(...pitch)>.55)
    assert.ok(new Set(a.map(v=>v[4])).size>=3)
    const sorted=a.map(v=>v[0]).sort((a,b)=>a-b),gaps=sorted.slice(1).map((v,i)=>v-sorted[i])
    assert.ok(Math.max(...gaps)>.026&&Math.min(...gaps)<.003)
    layouts.push(JSON.stringify(a))
    const g=crownForm(t);assert.ok(g.index.count/3<=[1650,1440,1818,1290][t]);g.dispose()
  }
  assert.equal(new Set(layouts).size,4)
})
test('Cairn cards, crowns and trunks share wind shaping only in premium colour and depth passes',()=>{
  const a={spruce:new Texture(),boughs:new Texture()},c=makeCourse(7,10,{},'free'),f=new Forest(new Scene(),c,a)
  const compile=m=>{const s={uniforms:{},vertexShader:'#include <uv_vertex>\n#include <begin_vertex>\n#include <project_vertex>',fragmentShader:'#include <map_fragment>\n#include <color_fragment>\n#include <alphatest_fragment>'};m.onBeforeCompile(s);return s.vertexShader}
  try{
    const plan=f.sections.flatMap(s=>s.trees),pre=JSON.stringify(plan),stock=f.boughs.map(o=>o.geometry)
    assert.doesNotMatch(compile(f.boughMaterial),/spruceProfile/)
    f.setDecorDetail(2);f.update(5,20,'ultra')
    for(const m of [f.stem.material,f.stemDepth,f.boughs[0].material,f.crownDepth,f.cardDepth,f.groveMaterial])assert.ok((compile(m).match(/spruceProfile\(/g)||[]).length===2)
    f.setDecorDetail(0);assert.deepEqual(f.boughs.map(o=>o.geometry),stock);assert.equal(JSON.stringify(plan),pre)
    assert.doesNotMatch(compile(f.cardMaterial),/spruceProfile/)
  }finally{f.dispose();a.spruce.dispose();a.boughs.dispose()}
})
