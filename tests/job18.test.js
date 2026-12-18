import test from 'node:test'
import assert from 'node:assert/strict'
import {mountains,makeCourse} from '../src/trails.js'
import {savePlayer,loadPlayer} from '../src/save.js'
import {World} from '../src/world.js'
import {Session} from '../src/network.js'
test('catalogue and Suncrest surface centreline remain compatible',()=>{
 assert.deepEqual(mountains.map(m=>m.id),'vento arolla kestrel asahi lumiere boreal tasman cairn condor'.split(' '))
 assert.equal(mountains.flatMap(m=>m.runs).length,45)
 const c=makeCourse()
 let l=0
 const height=d=>c.heightAt(c.center(d),d)
 for(let d=1;d<=c.length;d++)l+=Math.hypot(1,c.center(d)-c.center(d-1),height(d)-height(d-1))
 assert.deepEqual([c.distance,c.drop,c.gates.length,+l.toFixed(1)],[1045,228,15,1059.6])
})
test('player save retains extension fields, skips unchanged writes and protects malformed values',t=>{
 const a=new Map([['aw2.player','{"future":7}']]);let n=0
 const original=globalThis.localStorage
 const media=globalThis.matchMedia;globalThis.matchMedia=()=>({matches:false});t.after(()=>{globalThis.matchMedia=media})
 t.after(()=>{globalThis.localStorage=original})
 globalThis.localStorage={getItem:k=>a.get(k)??null,setItem:(k,v)=>{n++;a.set(k,v)}}
 const p=loadPlayer()
 assert.ok(savePlayer(p));assert.equal(JSON.parse(a.get('aw2.player')).future,7)
 assert.ok(savePlayer(p));assert.equal(n,4)
 a.set('aw2.player','{');assert.equal(savePlayer(p),false);assert.equal(a.get('aw2.player'),'{')
})
test('resize skips repeated dimensions but handles rotation and new pixel budget',t=>{
 const w=globalThis.window;t.after(()=>{globalThis.window=w});globalThis.window={devicePixelRatio:2}
 let n=0
 const m={rung:0,ratioLimit:2,canvas:{clientWidth:1024,clientHeight:768},renderer:{setPixelRatio(){},setSize(){n++}},camera:{updateProjectionMatrix(){}}}
 const update=()=>World.prototype.resize.call(m)
 update();update();assert.equal(n,1);m.rung=5;update();m.canvas.clientWidth=768;update();assert.equal(n,3)
})
test('inactive slot no longer brings back stale pose on pulse',async t=>{
 const s=new Session({receive(){}})
 s.room={round:1};s.samples.set(2,[])
 const old=globalThis.fetch;t.after(()=>{globalThis.fetch=old})
 globalThis.fetch=async()=>({ok:true,json:async()=>({clock:Date.now(),round:1,self:1,players:[{slot:2,active:false,pose:[4]}]})})
 await s.send('pulse');assert.equal(s.samples.size,0)
})
