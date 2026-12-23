import test from 'node:test'
import assert from 'node:assert/strict'
import {createTrials,trialSaveKey,cardView} from '../src/tarnholt-trials.js'
import {challengeSites} from '../src/tarnholt-challenges.js'
import {trialGuide,trialSymbols,readNetwork} from '../src/ride-map.js'
const s=challengeSites().find(x=>x.kind==='race')
const skier=(time=0)=>({...s.start,time,contact:true,speed:0,crash:0})
const storage=()=>{const vals=new Map(),writes=[];return {vals,writes,getItem:k=>vals.get(k),setItem(k,v){writes.push(k);vals.set(k,v)}}}
function ski(api,secs=31){
  const r=skier();api.arm(s.id,r);r.time=.21;api.step(r,{tuck:true})
  const start=r.time
  for(let i=1;i<=1200;i++){const u=i/1200;r.time=start+u*secs;r.d=s.start.d+(s.end.d-s.start.d)*u;r.x=s.path(r.d).x+(s.start.x-s.path(s.start.d).x)*(1-u);api.step(r,{})}
  return api.result
}
test('a slow approach and a push are separate, and leaving never needs a menu',()=>{
  const t=createTrials(),r=skier();r.speed=12;t.step(r,{tuck:true});assert.equal(t.mode,'idle')
  r.time=.5;r.speed=1;t.step(r,{});assert.equal(t.mode,'armed');assert.match(cardView(t),/Push off/)
  r.time=2;t.step(r,{brake:true,tuck:true});assert.equal(t.mode,'armed')
  t.step(r,{tuck:true});assert.equal(t.mode,'running')
  assert.equal(t.leave(),true);t.step({...r,time:3},{});assert.equal(t.mode,'idle')
  t.step({...r,time:4,d:r.d+100},{});t.step({...r,time:5},{});assert.equal(t.site?.id,s.id)
})
test('only accepted local IDs near a grounded rider arm; no teleport or untrusted invite',()=>{
  const t=createTrials(),r=skier();assert.equal(t.arm('__proto__',r),false);assert.equal(t.arm(s.id,{...r,x:NaN}),false)
  assert.equal(t.arm(s.id,{...r,x:r.x+31}),false);assert.equal(t.arm(s.id,{...r,contact:false}),false)
  assert.equal(t.arm(s.id,r),true);assert.doesNotMatch(cardView(t),/trial-invite/);t.invite=()=>{};assert.match(cardView(t),/trial-invite/)
})
test('one new key, lower time kept within medal, no downgrades, malformed saves ignored',()=>{
 const st=storage();st.vals.set('aw2.player','untouched');st.vals.set(trialSaveKey,'{bad')
 const api=createTrials({store:st});assert.deepEqual(api.marks,{})
 assert.equal(ski(api,31).medal,'gold');assert.ok(Math.abs(api.marks[s.id].score-31)<.001)
 ski(api,31.7);assert.ok(Math.abs(api.marks[s.id].score-31)<.001);ski(api,30.5);ski(api,40)
 assert.ok(Math.abs(api.marks[s.id].score-30.5)<.001);assert.equal(st.writes.length,2)
 assert.ok(st.writes.every(k=>k===trialSaveKey));assert.equal(st.vals.get('aw2.player'),'untouched')
 assert.equal(createTrials({store:st}).marks[s.id].medal,'gold')
})
test('normal play survives blocked storage',()=>{const t=createTrials({store:{getItem(){throw Error()},setItem(){throw Error()}}});assert.equal(ski(t,31).medal,'gold')})
test('all twenty-two starts share the map projection and the guide exposes best medals without menu starts',()=>{
 const t=createTrials();ski(t)
 const guide=trialGuide(t,skier());assert.equal((guide.match(/data-trial-sign=/g)||[]).length,22);assert.match(guide,/gold medal/);assert.doesNotMatch(guide,/data-do=/)
 const net=readNetwork({pistes:[{id:0,points:[{x:0,d:0},{x:1,d:400}]}],lifts:[],junctions:[]});assert.equal((trialSymbols(net,t).match(/<title>/g)||[]).length,22);assert.equal(trialSymbols(null,t),'')
})
