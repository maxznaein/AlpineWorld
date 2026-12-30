import test from 'node:test'
import assert from 'node:assert/strict'
import {freeSkiOpen,openFreeSki,played,lessonKey,openKey,slideKey,homeKey,slideNames,savedSlide,keepSlide,stepSlide,bests,bestText,bestNote,recordsBody,lockLine} from '../src/home.js'
import {home,header,settings,help} from '../src/ui.js'
import {makeCourse,mountains,atlasPeaks} from '../src/trails.js'
import {recordKey} from '../src/save.js'
import {createSaga,sagaKey,script,firstLesson} from '../src/saga.js'
import {createCareer} from '../src/career.js'
import {createTour} from '../src/tour.js'
import {createPass} from '../src/lifts.js'
import {roamKey} from '../src/config.js'
import {techniqueKey} from '../src/technique.js'
import {logKey} from '../src/roam.js'

function memory(initial={}){
  const data={...initial}
  return {getItem:k=>k in data?data[k]:null,setItem:(k,v)=>{data[k]=String(v)},key:i=>Object.keys(data)[i]??null,get length(){return Object.keys(data).length},data}
}
const broken={getItem(){throw Error('denied')},setItem(){throw Error('denied')},key(){throw Error('denied')},get length(){throw Error('denied')}}

test('the keys the home screen reads and writes keep their names',()=>{
  assert.equal(lessonKey,'alpineworld.lesson.v1')
  assert.equal(openKey,'alpineworld.freeski.v1')
  assert.equal(slideKey,'aw2.slide')
  assert.deepEqual(slideNames,['Story','Co-op','Free ski','Open world'])
})

test('free ski is a signpost for a brand-new player only',()=>{
  assert.equal(freeSkiOpen(memory()),false)
  assert.equal(played(memory()),'')
  // Looks, settings and the chosen piste are not play.
  const setup=memory({'aw2.player':JSON.stringify({n:3,r:2,mode:'slalom',board:true}),'aw2.settings':JSON.stringify({quality:'eco'}),'aw2.slide':'2'})
  assert.equal(freeSkiOpen(setup),false)
  // A story that was opened but not moved on is not play either.
  const saga=memory()
  createSaga(saga).view()
  assert.equal(freeSkiOpen(saga),false)
  assert.equal(freeSkiOpen(memory({[sagaKey]:JSON.stringify({step:0,stage:'brief',tier:'',pick:-1,picks:{},tiers:{}})})),false)
})

test('the first lesson, or asking, opens free ski',()=>{
  assert.equal(freeSkiOpen(memory({[lessonKey]:'1'})),true)
  for(const v of ['0','true','',' 1'])assert.equal(freeSkiOpen(memory({[lessonKey]:v})),false,v)
  const s=memory()
  assert.equal(openFreeSki(s),true)
  assert.equal(s.data[openKey],'1')
  assert.equal(freeSkiOpen(s),true)
  assert.equal(openFreeSki(broken),false)
  assert.equal(freeSkiOpen(broken),false)
})

test('every save with play history keeps free ski open',()=>{
  const c=makeCourse(0,1),player={board:false,prefs:{assist:true}}
  const cases={
    record:{['aw2.'+recordKey(c,'race',player)]:'61.2'},
    story:{[sagaKey]:JSON.stringify({step:3,stage:'brief',tier:'',pick:-1,picks:{},tiers:{a:'gold'}})},
    career:{'alpineworld.career.v1':JSON.stringify({step:0,stage:'debrief',tier:'silver',pick:-1,picks:{},tiers:{}})},
    atlas:{['alpineworld.tour.v1.'+JSON.stringify(atlasPeaks.map(p=>p.id))]:JSON.stringify({index:2,runs:[]})},
    pass:{'alpineworld.pass.v1':JSON.stringify({issued:1700000000000,rides:{vento:{chair:2}},climbed:640,clean:1})},
    roam:{[roamKey]:'1'},
    technique:{[techniqueKey]:JSON.stringify({ski:120,board:0})},
    online:{'aw2.room':JSON.stringify('K7PQ2M')}
  }
  for(const [kind,data] of Object.entries(cases)){
    const s=memory(data)
    assert.equal(played(s),kind,kind)
    assert.equal(freeSkiOpen(s),true,kind)
  }
  assert.equal(played(memory({[logKey]:JSON.stringify({days:2,runs:5,vertical:3000})})),'roam')
  assert.equal(played(memory({'aw2.ghost.vento.1.race':'[]'})),'record')
  // Saves that only hold empty or broken values do not count.
  assert.equal(played(memory({'alpineworld.pass.v1':JSON.stringify({issued:0,rides:{},climbed:0,clean:0}),[techniqueKey]:'{"ski":0,"board":0}',[roamKey]:'0',[sagaKey]:'not json'})),'')
})

