import test from 'node:test'
import assert from 'node:assert/strict'
import {vrComfortKey,vrComfortStore,normalizeVRComfort,comfortInput,comfortDefaults,comfortSummary,vrSetup} from '../src/vr-comfort.js'
const memory=()=>{const data=new Map();return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),data}}
test('untouched profiles preserve the original practice defaults and do not create a save',()=>{
 const s=memory(),p=vrComfortStore(()=>s);assert.deepEqual(p.read(),comfortDefaults);assert.equal(s.data.size,0)
 const x=p.read();x.seated=true;assert.equal(p.read().seated,false)
})
test('all supported field values survive a new settings store without altering unrelated records',()=>{
 const s=memory();s.setItem('aw2.settings','{"camera":"eyes","quality":"ultra"}');s.setItem('aw2.best','real existing record')
 const prefs=vrComfortStore(()=>s);prefs.update({seated:true,seatedHeight:1.15,vignette:'light',snapDegrees:15,pace:'relaxed'});assert.deepEqual(vrComfortStore(()=>s).read(),{seated:true,seatedHeight:1.15,vignette:'light',snapDegrees:15,pace:'relaxed'})
 assert.deepEqual([...s.data.keys()],['aw2.settings','aw2.best',vrComfortKey]);assert.equal(s.getItem('aw2.best'),'real existing record');assert.equal(s.getItem('aw2.settings'),'{"camera":"eyes","quality":"ultra"}')
})
test('invalid legacy and hostile-shaped pref values cannot overwrite or inject form options',()=>{
 const bad={seated:'true',seatedHeight:-2,vignette:'"><x>',snapDegrees:360,pace:3,story:'change',profile:'unknown'}
 assert.deepEqual(normalizeVRComfort(bad),comfortDefaults)
 const s=memory();s.setItem(vrComfortKey,'not JSON');const p=vrComfortStore(()=>s)
 assert.deepEqual(p.read(),comfortDefaults);p.update({pace:'relaxed'});p.update(bad);assert.equal(p.read().pace,'relaxed');assert.equal(p.read().seated,false);assert.ok(!('story' in p.read()))
})
test('local storage denial or quota error keeps changes usable for this visit',()=>{
 const p=vrComfortStore(()=>{throw Error('storage denied')})
 p.update({seated:true});p.update({seatedHeight:1.05});assert.equal(p.read().seated,true);assert.equal(p.read().seatedHeight,1.05);assert.equal(p.saved,false)
 const s=memory(),q=vrComfortStore(()=>s);q.update({seated:true});s.setItem=()=>{throw Error('quota')}
 q.update({snapDegrees:0});assert.equal(q.read().snapDegrees,0);assert.equal(q.read().seated,true);assert.equal(q.saved,false)
})
test('string adapter accepts only exact form option values, including no-snap',()=>{
 for(const [k,vs] of Object.entries({seatedHeight:[1.05,1.15,1.27,1.4,1.5],snapDegrees:[0,15,30,45],pace:['standard','relaxed'],vignette:['off','light','strong']}))for(const v of vs)assert.equal(comfortInput(k,String(v)),v)
 assert.equal(comfortInput('seated','standing'),false);assert.equal(comfortInput('seated','seated'),true)
 for(const [k,v] of [['seated','yes'],['seatedHeight','Infinity'],['snapDegrees',''],['snapDegrees','045'],['__proto__','anything'],['constructor','1']])assert.equal(comfortInput(k,v),undefined)
})
test('restore resets only the headset profile; settings summary describes the current view',()=>{
 const p=vrComfortStore(()=>s),s=memory();p.update({seated:true,pace:'relaxed',snapDegrees:0,seatedHeight:1.4});assert.match(comfortSummary(p.read()),/Seated · 1.40 m · no snap · relaxed/)
 p.update({...comfortDefaults});assert.match(comfortSummary(p.read()),/Standing · 1.64 m · 30°/);assert.deepEqual(p.read(),comfortDefaults)
})
test('headset setup is labelled, standing disables virtual seated height, keyboard focus remains available',()=>{
 const a=vrSetup(comfortDefaults),b=vrSetup({...comfortDefaults,seated:true})
 for(const k of Object.keys(comfortDefaults)){assert.ok(a.includes('for="aw-vr-'+k+'"'));assert.ok(a.includes('data-vr-key="'+k+'"'));assert.ok(a.includes('id="aw-vr-note-'+k+'"'))}
 assert.match(a,/data-vr-key="seatedHeight"[^>]* disabled/);assert.doesNotMatch(b,/data-vr-key="seatedHeight"[^>]* disabled/)
 assert.match(b,/data-vr-summary>Seated/);assert.match(a,/data-vr-support role="status"/);assert.match(a,/data-vr-status role="status"/);assert.match(a,/data-do="vr-defaults"/)
})
