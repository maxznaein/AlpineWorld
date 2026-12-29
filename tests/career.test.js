import test from 'node:test'
import assert from 'node:assert/strict'
import {script,cast,judge,hint,createCareer,tally,month,finale,members,majority,roles,vento,phoneAfter} from '../src/career.js'
import {makeCourse,mountains} from '../src/trails.js'
import {parseDay} from '../src/day.js'
import {modes,validCourse} from '../src/config.js'
import {spawn,step,tick} from '../src/physics.js'
import {pilot,medal} from '../src/goals.js'

const memory=(seed={})=>{
  const data=new Map(Object.entries(seed))
  return {getItem:k=>data.has(k)?data.get(k):null,setItem:(k,v)=>data.set(k,String(v)),data}
}
const jobs=script.filter(i=>i.type==='job'),choices=script.filter(i=>i.type==='choice')
// The reference rider, with the brake held near a speed limit.
function ride(item,board){
  const c=makeCourse(item.n,item.r,{},item.mode,parseDay(item.day)),r=spawn(c,board),limit=item.need.top
  let landings=0
  for(let i=0;i<60000&&!r.ended;i++){
    tick(r,c,{steer:pilot(c,r)??0,jump:c.mode==='park'&&r.contact&&r.launch>0,brake:!!limit&&r.speed*3.6>limit-12},step,true,
      (name,v)=>{if(name==='style'&&v.clean&&!v.grind)landings++})
  }
  const value=c.mode==='park'?r.points:r.result
  return {finished:r.ended,misses:r.index-r.passes,hits:r.hits,falls:r.falls,top:r.top,trap:r.trapSpeed,points:r.points,landings,medal:medal(c,board,value)}
}
const good={finished:true,misses:0,hits:0,falls:0,top:9,trap:40,points:5000,landings:5,medal:0}
const poor={finished:true,misses:9,hits:9,falls:9,top:40,trap:0,points:0,landings:0,medal:-1}

