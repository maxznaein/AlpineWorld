import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {firstVisit,emptyAlpineSave,firstTurnApplied,steerCue,wantsTouchCue} from '../src/trailhead.js'
import {trailhead,paused,hud} from '../src/ui.js'
import {script} from '../src/saga.js'
import {makeCourse} from '../src/trails.js'

const store=(...keys)=>({length:keys.length,key:i=>keys[i]})
const page={hash:'',search:''}
test('a blank or unrelated save sees the trailhead; denied storage uses normal home',()=>{
  for(const s of [store(),store('my-unrelated-key')])assert.equal(firstVisit(()=>s,page,null,false),true)
  for(const s of [undefined,{get length(){throw Error('unavailable')}},null]) assert.equal(emptyAlpineSave(s),false)
  assert.equal(firstVisit(()=>{throw Error('denied')},page,null,false),false)
})
test('even settings-only, hard-to-recognise older keys and a story at step zero return to the usual home',()=>{
  for(const k of ['aw2.settings','aw2.player','aw2.slide','aw2.best.vento.1','alpineworld.saga.v1','alpineworld.freeski.v1','alpineworld.pass.v1','alpineworld.unknown.v1']){
    assert.equal(firstVisit(()=>store('not-the-game',k),page,null,false),false,k)
  }
})
test('seat, workspace, invitation and nonstandard entry points never stop at the first visit card',()=>{
  const unread=()=>assert.fail('must not inspect storage')
  for(const [location,seat,online] of [[page,{},false],[page,null,true],[{hash:'#join=ABC123'},null,false],[{search:'?invite=X'},null,false]]){
    assert.equal(firstVisit(unread,location,seat,online),false)
  }
})
test('three distinct native first-visit choices; same original script is available while paused',()=>{
  const html=trailhead(),lesson=script[0]
  assert.deepEqual([...html.matchAll(/data-trailhead="(\w+)"/g)].map(x=>x[1]),['lesson','story','menu'])
  assert.match(html,/aria-hidden="true"|alt=""/)
  assert.equal(lesson.id,'box');assert.equal(lesson.lesson,'stop')
  const pause=paused({m:{name:'Vento'}},lesson.goal,lesson.brief)
  for(const [speaker,words] of lesson.brief)assert.ok(pause.includes(words),speaker)
  assert.match(pause,/<details[^>]*><summary>Read the opening conversation/)
  assert.doesNotMatch(paused({name:'Piste',mode:'free',m:{name:'Vento'}}),/opening conversation/)
})
test('the actual activation supplies the cue even on a tablet with a mouse, or a phone reporting one touch point',()=>{
  for(const p of ['touch','pen'])assert.equal(wantsTouchCue(p,1,false),true)
  assert.equal(wantsTouchCue('mouse',1,true),false)
  assert.equal(wantsTouchCue('',0,true),false)
  assert.equal(wantsTouchCue('',1,true),true)
})
test('the prompt remains until deliberate steering changes a moving grounded skier; handedness is irrelevant',()=>{
  const moving={contact:true,speed:2,yaw:.12}
  for(const sign of [-1,1])assert.equal(firstTurnApplied({steer:.6*sign},moving),true)
  for(const [input,state] of [[{steer:0},moving],[{steer:.6},{...moving,yaw:0}],[{steer:.6},{...moving,contact:false}],[{steer:.6},{...moving,speed:0}]]){
    assert.equal(firstTurnApplied(input,state),false)
  }
  for(const touch of [true,false]){
    assert.notEqual(steerCue(touch,false),steerCue(touch,true))
    assert.match(steerCue(touch,true),touch?/Brake/:/↓/)
  }
})
test('normal HUD is unchanged; first lesson keeps live goal, native ride controls and pause',()=>{
  const c=makeCourse(0,4,{},'free'),p={controls:true}
  assert.doesNotMatch(hud(c,false,p),/first-snow|id="first-steer"/)
  const h=hud(c,false,p,null,steerCue(true,false))
  for(const re of [/id="surface"/,/id="first-steer" role="status"/,/id="counter"/,/data-do="pause"/,/Drag left or right on the snow/])assert.match(h,re)
})
test('one real lesson path; fresh start does not unlock free ski, select an easier piste or complete a job',async()=>{
  const source=await readFile(new URL('../src/main.js',import.meta.url),'utf8')
  const fresh=source.slice(source.indexOf("if(entry==='lesson'||entry==='story')"),source.indexOf('if(seat){',source.indexOf("if(entry==='lesson'||entry==='story')")))
  assert.match(fresh,/item\.id==='box'/);assert.match(fresh,/await sceneSet\(item\)/);assert.match(fresh,/await menu\(false,'first-lesson'\)/)
  assert.match(fresh,/away=\[player\.n,player\.r,player\.mode,player\.day\]/)
  assert.doesNotMatch(fresh,/openFreeSki|\.advance\(|\.finish\(|\.atLeast\(|localStorage\.setItem/)
})