test('the last slide is remembered and steps stop at the ends',()=>{
  const s=memory()
  assert.equal(savedSlide(s),0)
  assert.equal(keepSlide(2,s),true)
  assert.equal(savedSlide(s),2)
  for(const v of ['5','-1','1.5','"2"','x'])assert.equal(savedSlide(memory({[slideKey]:v})),0,v)
  assert.equal(savedSlide(broken),0)
  assert.equal(keepSlide(1,broken),false)
  assert.equal(stepSlide(0,'prev'),0)
  assert.equal(stepSlide(0,'next'),1)
  assert.equal(stepSlide(2,'next'),3)
  assert.equal(stepSlide(3,'next'),3)
  assert.equal(stepSlide(2,'prev'),1)
  assert.equal(stepSlide(1,'2'),2)
  assert.equal(stepSlide(1,'9'),0)
})

test('records are read back from the keys a run saves them under',()=>{
  const c=makeCourse(1,2),day=makeCourse(1,2,undefined,'slalom',{hour:1,sky:2})
  const player={board:true,prefs:{assist:false}}
  const s=memory({
    ['aw2.'+recordKey(c,'race',player)]:'74.25',
    ['aw2.'+recordKey(day,'slalom',{board:false,prefs:{assist:true}})]:'51',
    'aw2.best.nowhere.1.race.0.1.100.100.100.100.100.100.100':'40',
    'aw2.best.vento.1.race.0.1.x':'40',
    'aw2.best.vento.1.race.0.1.100.100.100.100.100.100.100':'-3',
    'aw2.player':'{}'
  })
  const rows=bests(s)
  assert.equal(rows.length,2)
  assert.deepEqual(rows.map(r=>[r.n,r.route,r.mode]),[[1,2,'race'],[1,2,'slalom']])
  assert.equal(rows[0].name,mountains[1].runs[2][0])
  assert.equal(rows[0].board,true)
  assert.equal(rows[0].assist,false)
  assert.equal(rows[0].stock,true)
  // Manual is the default from 2.9: the assisted record is the marked one.
  assert.equal(bestNote(rows[0]),'Time trial · Snowboard')
  assert.match(bestNote(rows[1]),/Skis · Steering assist/)
  assert.equal(rows[1].day,'1-2')
  assert.equal(bestText({mode:'park',value:1234.4}),'1,234 pts')
  assert.deepEqual(bests(broken),[])
})

const views=(s=memory(),extra={})=>{
  const saga=createSaga(s),vento=createCareer(s)
  return {slide:0,open:freeSkiOpen(s),online:false,room:'',book:'saga',saga:saga.view(),vento:vento.view(),tour:createTour(atlasPeaks,s).view(),pass:createPass(s,mountains).view(),...extra}
}
const prefs={sound:true,quality:'high',camera:'follow',auto:true}
const count=(html,re)=>(html.match(re)||[]).length

