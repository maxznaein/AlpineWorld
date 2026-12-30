import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse} from '../src/trails.js'
import {scuffed,crustShader} from '../src/snow-crust.js'
import {PowderShade} from '../src/snow-shade.js'
import {SnowField,snowDetail,sunVector,lightSets} from '../src/alpine.js'

const day=(hour,sky)=>({hour,sky})
// What the graphics card is given at one level: the lines the defines leave in.
export function compiled(src,level){
  const out=[],open=[]
  for(const line of src.split('\n')){
    const m=/^\s*#(if|else|endif)\b(.*)$/.exec(line)
    if(m){
      const ours=/^\s*SNOW_DETAIL\s*>\s*(\d)\s*$/.exec(m[2])
      if(m[1]==='if')open.push(ours?level>+ours[1]:null)
      const top=open.length-1
      if(m[1]==='else'&&open[top]!==null)open[top]=!open[top]
      // Conditions on anything else are left for the compiler.
      if(open[top]===null&&open.every(v=>v!==false))out.push(line)
      if(m[1]==='endif')open.pop()
    }else if(open.every(v=>v!==false))out.push(line)
  }
  assert.equal(open.length,0)
  return out.join('\n')
}
const assets=()=>{
  const tex=()=>{const t=new T.Texture();t.userData.shared=true;t.anisotropy=4;return t}
  return {noise:tex(),sastrugi:tex(),cutSnow:tex()}
}
const fragment=field=>{
  const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <color_fragment>#include <normal_fragment_maps>#include <aomap_fragment>#include <opaque_fragment>'}
  field.material.onBeforeCompile(shader)
  return shader
}
const count=(text,word)=>text.split(word).length-1

