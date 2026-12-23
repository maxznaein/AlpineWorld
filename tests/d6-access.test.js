import test from 'node:test'
import assert from 'node:assert/strict'
import {readAccessPrefs,accessDefaults,accessValue,applyAccess,accessForm} from '../src/access-settings.js'
import {loadPrefs,savePlayer,recordKey} from '../src/save.js'

test('old saves default to the original presentation and controls',()=>{
 assert.deepEqual(readAccessPrefs({lefty:true,quality:'ultra',tilt:true}),accessDefaults)
 for(const bad of [null,[],{}, {mapClarity:'on',textSize:'super',keyLayout:'__proto__',padZone:'small'}])assert.deepEqual(readAccessPrefs(bad),accessDefaults)
 assert.deepEqual(readAccessPrefs({...accessDefaults,padZone:'wide',textSize:'largest',mapClarity:true}),{...accessDefaults,padZone:'wide',textSize:'largest',mapClarity:true})
})
test('only allowed setting and value pairs can be committed; no inherited names or untrusted markup',()=>{
 for(const [k,v] of [['tilt','true'],['__proto__','on'],['keyLayout','constructor'],['toString','on'],['textSize','<script>'],['controls','']])assert.equal(accessValue(k,v),undefined)
 assert.equal(accessValue('tilt','on'),true);assert.equal(accessValue('mapClarity','off'),false)
 assert.equal(accessValue('padLayout','swap'),'swap')
 assert.equal(accessValue('tilt','on',true),undefined);assert.equal(accessValue('keyLayout','numpad',true),undefined)
 assert.equal(accessValue('lefty','on',true),true)
 assert.doesNotMatch(accessForm({textSize:'evil-markup',padLayout:'evil-markup'}),/evil-markup/)
})
test('all eleven settings have native named controls; two fixed seat settings and the tilt recalibration button have an explicit unavailable state',()=>{
 const p={...accessDefaults,controls:true},page=accessForm(p),seat=accessForm({...p,localSeat:1})
 const labels=[...page.matchAll(/<label for="([^"]+)"/g)].map(m=>m[1]),ids=[...page.matchAll(/<select [^>]*id="([^"]+)"/g)].map(m=>m[1])
 assert.equal(new Set(ids).size,11);assert.deepEqual(labels,ids)
 assert.match(page,/data-do="access-recenter" disabled/);assert.doesNotMatch(accessForm({...p,tilt:true}),/data-do="access-recenter" disabled/)
 assert.equal((seat.match(/<select [^>]* disabled/g)||[]).length,2);assert.match(seat,/fixed keys/)
})
test('display choices update live, remain independent, and can be restored',()=>{
 const el={dataset:{}}
 applyAccess(el,{});assert.deepEqual(el.dataset,{mapClarity:'standard',textSize:'standard'})
 applyAccess(el,{textSize:'largest',mapClarity:true});assert.deepEqual(el.dataset,{mapClarity:'symbols',textSize:'largest'})
 applyAccess(el,{textSize:'xx',mapClarity:true});assert.deepEqual(el.dataset,{mapClarity:'symbols',textSize:'standard'})
 applyAccess(el,{textSize:'large',mapClarity:false});assert.deepEqual(el.dataset,{mapClarity:'standard',textSize:'large'})
})
test('D6 settings round-trip via aw2.settings without changing a course record or resetting existing preferences',()=>{
 const before=Object.fromEntries(['localStorage','matchMedia'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]))
 try{
 const m=new Map([['aw2.settings',JSON.stringify({v29:true,quality:'ultra',auto:false,lefty:true,assist:true,volume:.31,skis:true,futureVersionChoice:'keep'})],['aw2.best.fixture','42']])
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)}})
 Object.defineProperty(globalThis,'matchMedia',{configurable:true,value:()=>({matches:false})})
 const p=loadPrefs(),c={m:{id:'ski'},route:0,tuning:{},line:2},player={board:false,prefs:p,looks:[{},{}],mode:'race',n:0,r:0}
 const prior=recordKey(c,'race',player)
 assert.deepEqual([p.quality,p.lefty,p.skis,p.volume,p.textSize],['ultra',true,true,.31,'standard'])
 Object.assign(p,{textSize:'largest',mapClarity:true,keyLayout:'numpad',padLayout:'swap',touchResponse:'gentle'})
 assert.ok(savePlayer(player));assert.equal(JSON.parse(m.get('aw2.settings')).futureVersionChoice,'keep');const re=loadPrefs()
 assert.deepEqual([re.quality,re.lefty,re.volume,re.textSize,re.mapClarity,re.keyLayout,re.padLayout,re.touchResponse],['ultra',true,.31,'largest',true,'numpad','swap','gentle'])
 assert.equal(recordKey(c,'race',{...player,prefs:re}),prior);assert.equal(m.get('aw2.best.fixture'),'42')
 }finally{for(const [k,d] of Object.entries(before)){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k]}}
})
