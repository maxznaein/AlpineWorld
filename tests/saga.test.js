import test from 'node:test'
import assert from 'node:assert/strict'
import {script,people,book,parts,selection,sagaKey,createSaga,cut,chat,stageAt,phoneAfter} from '../src/saga.js'
import {contacts} from '../src/phone.js'
import {judge,hint,createCareer} from '../src/career.js'
import {makeCourse,mountains} from '../src/trails.js'
import {parseDay} from '../src/day.js'
import {modes,validCourse,roamKey} from '../src/config.js'
import {spawn,step,tick} from '../src/physics.js'
import {pilot,medal} from '../src/goals.js'

const memory=(seed={})=>{
  const data=new Map(Object.entries(seed))
  return {getItem:k=>data.has(k)?data.get(k):null,setItem:(k,v)=>data.set(k,String(v)),data}
}
const jobs=script.filter(i=>i.type==='job'),choices=script.filter(i=>i.type==='choice')
// Races and work, without the lessons (tests/lesson.test.js rides those).
const races=jobs.filter(i=>!i.lesson)
const good={finished:true,misses:0,hits:0,falls:0,top:6,trap:40,points:5000,landings:5,medal:0,cover:100,jolts:0,time:60}
const scrape=it=>({...good,misses:it.need.misses??0,hits:it.need.hits??0,top:((it.need.top??20)-.5)/3.6,trap:0,medal:it.need.gold?0:it.need.medal?2:-1,cover:it.need.cover??100,jolts:it.need.jolts??0})
// The reference rider: brakes near a speed limit, tucks a downhill, and
// stops where the story stops the run. Work jobs are ridden as a plain
// descent here and their measures passed in, as the game will.
function ride(item,board,form){
  const c=makeCourse(item.n,item.r,{},item.mode,parseDay(item.day)),r=spawn(c,board),limit=item.need.top
  r.form=form
  // The stage the lessons have brought the rider to by then.
  r.tech=stageAt(script.indexOf(item))
  for(let i=0;i<90000&&!r.ended;i++){
    tick(r,c,{steer:pilot(c,r)??0,brake:!!limit&&r.speed*3.6>limit-12,tuck:c.mode==='downhill'&&!limit},step,true)
    cut(r,c,item)
  }
  return {c,r,result:{finished:r.ended,misses:r.index-r.passes,hits:r.hits,falls:r.falls,top:r.top,trap:r.trapSpeed,points:r.points,landings:0,medal:medal(c,board,r.result),
    ...(item.work?{cover:95,jolts:0,time:r.time}:{})}}
}
// Plays the story with fixed results and choices. `each` sees every view.
function play(result,picks,store=memory(),each=()=>{}){
  const saga=createSaga(store)
  for(let guard=0;guard<300;guard++){
    const v=saga.view()
    each(v,saga)
    if(v.item.type==='end')return {saga,v,store}
    if(v.item.type==='job'&&v.stage!=='debrief'){
      const handle=saga.begin(v.item)
      assert.ok(handle)
      saga.finish(handle,typeof result==='function'?result(v.item):result)
      assert.equal(saga.view().stage,'debrief',v.item.id)
    }else if(v.item.type==='choice'&&v.stage==='brief')assert.ok(saga.choose(picks[choices.indexOf(v.item)]))
    else assert.ok(saga.advance())
  }
  assert.fail('the story did not end')
}
const every=fn=>{for(let a=0;a<2;a++)for(let b=0;b<2;b++)for(let c=0;c<3;c++)for(let d=0;d<2;d++)fn([a,b,c,d])}

