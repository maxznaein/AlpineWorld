import test from 'node:test'
import assert from 'node:assert/strict'
import {snapshot,restore,decode} from '../src/backup.js'
import {figure} from '../src/crowd-rig.js'
import {mountains,makeCourse} from '../src/trails.js'
import {createGovernor} from '../src/governor.js'
test('the nine original mountains and their 45 shared pistes',()=>{
 assert.deepEqual(mountains.slice(0,9).map(m=>m.id),['vento','arolla','kestrel','asahi','lumiere','boreal','tasman','cairn','condor'])
 for(let i=0;i<9;i++)for(let j=0;j<5;j++)assert.ok(makeCourse(i,j,{},'free').length>100)
})
test('all poses have matched motion attributes within budget',()=>{
 for(let i=0;i<4;i++){
  const far=figure(i),near=figure(i,true)
  assert.ok(far.index.count<1200&&near.index.count<12000&&near.index.count>far.index.count*5)
  for(const g of [near,far]){
    assert.equal(g.attributes.joint.count,g.attributes.position.count)
    assert.ok(g.attributes.position.array.every(Number.isFinite))
    g.dispose()
  }
 }
})
test('medium falls back after repeated slow frames',()=>{
 const g=createGovernor({start:2,best:2})
 for(let i=1;i<140;i++){g.beat(i*41);g.feed(41)}
 assert.ok(g.rung>=4)
})
test('saves round trip. Other keys survive. Invalid imports and full storage roll back',()=>{
 const cache=new Map([['aw2.board','{"skin":2}'],['aw2.best.vento.1','12'],['aw2.ghost.best.vento','[[0,0]]'],['alpineworld.tour.v1.["vento","val"]','{"index":1}'],['alpineworld.saga.v1','{"step":7}'],['aw2.room','"secret"'],['other','1']])
 const store={get length(){return cache.size},key:i=>Array.from(cache.keys())[i],getItem:k=>cache.get(k),setItem:(k,v)=>{if(v==='999')throw Error();cache.set(k,v)},removeItem:k=>cache.delete(k)}
 const json=JSON.stringify(snapshot(store))
 assert.equal(Object.keys(decode(json).data).length,5)
 assert.ok(!json.includes('secret'))
 cache.delete('aw2.board');restore(store,json)
 assert.equal(cache.get('other'),'1');assert.equal(cache.get('aw2.board'),'{"skin":2}')
 assert.throws(()=>restore(store,json.replace('aw2.board','aw2.room')))
 assert.throws(()=>restore(store,json.replace('"12"','"999"')))
 assert.equal(JSON.stringify(snapshot(store)),json)
})

import {shape,hitSolids,contact} from '../src/solids.js'
test('normal impact decides graze or crash for each fixed obstacle and for people',()=>{
 for(const kind of ['building','tower','net','sign','cannon','gantry','person']){
  for(const square of [false,true]){
   const human=kind==='person'
   const obj=shape({kind,x:0,d:20,top:6,...(kind==='tower'||human?{r:.3}:{hx:1,hz:.25})})
   const list=human?[]:[obj];list.reach=obj.R
   const c={solids:list,center:()=>0,half:()=>10,direction:()=>0,heightAt:()=>0,people:()=>human?[{x:0,d:20,s:1,i:1}]:[]}
   const r={x:0,d:20-obj.ez-obj.rr-(human?.27:.37),yaw:square?0:1.47,speed:23,y:0,down:0,contact:true,touch:-1,collision:0,wobble:0}
   let fell=false
   hitSolids(r,c,1/120,()=>{},()=>{fell=true})
   assert.equal(fell,square,kind)
   assert.ok(!contact(obj,r.x,r.d,human?.299:.399),kind)
   if(!square)assert.ok(r.speed>8&&Math.abs(r.yaw)>1,kind)
  }
 }
})

test('a save carries the 2.10 leaderboards, jump boards, the name and line-2 records',()=>{
 const keys={'aw2.top.vento.5.race.0':'[{"v":70,"n":"Max"}]','aw2.jumps.vento.1':'[{"h":3.2,"n":"Max"}]','aw2.name':'"Max"',
  'aw2.best.vento.1.race.0.0.19.100.100.100.100.100.100.l2':'64.5','aw2.best.vento.1.park.0.0.19.100.100.100.100.100.100.trick.l2':'3400'}
 const from=new Map(Object.entries(keys)),to=new Map([['aw2.top.vento.5.race.0','[]'],['aw2.name','"Old"']])
 const st=m=>({get length(){return m.size},key:i=>Array.from(m.keys())[i],getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)})
 const json=JSON.stringify(snapshot(st(from)))
 assert.deepEqual(Object.keys(decode(json).data).sort(),Object.keys(keys).sort())
 restore(st(to),json)
 for(const [k,v] of Object.entries(keys))assert.equal(to.get(k),v,k)
})

import {readFileSync} from 'node:fs'
test('a side-by-side seat keeps nothing on the device, the Highest Jump board included',()=>{
 const main=readFileSync(new URL('../src/main.js',import.meta.url),'utf8')
 assert.match(main,/leap=(?:ghost\|\|)?(roam\.on\|\|)?seat\|\|session\|\|/)
})
test('a save takes everything won on the open mountains with it',()=>{
  const keys=['missions.tarnholt','missions.merrowfell','tarnholt.fieldmarks','firnhallow.fieldmarks','sidejobs','mountain-calendar','avalanche','zipline'].map(k=>'alpineworld.'+k+'.v1')
  const map=new Map([...keys,'alpineworld.friend-ghost.v1'].map(k=>[k,'1'])),store={get length(){return map.size},key:i=>[...map.keys()][i],getItem:k=>map.get(k)??null}
  const save=snapshot(store);assert.deepEqual(Object.keys(save.data).sort(),[...keys].sort());assert.ok(decode(JSON.stringify(save)))
})
