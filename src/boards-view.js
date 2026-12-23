// The Leaderboards dialog, the name box and what a finished run adds to the
// results card. The data is boards.js; main.js hands every boards action
// here with what it knows (act). Markup follows the other dialogs (ui.js
// modal): buttons that say what they do, lists a screen reader reads row by
// row, and nothing typed is ever put on the page as markup.
import {mountains} from './trails.js'
import {levelOf} from './identity.js'
import {modes} from './config.js'
import {elapsedText} from './physics.js'
import {medalNames} from './goals.js'
import {icon} from './icons.js'
import {store,board,jumps,who,nameOf,setName,askName,nameHint,nameMax,dateText,dayNote,valueText,heightText,earlierLine,lineName,keptMedal,keptKnown,keptSoon} from './boards.js'

export const esc=v=>String(v).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const btn=(a,i,txt='',cls='',attrs='')=>`<button type="button" data-do="${a}" class="${cls}" ${attrs}>${i?icon(i):''}${txt?'<span>'+txt+'</span>':''}</button>`
const pick=(a,label,on,extra='')=>btn(a,'',label,on?'selected':'',`aria-pressed="${on}" ${extra}`)
// The run's measured European colour and its sign shape (identity.js).
const dot=(r,n=state.n)=>{const l=levelOf(n,r);return `<i class="grade grade-${l.index}" style="--paint:${l.color}" aria-hidden="true"></i>`}
const place=n=>n+(n%100>10&&n%100<14?'th':['th','st','nd','rd'][n%10]||'th')
const medalMark=m=>m>=0?`<i class="medal medal-${m}" title="${medalNames[m]} medal"></i>`:''
const sportName=b=>b?'Snowboard':'Skis'

// What the dialog is showing. Opened on the piste the player has chosen.
const state={tab:'runs',n:0,route:0,mode:'race',board:false,scope:'peak',editing:false}

// Earlier-line rows whose 2.9 reference is still to be ridden: drawn with
// no medal, and drawn again with it once it is ridden in the background
// (fillLater), so opening a board never waits on a reference ride.
let later=[]
// A row: the place, the name, what sets it apart, the medal and the time.
function runRow(e,mode,s){
  const note=[e.t?dateText(e.t):e.old?'Before the boards':'',e.a?'Steering assist':'',e.k?'Trick assist':'',dayNote(e.d)].filter(Boolean).join(' · ')
  const at={mountain:state.n,mode,route:state.route,dayKey:e.d},wait=e.m<0&&e.old&&mode!=='free'&&!keptKnown(at,state.board,s)
  if(wait)later.push({e,mode,at,board:state.board})
  const medal=wait?-1:e.m>=0?e.m:e.old&&mode!=='free'?keptMedal(at,state.board,e.v,-1,s):-1
  const value=valueText(mode,e.v,elapsedText)
  return `<li class="bd-row${e.a||e.k?' assist':''}"${wait?` data-later="${later.length-1}"`:''} aria-label="${place(e.rank)}. ${esc(who(e,s))}, ${value}${medal>=0?', '+medalNames[medal]+' medal':''}${note?'. '+note:''}"><b class="bd-rank" aria-hidden="true">${e.rank}</b><span aria-hidden="true"><b>${esc(who(e,s))}</b><small>${note}</small></span><em aria-hidden="true">${medalMark(medal)}</em><strong aria-hidden="true">${value}</strong></li>`
}
function jumpRow(e,s){
  const m=mountains[e.mountain],where=[state.scope==='all'?m.name:'',m.all[e.r][0],modes[e.o]].filter(Boolean).join(' · ')
  const note=[where,dateText(e.t)].filter(Boolean).join(' · ')
  return `<li class="bd-row" aria-label="${place(e.rank)}. ${esc(who(e,s))}, ${heightText(e.h)}. ${note}"><b class="bd-rank" aria-hidden="true">${e.rank}</b><span aria-hidden="true"><b>${esc(who(e,s))}</b><small>${note}</small></span><strong aria-hidden="true">${heightText(e.h)}</strong></li>`
}
const list=(rows,label)=>`<ol class="bd-list" aria-label="${label}">${rows.join('')}</ol>`
const stepper=label=>`<div class="bd-peak" role="group" aria-label="Mountain">${btn('bd:peak:-1','left','','round','aria-label="Previous mountain"')}<p><i class="flag flag-${mountains[state.n].id}" aria-hidden="true"></i><b>${mountains[state.n].name}</b></p>${btn('bd:peak:1','right','','round','aria-label="Next mountain"')}</div>`

