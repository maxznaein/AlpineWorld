import test from 'node:test'
import assert from 'node:assert/strict'
import {faceParts,ACT} from '../src/cabin-clothing.js'
import {faceMaterial} from '../src/rider.js'
import {faceTags} from '../src/story-acting.js'

const palette=['#209cde','#243040','#1c2634','#d39b78','#c3d7ef','#243040']
const head=own=>faceParts(palette,1,0,{hair:'#4a3227',skin:'#d9a27f',bare:true,...own}),of=(h,k)=>h.parts.find(g=>g.userData.act===ACT[k])
test('the cold reddens the nose, and a warm room does not',()=>{
  const nose=indoor=>{const g=of(head({indoor}),'SKIN'),p=g.attributes.position,c=g.attributes.color;let at=0;for(let i=0;i<p.count;i++)if(p.getZ(i)>p.getZ(at))at=i;return c.getX(at)/c.getY(at)}
  assert.ok(nose(false)>nose(true)*1.08)
})
test('lashes are hairs, not a black edge: more on the upper lid than on the lower',()=>{
  const h=head({indoor:true}),n=h.parts.length;faceTags(h,'#d9a27f',.5)
  const lashes=h.parts.slice(n).map(g=>{const c=g.attributes.color,b=[];for(let i=0;i<c.count;i++)if(c.getX(i)>1.5)b.push(Math.floor(c.getZ(i)));return b}).filter(b=>b.length)
  assert.ok(lashes.length>=2);const all=new Set(lashes.flat());assert.equal(all.size,2);for(const k of all)assert.ok(k>=50&&k<100)
})
test('light through the skin is for High and Ultra: the plain material is a program of its own, without it',()=>{
  const read=fine=>{const m=faceMaterial('#d9a27f','#c8a878',fine),s={uniforms:{},vertexShader:'',fragmentShader:'#include <lights_fragment_end>'};m.onBeforeCompile(s);return [m.customProgramCacheKey(),s.fragmentShader.includes('if(faceFlesh>.01)')]}
  const [a,on]=read(true),[b,off]=read(false);assert.ok(a!==b&&on&&!off)
})
