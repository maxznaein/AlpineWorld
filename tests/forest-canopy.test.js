import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Forest,plantings,bare} from '../src/forest.js'
import {makeCourse,mountains} from '../src/trails.js'
import {boughArt,cardArt,crownForm} from '../src/tree-forms.js'

const texture=()=>{const t=new T.Texture();t.userData.shared=true;return t}
function fixture(m,route,mode,fn){
  const c=makeCourse(m,route,{},mode),assets={spruce:texture(),boughs:texture()}
  const scene=new T.Scene(),forest=new Forest(scene,c,assets)
  try{fn(c,forest)}finally{
    forest.dispose()
    for(const t of Object.values(assets))t.dispose()
  }
}
const floats=a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength)
const matrices=o=>floats(o.instanceMatrix.array.subarray(0,o.count*16))
test('premium crowns do not move a planted tree, change a trunk matrix or alter the drawn plan',()=>{
  for(const [m,r,mode] of [[0,0,'race'],[3,1,'free'],[0,5,'glade']])fixture(m,r,mode,(c,f)=>{
    const planned=plantings(c),trees=f.sections.flatMap(q=>q.trees)
    assert.deepEqual(trees,planned)
    const plan=JSON.stringify(trees),solids=c.solids,originalStem=f.stem.geometry
    f.update(3.5,133,'ultra')
    const near=new Set(f.sections.flatMap(s=>s.near).map(t=>floats(new Float32Array(t.matrix.elements)).toString('hex'))),trunk=k=>matrices(f.stem).subarray(k*64,k*64+64).toString('hex')
    assert.ok(f.stem.count>0&&near.has(trunk(0)))
    f.setDecorDetail(2);f.update(3.5,133,'ultra')
    assert.equal(f.stem.geometry,originalStem);assert.ok(f.stem.count>0)
    for(let k=0;k<f.stem.count;k++)assert.ok(near.has(trunk(k)),'visual variation is on boughs, not even on mesh trunk matrices')
    assert.equal(JSON.stringify(trees),plan)
    assert.equal(c.solids,solids)
    assert.deepEqual(trees,plantings(c))
    assert.ok(trees.some(t=>bare(t.tx)), 'real larches and snags remain in the forest plan')
  })
})

test('the same four batches carry real boughs all round the stem, inside the old envelope',()=>{
  fixture(3,1,'free',(_,f)=>{
    f.setDecorDetail(2);f.update(3.5,88,'ultra')
    const active=new Set(),phenotypes=[]
    for(const [i,o] of f.boughs.entries()){
      const g=o.geometry,p=g.attributes.position,a=g.attributes.needleForm,twig=g.attributes.twig,uv=g.attributes.uv,quadrants=[0,0,0,0]
      assert.ok(g.index.count/3<1900,'a crown stays within its budget: '+g.index.count/3)
      const I=g.index.array
      for(let t=0;t<I.length;t+=3)for(const k of [1,2]){
        assert.equal(twig.getX(I[t+k]),twig.getX(I[t]),'all corners choose the same dusting')
        assert.equal(Math.floor(uv.getX(I[t+k])*4),Math.floor(uv.getX(I[t])*4),'UVs stay in one atlas tile')
      }
      for(let n=0;n<p.count;n++){
        const x=p.getX(n),y=p.getY(n),z=p.getZ(n)
        assert.ok(y>.027&&y<1.047&&Math.hypot(x,z)<.30,'foliage stays inside the rough tree envelope')
        if(y>.28&&y<.68&&Math.hypot(x,z)>.095)quadrants[(x<0?1:0)+(z<0?2:0)]++
      }
      assert.ok(quadrants.every(n=>n>11),'around the stem, not a plane or one-sided branch')
      for(let i=0;i<o.count;i++)active.add([a.getX(i),a.getY(i),a.getZ(i),a.getW(i)].join(':'))
      phenotypes.push([p.count,...quadrants].join(':'))
      assert.equal(o.material.map,boughArt(),'every crown shares the one picture made in code')
    }
    assert.equal(new Set(phenotypes).size,4)
    assert.ok(active.size>14,'neighbors are not copies of four canned meshes')
  })
})