test('every call after a job belongs to a real job, comes from a contact and can be read out',()=>{
  assert.equal(Object.keys(phoneAfter).length,36)
  for(const [id,[who,text]] of Object.entries(phoneAfter)){
    const [job,tier]=id.split(':'),item=script.find(i=>i.id===job)
    assert.ok(item?.type==='job'&&(!tier||item.after[tier]),id)
    assert.ok(contacts.some(c=>c.id===who)||people[who],id);assert.ok(text.length<140&&!/\d/.test(text),id)
  }
})
test('the script is well formed: seven parts, nine mountains, known speakers, a scene for every outcome',()=>{
  assert.ok(races.length>=24&&races.length<=30,races.length+' jobs')
  assert.ok(jobs.length-races.length>=12,'lessons')
  assert.ok(choices.length>=3&&choices.length<=4)
  assert.equal(script.at(-1).type,'end')
  assert.equal(new Set(script.map(i=>i.id)).size,script.length)
  assert.deepEqual([...new Set(jobs.map(j=>j.n))].sort(),[0,1,2,3,4,5,6,7,8],'every original story mountain is visited')
  assert.deepEqual([...new Set(script.map(i=>i.part))],parts.map((_,i)=>i+1))
  const ids=new Set(script.map(i=>i.id)),speakers=new Set()
  const check=lines=>{
    assert.ok(Array.isArray(lines)&&lines.length)
    for(const [who,text,rule] of lines){
      assert.ok(who==='note'||who==='text'||people[who],'unknown speaker '+who)
      assert.ok(typeof text==='string'&&text.length>1&&text.length<330&&!/[<>]/.test(text)&&!text.includes("'")&&!text.includes('—'),text)
      // A rule names a decision or a job that exists.
      if(rule)assert.ok(/^!?run:(fell|medal)?$/.test(rule)||/^!?[a-z0-9]+:(\d|ok|good)$/.test(rule)&&ids.has(rule.replace('!','').split(':')[0]),rule)
      speakers.add(who)
    }
  }
  let age=0
  for(const it of script){
    check(it.brief)
    assert.ok(it.title&&it.when&&it.age>=age&&it.part>=1,it.id)
    age=it.age
    if(it.type==='job'){
      assert.ok(validCourse(it.n+'-'+it.r)&&mountains[it.n].runs[it.r]&&Object.hasOwn(modes,it.mode))
      assert.ok(it.goal.includes(mountains[it.n].runs[it.r][0]),it.id+' names its piste')
      assert.ok(it.day===''||parseDay(it.day),it.id+' has a real snow report')
      check(it.after.good)
      if(Object.keys(it.need).length)check(it.after.fail)
      if(it.best){check(it.after.ok);assert.ok(it.gain.ok)}
      assert.ok(it.gain.good)
      if(it.work)assert.ok(['groom','rescue'].includes(it.work)&&it.mode==='free'&&!it.until&&!it.crash)
    }
    if(it.type==='choice'){
      assert.ok(it.options.length>=2)
      for(const o of it.options){check(o.reply);assert.ok(o.label&&o.detail)}
    }
  }
  for(const who of ['dad','mum','lena','hannes','davide','margit','ilaria','gamper','gerard','marta','morag','kenji','dana'])assert.ok(speakers.has(who),who+' has a line')
  // The work of the lift company, the mountain that matters and the injury.
  assert.equal(jobs.filter(j=>j.work==='groom').length,2)
  assert.equal(jobs.filter(j=>j.work==='rescue').length,2)
  assert.ok(jobs.filter(j=>j.n===4&&j.r===2).length>=4)
  assert.equal(jobs.filter(j=>j.crash).length,1)
  assert.equal(jobs.at(-1).n,4)
  assert.ok(jobs.at(-1).need.gold)
  assert.ok(script.some(i=>i.type==='scene'&&i.gain?.form<-30))
  // Nothing said to the rider assumes skis or a board.
  for(const it of script)for(const lines of [it.brief,...Object.values(it.after||{}),...(it.options||[]).map(o=>o.reply)])
    for(const [who,text] of lines)assert.ok(!/\byour (skis|board|poles|bindings)\b/i.test(text),text)
})
test('every job can be built in its weather and passed on skis and on a board, even at the lowest form it can be met with',()=>{
  // The weakest the rider can be at each job: everything scraped, the brace and no extra training.
  const low={}
  play(scrape,[0,0,2,0],memory(),(v,saga)=>{if(v.item.type==='job')low[v.item.id]=saga.fitness()})
  play(scrape,[0,1,2,1],memory(),(v,saga)=>{if(v.item.type==='job')low[v.item.id]=Math.min(low[v.item.id]??1,saga.fitness())})
  let proper=0
  for(const it of races)for(const board of [false,true]){
    const fit=low[it.id]??.4,{c,r,result}=ride(it,board,fit)
    assert.ok(r.ended,it.id+' ends')
    const tier=judge(it,result),who=it.id+(board?' on a board':' on skis')+' at '+fit.toFixed(2)
    assert.notEqual(tier,'fail',who)
    proper+=tier==='good'
    if(it.until){assert.ok(r.d<c.length*it.until+3&&!r.cut&&r.result===0,who);assert.ok(r.time<150,who+' takes '+r.time.toFixed(0)+' s')}
    if(it.crash){assert.ok(r.cut&&r.falls===1&&r.result===0&&r.d<c.length*.75,who);assert.equal(tier,'good')}
  }
  assert.ok(proper>=races.length*1.5,'the reference rider does '+proper+' of '+races.length*2+' properly')
  // At full strength it wins the Games with room to spare and is still slower when short of form.
  const final=jobs.at(-1),fit=ride(final,false,1),weak=ride(final,false,.25)
  assert.equal(fit.result.medal,0)
  assert.ok(weak.r.result>fit.r.result+3,'low form costs time: '+fit.r.result.toFixed(1)+' against '+weak.r.result.toFixed(1))
  // A rider with no form set is the rider at full form, to the last digit: nothing outside the story changes.
  const plain=ride(final,false,undefined)
  assert.equal(plain.r.result,fit.r.result)
  assert.deepEqual(plain.r.trace,fit.r.trace)
  // Short of form the edge lets go sooner and a stagger lasts longer.
  const c=makeCourse(0,1,{},'free'),stagger=form=>{const r=spawn(c,false);r.form=form;for(let i=0;i<600;i++)tick(r,c,{steer:0},step,true);r.wobble=1;for(let i=0;i<120;i++)tick(r,c,{steer:0},step,true);return r.wobble}
  assert.ok(stagger(.2)>stagger(1)*1.5)
})
test('the judge and the start-gate hint read the work rules and the gold rule',()=>{
  const item=id=>jobs.find(j=>j.id===id)
  assert.equal(judge(item('groom'),{...good,cover:69}),'fail')
  assert.equal(judge(item('groom'),{...good,cover:70}),'ok')
  assert.equal(judge(item('groom'),{...good,cover:90}),'good')
  assert.equal(judge(item('sled'),{...good,jolts:4}),'fail')
  assert.equal(judge(item('sled'),{...good,jolts:3}),'ok')
  assert.equal(judge(item('sled'),{...good,jolts:1}),'good')
  // Ridden as a plain descent, with nothing measured, a work job still counts.
  const plain={finished:true,misses:0,hits:0,falls:0,top:9,trap:0,points:0,landings:0,medal:-1}
  assert.notEqual(judge(item('groom'),plain),'fail')
  assert.notEqual(judge(item('sled'),plain),'fail')
  assert.equal(judge({need:{time:240}},{...good,time:241}),'fail')
  assert.equal(judge({need:{time:240}},{...good,time:239}),'good')
  assert.equal(judge(item('games'),{...good,medal:1}),'fail')
  assert.equal(judge(item('games'),{...good,medal:-1}),'fail')
  assert.equal(judge(item('games'),good),'good')
  assert.equal(judge(item('lumiere'),{...good,falls:1}),'good','the crash is not a failed job')
  assert.equal(judge(item('road'),{...good,top:31/3.6}),'fail')
  assert.equal(judge(item('road'),{...good,top:27/3.6}),'ok')
  assert.equal(hint(item('groom')),'Groom at least 70% of the lane')
  assert.equal(hint(item('sled')),'No more than 3 hard knocks to the sled')
  assert.equal(hint({need:{jolts:1}}),'No more than 1 hard knock to the sled')
  assert.equal(hint({need:{time:245}}),'Down inside 4:05')
  assert.equal(hint({need:{falls:0}}),'Stay on your feet')
  assert.equal(hint(item('games')),'Only a gold-medal time wins')
  assert.equal(hint(item('road')),'Stay under 30 km/h')
  assert.equal(hint(item('lumiere')),'')
})
test('the injury takes form away, the work brings it back, and the rider is weaker in between',()=>{
  const forms={},fits={}
  const {v}=play(good,[1,1,1,1],memory(),(view,saga)=>{forms[view.item.id]??=view.form;fits[view.item.id]??=saga.fitness()})
  assert.equal(forms.road,50)
  assert.ok(forms.lumiere>=85,'near the top before Lumière: '+forms.lumiere)
  assert.ok(forms.knee<=forms.ward-50,'the injury costs '+(forms.ward-forms.knee))
  assert.ok(forms.road2<60&&fits.road2<.6,'weak after the injury: '+forms.road2)
  assert.ok(forms.coppa>forms.sides&&forms.sides>forms.barn&&forms.barn>forms.road2,'each job rebuilds it')
  assert.ok(forms.games>=90&&fits.games===1,'back in time for the Games: '+forms.games)
  assert.ok(v.form<=100)
  // Points go with the lapsed ranking too, and are won back.
  const points={}
  play(good,[0,0,0,0],memory(),view=>{points[view.item.id]??=view.points})
  assert.ok(points.knee<points.ward&&points.named>points.knee)
  assert.equal(book.fitness({form:100}),1)
  assert.equal(book.fitness({form:80}),1)
  assert.equal(book.fitness({form:50}),.5)
  assert.equal(book.fitness({form:0}),0)
  // Scraped through with the brace, the rider reaches the Games short of form and can still win them.
  const low={}
  play(scrape,[0,0,2,0],memory(),(view,saga)=>{low[view.item.id]??=saga.fitness()})
  assert.ok(low.games<.8&&low.games>.3,'fitness '+low.games)
})
test('decisions change the numbers, the lines and the road: the test event and the last place are only for some',()=>{
  const seen=picks=>{const ids=[],lines={};play(good,picks,memory(),v=>{ids.push(v.item.id);(lines[v.item.id]??=[]).push(...v.lines.map(l=>l[1]))});return {ids,lines}}
  const raced=seen([0,0,0,0]),stayed=seen([1,1,1,1])
  assert.ok(raced.ids.includes('again')&&!stayed.ids.includes('again'))
  assert.ok(!raced.ids.includes('pick')&&!stayed.ids.includes('pick'),'a strong rider is named on points')
  assert.notDeepEqual(raced.lines.boreal,stayed.lines.boreal)
  assert.notDeepEqual(raced.lines.lumiere,stayed.lines.lumiere)
  assert.notDeepEqual(raced.lines.training,stayed.lines.training)
  assert.ok(raced.lines.lumiere.every(t=>typeof t==='string'))
  // A resolved line never carries its rule to the panel.
  play(good,[0,1,2,0],memory(),v=>{for(const l of v.lines)assert.equal(l.length,2)})
  // Short of points, the fourth name has to be raced for.
  const short=[]
  const end=play(scrape,[1,0,1,1],memory(),v=>short.push(v.item.id)).v
  assert.ok(short.includes('pick'))
  assert.equal(end.item.type,'end')
  // Riding well is enough for the list whatever was decided; scraping never is.
  every(picks=>{
    const well=[],poorly=[]
    const top=play(good,picks,memory(),v=>well.push([v.item.id,v.points])).v
    play(scrape,picks,memory(),v=>poorly.push(v.item.id))
    assert.ok(well.find(([id])=>id==='named')[1]>=selection,picks+' reaches the list')
    assert.ok(!well.some(([id])=>id==='pick')&&poorly.includes('pick'),String(picks))
    assert.ok(Number.isInteger(top.form)&&Number.isInteger(top.points))
  })
  // The bar of jobs counts only the ones this telling has.
  const a=createSaga(memory()).view()
  assert.equal(a.jobs,jobs.length-2)
  assert.equal(play(good,[0,0,0,0]).v.jobs,jobs.length-1)
  assert.equal(play(scrape,[0,0,0,0]).v.done,jobs.length)
})
test('winning the Games opens free roam for good, and starting over keeps it',()=>{
  const store=memory(),saga=createSaga(store)
  assert.equal(store.getItem(roamKey),null)
  const {v}=play(good,[0,1,1,0],store,view=>{if(view.item.type!=='end')assert.equal(store.getItem(roamKey),null,'not before the win: '+view.item.id)})
  assert.equal(v.item.type,'end')
  assert.ok(v.named&&v.lines.length>3)
  assert.equal(store.getItem(roamKey),'1')
  assert.equal(saga.view().step,0,'another handle on the same save is not moved')
  const again=createSaga(store)
  assert.equal(again.view().item.type,'end')
  assert.ok(!again.advance(),'the ending is the end')
  again.reset()
  assert.deepEqual([again.view().step,again.view().form,again.view().points],[0,50,0])
  assert.equal(store.getItem(roamKey),'1','starting over never closes free roam')
  assert.equal(createSaga(store).view().step,0)
  // The Olympic final has to be won: silver sends the rider back up.
  const b=createSaga(memory())
  for(let i=0;i<300&&b.view().item.id!=='games';i++){
    const view=b.view()
    if(view.item.type==='job'&&view.stage!=='debrief')b.finish(b.begin(view.item),good)
    else if(view.item.type==='choice'&&view.stage==='brief')b.choose(0)
    else b.advance()
  }
  assert.equal(b.finish(b.begin(b.view().item),{...good,medal:1}).status,'retry')
  assert.ok(b.view().lines.some(([who])=>who==='lena'))
  assert.ok(!b.advance())
  assert.equal(b.finish(b.begin(b.view().item),good).tier,'good')
  // A save that already stands at the ending opens free roam when it is read.
  const late=memory({[sagaKey]:JSON.stringify({step:script.length-1,stage:'brief',tier:'',pick:-1,form:90,points:400,picks:{},tiers:{}})})
  createSaga(late)
  assert.equal(late.getItem(roamKey),'1')
  // Storage that refuses the key does not stop the ending.
  const blocked=createSaga({getItem:()=>null,setItem(){throw Error('full')}})
  assert.doesNotThrow(()=>{for(let i=0;i<300&&blocked.view().item.type!=='end';i++){
    const view=blocked.view()
    if(view.item.type==='job'&&view.stage!=='debrief')blocked.finish(blocked.begin(view.item),good)
    else if(view.item.type==='choice'&&view.stage==='brief')blocked.choose(0)
    else blocked.advance()
  }})
  assert.equal(blocked.view().item.type,'end')
})
test('progress round-trips, junk is rejected, and the two stories keep separate saves',()=>{
  const store=memory(),saga=createSaga(store)
  assert.equal(saga.begin({n:1,r:0,mode:'free'}),null,'another piste is not the job')
  assert.ok(!saga.advance(),'a job cannot be skipped')
  // The first job is the first lesson: not passed, moved on from, then a worse try.
  const first=saga.view().item,go=()=>saga.begin(first)
  assert.ok(first.lesson)
  assert.equal(saga.finish(go(),{...good,finished:false,misses:3}).status,'retry')
  assert.equal(saga.view().stage,'fail')
  assert.equal(saga.finish(go(),{...good,misses:3}).tier,'ok')
  assert.equal(saga.finish(go(),{...good,finished:false}).status,'retry')
  assert.equal(saga.view().tier,'ok','the earlier result stands')
  assert.deepEqual([createSaga(store).view().step,createSaga(store).view().tier],[0,'ok'])
  saga.advance()
  assert.deepEqual([saga.view().step,saga.view().form],[1,50])
  // Half way through, with decisions made, a fresh handle sees the same story.
  const mid=memory(),a=createSaga(mid)
  for(let i=0;i<300&&a.view().item.id!=='barn';i++){
    const view=a.view()
    if(view.item.type==='job'&&view.stage!=='debrief')a.finish(a.begin(view.item),good)
    else if(view.item.type==='choice'&&view.stage==='brief')a.choose(1)
    else a.advance()
  }
  const b=createSaga(mid).view(),was=a.view()
  assert.deepEqual([b.step,b.form,b.points,b.role,b.lines],[was.step,was.form,was.points,was.role,was.lines])
  assert.match(b.role,/^Age 21 · Part 5 of 7, The knee$/)
  // Neither story reads or writes the other's save, and neither touches the rest.
  const vento=createCareer(mid)
  assert.equal(vento.view().step,0)
  assert.equal(vento.view().book,'vento')
  vento.finish(vento.begin({n:0,r:0,mode:'free'}),good);vento.advance()
  assert.equal(createSaga(mid).view().step,was.step)
  assert.deepEqual([...mid.data.keys()].sort(),['alpineworld.career.v1',sagaKey])
  // Damaged or hostile saves start again and never throw.
  for(const raw of ['{','null','[]','{"step":99}','{"step":-1,"stage":"brief","tier":"","pick":-1,"form":50,"points":0,"picks":{},"tiers":{}}',
    '{"step":0,"stage":"brief","tier":"","pick":-1,"form":101,"points":0,"picks":{},"tiers":{}}',
    '{"step":0,"stage":"brief","tier":"","pick":-1,"form":50,"points":-1,"picks":{},"tiers":{}}',
    '{"step":0,"stage":"brief","tier":"","pick":-1,"form":50.5,"points":0,"picks":{},"tiers":{}}',
    '{"step":0,"stage":"brief","tier":"","pick":-1,"form":"50","points":0,"picks":{},"tiers":{}}',
    '{"step":0,"stage":"debrief","tier":"gold","pick":-1,"form":50,"points":0,"picks":{},"tiers":{}}',
    '{"step":0,"stage":"brief","tier":"","pick":-1,"form":50,"points":0,"picks":null,"tiers":{}}',
    '{"step":0,"stage":"brief","tier":"","pick":-1,"cash":0,"guests":1,"votes":1,"picks":{},"tiers":{}}']){
    const v=createSaga(memory({[sagaKey]:raw})).view()
    assert.deepEqual([v.step,v.form,v.points,v.saved],[0,50,0,false],raw)
  }
  // Made-up decisions and results in an otherwise sound save are dropped.
  const odd=createSaga(memory({[sagaKey]:'{"at":"cones","step":2,"stage":"brief","tier":"","pick":-1,"form":54,"points":0,"picks":{"knee":9,"nope":1,"line":1},"tiers":{"road":"gold","poles":"ok"}}'}))
  assert.deepEqual([odd.view().step,odd.view().saved],[2,true])
  const broken=createSaga({getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}})
  broken.finish(broken.begin(first),good)
  assert.ok(broken.advance())
  assert.equal(broken.view().saved,false)
})
test('what people say about a run is true of it: a fall, a medal that was not enough, or neither, after a reload too',()=>{
  const at=(id,result,more={})=>{
    const store=memory()
    store.setItem(sagaKey,JSON.stringify({...blank,step:script.findIndex(i=>i.id===id),at:id,...more}))
    const s=createSaga(store),item=s.view().item;assert.equal(item.id,id)
    s.finish(s.begin(item),{...good,...result})
    const again=createSaga(store).view();assert.deepEqual(again.lines,s.view().lines,'the same after a reload')
    return {s,said:again.lines.map(l=>l[1]).join(' ')}
  }
  const blank={step:0,stage:'brief',tier:'',pick:-1,form:50,points:0,picks:{test:0},tiers:{}}
  const brief=(id,picks)=>{const store=memory();store.setItem(sagaKey,JSON.stringify({...blank,step:script.findIndex(i=>i.id===id),at:id,picks}));return createSaga(store).view().lines}
  for(const [medal,falls,want] of [[1,0,/^That was a medal/],[2,1,/^You went down/],[-1,0,/^They’ve stopped it/]])assert.match(at('games',{medal,falls}).said,want)
  assert.match(at('watch',{trap:0,falls:1}).said,/^You fell\. I stopped the watch/)
  assert.match(at('watch',{trap:0}).said,/^You stood up/)
  assert.match(at('coppa',{trap:110/3.6,falls:1}).said,/^You fell, you got up/);assert.match(at('coppa',{trap:110/3.6}).said,/^I didn’t look at the watch/)
  assert.match(at('training',{trap:120/3.6,falls:1}).said,/^You fell\. Better today/)
  for(const line of [0,1]){
    assert.match(brief('games',{line}).join(' '),line?/Blue line at the Verrou/:/Low and early at the Verrou/)
    assert.doesNotMatch(brief('games',{line}).join(' '),line?/Low and early at the Verrou/:/Blue line at the Verrou/)
  }
  // The same result again, on your feet this time: that is the run they talk about.
  const {s}=at('watch',{trap:0,falls:1});s.finish(s.begin(s.view().item),{...good,trap:0});assert.match(s.view().lines[0][1],/^You stood up/)
  for(const [knee,want] of [[0,/^It’s stiff/],[1,/^You waited/],[2,/^Brace on/]])assert.match(brief('barn',{knee})[0][1],want)
})
test('a call after a job goes by how it went',()=>{
  const call=(id,tier)=>{const out={};book.view(out,{stage:'debrief',tier,step:script.findIndex(i=>i.id===id)});return out.phoneCall}
  assert.equal(call('arcs','ok'),undefined);assert.match(call('arcs','good').text,/Margit/)
  assert.match(call('coppa','ok').text,/finished/);assert.match(call('coppa','good').text,/won/);assert.equal(call('games','good').id,'margit')
})

test('what is said on the way down comes once, in order, in the voice of the one who says it',()=>{
  const along=script.filter(i=>i.along);assert.deepEqual(along.map(i=>i.id),['sled2','pick'])
  for(const item of along){
    const r={d:0},heard=[]
    for(;r.d<1000;r.d+=5)chat(r,{length:1000},item,(name,v)=>{assert.equal(name,'work');heard.push(v)})
    assert.deepEqual(heard.map(v=>v.voice),item.along.map(a=>a.slice(1)))
    assert.ok(heard.every(v=>v.text.startsWith(people[v.voice[0]][0]+': ')))
  }
})
