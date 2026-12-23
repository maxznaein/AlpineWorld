import test from 'node:test'
import assert from 'node:assert/strict'
import {gradeSymbol,mapKey,mapSymbolsEnabled,trailAttrs,symbolBadge} from '../src/map-symbols.js'
import {makePanorama,panoramaSvg} from '../src/piste-map.js'
import {makeCourse,mountains} from '../src/trails.js'
import {createRideMap,trialGuide} from '../src/ride-map.js'
import {openCourse} from '../src/open-mountain.js'

const grades=['green','blue','red','black','itinerary']
test('5 grades have unique shapes and stroke patterns as well as words; no DOM or storage required',()=>{
  assert.equal(mapSymbolsEnabled(),false)
  const styles=grades.map(gradeSymbol)
  assert.equal(new Set(styles.map(s=>s.dash)).size,5)
  assert.equal(new Set(styles.map(s=>s.path)).size,5)
  const key=mapKey()
  assert.match(key,/<details[^>]*><summary>Piste symbols<\/summary>/)
  for(const s of styles){
    assert.ok(key.includes(s.name)&&key.includes(s.texture)&&key.includes(s.label))
    assert.match(symbolBadge(s),new RegExp('data-d6-grade="'+s.level+'"'))
    assert.ok(trailAttrs(s).includes('data-d6-trail="'+s.level+'"'))
  }
  for(const unknown of ['__proto__','<bad>',undefined]){
    assert.equal(gradeSymbol(unknown),null)
    assert.equal(trailAttrs(gradeSymbol(unknown)),'')
  }
})
test('printed guide adds redundant difficulty cues but preserves each piste shape and launch/route IDs',()=>{
  const model=makePanorama(mountains[0].all.map((_,r)=>makeCourse(0,r)))
  const std=panoramaSvg(model,{interactive:true}),mode=panoramaSvg(model,{interactive:true,clarity:true})
  assert.equal(std,panoramaSvg(model,{interactive:true,clarity:false}))
  assert.doesNotMatch(std,/data-d6-grade|data-d6-trail/)
  const capture=(html,rx)=>[...html.matchAll(rx)].map(m=>m[1])
  assert.deepEqual(capture(mode,/data-map-start="([^"]*)"/g),capture(std,/data-map-start="([^"]*)"/g))
  assert.deepEqual(capture(mode,/data-map-route="([^"]*)"/g),capture(std,/data-map-route="([^"]*)"/g))
  assert.deepEqual(capture(mode,/<g class="pano-route"[^>]*><path d="([^"]*)"/g),capture(std,/<g class="pano-route"[^>]*><path d="([^"]*)"/g))
  assert.deepEqual(capture(mode,/data-d6-grade="([^"]*)"/g),model.routes.map(r=>r.level))
  assert.deepEqual(capture(mode,/data-d6-trail="([^"]*)"/g),model.routes.map(r=>r.level))
})
test('Tarnholt reopening live map toggles cached drawing without changing routes; key operable outside inert chart',()=>{
  const c=openCourse(),r={x:c.center(600),d:600,yaw:0}
  const state={c,r,world:{camera:{position:{x:r.x,z:-600},quaternion:{x:0,y:0,z:0,w:1}}},courses:()=>[]}
  let enabled=false
  const map=createRideMap(()=>state,()=>enabled)
  const orig=map()
  enabled=true
  const adapted=map()
  const pts=s=>[...s.matchAll(/<polyline[^>]* points="([^"]+)"/g)].map(v=>v[1])
  assert.deepEqual(pts(orig),pts(adapted))
  assert.equal((adapted.match(/data-d6-trail=/g)||[]).length,c.m.pistes.length)
  assert.ok(adapted.indexOf('class="d6-map-key"')>adapted.indexOf('</svg></div>'))
  assert.doesNotMatch(orig,/d6-map-key|data-d6-/)
  enabled=false
  assert.equal(map(),orig)
})
test('field guide keeps the numbered trial and medal text with or without symbols',()=>{
  const trials={sites:[{id:'spot',name:'Marker',piste:'Wanderer',start:{x:0,d:20}}],marks:{spot:{medal:'gold'}}},r={x:0,d:20}
  const a=trialGuide(trials,r,false),b=trialGuide(trials,r,true)
  assert.doesNotMatch(a,/d6-map-key|data-d6-/);assert.match(b,/d6-map-key/)
  for(const html of [a,b]){assert.match(html,/data-trial-sign="spot"/);assert.match(html,/Wanderer · gold medal/)}
})
