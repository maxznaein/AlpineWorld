// Park points scored with Trick assist are kept apart from those without,
// as steering-assisted bests are, and marked wherever they are shown. Times
// and every key from before are unchanged.
import test from 'node:test'
import assert from 'node:assert/strict'
import {makeCourse} from '../src/trails.js'
import {recordKey} from '../src/save.js'
import {parseDay} from '../src/day.js'
import {bestOf,parseBest,addRun,board} from '../src/boards.js'
import {bests,bestNote} from '../src/home.js'

const memory=(init={})=>{
  const m=new Map(Object.entries(init))
  return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),key:i=>[...m.keys()][i]??null,get length(){return m.size},m}
}
const getter=s=>k=>{try{return JSON.parse(s.getItem('aw2.'+k))}catch{return null}}

test('park points with Trick assist have their own key, entry and label; nothing else changes',()=>{
  const park=makeCourse(2,1,{},'park'),race=makeCourse(2,1,{},'race')
  const plain={board:false,prefs:{assist:false,trickassist:false}},trick={board:false,prefs:{assist:false,trickassist:true}}
  const base='best.kestrel.1.park.0.0.27.100.100.100.100.100.100'
  assert.equal(recordKey(park,'park',plain),base+'.l2')
  assert.equal(recordKey(park,'park',trick),base+'.trick.l2')
  assert.equal(recordKey({...park,line:1},'park',trick),base,'a 2.9 key is never changed')
  assert.equal(recordKey(race,'race',trick),recordKey(race,'race',plain),'times are not affected')
  const day=makeCourse(2,1,{},'park',parseDay('2-1'))
  assert.equal(recordKey(day,'park',trick),base+'.day2-1.trick.l2')
  assert.deepEqual(parseBest('aw2.'+base+'.day2-1.trick.l2'),{n:2,route:1,mode:'park',board:false,assist:false,trick:true,day:'2-1',line:2,stock:true})
  assert.equal(parseBest('aw2.'+base+'.trick'),null,'only on a later line')
  assert.equal(parseBest('aw2.best.kestrel.1.race.0.0.27.100.100.100.100.100.100.trick.l2'),null,'only in the park')
  // Each setting reads its own best.
  const s=memory({['aw2.'+base+'.l2']:'4000',['aw2.'+base+'.trick.l2']:'9000'})
  assert.deepEqual(bestOf(park,'park',plain,getter(s)),{v:4000,assist:false,earlier:false})
  assert.deepEqual(bestOf(park,'park',trick,getter(s)),{v:9000,assist:false,earlier:false,trick:true})
  // The Records panel and the top ten mark it.
  const row=bests(s).find(r=>r.value===9000)
  assert.equal(row.trick,true);assert.match(bestNote(row),/Trick assist/)
  assert.ok(!bests(s).find(r=>r.value===4000).trick)
  const t=memory()
  addRun(t,{c:park,mode:'park',board:false,assist:false,trick:true,value:5000,date:'2026-12-18'})
  addRun(t,{c:park,mode:'park',board:false,assist:false,trick:false,value:4500,date:'2026-12-18'})
  addRun(t,{c:race,mode:'race',board:false,assist:false,trick:true,value:80,date:'2026-12-18'})
  const now=board(t,{n:2,route:1,mode:'park',board:false}).now
  assert.deepEqual(now.map(e=>[e.v,!!e.k]),[[5000,true],[4500,false]])
  assert.ok(!board(t,{n:2,route:1,mode:'race',board:false}).now[0].k,'a time is never marked')
  // Bests from their own keys join the board marked too.
  const u=memory({['aw2.'+base+'.trick.l2']:'7000'})
  assert.equal(board(u,{n:2,route:1,mode:'park',board:false}).now[0].k,true)
})
