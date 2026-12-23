import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {inflateRawSync} from 'node:zlib'
import {unpack,refine,shapeOf,fitted} from '../src/real-head.js'
import {hairGeometry} from '../src/real-hair.js'
import {wardrobe} from '../src/scenes.js'

const raw=inflateRawSync(readFileSync(new URL('../public/assets/heads.bin',import.meta.url))),h=unpack(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length))
const skinOf=name=>refine(h,shapeOf(h,name).at)

test('everybody dressed for the story has a head and hair of their own, and no two are alike',()=>{
  const ids=Object.keys(wardrobe).filter(id=>id!=='gamper'),seen=new Set
  for(const id of ids){
    assert.ok(h.names.includes(id)&&h.hairs.some(a=>a[0]===id),id)
    const {at,eyes}=shapeOf(h,id);assert.ok(at.every(Number.isFinite))
    assert.ok(eyes[0].x*eyes[1].x<0&&eyes.every(e=>e.z<-.05&&e.w>.01),`${id} looks along -z`)
    seen.add(at.join())
  }
  assert.equal(seen.size,ids.length)
})
test('a child grows by degrees into the next age',()=>{
  const a=shapeOf(h,'boy0').at,b=shapeOf(h,'boy1').at,m=shapeOf(h,'boy0','boy1',.5).at
  assert.ok(m.every((v,i)=>Math.abs(v-(a[i]+b[i])/2)<.01))
})
test('hair is sound for every hairdo, and stays inside a helmet and a hat',()=>{
  const skin=skinOf('girl2')
  for(const [name] of h.hairs.filter(a=>a[0].slice(0,5)!=='face-'))for(const cover of [null,'helmet','knit']){
    const g=hairGeometry(h,[name],skin,null,cover),p=g.attributes.position
    assert.ok(p.array.every(Number.isFinite)&&g.index.array.every(i=>i<p.count),name)
    if(cover){const top=cover==='helmet'?.131:.161;for(let i=0;i<p.count;i++)assert.ok(p.getY(i)<top+.008,`${name} in ${cover}`)}
  }
})
test('a grown hairdo lies on the skull of a child, not in it',()=>{
  const from=skinOf('girl2'),to=skinOf('girl0'),size=(p,i)=>Math.hypot(p[3*i],p[3*i+1]-.03,p[3*i+2])
  // How far the hair is outside the nearest skin, on average over the top of the head.
  const off=fit=>{
    const p=hairGeometry(h,['hair1'],to,fit).attributes.position;let sum=0,n=0
    for(let i=0;i<p.count;i+=37)if(p.getY(i)>.05){
      const [x,y,z]=[p.getX(i),p.getY(i),p.getZ(i)];let d=9,k=0
      for(let j=0;j<h.skin;j++){const e=Math.hypot(x-to[3*j],y-to[3*j+1],z-to[3*j+2]);if(e<d){d=e;k=j}}
      sum+=Math.abs(size([x,y,z],0)-size(to,k)-.004);n++
    }
    return sum/n
  }
  const plain=off(),fitting=off(fitted(h,from,to));assert.ok(fitting<.004&&fitting<plain,`${fitting} ${plain}`)
})
