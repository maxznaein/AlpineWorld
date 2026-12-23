import test from 'node:test'
import assert from 'node:assert/strict'
import {Color,Group} from 'three'
import {makeCourse,mountains} from '../src/trails.js'
import {levelOn} from '../src/identity.js'
import {hud} from '../src/ui.js'
import {announce,cardText,runCard} from '../src/signage.js'
import {loadPlayer,savePlayer,recordKey} from '../src/save.js'
import {Lift} from '../src/scenery.js'
import {liveries} from '../src/gondola-view.js'

// Delivered route names and positions. A change to a saved index must not silently
// point an existing selection or best time at a different slope.
const added=[
  ['vambril',20,['Sky Ledger','The Long Fold','Hammer Face','Glass Notch','Survey Road','Marshal’s Sweep','Two Plunges']],
  ['thimbrake',36,['Needle Gate','Switchfin','Bramble Spine','Whisper Slot','Fern Ferry','Twigthread','The Bent Bough']],
  ['purliven',28,['Low Ripple','Tilted Bowl','Kite Ramp','Drift Spout','Apricot Way','Skipstone','Pillow Step']]
]
const oldPaint={vento:['#ef3617','#f4f1ea'],arolla:['#1f5fbf','#ef3617'],kestrel:['#2a7d6f','#f0b323'],asahi:['#f4f1ea','#ef3617'],lumiere:['#f0b323','#1f5fbf'],boreal:['#8a1f2c','#d8dde2'],tasman:['#1f5fbf','#f4f1ea'],cairn:['#2a7d6f','#ef3617'],condor:['#ed5421','#253647']}
const newPaint={vambril:['#243d65','#ffc34d'],thimbrake:['#582e47','#b8d962'],purliven:['#d75b31','#6337a0']}

test('all 21 saved routes open the named piste, show its own guide and announce it once',()=>{
  const saved=new Map(),prior=['localStorage','matchMedia'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)])
  Object.defineProperty(globalThis,'localStorage',{value:{getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)},configurable:true,writable:true})
  Object.defineProperty(globalThis,'matchMedia',{value:()=>({matches:false}),configurable:true,writable:true})
  const seen=new Set()
  try{
    for(const [index,[id,snow,names]] of added.entries())for(const [r,name] of names.entries()){
      const n=index+9,player={...loadPlayer(),n,r,mode:'free',board:r%2===1}
      assert.ok(savePlayer(player))
      const resumed=loadPlayer(),c=makeCourse(resumed.n,resumed.r,{},resumed.mode)
      assert.deepEqual([c.m.id,c.name,resumed.board],[id,name,player.board])
      assert.equal(recordKey(c,'free',resumed),`best.${id}.${r}.free.${+player.board}.0.${snow}.100.100.100.100.100.100.l2`)
      const html=hud(c,resumed.board,resumed.prefs),card=html.match(/<div class="run-card[^>]*>(.*?)<\/div>/s)?.[1]
      assert.ok(card?.includes(`<strong>${name}</strong>`),name+' title in the actual downhill HUD')
      const guide=card.match(/<small class="run-guide">([^<>]+)<\/small>/)?.[1]
      assert.ok(guide&&!seen.has(guide)&&guide.length<=75&&!/[\r\n]/.test(guide)&&guide.endsWith('.'),name+' gets one distinct concise sentence')
      seen.add(guide)
      const announcements=[]
      announce({insertAdjacentHTML:(_,text)=>announcements.push(text)},c,0)
      assert.equal(announcements.length,1)
      assert.ok(announcements[0].includes(name)&&announcements[0].includes(guide))
    }
    assert.equal(seen.size,21)
  }finally{
    for(const [key,descriptor] of prior)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key]
  }
})

test('all original cards and announcements retain their exact markup and wording',()=>{
  for(let n=0;n<9;n++)for(let r=0;r<7;r++){
    const c=makeCourse(n,r,{},r%2?'bumps':'free'),g=levelOn(c),calm=r%2===1
    assert.equal(runCard(c,{calm}),`<div class="run-card${calm?' calm':''}" aria-hidden="true" style="--paint:${g.color}${g.itinerary?';--ink:#152035':''}"><b>${r+1}</b><p><strong>${c.name}</strong><small>${c.m.name} · ${g.label}</small>${g.note?`<small>${g.note}</small>`:''}</p></div>`)
    assert.equal(cardText(c),`Run ${r+1}, ${c.name}. ${c.m.name}, ${g.label}.${g.note?' '+g.note+'.':''}`)
  }
})

// Read the actual instanced draw buffer; a populated registry alone cannot show
// that the constructor selected it or that the colour reached the cabin shader.
const hex=c=>'#'+c.getHexString(),scratch=new Color()
function geoPaint(mesh){
  const attr=mesh.geometry.getAttribute('color'),seen=new Set()
  for(let i=0;i<attr.count;i++)seen.add(hex(scratch.fromBufferAttribute(attr,i)))
  return seen
}
test('both gondola fleets draw the added peaks’ body colours without repainting old peaks',()=>{
  assert.deepEqual(Object.fromEntries(Object.keys(oldPaint).map(id=>[id,liveries[id]])),oldPaint)
  assert.equal(new Set(Object.values(newPaint).flat()).size,6)
  // One original control traverses the same real lift path, plus one run on each new peak.
  for(const [n,r] of [[0,0],[9,1],[10,5],[11,6]]){
    const c=makeCourse(n,r,{},'free'),id=c.m.id,lift=new Lift(new Group(),c)
    try{
      const ride=lift.chairs.gondola,palette=(newPaint[id]??oldPaint[id])
      for(const detail of [2,0]){
        ride.setDetail(detail);ride.update(0,ride.line.T.d,0)
        assert.ok(ride.cabins.count>0,id+' has drawn cabins')
        const found=new Set()
        for(let k=0;k<ride.cabins.count;k++){
          ride.cabins.getColorAt(k,scratch)
          const color=hex(scratch);found.add(color)
          assert.equal(color,palette[+(ride.which[k]%4===3)],id+' rideable cabin '+k)
        }
        if(detail===2)assert.equal(found.size,2,id+' draws both liveries')
      }
      assert.equal(lift.groups.length,8)
      const distinct=new Map()
      for(const {m,i} of lift.groups){
        if(!distinct.has(m.geometry))distinct.set(m.geometry,geoPaint(m))
        const expected=newPaint[id]?palette[+(i%4===3)]:'#ef3617',paint=distinct.get(m.geometry)
        assert.ok(paint.has(expected),id+' summit cabin '+i+' uses '+expected)
        assert.ok(paint.has('#283c4e')&&paint.has('#edf3ff'),'glass and snow do not take the cabin paint')
        if(newPaint[id])assert.ok(!paint.has('#ef3617'),'no default red shell on an extra peak')
      }
      assert.equal(distinct.size,newPaint[id]?2:1,id+' shares summit geometries by colour')
    }finally{lift.dispose()}
  }
})