test('a run is scuffed by the people who have skied it and wiped clean by the groomer and by new snow',()=>{
  const free=h=>scuffed(makeCourse(0,1,{},'free',h==null?null:day(h,0)))
  assert.ok(free(0)<.1,'fresh corduroy at first chair')
  assert.ok(free(0)<free(1)&&free(1)<free(2)&&free(2)<=free(3)&&free(3)<=free(4),'worse every hour')
  assert.ok(free(3)>.95&&free(null)>.7,'a busy afternoon and the signature free ride are well worn')
  const race=h=>scuffed(makeCourse(0,0,{},'race',day(h,0)))
  assert.ok(race(1)<.15&&race(3)<.35&&race(3)>race(1),'a race lane is closed to the public')
  assert.ok(race(3)<free(3)*.4)
  assert.ok(scuffed(makeCourse(0,1,{},'free',day(2,2)))<.25,'it is snowing')
  assert.ok(scuffed(makeCourse(3,3,{},'free'))<.05,'deep untouched powder on Asahi')
  assert.ok(scuffed(makeCourse(3,1,{},'free'))<.12)
  for(let n=0;n<9;n++)for(const mode of ['race','free','bumps','park','glade','cross'])for(const d of [null,day(0,0),day(4,3),day(2,2)]){
    const v=scuffed(makeCourse(n,n%5,{},mode,d))
    assert.ok(v>=0&&v<=1.15)
  }
})
test('the snow shader reads nothing new at lite and a counted few above it',()=>{
  const field=new SnowField(new T.Scene(),makeCourse(0,1,{},'free'),assets())
  const src=fragment(field).fragmentShader
  const lite=compiled(src,0),std=compiled(src,1),full=compiled(src,2)
  assert.equal(count(lite,'texture2D('),4,'lite reads three maps, and a fourth on rock alone')
  for(const word of ['cutSnow','powderShadow','powderRect','sprayShade','scuff','airborne','pineScatter','driftGradient'])assert.equal(count(lite,word),0,'lite has no '+word)
  // Standard: five of grain and drift, one of crumbs by your feet alone, one on rock, two of carved snow inside cutSurface, one of the plume's map inside sprayShade.
  assert.equal(count(std,'texture2D('),10)
  assert.equal(count(std,'texture2D(cutSnow'),2)
  assert.equal(count(std,'texture2D(powderShadow'),1)
  const body=text=>text.slice(text.indexOf('vec2 at=vec2(vCoord.x,-vCoord.z);'))
  assert.equal(count(body(std),'cutSurface('),1)
  assert.equal(count(body(std),'sprayShade('),1,'one read of the plume map at standard')
  assert.equal(count(body(std),'driftGradient('),0)
  assert.equal(count(body(full),'sprayShade('),1)
  assert.equal(count(body(full),'driftGradient('),1,'full rounds the banks with four more')
  assert.equal(count(crustShader,'texture2D('),2)
  // The old litter flecks made way for the twigs: one or the other, never both.
  assert.equal(count(src,'cellHash(twig)'),0)
  assert.equal(count(body(std),'pineScatter('),1)
  field.dispose()
})
test('the plume shade map lives with the snow field and only above lite',()=>{
  const a=assets(),c=makeCourse(0,1,{},'free'),field=new SnowField(new T.Scene(),c,a)
  const u=fragment(field).uniforms
  assert.ok(field.powderShade instanceof PowderShade)
  assert.equal(u.powderRect.value,field.powderShade.uv)
  assert.equal(u.powderShadow.value,field.powderShade.texture)
  assert.equal(u.cutSnow.value,a.cutSnow)
  assert.equal(u.scuff.value,scuffed(c))
  for(const f of ['begin','cast','splat','finish','clear'])assert.equal(typeof field.powderShade[f],'function')
  let gone=0,cut=0
  const first=field.powderShade
  first.texture.addEventListener('dispose',()=>gone++)
  a.cutSnow.addEventListener('dispose',()=>cut++)
  field.setDetail(2)
  assert.equal(field.powderShade,first,'standard to full keeps the same map')
  field.setDetail(0)
  assert.equal(field.powderShade,null)
  assert.equal(gone,1);assert.equal(cut,1,'and the carved-snow map leaves the graphics card')
  assert.equal(u.powderShadow.value,null);assert.equal(u.powderRect.value.w,0)
  assert.equal(a.cutSnow.anisotropy,1)
  field.setDetail(0)
  assert.equal(cut,1)
  // Back up: a new map, in the same holders the compiled program already has.
  field.setDetail(1)
  const second=field.powderShade
  assert.ok(second&&second!==first)
  assert.equal(u.powderRect.value,second.uv);assert.equal(u.powderShadow.value,second.texture)
  assert.equal(a.cutSnow.anisotropy,2,'half the filtering of the grain at standard')
  assert.equal(a.noise.anisotropy,4)
  field.setDetail(2)
  assert.equal(a.cutSnow.anisotropy,4);assert.equal(field.powderShade,second)
  second.texture.addEventListener('dispose',()=>gone++)
  field.dispose()
  assert.equal(gone,2);assert.equal(field.powderShade,null)
  // A field made without the carved-snow map (old callers) still works.
  const bare=new SnowField(new T.Scene(),c,{noise:a.noise,sastrugi:a.sastrugi})
  bare.setDetail(0);bare.setDetail(1);bare.dispose()
})
test('the plume shade is cast away from the sun the sky draws',()=>{
  for(const [n,d] of [[0,null],[0,day(3,0)],[0,day(0,0)],[3,null],[5,null]]){
    const c=makeCourse(n,1,{},'free',d),set=c.m.light||lightSets[c.m.weather],sun=sunVector(c)
    assert.ok(Math.abs(sun.length()-1)<1e-9&&sun.y>0)
    assert.equal(Math.sign(sun.x),Math.sign(Math.sin(set[8]*Math.PI/180)))
    assert.ok(sun.z<0,'the sun stands down the valley')
    const field=new SnowField(new T.Scene(),c,assets()),s=field.powderShade
    assert.equal(Math.sign(s.dx),-Math.sign(sun.x));assert.ok(s.dd<0,'so shadows fall back up the hill')
    field.dispose()
  }
})
test('splats land where the shader looks for them',()=>{
  const s=new PowderShade(new T.Vector3(.4,.3,-.86).normalize(),.22),N=160,span=8.8
  // The shader's own arithmetic: uv=at*rect.z+rect.xy, then the texel under it.
  const read=(x,d,ch)=>{
    const u=x*s.uv.z+s.uv.x,v=d*s.uv.z+s.uv.y
    if(u<0||u>=1||v<0||v>=1)return -1
    return s.data[(Math.floor(v*N)*N+Math.floor(u*N))*4+ch]
  }
  const r={x:12.3,d:431.7}
  assert.equal(s.uv.w,0)
  s.begin(r)
  assert.equal(s.uv.w,0,'nothing to read until something is painted')
  const v0=s.texture.version
  s.finish()
  assert.equal(s.texture.version,v0,'and nothing uploaded');assert.equal(s.uv.w,0)
  // The patch is centred a little behind the rider, where the plume hangs.
  assert.ok(read(r.x,r.d-1.8,0)===0&&read(r.x+span*.49,r.d-1.8,0)===0&&read(r.x+span*.52,r.d-1.8,0)===-1)
  s.splat(r.x+1,r.d-2,.3,120,2)
  assert.ok(read(r.x+1,r.d-2,2)>100,'the middle of a bank')
  assert.equal(read(r.x+1,r.d-2,0),0);assert.equal(read(r.x+1,r.d-2,3),0)
  assert.equal(read(r.x+1.4,r.d-2,2),0,'nothing outside its radius')
  assert.ok(read(r.x+1.15,r.d-2,2)<read(r.x+1,r.d-2,2))
  for(let i=0;i<40;i++)s.splat(r.x+1,r.d-2,.3,120,2)
  assert.ok(read(r.x+1,r.d-2,2)<=255&&read(r.x+1,r.d-2,2)>240,'piles up and stops at full')
  // A tuft a metre up: contact shade under it, sun shade thrown along the ground.
  const p={x:r.x-1,y:101,z:-(r.d-3),ground:100}
  s.cast(p,.5,.8)
  assert.ok(read(p.x,-p.z,0)>0)
  assert.ok(read(p.x+s.dx,-p.z+s.dd,1)>read(p.x,-p.z,1),'the sun shadow is displaced')
  assert.ok(read(p.x+s.dx,-p.z+s.dd,1)>read(p.x-s.dx,-p.z-s.dd,1))
  s.cast(p,.5,.01)
  s.finish()
  assert.ok(s.texture.version>v0);assert.equal(s.uv.w,1)
  s.splat(r.x+90,r.d,.3,120,2)
  s.clear()
  assert.equal(s.uv.w,0)
  s.begin({x:-300,d:20})
  assert.equal(read(-300,18.2,2),0,'a new frame starts clean')
  s.dispose()
})
test('every level keeps its defines and the field cleans up after several mountains',()=>{
  assert.deepEqual([0,1,2].map(l=>snowDetail(l).SNOW_DETAIL),[0,1,2])
  const a=assets(),scene=new T.Scene()
  let live=0
  for(let i=0;i<5;i++){
    const field=new SnowField(scene,makeCourse(i,i%5,{},i%2?'free':'race'),a)
    field.setDetail(i%3)
    if(field.powderShade){live++;field.powderShade.texture.addEventListener('dispose',()=>live--)}
    field.dispose()
  }
  assert.equal(live,0)
  assert.equal(scene.children.length,0)
})