test('the script is well formed: real pistes, known speakers, a scene for every outcome',()=>{
  assert.equal(jobs.length,14)
  assert.equal(choices.length,3)
  assert.equal(script.at(-1).type,'vote')
  assert.equal(new Set(script.map(i=>i.id)).size,script.length)
  const speakers=new Set()
  const check=lines=>{
    assert.ok(Array.isArray(lines)&&lines.length)
    for(const [who,text] of lines){
      assert.ok(who==='note'||who==='text'||cast[who],'unknown speaker '+who)
      assert.ok(typeof text==='string'&&text.length>3&&text.length<330&&!/[<>]/.test(text)&&!text.includes("'"),text)
      speakers.add(who)
    }
  }
  for(const it of script){
    if(it.type==='vote')continue
    check(it.brief)
    assert.ok(it.title&&it.when)
    if(it.type==='job'){
      assert.ok(validCourse(it.n+'-'+it.r)&&mountains[it.n].runs[it.r]&&Object.hasOwn(modes,it.mode))
      assert.ok(it.goal.includes(mountains[it.n].runs[it.r][0]),it.id+' names its piste')
      check(it.after.good)
      // A job that can be failed, or done merely well enough, has words for it.
      if(Object.keys(it.need).length)check(it.after.fail)
      if(it.best){check(it.after.ok);assert.ok(it.gain.ok)}
      assert.ok(it.gain.good)
    }
    if(it.type==='choice'){
      assert.equal(it.options.length,3)
      for(const o of it.options){check(o.reply);assert.ok(o.label&&o.detail&&Number.isFinite(o.cost))}
    }
    if(it.type==='close')assert.ok(roles.includes(it.role))
  }
  for(const who of Object.keys(cast))assert.ok(speakers.has(who)||who==='hannes'||who==='corinne',who+' has a line')
  for(const kept of [true,false])for(const bank of [-2,0,1])
    for(const [who] of finale({votes:kept?24:15,against:kept?14:23,bank,kept},0))assert.ok(cast[who])
})
test('every job can be passed on skis and on a board, and most can be done properly',()=>{
  let proper=0
  for(const it of jobs)for(const board of [false,true]){
    const tier=judge(it,ride(it,board))
    assert.notEqual(tier,'fail',it.id+(board?' on a board':' on skis'))
    proper+=tier==='good'
  }
  assert.ok(proper>=20,'the reference rider does '+proper+' of 28 properly')
})
test('the judge reads each limit the right way round',()=>{
  const item=id=>jobs.find(j=>j.id===id)
  assert.equal(judge(item('poles'),{...good,misses:3}),'fail')
  assert.equal(judge(item('poles'),{...good,misses:2}),'ok')
  assert.equal(judge(item('poles'),good),'good')
  assert.equal(judge(item('snake'),{...good,top:46/3.6}),'fail')
  assert.equal(judge(item('snake'),{...good,top:44/3.6}),'ok')
  assert.equal(judge(item('snake'),{...good,top:39/3.6}),'good')
  assert.equal(judge(item('forerun'),{...good,trap:80/3.6}),'ok')
  assert.equal(judge(item('forerun'),{...good,trap:95/3.6}),'good')
  assert.equal(judge(item('park'),{...good,landings:0}),'fail')
  assert.equal(judge(item('park'),{...good,points:300}),'ok')
  assert.equal(judge(item('wind'),{...good,medal:-1}),'ok')
  assert.equal(judge(item('first'),poor),'good')
  assert.equal(judge(item('first'),{...good,finished:false}),'fail')
  assert.equal(hint(item('snake')),'Stay under 45 km/h')
  assert.equal(hint(item('forerun')),'No more than 1 missed gate')
  assert.equal(hint(item('sweep')),'Touch no more than 2 trees')
  assert.equal(hint(item('first')),'')
  assert.equal(hint(null),'')
})
// Plays the whole winter with fixed results and choices.
function play(result,picks,store=memory()){
  const career=createCareer(store)
  for(let guard=0;guard<200;guard++){
    const v=career.view()
    if(v.item.type==='vote')return {career,v,store}
    if(v.item.type==='job'&&v.stage!=='debrief'){
      const handle=career.begin({n:v.item.n,r:v.item.r,mode:v.item.mode})
      assert.ok(handle)
      career.finish(handle,typeof result==='function'?result(v.item):result)
      assert.equal(career.view().stage,'debrief',v.item.id)
    }else if(v.item.type==='choice'&&v.stage==='brief')assert.ok(career.choose(picks[choices.indexOf(v.item)]))
    else assert.ok(career.advance())
  }
  assert.fail('the story did not end')
}
const scrape=it=>({...good,misses:it.need.misses??0,hits:it.need.hits??0,top:(it.need.top??30)/3.6,landings:it.need.landings??0,points:0,trap:0,medal:-1})
test('a winter done properly keeps the lifts and a winter scraped through loses them',()=>{
  const best=play(good,[1,2,0]).v
  assert.ok(best.result.kept&&best.result.votes>=majority&&best.result.votes<=members)
  assert.equal(best.role,'Acting operations manager')
  const scraped=play(scrape,[0,1,2]).v
  assert.ok(!scraped.result.kept)
  assert.ok(scraped.lines.some(([who])=>who==='corinne'))
  // Careful riding with choices the members like is enough on its own.
  assert.ok(play(scrape,[1,2,0]).v.result.kept)
  // Each ending can be reached from every combination of choices.
  for(let a=0;a<3;a++)for(let b=0;b<3;b++)for(let c=0;c<3;c++){
    const top=play(good,[a,b,c]).v,low=play(scrape,[a,b,c]).v
    assert.ok(top.result.votes>low.result.votes)
    assert.ok(Number.isInteger(top.cash)&&Number.isInteger(low.guests))
  }
})
test('money: decisions cost what they say and each month closes on visitors',()=>{
  const career=createCareer(memory())
  const to=type=>{for(let i=0;i<60&&career.view().item.type!==type;i++){
    const v=career.view()
    if(v.item.type==='job'&&v.stage!=='debrief')career.finish(career.begin(v.item),good)
    else if(v.item.type==='choice'&&v.stage==='brief')career.choose(0)
    else career.advance()
  }}
  to('choice')
  const before=career.view(),item=before.item
  assert.ok(career.choose(1))
  assert.ok(!career.choose(2),'a decision is made once')
  const after=career.view()
  assert.equal(after.cash,before.cash+item.fund-item.options[1].cost)
  assert.equal(after.votes,before.votes+3)
  assert.equal(after.gain.cash,item.fund-item.options[1].cost)
  career.advance()
  const shut=career.view()
  assert.equal(shut.item.type,'close')
  assert.deepEqual(shut.statement,month(shut.guests))
  career.advance()
  assert.equal(career.view().cash,shut.cash+shut.statement.net)
  assert.equal(career.view().role,'Patroller')
  assert.equal(tally({cash:-1,votes:20}).kept,false)
  assert.equal(tally({cash:0,votes:20}).kept,true)
  assert.equal(tally({cash:50000,votes:19}).kept,true)
  assert.equal(tally({cash:0,votes:99}).votes,members)
})
test('only the story’s own run moves it on, a retry never loses a result, and progress is saved',()=>{
  const store=memory(),career=createCareer(store)
  assert.equal(career.begin({n:1,r:0,mode:'free'}),null,'another piste is not the job')
  assert.ok(!career.advance(),'a job cannot be skipped')
  const stale=career.begin({n:0,r:0,mode:'free'})
  career.cancel()
  assert.equal(career.finish(stale,good).status,'ignored')
  career.finish(career.begin({n:0,r:0,mode:'free'}),good)
  career.advance()
  // Poles: fail, then scrape through, then a worse run, then a clean one.
  const poles=career.view().item,go=()=>career.begin({n:poles.n,r:poles.r,mode:poles.mode})
  assert.equal(career.finish(go(),{...good,misses:5}).status,'retry')
  assert.equal(career.view().stage,'fail')
  assert.equal(career.finish(go(),{...good,misses:1}).tier,'ok')
  assert.equal(career.finish(go(),{...good,misses:5}).status,'retry')
  assert.equal(career.view().tier,'ok','the earlier result stands')
  assert.equal(career.view().stood,'No more than 2 missed gates','and the page says that this run did not pass')
  const again=createCareer(store).view()
  assert.equal(again.step,1)
  assert.equal(again.tier,'ok')
  assert.equal(career.finish(go(),good).tier,'good')
  assert.equal(career.view().stood,undefined)
  const cash=career.view().cash
  career.advance()
  assert.equal(career.view().cash,cash+4200)
  assert.equal(createCareer(store).view().step,2)
  career.reset()
  assert.deepEqual([career.view().step,career.view().cash,career.view().votes],[0,-18400,9])
  // Damaged or hostile saves start a clean winter and never throw.
  for(const raw of ['{','null','{"step":99}','{"step":1,"stage":"debrief","tier":"gold","pick":0,"cash":0,"guests":1,"votes":1,"picks":{},"tiers":{}}',
    '{"step":0,"stage":"brief","tier":"","pick":-1,"cash":1e99,"guests":1,"votes":1,"picks":{},"tiers":{}}']){
    const v=createCareer(memory({'alpineworld.career.v1':raw})).view()
    assert.deepEqual([v.step,v.cash,v.saved],[0,-18400,false])
  }
  const broken=createCareer({getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}})
  broken.finish(broken.begin({n:0,r:0,mode:'free'}),good)
  assert.ok(broken.advance())
  assert.equal(broken.view().saved,false)
})
test('the winter runs on the shared engine as its own book, with the lines the panel shows',()=>{
  assert.equal(vento.script,script)
  assert.equal(vento.key,'alpineworld.career.v1')
  const store=memory(),career=createCareer(store),same=createCareer(memory(),vento.key,vento)
  assert.equal(career.book,vento)
  assert.deepEqual(same.view(),career.view())
  assert.equal(career.fitness(),1,'this story never weakens the rider')
  let v=career.view()
  assert.deepEqual([v.book,v.title,v.role,v.jobs,v.done],['vento','One winter at Vento','Piste hand',14,0])
  assert.deepEqual(v.lines,script[0].brief)
  career.finish(career.begin(v.item),good);assert.deepEqual(career.view().lines,script[0].after.good)
  career.advance()
  const poles=career.view().item
  career.finish(career.begin(poles),{...good,misses:5});assert.deepEqual(career.view().lines,poles.after.fail)
  career.finish(career.begin(poles),{...good,misses:2});assert.deepEqual(career.view().lines,poles.after.ok)
  for(let i=0;i<9&&career.view().item.type!=='choice';i++){
    v=career.view()
    if(v.item.type==='job'&&v.stage!=='debrief')career.finish(career.begin(v.item),good)
    else career.advance()
  }
  const pick=career.view().item
  assert.deepEqual(career.view().lines,pick.brief)
  career.choose(0)
  assert.deepEqual(career.view().lines,pick.options[0].reply)
  assert.deepEqual(career.view().gain,{...pick.options[0].gain,cash:pick.fund-pick.options[0].cost})
  career.advance()
  assert.deepEqual(career.view().lines,career.view().item.brief)
  assert.equal(career.view().done,3)
  // The winter never opens free roam and keeps to its own key.
  assert.deepEqual([...play(good,[1,2,0],store).store.data.keys()],['alpineworld.career.v1'])
  // A work rule that the run never measured does not fail it; one it did measure does.
  assert.equal(judge({need:{cover:70}},good),'good')
  assert.equal(judge({need:{cover:70}},{...good,cover:60}),'fail')
  assert.equal(judge({need:{jolts:2}},{...good,jolts:3}),'fail')
  assert.equal(judge({need:{gold:true}},{...good,medal:1}),'fail')
})

test('somebody of the lift company rings after every job, passed at any tier, and never after a failed one',()=>{
  assert.deepEqual(Object.keys(phoneAfter).sort(),jobs.map(j=>j.id).sort())
  for(const [who,text] of Object.values(phoneAfter))assert.ok(cast[who]&&text.length<140&&!/[\d'—]/.test(text),text)
  for(const [stage,rings] of [['debrief',true],['fail',false],['brief',false]]){
    const out={};vento.view(out,{stage,guests:0},jobs[0]);assert.equal(!!out.phoneCall,rings,stage)
  }
})
