import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {modal,done,paused,stats,settings,help,credits,pass,forecast,atlas,roamBase,roamBoard,roamDay,maps,editor} from '../src/ui.js'
import {makeCourse,mountains,atlasPeaks} from '../src/trails.js'
import {createTour} from '../src/tour.js'
import {createPass,liftNames} from '../src/lifts.js'
import {hours,skies,parseDay} from '../src/day.js'
import {modes} from '../src/config.js'

function memory(initial={}){
  const data={...initial}
  return {getItem:k=>k in data?data[k]:null,setItem:(k,v)=>{data[k]=String(v)},key:i=>Object.keys(data)[i]??null,get length(){return Object.keys(data).length},data}
}
const has=(html,action)=>html.includes(`data-do="${action}"`)
const at=(html,s,from=0)=>{const i=html.indexOf(s,from);assert.ok(i>=0,s);return i}
// Every button says what it does: words inside, or a label.
const labelled=html=>{
  for(const b of html.match(/<button[^>]*>[\s\S]*?<\/button>/g)||[]){
    const words=b.replace(/<svg[\s\S]*?<\/svg>/g,'').replace(/<[^>]+>/g,'').trim()
    assert.ok(words||/aria-label="[^"]+"/.test(b),'unlabelled '+b.slice(0,90))
  }
}
const rider={index:15,passes:14,result:83.2,time:81.2,top:21,maxAir:.8,points:0,hits:0,trapSpeed:0,grabs:0}

test('a dialog has its title, a close and an optional light shade; done closes it',()=>{
  const html=modal('Title','<p>x</p>','extra','close','light')
  assert.match(html,/class="shade light"/)
  assert.match(html,/aria-modal="true" aria-label="Title"/)
  assert.ok(html.includes('<h2>Title</h2>'))
  assert.ok(has(html,'close'))
  assert.ok(!has(modal('T','','','',''),'close'))
  assert.ok(has(done(),'close')&&done('Got it').includes('Got it'))
})

test('pause puts a big Resume first and keeps every way out',()=>{
  const c=makeCourse(0,1),html=paused(c)
  assert.ok(at(html,'data-do="resume"')<at(html,'data-do="restart"'))
  assert.match(html,/data-do="resume" class="primary start"/)
  for(const a of ['restart','options','help','quit'])assert.ok(has(html,a),a)
  assert.ok(html.includes('class="sub"')&&html.includes('class="pair"'))
  labelled(html)
})

test('results show the score, medal and best first, then details, then the way on',()=>{
  const c=makeCourse(0,1)
  const html=stats(c,rider,'1:30.00',false,{targets:[60,70,80],medal:-1},{name:'Snowplough',gained:30,next:{part:.2,left:220,name:'Plough turns'}})
  const order=['class="score"','class="total"','class="medal-line"','class="metrics"','class="technique','data-do="restart"','data-do="lift"','data-do="end-map"','data-do="quit"']
  order.reduce((last,s)=>at(html,s,last+1),-1)
  // What lesson.js and work.js rewrite is still where they look for it.
  assert.match(html,/<div class="total"><h1 role="none">1:23/)
  assert.ok(html.includes('class="pair"'))
  assert.match(html,/data-do="restart" class="primary start" ?><svg[\s\S]*?<span>Ride again<\/span>/)
  assert.ok(html.includes('Best 1:30.00'))
  labelled(html)
  const story=stats(c,rider,null,false,{targets:[60,70,80],medal:1,time:true},null)
  assert.match(story,/class="medal-line">Silver time · Gold at/,'a time to beat in a story race: the place is read out later')
  const park=stats(makeCourse(0,1,{},'park'),{...rider,points:1234,grabs:2},null,true,null,null)
  assert.ok(park.includes('1,234')&&park.includes('Personal best')&&!park.includes('medal-line'))
})

test('settings keep four groups on cards, every toggle and a Done',()=>{
  const html=settings({sound:true,quality:'high',camera:'follow',auto:false,learn:true},'Snowplough on skis')
  const groups=['Graphics','Play','Controls','Sound']
  groups.reduce((last,h)=>{const i=at(html,`<div class="set-group"><h3>${h}</h3>`);assert.ok(i>last,h);return i},-1)
  for(const k of ['snow','calm','learn','ghost','scenes','controls','skis','lefty','tilt','assist','sound'])assert.ok(has(html,'set:'+k),k)
  for(const k of ['quality:auto','quality:eco','quality:high','quality:ultra','cam:follow','cam:wide','cam:eyes','help','credits','close'])assert.ok(has(html,k),k)
  // The scroller main.js keeps the place of while a toggle redraws the panel.
  assert.ok(html.includes('class="scroll prefs"'))
  assert.ok(html.includes('Snowplough on skis'))
  labelled(html)
})

