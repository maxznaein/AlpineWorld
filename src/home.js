// The home screen is four slides: Story, Co-op, Free ski and Open world. This file
// keeps the rule for when Free ski is open, reads the records back out of
// storage for the Records panel, and moves the slides. The markup of the
// slides themselves is home() in ui.js. Everything down to "The slides"
// is pure: no DOM and no Three.js.
import {mountains,makeCourse} from './trails.js'
import {levelOf} from './identity.js'
import {modes,roamKey,fields} from './config.js'
import {parseDay,hours,forecastSkies as skies} from './day.js'
import {medal,medalNames} from './goals.js'
import {elapsedText} from './physics.js'
import {techniqueKey} from './technique.js'
import {logKey} from './roam.js'
import {sagaKey,firstLessonPassed} from './saga.js'
import {vento} from './career.js'
import {icon} from './icons.js'
import {lineNow,keptMedal,lineName,medalKnown,medalSoon} from './boards.js'

export const slideNames=['Story','Co-op','Free ski','Open world']
// '1' once the first ski lesson of the story has been finished. The story
// sets it; this file only reads it.
export const lessonKey='alpineworld.lesson.v1'
// '1' once the player has tapped "Open it now" on the locked Free ski slide.
export const openKey='alpineworld.freeski.v1'
// The slide the player was last on, 0 to 3.
export const slideKey='aw2.slide'
export const lockLine='Finish your first lesson in the story to open free ski'

// The browser's storage, asked for only when it is used: a private window may refuse it.
export const store={getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v),key:i=>localStorage.key(i),get length(){return localStorage.length}}
const get=(s,k)=>{try{return s.getItem(k)}catch{return null}}
const json=(s,k)=>{try{return JSON.parse(s.getItem(k))}catch{return null}}
const keys=s=>{
  const out=[]
  try{for(let i=0;i<s.length;i++)out.push(s.key(i))}catch{}
  return out.filter(k=>typeof k==='string')
}
const some=v=>!!v&&typeof v==='object'&&Object.keys(v).length>0
// A story that has moved: a job done, a decision made or a page turned.
const told=v=>!!v&&typeof v==='object'&&(v.step>0||v.stage==='debrief'||some(v.tiers)||some(v.picks))

// What in this save shows that somebody has already played: '' for a
// brand-new one. Looks, settings and the chosen piste are not play.
export function played(storage=store){
  const all=keys(storage)
  if(all.some(k=>k.startsWith('aw2.best.')||k.startsWith('aw2.ghost')))return 'record'
  if(told(json(storage,sagaKey)))return 'story'
  if(told(json(storage,vento.key)))return 'career'
  if(all.some(k=>{
    if(!k.startsWith('alpineworld.tour.v1'))return false
    const v=json(storage,k)
    return !!v&&(v.index>0||(Array.isArray(v.runs)&&v.runs.length>0))
  }))return 'atlas'
  const pass=json(storage,'alpineworld.pass.v1')
  if(pass&&(pass.issued>0||pass.climbed>0||some(pass.rides)))return 'pass'
  if(get(storage,roamKey)==='1'||json(storage,logKey)?.days>0)return 'roam'
  const tech=json(storage,techniqueKey)
  if(tech&&(tech.ski>0||tech.board>0))return 'technique'
  if(['aw2.room','aw2.resort','aw2.nickname'].some(k=>json(storage,k)))return 'online'
  return ''
}
// Free ski is open once the first lesson is done, for anyone who asked for
// it, and for every save that was played before the lock existed. Nothing
// is ever taken away: the lock is a signpost for a first-time player.
export const freeSkiOpen=(storage=store)=>get(storage,lessonKey)==='1'||firstLessonPassed(storage)||get(storage,openKey)==='1'||!!played(storage)
export function openFreeSki(storage=store){
  try{storage.setItem(openKey,'1');return true}catch{return false}
}

const slot=v=>Number.isInteger(v)&&v>=0&&v<slideNames.length?v:0
export const savedSlide=(storage=store)=>slot(json(storage,slideKey))
export function keepSlide(i,storage=store){
  try{storage.setItem(slideKey,String(slot(i)));return true}catch{return false}
}
// Where a step from slide `at` lands: a number, 'prev' or 'next'. The ends do not wrap.
export const stepSlide=(at,to)=>to==='prev'?Math.max(0,at-1):to==='next'?Math.min(slideNames.length-1,at+1):slot(+to)