test('the home screen is four slides with one main button each',()=>{
  const c=makeCourse(0,1)
  const html=home(c,false,prefs,'',-1,views())
  assert.equal(count(html,/role="tabpanel"/g),4)
  assert.equal(count(html,/role="tab"/g),4)
  // The offline version launches a local pair without a server.
  assert.equal(count(html,/data-main/g),4)
  assert.match(html,/aria-selected="true"[^>]*aria-controls="slide-0"/)
  for(const name of ['Fall Line','One winter at Vento','bring both riders home',lockLine,'Open it now'])assert.ok(html.includes(name),name)
  for(const a of ['book:vento','free-open','slide:prev','slide:next','slide:0','slide:1','slide:2','slide:3'])assert.ok(html.includes(`data-do="${a}"`),a)
  // Locked: the piste picker waits behind the signpost.
  assert.ok(!html.includes('data-do="start"'))
  // No server in this copy: said plainly, nothing to press that would fail.
  assert.ok(html.includes('Side by side'))
  assert.ok(!html.includes('data-do="rooms"'))
  // The top bar holds round buttons only.
  const top=header(prefs)
  for(const a of ['edit','records','options','help','sound'])assert.ok(top.includes(`data-do="${a}"`),a)
  assert.equal(count(top,/class="round/g),5)
})

test('open free ski holds the piste, the atlas, the pass and the snow report',()=>{
  const c=makeCourse(2,0,undefined,'slalom')
  const html=home(c,true,prefs,'1:02.34',1,views(memory({[lessonKey]:'1'}),{slide:2,online:true,room:'K7PQ2M'}))
  for(const a of ['start','map','forecast','roam','story','pass','sport:0','sport:1','rooms','studio','career'])assert.ok(html.includes(`data-do="${a}"`),a)
  assert.ok(!html.includes('data-do="free-open"'))
  assert.ok(html.includes(c.name)&&html.includes(mountains[2].name))
  assert.ok(html.includes('Back to room K7PQ2M'))
  assert.match(html,/aria-selected="true"[^>]*aria-controls="slide-2"/)
  assert.equal(count(html,/data-main/g),4)
})

test('the story slide follows the player through Fall Line',()=>{
  const s=memory()
  const fresh=home(makeCourse(0,4),false,prefs,'',-1,views(s))
  assert.ok(fresh.includes('Start the story'))
  s.setItem(sagaKey,JSON.stringify({step:4,stage:'brief',tier:'',pick:-1,form:50,points:0,picks:{},tiers:{}}))
  const later=home(makeCourse(0,4),false,prefs,'',-1,views(s))
  assert.ok(later.includes('Continue'))
  assert.match(later,/Part \d of 7/)
})

test('records panel and settings keep every option under short headings',()=>{
  const s=memory({['aw2.'+recordKey(makeCourse(0,1),'race',{board:false,prefs:{assist:true}})]:'60'})
  const v=views(s),tech={name:'Snowplough',next:{left:40,name:'Plough turns'}}
  const html=recordsBody(bests(s),{...v,skis:tech,snowboard:tech,roam:{days:0}})
  assert.ok(html.includes(mountains[0].runs[1][0]))
  assert.ok(html.includes('rec-medals'))
  const set=settings({...prefs,assist:true,learn:true,ghost:true,controls:true})
  for(const h of ['Graphics','Play','Controls','Sound'])assert.ok(set.includes(`<h3>${h}</h3>`),h)
  for(const k of ['assist','learn','ghost','controls','lefty','tilt','snow','sound','calm'])assert.ok(set.includes(`data-do="set:${k}"`),k)
  for(const k of ['quality:auto','cam:eyes','help','credits'])assert.ok(set.includes(`data-do="${k}"`),k)
  const guide=help()
  for(const h of ['Controls','Learning to ski','Lifts','Records'])assert.ok(guide.includes(`<h3>${h}</h3>`),h)
})

test('passing the first story lesson opens free ski',()=>{
  const step=script.findIndex(i=>i.id===firstLesson)
  const at=(stage,tiers={})=>memory({[sagaKey]:JSON.stringify({step,stage,tiers,at:firstLesson})})
  assert.equal(freeSkiOpen(at('brief')),false)
  assert.equal(freeSkiOpen(at('debrief',{[firstLesson]:'good'})),true)
})

test('4 opens the open world, and Home and End go to the first and the last tab',()=>{
  const row={clientWidth:100,scrollLeft:0,scrollTo({left}){this.scrollLeft=left}},s=memory({}),had=globalThis.document
  globalThis.document={activeElement:null,querySelector:q=>q==='.home .slides'?row:null,querySelectorAll:()=>[]}
  const press=(code,role)=>homeKey({code,target:{getAttribute:()=>role},preventDefault(){}},s)
  try{
    assert.ok(press('Digit4'));assert.equal(savedSlide(s),3)
    assert.ok(press('Home','tab'));assert.equal(savedSlide(s),0)
    assert.ok(press('End','tab'));assert.equal(savedSlide(s),3)
  }finally{globalThis.document=had}
})

test('each open mountain says which big thrill it has',()=>{
  const page=home(makeCourse(0,4),true,prefs,'',-1,views(memory({[lessonKey]:'1'}),{slide:3}))
  for(const [name,thrill] of [['Tarnholt','Paraglider'],['Firnhallow','Avalanche'],['Merrowfell','Zipline']])assert.match(page,new RegExp('<strong>'+name+'</strong><small>[^<]* · '+thrill+'</small>'))
})
