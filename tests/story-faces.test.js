import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Rider,defaultSkier} from '../src/rider.js'
import {faceParts,ACT,jumper,jumperSleeve,trouserLeg} from '../src/cabin-clothing.js'

const palette=['#209cde','#243040','#1c2634','#d39b78','#c3d7ef','#243040']
test('a story face goes under the helmet the rider wears and leaves the rider as it was',()=>{
  const r=new Rider(new T.Group(),false,defaultSkier,null),range=()=>r.figure.geometry.drawRange.count
  const {boots,cover,eyes}=r.figure.geometry.userData
  assert.ok(boots<eyes&&eyes<cover&&cover<r.figure.geometry.index.count)
  r.showFace(faceParts(palette,1,0,{hair:'#8d877d',moustache:true}))
  assert.deepEqual([range(),r.lens.position.y>0,r.face.parent===r.head],[cover,true,true])
  r.use(false)
  assert.equal(range(),r.figure.geometry.userData.cover,'the light figure leaves its own out too')
  r.firstPerson(true)
  assert.equal(range(),r.figure.geometry.userData.boots)
  r.firstPerson(false)
  r.showFace(null)
  assert.deepEqual([range(),r.lens.position.y,r.lens.rotation.x,r.face],[Infinity,0,0,null])
  assert.equal(r.head.children.length,1,'only the goggles are left on the head')
  r.dispose()
})

test('no two story people share a face, and no face folds over itself',async()=>{
  const {wardrobe}=await import('../src/scenes.js')
  const shapes=Object.values(wardrobe).map(w=>JSON.stringify(w.face))
  assert.equal(new Set(shapes).size,shapes.length)
  for(const [id,w] of Object.entries(wardrobe)){
    const skin=faceParts(['#123456','#123456','#ffffff',w.skin,'#ffffff','#123456'],0,0,{...w,bare:true,indoor:true}).parts.find(g=>g.userData.act===ACT.SKIN)
    const p=skin.attributes.position
    const {ring}=skin.userData;assert.equal(p.count%ring,0)
    for(let i=ring;i<p.count;i++)assert.ok(p.getY(i)>p.getY(i-ring),`${id} folds at ${i}`)
  }
})
test('indoors nobody wears a ski jacket',async()=>{
  const {Rider}=await import('../src/rider.js'),{Group}=await import('three')
  const make=indoor=>new Rider(new Group(),false,{jacket:1,pants:0,helmet:0,goggles:0,deck:0,pack:5,...indoor},null)
  const out=make({}),home=make({indoor:'#d9a27f'})
  assert.notEqual(home.colors.jacket,out.colors.jacket)
  const top=r=>{const g=r.full,p=g.attributes.position,s=g.attributes.skinIndex;let y=-9;for(let i=0;i<p.count;i++)if(s.getX(i)===0)y=Math.max(y,p.getY(i));return y}
  assert.ok(top(home)<top(out)-.03,'no collar or hood')
})
test('a bare head has separate locks, and short hair ends higher at the nape than long hair',()=>{
  const locks=tail=>faceParts(palette,1,0,{hair:'#8d877d',bare:true,tail}).parts.at(-1),low=g=>{g.computeBoundingBox();return g.boundingBox.min.y}
  const short=locks(),long=locks(2)
  assert.ok(short.index.count/3>2500&&short.index.count/3<5000)
  assert.ok(short.attributes.position.array.every(Number.isFinite))
  assert.ok(low(short)>low(long)+.015)
})
test('a head is a head: narrower than it is deep, its eyes behind the brow, and Dad older than Lena',async()=>{
  const {wardrobe}=await import('../src/scenes.js'),box=g=>{g.computeBoundingBox();return g.boundingBox}
  const head=id=>{const h=faceParts(palette,1,0,{...wardrobe[id],hat:null,bare:true,indoor:true}),of=k=>h.parts.find(g=>g.userData.act===ACT[k]);return {skin:of('SKIN'),white:of('WHITE')}}
  // How rough the cheek is beside the nose: folds, or none.
  const lines=g=>{const c=g.attributes.color,p=g.attributes.position;let low=9,high=0;for(let i=0;i<p.count;i++)if(p.getZ(i)>.05&&Math.abs(Math.abs(p.getX(i))-.026)<.006&&p.getY(i)>-.062&&p.getY(i)<-.04){low=Math.min(low,c.getX(i));high=Math.max(high,c.getX(i))}return low/high}
  for(const id in wardrobe){
    const {skin,white}=head(id),b=box(skin),w=b.max.x-b.min.x
    assert.ok(w>.125&&w<.170&&b.max.z-b.min.z>w,id+' '+w);assert.ok(box(white).max.z<b.max.z-.015,id)
  }
  assert.ok(lines(head('dad').skin)<lines(head('lena').skin)-.05)
})
test('jumper, sleeves and trousers: finite, closed at the ends, light enough, with an edge to every hem',()=>{
  const bones=[3,4,5],all=[jumper('#aa3322','#19263b',0),jumper('#aa3322','#19263b',1),...[-1,1].flatMap(s=>[jumperSleeve('#aa3322',s,bones),trouserLeg('#19263b',s,bones)])]
  for(const g of all){assert.ok([...g.attributes.position.array,...g.attributes.normal.array,...g.attributes.color.array].every(Number.isFinite));assert.ok(g.index.count/3<6500)}
  for(const g of all.slice(2)){
    const y=[...Array(g.attributes.position.count)].map((_,i)=>g.attributes.position.getY(i));assert.ok(y[0]>Math.min(...y)+.005,'the cuff turns in')
    assert.deepEqual([...new Set(g.attributes.skinIndex.array)].sort(),[0,3,4,5])
  }
})
test('pushed up, the lens stands clear of its frame, up to the last points of its tips',()=>{
  const r=new Rider(new T.Group(),false,defaultSkier,null);r.showFace(faceParts(palette,1,0,{hair:'#8d877d'}));r.root.updateMatrixWorld(true)
  // Looked at from straight in front of the lens, each of its points comes before the frame.
  const out=new T.Vector3(0,0,1).transformDirection(r.lens.matrixWorld),ray=new T.Raycaster(),l=r.lens.geometry.attributes.position,v=new T.Vector3();let least=9
  for(let i=0;i<l.count;i++)if(Math.abs(l.getX(i))<.0925){
    v.fromBufferAttribute(l,i).applyMatrix4(r.lens.matrixWorld);ray.set(v.clone().addScaledVector(out,-.1),out)
    const hit=ray.intersectObject(r.face)[0];if(hit)least=Math.min(least,hit.distance-.1)
  }
  assert.ok(least>.0004,'the lens is '+(-least*1000).toFixed(1)+' mm behind its frame');r.dispose()
})