// Personal bests, read back from the keys save.js writes them under:
// aw2.best.<mountain>.<route>.<mode>.<board>.<assist>.<seven tuning values>[.day<hour>-<sky>][.l<line>]
const tuned=Object.keys(fields)
export function bests(storage=store){
  const rows=[]
  for(const key of keys(storage)){
    if(!key.startsWith('aw2.best.'))continue
    const p=key.slice(9).split('.'),value=json(storage,key)
    const n=mountains.findIndex(m=>m.id===p[0]),route=+p[1],mode=p[2]
    if(n<0||!mountains[n].all[route]||!Object.hasOwn(modes,mode)||!(typeof value==='number'&&value>0))continue
    const numbers=p.slice(5,5+tuned.length).map(Number),dayPart=(p[5+tuned.length]||'').match(/^day(.+)$/)?.[1],day=parseDay(dayPart)?dayPart:''
    if(numbers.length<tuned.length||numbers.some(v=>!Number.isFinite(v)))continue
    const tuning=Object.fromEntries(tuned.map((k,i)=>[k,numbers[i]]))
    // A piste somebody changed in the studio is a different piste.
    const stock=tuned.every(k=>tuning[k]===(k==='powder'?mountains[n].snow:100))
    rows.push({key,n,route,mode,board:p[3]==='1',assist:p[4]!=='0',tuning,day,stock,value,name:mountains[n].all[route][0],line:+(key.match(/\.l(\d+)$/)?.[1]||1),trick:/\.trick\.l\d+$/.test(key)})
  }
  const order=Object.keys(modes)
  return rows.sort((a,b)=>a.n-b.n||a.route-b.route||order.indexOf(a.mode)-order.indexOf(b.mode)||a.board-b.board||b.assist-a.assist||a.day.localeCompare(b.day))
}
export const bestText=row=>row.mode==='park'?Math.round(row.value).toLocaleString('en-US')+' pts':elapsedText(row.value)
// What sets a record apart from the plain one on that piste. Steering is
// manual by default from 2.9, so it is the assisted record that is marked.
export function bestNote(row){
  const d=parseDay(row.day)
  return [modes[row.mode],row.board?'Snowboard':'Skis',row.assist?'Steering assist':'',row.trick?'Trick assist':'',d?hours[d.hour].clock+' '+skies[d.sky].label.toLowerCase():'',row.stock?'':'Studio piste',(row.line||1)<lineNow(row.mode,row.route,row.n)?lineName(row.mode,row.route,row.line||1,row.n):''].filter(Boolean).join(' · ')
}
// The medal a record is worth. The targets come from a reference run down
// that exact piste, which takes a moment the first time: see fillMedals.
const medalCache=new Map()
// The course of a row, built once for the questions asked about it in a row.
let built=null
const courseOf=row=>built?.row===row?built.c:(built={row,c:makeCourse(row.n,row.route,row.tuning,row.mode,parseDay(row.day))}).c
// One set on the earlier line of the runs keeps the medal it won there (boards.js).
const earlier=row=>(row.line||1)<lineNow(row.mode,row.route,row.n)
export function medalFor(row){
  const id=row.key+'='+row.value
  // A time on the earlier line is judged as 2.9 judged it, as the leaderboards do: not
  // against today's reshaped run, which it was never ridden on.
  if(!medalCache.has(id))medalCache.set(id,earlier(row)?keptMedal(courseOf(row),row.board,row.value,-1):medal(courseOf(row),row.board,row.value))
  return medalCache.get(id)
}
// Whether medalFor answers without a reference ride, and the rides it needs
// in the background (boards.js medalSoon) when it does not.
export const medalReady=row=>row.mode==='free'||medalCache.has(row.key+'='+row.value)||medalKnown(courseOf(row),row.board,earlier(row))
export const medalLater=(row,live)=>medalSoon(courseOf(row),row.board,earlier(row),live)

