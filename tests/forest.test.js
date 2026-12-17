import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {makeCourse,mountains} from '../src/trails.js'
import {Forest,species,bare,LARCH,SNAG} from '../src/forest.js'

// Canvas textures are painted in a browser; here a do-nothing 2D context is enough.
const ctx=new Proxy({},{get:(o,k)=>k.startsWith('create')?()=>({addColorStop(){}}):k==='measureText'?()=>({width:1}):()=>{},set:()=>true})
const withDocument=async f=>{
  const had=globalThis.document
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  try{return await f()}finally{globalThis.document=had}
}
const assets=()=>{const t=()=>{const x=new T.Texture();x.userData.shared=true;return x};return {spruce:t(),boughs:t()}}

test('a dry sunny forest stands dark, a snowy one laden; larch only where it grows',()=>{
  const count=(m,f)=>{let n=0;for(let i=0;i<400;i++)if(f(species(makeCourse(m,0),(i%20)/20,((i*7)%20)/20+.01,1,0)))n++;return n/400}
  // Vento has 19 cm of old snow in the sun: most firs have shed theirs.
  assert.ok(count(0,tx=>[0,4,6].includes(tx))<.3,'few laden firs on Vento')
  assert.ok(count(3,tx=>[0,4,6].includes(tx))>.5,'most firs laden in Asahi snowfall')
  assert.ok(count(0,tx=>tx===LARCH)>.05,'larch on Vento')
  for(const m of [5,8])assert.equal(count(m,tx=>tx===LARCH),0,mountains[m].id+' has no larch')
  // Snags gather toward the tree line.
  const c=makeCourse(1,0),snags=e=>Array.from({length:200},(_,i)=>species(c,.5,i/200,2,e)).filter(t=>t===SNAG).length
  assert.ok(snags(1)>snags(0))
})
test('bare trees stay cards: no needled crown grows out of a larch or a snag',()=>{
  for(const m of [0,1,3,4]){
    const c=makeCourse(m,0),f=new Forest(new T.Group(),c,assets())
    let larch=0,snag=0
    for(const sec of f.sections){
      for(const t of sec.trees){larch+=t.tx===LARCH;snag+=t.tx===SNAG}
      for(const t of sec.near)assert.ok(t.shape>=0&&t.shape<4)
      const nearTrees=sec.trees.filter(t=>t.near)
      assert.ok(nearTrees.every(t=>!bare(t.tx)),'near trees are needled')
    }
    assert.ok(snag>0,m+' has snags')
    if(m!==1)assert.ok(larch>0,m+' has larch')
    // Same course, same forest.
    const again=new Forest(new T.Group(),c,assets())
    assert.deepEqual(again.sections.map(s=>s.trees.map(t=>t.tx)),f.sections.map(s=>s.trees.map(t=>t.tx)))
    f.dispose();again.dispose()
  }
})
test('rocks keep their whole footprint off the piste on every run',async()=>{
  const {Scenery}=await import('../src/scenery.js')
  await withDocument(()=>{
    for(let m=0;m<mountains.length;m++)for(const r of [0,3]){
      const c=makeCourse(m,r),s=new Scenery(new T.Group(),c,assets())
      assert.ok(s.rocks.length>20)
      for(const k of s.rocks)assert.ok(Math.abs(k.x-c.center(k.d))-1.8*k.r>c.half(k.d)+1,`${m}/${r} rock at ${k.d.toFixed(0)} on the piste`)
      s.dispose()
    }
  })
})
test('figures are drawn with their stretch of run, and everything is disposed',async()=>{
  const {Scenery}=await import('../src/scenery.js')
  await withDocument(()=>{
    const c=makeCourse(0,0),root=new T.Group(),s=new Scenery(root,c,assets())
    const tris=o=>(o.geometry.index?o.geometry.index.count:o.geometry.attributes.position.count)/3
    // Only the trampled patches and the sign face stay in the always-drawn group.
    assert.ok(s.folk.children.every(o=>tris(o)<300),'no crowd in the always-drawn group')
    const drawn=d=>{
      s.update(d,true,1,'high')
      let n=0
      root.updateMatrixWorld()
      s.root.traverse(o=>{if(!o.isMesh||o.isInstancedMesh||o.geometry.attributes.bend)return;for(let p=o;p;p=p.parent)if(!p.visible)return;n+=tris(o)})
      return n
    }
    assert.ok(drawn(330)<36000,'mid-run scenery stays light: '+drawn(330))
    assert.ok(drawn(c.length-40)>drawn(330),'the finish crowd is there when you reach it')
    let live=0
    s.root.traverse(o=>{if(o.geometry){live++;o.geometry.addEventListener('dispose',()=>live--)}})
    s.dispose()
    assert.equal(live,0)
  })
})
test('a snow bank runs along the foot of a fence, ridge above the feet',async()=>{
  const {snowBank}=await import('../src/scenery.js')
  const {Parts}=await import('../src/mesh.js')
  const b=new Parts(),run=[{x:0,y:0,z:0},{x:0,y:-1,z:-3.3},{x:.4,y:-2,z:-6.6}]
  snowBank(b,run)
  const p=b.parts[0].attributes.position
  assert.equal(p.count,(run.length-1)*12)
  for(let i=0;i<p.count;i++)assert.ok(Number.isFinite(p.getY(i)))
  b.parts[0].dispose()
})