function fillLater(root,s=store){
  later.forEach((w,i)=>{
    const row=root.querySelector(`.boards [data-later="${i}"]`)
    if(row)keptSoon(w.at,w.board,()=>row.isConnected,s).then(()=>{if(row.isConnected)row.outerHTML=runRow(w.e,w.mode,s)},()=>{})
  })
  later=[]
}
function runsBody(s){
  later=[]
  const m=mountains[state.n],run=m.all[state.route][0],sport=sportName(state.board).toLowerCase()
  const v=board(s,state),title=`${run}, ${modes[state.mode]}, ${sport}`
  return `${stepper()}
    ${btn('piste-find:boards:'+state.n+','+state.route,'map','Find a mountain or piste','text-btn')}
    <div class="bd-chips scroll-x" role="group" aria-label="Piste">${m.all.map((r,i)=>pick('bd:run:'+i,dot(i)+esc(r[0]),i===state.route,`title="${levelOf(state.n,i).label}"`)).join('')}</div>
    <div class="bd-chips scroll-x" role="group" aria-label="Discipline">${Object.entries(modes).map(([k,name])=>pick('bd:mode:'+k,name,k===state.mode)).join('')}</div>
    <h3>${dot(state.route)}${esc(run)} · ${modes[state.mode]}</h3>
    ${v.now.length?list(v.now.map(e=>runRow(e,state.mode,s)),'Top ten: '+title):`<p class="bd-empty">No ${state.mode==='park'?'scores':'times'} on ${sport} here yet. ${v.earlier.some(e=>lineName(state.mode,state.route,e.l,state.n)!==earlierLine)?'Finish a run in solo free ski':'Finish a run'} and it goes on the board.</p>`}
    ${[...new Set(v.earlier.map(e=>e.l))].map(l=>{
      const name=lineName(state.mode,state.route,l,state.n)
      return `<h3 class="bd-earlier">${icon('history',16)}${name}</h3><p class="bd-note">${name===earlierLine?'Set before the runs were reshaped. Kept as they were':'The piste as the Winter Atlas, the stories and pasted runs have it, and as it was in older versions'}; the ghost is raced only on its own line.</p>${list(v.earlier.filter(e=>e.l===l).map(e=>runRow(e,state.mode,s)),name+': '+title)}`}).join('')}`
}
function jumpBody(s){
  const all=state.scope==='all',rows=jumps(s,{n:all?null:state.n,board:state.board})
  return `<div class="switch bd-scope" role="group" aria-label="Which mountains">${pick('bd:scope:peak','This mountain',!all)}${pick('bd:scope:all','All mountains',all)}</div>
    ${all?'':stepper()}
    <h3>${icon('jump',17)}Highest jump${all?'':' · '+mountains[state.n].name}</h3>
    ${rows.length?list(rows.map(e=>jumpRow(e,s)),'Highest jumps'+(all?'':' on '+mountains[state.n].name)+', '+sportName(state.board).toLowerCase()):`<p class="bd-empty">No jumps yet. Every run counts: the height of your biggest air above the snow goes here.</p>`}`
}
// The box for the name: in the results, on the boards and from Settings.
export function nameForm(save='name-save',skip='',skipLabel='Not now'){
  return `<div class="name-row"><input id="bd-name" type="text" maxlength="${nameMax}" value="${esc(nameHint())}" placeholder="Your name" aria-label="Your name for records" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="done">${btn(save,'check','Save','primary')}</div>
    ${skip?btn(skip,'',skipLabel,'text-btn'):''}`
}
function nameFoot(s){
  const name=nameOf(s)
  if(state.editing)return `<div class="bd-foot editing">${nameForm('name-save','bd:edit:0','Cancel')}</div>`
  return `<div class="bd-foot"><p>${icon('user',17)}<span>${name?`Records go on as <b>${esc(name)}</b>`:'Records go on as <b>You</b>'}</span></p>${btn('bd:edit:1','',name?'Change name':'Add your name','text-btn')}</div>`
}
export function screen(s=store){
  const runs=state.tab==='runs'
  return `<div class="shade"><section role="dialog" aria-modal="true" aria-label="Leaderboards" class="panel modal boards">
    <div class="flex m-head"><h2>Leaderboards</h2>${btn('close','close','','round','title="Close" aria-label="Close"')}</div>
    <div class="bd-top"><div class="switch" role="group" aria-label="Board">${pick('bd:tab:runs','Pistes',runs)}${pick('bd:tab:jump','Highest jump',!runs)}</div>
    <div class="switch sport" role="group" aria-label="Equipment">${[0,1].map(b=>btn('bd:sport:'+b,b?'board':'skis',sportName(b),b===+state.board?'selected':'',`aria-pressed="${b===+state.board}"`)).join('')}</div></div>
    <div class="scroll bd-body">${runs?runsBody(s):jumpBody(s)}</div>
    ${nameFoot(s)}
    <p class="bd-small"><small>On this device only. Skis and snowboard keep their own boards.</small></p>
  </section></div>`
}
// The name on its own, from Settings.
export const nameDialog=()=>`<div class="shade"><section role="dialog" aria-modal="true" aria-label="Your name" class="panel modal name-dialog">
  <div class="flex m-head"><h2>Your name</h2>${btn('close','close','','round','title="Close" aria-label="Close"')}</div>
  <p class="sub">It goes on your records and leaderboards here. It stays on this device and nobody else sees it. Records you set before keep the name they were set under.</p>
  ${nameForm('name-save')}
</section></div>`