// The Records panel. `v` is what main.js knows: the two technique views,
// the lift pass, the atlas, both stories and the roaming log.
const number=x=>Math.round(x).toLocaleString('en-US')
const tile=(i,v,k)=>`<div class="metric">${icon(i,20)}<b>${v}</b><span>${k}</span></div>`
const line=(i,name,text)=>`<p class="rec-line">${icon(i,17)}<b>${name}</b><span>${text}</span></p>`
export function recordsBody(rows,v){
  const peaks=[...new Set(rows.map(r=>r.n))]
  const pistes=new Set(rows.map(r=>r.n+'-'+r.route)).size
  const book=(b,unit)=>b.item.type==='end'||b.item.type==='vote'?'Finished':b.step||b.stage==='debrief'?`${b.done} of ${b.jobs} ${unit}`:'Not started'
  const stage=t=>`${t.name}${t.next?' · '+number(t.next.left)+' practice to '+t.next.name.toLowerCase():''}`
  return `<div class="scroll records">
    <div class="metrics">${tile('timer',rows.length,rows.length===1?'Best':'Bests')}${tile('route',pistes+' / '+mountains.reduce((t,m)=>t+m.all.length,0),'Pistes ridden')}${tile('medal','<span id="rec-medals">…</span>','Medals')}${tile('jump',number(v.pass.total),'Lifts ridden')}</div>
    <button class="glass" data-do="ghost-cabin">Friend ghost races</button>
    <h3>Progress</h3>
    ${line('book','Fall Line',book(v.saga,'runs'))}
    ${line('jobs','One winter at Vento',book(v.vento,'jobs'))}
    ${line('map','Winter atlas',v.tour.index>=v.tour.total?'Complete':v.tour.index+' of '+v.tour.total+' chapters')}
    ${line('skis','On skis',stage(v.skis))}
    ${line('board','On a snowboard',stage(v.snowboard))}
    ${line('pin',v.pass.tier,number(v.pass.climbed)+' m climbed by lift · '+v.pass.resorts.length+' of '+v.pass.count+' resorts')}
    ${v.roam.days?line('mountain','Free roam',number(v.roam.days)+(v.roam.days===1?' day':' days')+' · '+number(v.roam.vertical)+' m of vertical'):''}
    <h3>Personal bests</h3>
    ${rows.length?peaks.map(n=>`<div class="rec-peak"><i class="flag flag-${mountains[n].id}" aria-hidden="true"></i>${mountains[n].name}</div>
      ${rows.filter(r=>r.n===n).map(r=>`<div class="rec-row" data-best="${rows.indexOf(r)}"><i class="grade grade-${levelOf(r.n,r.route).index}" style="--paint:${levelOf(r.n,r.route).color}" title="${levelOf(r.n,r.route).label}"></i><span><b>${r.name}</b><small>${bestNote(r)}</small></span><em></em><strong>${bestText(r)}</strong></div>`).join('')}`).join(''):
      '<p>No runs finished yet. Your best on every piste, in every discipline, is kept here.</p>'}
    <p><small>Records and medals stay on this device. Ghosts only leave if you export a file. Skis and snowboard, steering assist on and off, and each snow report keep their own.</small></p>
  </div>`
}
// Medals are worked out a row at a time after the panel is up, so opening
// it never waits on a reference run: a row that needs one waits for it to be
// ridden in the background. Stops when the panel is closed.
export function fillMedals(root,rows){
  const total=root.querySelector('#rec-medals'),count=[0,0,0],live=()=>!!total?.isConnected
  let i=0,waited=-1
  const next=()=>{
    if(!live())return
    const until=Date.now()+12
    while(i<rows.length&&Date.now()<until){
      if(waited!==i&&!medalReady(rows[i])){waited=i;medalLater(rows[i],live).then(next,next);return}
      const m=rows[i].mode==='free'?-1:medalFor(rows[i]),mark=root.querySelector('[data-best="'+i+'"] em')
      if(m>=0){
        count[m]++
        if(mark)mark.innerHTML=`<i class="medal medal-${m}" title="${medalNames[m]} medal" aria-label="${medalNames[m]} medal"></i>`
      }
      i++
    }
    if(i<rows.length){setTimeout(next,30);return}
    total.innerHTML=count.some(Boolean)?count.map((n,m)=>n?`<i class="medal medal-${m}" aria-hidden="true"></i>${n}`:'').join(' '):'0'
    total.setAttribute('aria-label',count.map((n,m)=>n+' '+medalNames[m].toLowerCase()).join(', '))
  }
  setTimeout(next,60)
}