test('shifting back to Eco/Medium restores the exact original tree cards and branch buffers',()=>{
  fixture(0,0,'race',(_,f)=>{
    const cap=f.boughs.map(o=>o.geometry),material=f.boughs.map(o=>o.material)
    const cards=f.cards.map(o=>({geometry:o.geometry,material:o.material}))
    const original=cap.map(g=>Buffer.from(floats(g.attributes.position.array)))
    f.setDecorDetail(1);f.update(1.5,142,'high')
    assert.ok(f.boughs.every((o,i)=>o.geometry!==cap[i]&&o.material!==material[i]))
    assert.ok(f.cards.every((o,i)=>o.geometry===cards[i].geometry&&o.material!==cards[i].material))
    const premium=f.layered
    f.setDecorDetail(2);f.update(1.5,142,'ultra')
    assert.equal(f.layered,premium,'higher tier shares the crown batches')
    let releases=0
    for(const g of premium)g.addEventListener('dispose',()=>releases++)
    f.setDecorDetail(0);f.update(1.5,142,'medium')
    assert.equal(releases,premium.length)
    assert.ok(f.boughs.every((o,i)=>o.geometry===cap[i]&&o.material===material[i]&&original[i].equals(floats(o.geometry.attributes.position.array))))
    assert.ok(f.cards.every((o,i)=>o.geometry===cards[i].geometry&&o.material===cards[i].material))
    f.update(1.5,142,'eco');assert.equal(f.stem.count,0)
  })
})

test('a near tree trades its card for its crown, and no crowded stretch runs out of crowns',()=>{
  for(let m=0;m<mountains.length;m++)for(const [r,mode] of [[1,'free'],[5,'glade']])fixture(m,r,mode,(c,f)=>{
    f.setDecorDetail(2)
    for(const card of f.cards){
      const a=card.geometry.attributes.crowned
      assert.equal(a.count,card.geometry.attributes.position.count)
      assert.deepEqual([...a.array].filter((_,i)=>i%8===0),card.userData.crowned)
    }
    for(let d=10;d<c.length;d+=40){
      f.update(1,d,'ultra')
      const wanted=f.sections.filter(s=>s.g.visible).flatMap(s=>s.near).filter(t=>t.d-d<=50&&t.d-d>=-17).length
      assert.equal(f.stem.count,wanted,`${m}/${r} at ${d}: a tree whose card has gone has no crown`)
      assert.equal(f.boughs.reduce((n,o)=>n+o.count,0),wanted)
    }
    f.setDecorDetail(0)
    assert.ok(f.cards.every(o=>!o.geometry.attributes.crowned))
  })
})
test('the pictures made in code hold needles and snow, thin evenly with distance and are made once',()=>{
  for(const [art,cut,tiles] of [[boughArt(),.32,8],[cardArt(),.31,6]]){
    assert.equal(art,art===boughArt()?boughArt():cardArt());assert.ok(art.userData.shared,'kept when a mountain is left')
    const cover=({data})=>{let n=0;for(let i=3;i<data.length;i+=4)n+=data[i]>cut*255;return n*4/data.length}
    const full=cover(art.mipmaps[0]);assert.ok(full>.12&&full<.7,'coverage '+full)
    for(const l of art.mipmaps.slice(1,6))assert.ok(Math.abs(cover(l)-full)<.08,`${l.width}: ${cover(l)} for ${full}`)
    const {data,width,height}=art.mipmaps[0],across=tiles/2
    for(let t=0;t<tiles;t++){
      let green=0,white=0
      for(let y=0;y<height/2;y+=3)for(let x=0;x<width/across;x+=3){const i=4*((y+(t<across?0:height/2))*width+x+(t%across)*width/across);if(data[i+3]>90){if(data[i]>150)white++;else if(data[i+1]>=data[i])green++}}
      assert.ok(green>200&&white>10,`tile ${t}: ${green} green, ${white} white`)
    }
  }
  assert.deepEqual(crownForm(2).attributes.position.array,crownForm(2).attributes.position.array)
})

test('no tree is rooted in a rock wall, and none stands alone on a steep side',()=>{
  for(const m of [0,4,5]){
    const c=makeCourse(m,1,{},'free'),trees=plantings(c).filter(t=>t.steep)
    assert.ok(trees.length>400,c.m.id+' '+trees.length)
    assert.ok(trees.every(t=>t.steep<=1.2))
  }
})