// What a finished run adds to the results card: its place on the board, a
// new highest jump, and the first time a record is set, the name box.
export function results(root,{place:at=0,leap=null,ask=false,board:b=false}){
  const score=root.querySelector('.results .score')
  if(!score)return
  const lines=[]
  if(at)lines.push(`${icon('bars',16)}${place(at)} on the ${sportName(b).toLowerCase()} board`)
  if(leap?.record)lines.push(`${icon('jump',16)}${leap.record==='all'?'New highest jump':'Highest jump on this mountain'} · ${heightText(leap.h)}`)
  if(lines.length)score.insertAdjacentHTML('beforeend',lines.map(l=>`<p class="bd-placed">${l}</p>`).join(''))
  if(ask)root.querySelector('.results .r-next')?.insertAdjacentHTML('afterbegin',`<div class="name-card" role="group" aria-labelledby="name-q">
    <p id="name-q"><b>A new record.</b> What name should go on it?</p>
    ${nameForm('name-save','name-skip')}
    <small>Kept on this device only. Change it any time in Settings.</small>
  </div>`)
}

// The chosen piste and discipline are in view in their sideways rows.
const centre=root=>root.querySelectorAll('.bd-chips .selected').forEach(b=>{
  const row=b.parentElement
  row.scrollLeft=b.offsetLeft-row.offsetLeft-(row.clientWidth-b.offsetWidth)/2
})
// Every boards action from main.js. `ctx` is {pop, dialogs, overlay, close, course, mode, board}.
function redraw(ctx,keep){
  const html=screen()
  const scroll=ctx.pop.querySelector('.bd-body')?.scrollTop||0
  ctx.dialogs[ctx.dialogs.length-1]=html
  ctx.pop.innerHTML=html
  centre(ctx.pop)
  fillLater(ctx.pop)
  const body=ctx.pop.querySelector('.bd-body')
  if(body&&keep!=='bd:peak'&&!/^bd:(tab|scope)/.test(keep||''))body.scrollTop=scroll
  // Focus stays on the control that was used, or the box when it opened.
  const to=state.editing?ctx.pop.querySelector('#bd-name'):ctx.pop.querySelector(`[data-do="${keep}"]`)||ctx.pop.querySelector('[data-do="bd:edit:1"]')
  to?.focus({preventScroll:true})
}
// A dialog drawn and then changed by main.js (the results card) is kept as
// it is now, so coming back to it does not undo those changes.
const keepBelow=ctx=>{
  const top=ctx.dialogs.at(-1)
  if(typeof top==='string'&&top.startsWith('<'))ctx.dialogs[ctx.dialogs.length-1]=ctx.pop.innerHTML
}
export function act(key,a,b,ctx){
  if(key==='boards'){
    Object.assign(state,{tab:a==='jump'?'jump':'runs',n:ctx.course.mountain,route:ctx.course.route,mode:ctx.mode,board:!!ctx.board,editing:false})
    keepBelow(ctx)
    ctx.overlay(screen())
    centre(ctx.pop)
    fillLater(ctx.pop)
    return
  }
  if(key==='name'){keepBelow(ctx);ctx.overlay(nameDialog());ctx.pop.querySelector('#bd-name')?.focus();return}
  if(key==='name-skip'){
    if(askName())setName('')
    ctx.pop.querySelector('.name-card')?.remove()
    return
  }
  if(key==='name-save'){
    const box=ctx.pop.querySelector('#bd-name')
    if(!box)return
    setName(box.value)
    const name=nameOf()
    const card=ctx.pop.querySelector('.name-card')
    if(card){
      card.innerHTML=`<p role="status">${icon('check',17)}<span>${name?`Saved. Your records carry <b>${esc(name)}</b>.`:'No name for now. Your records say You.'}</span></p>`
      keepBelow(ctx)
      return
    }
    if(ctx.pop.querySelector('.name-dialog')){ctx.close();return}
    state.editing=false
    redraw(ctx,'bd:edit:1')
    return
  }
  if(key!=='bd'||!ctx.pop.querySelector('.boards'))return
  if(a==='tab')state.tab=b==='jump'?'jump':'runs'
  if(a==='sport')state.board=b==='1'
  if(a==='peak')state.n=(state.n+mountains.length+(+b|0))%mountains.length
  if(a==='goto'){
    const [n,r]=String(b).split(',').map(Number)
    if(!Number.isInteger(n)||!Number.isInteger(r)||!mountains[n]?.all[r])return
    state.n=n;state.route=r
  }
  if(!mountains[state.n].all[state.route])state.route=0
  if(a==='run')state.route=Math.max(0,Math.min(mountains[state.n].all.length-1,+b|0))
  if(a==='mode'&&Object.hasOwn(modes,b))state.mode=b
  if(a==='scope')state.scope=b==='all'?'all':'peak'
  if(a==='edit')state.editing=b==='1'
  redraw(ctx,a==='goto'?'bd:run:'+state.route:a==='edit'?'bd:edit:1':a==='peak'?'bd:peak:'+b:'bd:'+a+':'+b)
}
// Enter in the name box saves it, wherever the box is.
if(typeof document!=='undefined')document.addEventListener('keydown',e=>{
  if(e.target?.id!=='bd-name'||e.key!=='Enter'||e.isComposing)return
  e.preventDefault()
  e.target.closest('.name-row')?.querySelector('[data-do="name-save"]')?.click()
})