// The slides. One row that scrolls sideways and snaps (style.css), so a
// finger moves it natively and a slide's own content still scrolls up and
// down. Arrows, tabs, keys and a controller all end in go().
let at=null,aim=null,pads=0,held={}
const track=()=>document.querySelector('.home .slides')
const calm=()=>{try{return matchMedia('(prefers-reduced-motion: reduce)').matches}catch{return true}}
export const slideAt=(storage=store)=>at??(at=savedSlide(storage))
function mark(root,i){
  const home=root.querySelector('.home')
  if(!home)return
  home.dataset.slide=i
  root.querySelectorAll('.slide').forEach((s,n)=>{s.inert=n!==i})
  root.querySelectorAll('[role=tab]').forEach((t,n)=>{
    t.setAttribute('aria-selected',n===i)
    t.tabIndex=n===i?0:-1
  })
  const [prev,next]=['prev','next'].map(k=>root.querySelector('[data-do="slide:'+k+'"]'))
  if(prev)prev.disabled=i===0
  if(next)next.disabled=i===slideNames.length-1
}
// Call after every redraw of the home screen: puts the row back on the
// remembered slide without animating and listens for swipes.
export function mountHome(root,storage=store){
  const row=root.querySelector('.home .slides')
  if(!row)return
  const i=slideAt(storage)
  aim=null
  row.scrollLeft=i*row.clientWidth
  mark(root,i)
  row.addEventListener('scroll',()=>{
    const n=slot(Math.round(row.scrollLeft/Math.max(1,row.clientWidth)))
    // A scroll we started ourselves passes over the slides in between.
    if(aim!=null){if(n===aim)aim=null;return}
    if(n!==at){at=n;keepSlide(n,storage);mark(root,n)}
  },{passive:true})
  for(const e of ['pointerdown','touchstart','wheel'])row.addEventListener(e,()=>{aim=null},{passive:true})
  if(!mountHome.once){
    mountHome.once=true
    // Turning a tablet changes the width of a slide: stay on the same one.
    addEventListener('resize',()=>{const r=track();if(r&&at!=null)r.scrollLeft=at*r.clientWidth})
    addEventListener('gamepadconnected',watchPads)
    try{if(Array.from(navigator.getGamepads?.()||[]).some(Boolean))watchPads()}catch{}
  }
}
// Move to a slide. `focus` puts the keyboard on that slide's main button
// ('main'), or on its tab when the tabs are what moved it ('tab').
export function go(to,focus='',storage=store){
  const row=track()
  if(!row)return false
  const n=stepSlide(slideAt(storage),to)
  if(n===at&&Math.abs(row.scrollLeft-n*row.clientWidth)<2)return false
  at=aim=n
  keepSlide(n,storage)
  mark(document,n)
  row.scrollTo({left:n*row.clientWidth,behavior:calm()?'auto':'smooth'})
  if(Math.abs(row.scrollLeft-n*row.clientWidth)<2)aim=null
  // An arrow that has just run out of slides cannot keep the focus.
  const target=focus==='tab'||document.activeElement?.disabled?document.querySelector('#tab-'+n):focus?mainOf(n):null
  target?.focus({preventScroll:true})
  return true
}
// The slide's main button, or the slide itself when it only has words (co-op with no server).
const mainOf=n=>document.querySelector('#slide-'+n+' [data-main]')||document.querySelector('#slide-'+n+' button')||document.querySelector('#slide-'+n)
// Keys on the home screen. Left and right change slide, 1 to 4 jump to
// one, Enter and Space press the main button of the slide in view.
// Returns true when the key was used.
export function homeKey(e,storage=store){
  if(!track())return false
  const tab=e.target?.getAttribute?.('role')==='tab'
  const turn={ArrowLeft:'prev',ArrowRight:'next',Digit1:0,Digit2:1,Digit3:2,Digit4:3,Home:tab?0:null,End:tab?slideNames.length-1:null}[e.code]
  if(turn!=null){
    e.preventDefault()
    go(turn,tab?'tab':'main',storage)
    return true
  }
  if((e.code==='Enter'||e.code==='Space')&&e.target?.tagName!=='BUTTON'){
    e.preventDefault()
    mainOf(slideAt(storage))?.click()
    return true
  }
  return false
}
// A controller in the menu: bumpers, d-pad or stick change slide, A plays.
// Polled on a timer, a few times a second, only once a pad is plugged in.
function watchPads(){
  if(pads)return
  pads=setInterval(()=>{
    let list=[]
    try{list=Array.from(navigator.getGamepads?.()||[]).filter(Boolean)}catch{}
    const b=i=>list.some(p=>p.buttons[i]?.pressed),x=list.reduce((m,p)=>Math.abs(p.axes[0]||0)>Math.abs(m)?p.axes[0]:m,0)
    const now={left:b(14)||b(4)||x<-.6,right:b(15)||b(5)||x>.6,play:b(0)}
    const was=held
    held=now
    // Only a fresh press counts, and only on the bare home screen.
    if(document.getElementById('pair')||document.body.dataset.screen!=='menu'||document.querySelector('#pop')?.childElementCount||!track())return
    if(now.left&&!was.left)go('prev','main')
    else if(now.right&&!was.right)go('next','main')
    else if(now.play&&!was.play)mainOf(at??0)?.click()
  },110)
}