test('how to play: short sections, the ski columns and the tricks line',()=>{
  const html=help()
  const heads=['Controls','Disciplines','Learning to ski','Lifts','Snow and edges','Records']
  heads.reduce((last,h)=>{const i=at(html,`<h3>${h}</h3>`);assert.ok(i>last,h);return i},-1)
  const tricks=at(html,'Steer in the air to spin')
  assert.ok(tricks>at(html,'<h3>Controls</h3>')&&tricks<at(html,'<h3>Disciplines</h3>'),'the tricks line is in the controls section')
  assert.ok(html.includes('<h4>Two ski columns</h4>')&&html.includes('<h4>Game controller</h4>'))
  for(const m of ['Time trial','Slalom','Downhill','Cross','Tree run','Free ride','Moguls','Snow park'])assert.ok(html.includes(`<dt>${m}</dt>`),m)
  assert.equal(Object.keys(modes).length,8)
  assert.ok(has(html,'close'))
  labelled(html)
  labelled(credits())
})

test('the lift pass lists every resort and lift, the snow report every hour and sky',()=>{
  const v=createPass(memory(),mountains).view()
  const html=pass(v)
  for(const m of mountains)assert.ok(html.includes(m.name),m.name)
  for(const name of Object.values(liftNames))assert.ok(html.includes(name),name)
  assert.ok(html.includes('Not yet scanned'))
  const report=forecast(makeCourse(0,1),null)
  hours.forEach((_,i)=>assert.ok(has(report,'hour:'+i)))
  skies.forEach((_,i)=>assert.ok(has(report,'sky:'+i)))
  assert.ok(!has(report,'day-reset'))
  const day=parseDay('1-2'),c=makeCourse(0,1,{},'race',day)
  assert.ok(has(forecast(c,day),'day-reset'))
  labelled(html);labelled(report)
})

test('the atlas offers each run of the chapter as a row and locks the ones it cannot use',()=>{
  const tour=createTour(atlasPeaks,memory()).view()
  const html=atlas(tour,null)
  const runs=mountains[tour.current.peak].runs
  runs.forEach((_,r)=>assert.ok(has(html,'chapter:'+r),r))
  assert.equal((html.match(/class="tour-run[ "]/g)||[]).length,runs.length)
  assert.ok(html.includes('class="scroll atlas tour"'))
  const one=atlas({...tour,current:{...tour.current,route:1}},null)
  assert.equal((one.match(/class="tour-run[^"]*" disabled/g)||[]).length,runs.length-1)
  labelled(html)
})

test('free roam panels keep the mountain in view and the way on first',()=>{
  const c=makeCourse(0,1),v={laps:1,left:3,clock:'10:30',label:'Mid-morning',vertical:420,n:0}
  const base=roamBase(c,rider,v,['chair','gondola'])
  assert.match(base,/class="shade light"/)
  assert.ok(at(base,'roam-lift:chair')<at(base,'roam-lift:gondola')&&at(base,'roam-lift:gondola')<base.lastIndexOf('roam-end'))
  assert.match(base,/data-do="roam-lift:chair" class="primary start"/)
  const board=roamBoard(v,mountains[0].all.map((_,r)=>makeCourse(0,r,{},'free')))
  assert.match(board,/class="shade light"/)
  // All twelve runs on the trail board, the solo runs too.
  for(const a of ['roam-peak:-1','roam-peak:1','roam-run:0','roam-run:4','roam-run:5','roam-run:11','roam-end'])assert.ok(has(board,a),a)
  const day=roamDay({full:false,runs:2,peaks:[0],from:'9:00',until:'11:00',lifts:{chair:2},vertical:800,top:20,falls:0,totals:{days:1,runs:2,vertical:800,saved:true}})
  assert.match(day,/data-do="roam-again" class="primary start"/)
  for(const html of [base,board,day])labelled(html)
})

test('the piste map and the gear screen name their groups',()=>{
  const relief={n:0,courses:mountains[0].all.map((_,r)=>makeCourse(0,r))}
  const html=maps(relief,1,'race',()=>null)
  // Twelve pistes listed; the seven solo runs say so.
  assert.equal((html.match(/class="course"/g)||[]).length,12)
  assert.equal((html.match(/Solo run/g)||[]).length,7)
  for(const l of ['Pistes on '+mountains[0].name,'Discipline','Mountains'])assert.ok(html.includes(`role="group" aria-label="${l}"`),l)
  for(const a of ['back','reset-map','choose','mountain:1','pick:8','route:4','mode:park'])assert.ok(has(html,a),a)
  const gear=editor(false,{jacket:0,pants:0,helmet:0,goggles:0,deck:0,pack:0})
  assert.ok(gear.includes('role="group" aria-label="Jacket"'))
  labelled(gear)
})

test('the screens style block sits above the blur removal and never blurs',()=>{
  const css=readFileSync(new URL('../src/style.css',import.meta.url),'utf8')
  const from=css.indexOf('/* Screens:'),to=css.indexOf('/* Frosted glass is blurred again')
  assert.ok(from>0&&to>from,'screens block is above the last block')
  const block=css.slice(from,to)
  for(const m of block.matchAll(/backdrop-filter:([^;}]+)/g))assert.equal(m[1],'none')
  assert.ok(!/:has\(/.test(block),'no :has(): older Safari ignores the whole rule')
  assert.ok(!/100vh/.test(block),'no 100vh: Safari toolbars')
})

test('every mountain has a flag of its own',()=>{
  const css=readFileSync(new URL('../src/style.css',import.meta.url),'utf8')
  for(const m of mountains)assert.match(css,new RegExp('\\.flag-'+m.id+'\\{background:'),m.name)
})
