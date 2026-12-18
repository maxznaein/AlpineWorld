import {icon,logo} from './icons.js'
import {mountains,atlasPeaks,timed,soloRun} from './trails.js'
import {levelOf,levelOn} from './identity.js'
import {medalNames} from './goals.js'
import {colors} from './rider.js'
import {modes} from './config.js'
import {elapsedText,penalty} from './physics.js'
import {cast,members,majority} from './career.js'
import {people,labels} from './saga.js'
import {hours,skies as weathers} from './day.js'
import {liftNames,liftFor,tiers} from './lifts.js'
import {help as trickHelp} from './tricks.js'
import {unlocked} from './roam.js'
import {slideNames,lockLine} from './home.js'
import {runCard} from './signage.js'
import {summary as boardsLine,nameOf} from './boards.js'
import {esc} from './boards-view.js'
export const dist=c=>(c.distance/1000).toFixed(2)+' km'
export const num=x=>x.toLocaleString('en-US')
export const button=(a,i,txt='',cls='',attrs='')=>`<button type="button" data-do="${a}" class="${cls}" ${attrs}>${i?icon(i):''}${txt?'<span>'+txt+'</span>':''}</button>`
export const circle=(a,i,label,cls='')=>button(a,i,'','round '+cls,`title="${label}" aria-label="${label}"`)
const back=(name='Back',a='back')=>button(a,'left',name,'text-btn back')
const skies=m=>`<div class="conditions">
  <span aria-label="${m.sky}, ${m.temp} degrees Celsius">${icon(m.type,21)}${m.temp}°C</span><i></i>
  <span title="Summit">${icon('peak',22)}${num(m.summit)} m</span><i></i>
  <span title="Fresh snow">${icon('flake',19)}${m.snow} cm</span>
</div>`
const region=m=>`<div class="region"><i class="flag flag-${m.id}" aria-hidden="true"></i>${m.area}<b></b>${m.country}</div>`
const dot=(r,n,c)=>{const l=c?levelOn(c):levelOf(n,r);return `<i class="grade grade-${l.index}" style="--paint:${l.color}" title="${l.label}"></i>`}
const sport=b=>`<div class="sport switch" aria-label="Equipment" role="group">${['Skis','Snowboard'].map((k,i)=>button('sport:'+i,i?'board':'skis',k,i===+b?'selected':'',`aria-pressed="${i===+b}"`)).join('')}</div>`
export const options=(entries,key,value)=>`<div class="switch">${Object.entries(entries).map(([k,v])=>button(key+':'+k,'',v,k===value?'selected':'',`aria-pressed="${k===value}"`)).join('')}</div>`
const start=(txt='Start run')=>button('start','play',txt,'primary start')
const startLabels={park:'Ride park',bumps:'Ride moguls',free:'Free ride',slalom:'Start slalom',downhill:'Start downhill',cross:'Start cross',glade:'Ride the trees'}
export const medalTag=(i,text='')=>i>=0?`<i class="medal medal-${i}" title="${medalNames[i]} medal" aria-label="${medalNames[i]} medal"></i>${text}`:text
const next=(action,label,ic='right')=>button(action,ic,label,'glass next')
export const soundBtn=settings=>circle('sound',settings.sound?'sound':'mute',settings.sound?'Mute audio':'Turn sound on')
// The top bar: the logo, whatever goes in the middle (the slide tabs) and small round buttons only.
export const header=(settings,middle='')=>`<header>${logo}${middle}<nav aria-label="Rider, records and settings">
  ${circle('edit','goggles','Rider and gear')}${circle('records','medal','Records')}${circle('options','settings','Settings')}${circle('help','help','How to play')}${soundBtn(settings)}
</nav></header>`
// A quiet row under a slide: what it is and where it stands.
const tile=(action,ic,title,text,cls='')=>`<button class="report-btn ${cls}" data-do="${action}" aria-label="${title}. ${text}">${icon(ic,17)}<span><b>${title}</b><small>${text}</small></span>${icon('right',16)}</button>`
const slide=(i,cls,main,more='')=>`<div class="slide ${cls}" id="slide-${i}" role="tabpanel" aria-labelledby="tab-${i}" tabindex="-1"><div class="s-col">${main}</div>${more?`<div class="s-more">${more}</div>`:''}</div>`
// Story: Fall Line, where the player is in it and one button.
function storySlide(v){
  const s=v.saga,it=s.item,fresh=!s.step&&s.stage==='brief',won=it.type==='end',o=v.vento
  const older=o.item.type==='vote'?'Finished. Start another winter':o.step||o.stage==='debrief'?o.role+' · '+o.item.title:'The older story: one season running the lifts'
  return slide(0,'s-story',`
    <p class="kicker">Story</p><small class="edition">Claude edition · 18 Dec 2026</small>
    <h1>Fall Line</h1>
    <p class="lead">${fresh?'Grow up on skis in Vento, from a first run behind Dad to the start gate at the Games. You learn to ski on the way.':won?'Told to the end. Free roam is open on every mountain.':s.role}</p>
    ${won?'':`<div class="s-next"><small>${fresh?'First lesson':it.type==='job'?'Next run':'Next'}</small><b>${it.title}</b>
      <div class="s-bar" role="progressbar" aria-label="${s.done} of ${s.jobs} runs done" aria-valuemin="0" aria-valuemax="${s.jobs}" aria-valuenow="${s.done}"><i style="width:${Math.round(s.done/s.jobs*100)}%"></i></div></div>`}
    ${button(v.book==='saga'?'career':'book:saga','play',won?'Open the story':fresh?'Start the story':'Continue','primary start','data-main')}`,
    tile('book:vento','jobs','One winter at Vento',older))
}
// Co-op: the lodge and the race rooms, or a plain word that this copy has no server.
function coopSlide(v){
  const code=/^[A-Za-z0-9]{4,8}$/.test(v.room||'')?v.room:''
  return slide(1,'s-coop',`
    <p class="kicker">Co-op</p>
    <h1>Our resort</h1>
    ${button('pair','play','Side by side','primary start',v.online?'':'data-main')}
    <p class="lead">${v.online?'Run the resort together, up to six. Take a job on the hill and vote on what to build.':'Start together and bring both riders home. Your team time stops when the second rider crosses the line.'}</p>
    ${v.online?`<p class="s-note">${code?'Your last room is remembered. You can also join another by its code or host a new one.':'Join friends with a six-character code, or host and send them yours.'} Race rooms start here too, on the piste picked in Free ski.</p>
    ${button('rooms','studio',code?'Back to room '+code:'Join or host','primary start','data-main')}`:
    `<div class="s-off" role="note">${icon('offline',22)}<p><b>Two riders · One screen</b>Ride the selected piste together on skis and a board. Use touch or two gamepads. Online · Server required. Open a hosted workspace for room codes.</p></div>`}`,
    v.online?tile('studio','adjust','Team studio','Tune the pistes for everyone in your workspace'):'')
}
// Free ski: the mountain, the piste and everything that hangs off them.
// Until the first lesson is done a new player sees a signpost instead.
function freeSlide(v,c,b,best,medal){
  const m=c.m,t=v.tour
  if(!v.open)return slide(2,'s-free s-locked',`
    <p class="kicker">${padlock}Free ski</p>
    <h1>Nine mountains</h1>
    <p class="lead">${mountains.reduce((t,m)=>t+m.all.length,0)} pistes, ${Object.keys(modes).length} ways to ride them, the Winter Atlas and a lift pass that counts every ride.</p>
    <p class="s-note"><b>${lockLine}.</b></p>
    ${button('slide:0','left','Go to the story','primary start','data-main')}
    ${button('free-open','','Open it now','text-btn open-now','aria-label="Open free ski now, without the lesson"')}`)
  return slide(2,'s-free',`
    <div class="s-top"><p class="kicker">Free ski</p>${region(m)}</div>
    <h1 class="${m.name.length>=7?'long':''}">${m.name}</h1>
    ${skies(m)}
    <button class="pick" data-do="map" aria-label="Piste map. Change mountain, piste or discipline. Now ${c.name}, ${modes[c.mode]}">${dot(c.route,c.mountain)}<span><strong>${c.name}</strong><small>${modes[c.mode]} · ${dist(c)}${best?' · Best '+best:''}</small></span>${medal>=0?medalTag(medal):''}<em>Piste map${icon('right',15)}</em></button>
    ${sport(b)}
    ${button('start','play',startLabels[c.mode]||'Start run','primary start','data-main')}`,
    `${tile('forecast','timer',c.day?c.day.clock+' · '+c.day.label:'Snow report',c.day?c.day.notes[0]:'Choose the hour and the weather')}
    ${roamEntry(m)}
    ${tile('story','map','Winter atlas',t.current?'Chapter '+(t.index+1)+' of '+t.total+' · '+t.current.title:'All '+t.total+' chapters mapped')}
    ${tile('boards','bars','Leaderboards',esc(boardsLine(undefined,b)))}
    ${tile('pass','pin','Lift pass',v.pass.total?v.pass.tier+' · '+num(v.pass.total)+(v.pass.total===1?' lift ridden':' lifts ridden'):'Valid on all '+v.pass.count+' mountains')}
    ${v.online?'':tile('studio','adjust','Studio','Tune this piste')}`)
}
// The home screen: three slides side by side, swiped or stepped between
// (home.js). `v` is what main.js knows about the stories, the atlas, the
// pass and whether this copy can go online.
export function home(c,b,settings,best,medal=-1,v){
  const at=v.slide
  const tabs=`<div class="tabs">${circle('slide:prev','left','Previous slide','step')}
    <div role="tablist" aria-label="Story, co-op or free ski">${slideNames.map((name,i)=>`<button type="button" role="tab" id="tab-${i}" data-do="slide:${i}" aria-selected="${i===at}" aria-controls="slide-${i}" tabindex="${i===at?0:-1}">${name}</button>`).join('')}</div>
    ${circle('slide:next','right','Next slide','step')}</div>`
  return `<section class="menu page home" data-slide="${at}">
    ${header(settings,tabs)}
    <div class="slides">${storySlide(v)}${coopSlide(v)}${freeSlide(v,c,b,best,medal)}</div>
  </section>`
}
export function editor(board,look,portrait=false){
  const keyNames={jacket:'Jacket',pants:'Trousers',helmet:'Helmet',goggles:'Goggles',deck:board?'Board':'Skis',pack:'Backpack',skin:'Skin tone'}
  const palettes=Object.keys(keyNames).map(k=>`<div class="palette" role="group" aria-label="${keyNames[k]}">
    <p>${keyNames[k]}<small>${colors[k][look[k]??0][0]}</small></p>
    <div class="swatches">${colors[k].map(([name,hex],i)=>
    `<button type="button" class="swatch ${k==='pack'&&i===5?'bare':''}" aria-label="${keyNames[k]} · ${name}" title="${name}" data-do="color:${k}:${i}" style="--paint:${hex}" aria-pressed="${look[k]===i}">${look[k]===i?icon('check',16):''}</button>`).join('')}</div>
    </div>`).join('')
  return `<section class="page editor">
    <div id="turn" class="turn zone" aria-label="Drag to rotate the rider">
      <div>${circle('rotate:-1','left','Turn left')}<span>${icon('orbit',19)} Drag to rotate</span>${circle('rotate:1','right','Turn right')}</div>
    </div>
    <div class="deck panel">
      <div class="flex"><h2>Rider</h2>${button('portrait','goggles',portrait?'Full body':'Face','text-btn')}${button('reset-look','restart','Reset','text-btn')}</div>
      ${sport(board)}
      <div class="palettes scroll" tabindex="0">${palettes}</div>
      ${button('back','check','Done','primary')}
    </div>
  </section>`
}
export function maps(relief,r,mode,bestOf,medalOf=()=>-1){
  const n=relief.n,all=relief.courses,m=all[r].m
  return `<section class="page maps">
    <div class="contour zone" id="relief">
      ${all.map(c=>`<button class="on-map ${c.route===r?'active':''}" data-pin="${c.route}" data-do="route:${c.route}">${dot(c.route,c.mountain)}${c.name}</button>`).join('')}
    </div>
    <div class="map-nav">${back()}${button('reset-map','compass','Reset view','text-btn')}</div>
    <div class="deck panel">
      <div class="summit">
        <div class="flex">${region(m)}<small class="count">0${n+1} / 0${mountains.length}</small></div>
        <div class="flex"><h2>${m.name}</h2><div class="flex arrows">${circle('mountain:-1','left','Previous mountain')}${circle('mountain:1','right','Next mountain')}</div></div>
        ${skies(m)}
      </div>
      <div class="course-list scroll" role="group" aria-label="Pistes on ${m.name}">
        ${all.map(c=>`<button data-do="route:${c.route}" aria-pressed="${c.route===r}" class="course">
          ${dot(c.route,c.mountain)}<span><b>${c.name}</b><small>${levelOf(c.mountain,c.route).label} · ${dist(c)} · ↓ ${c.drop} m${soloRun(c.route)?' · Solo run':''}</small></span>
          ${bestOf(c,mode)?'<small class="pb">'+medalTag(medalOf(c,mode))+bestOf(c,mode)+'</small>':''}${c.route===r?icon('check',18):''}
        </button>`).join('')}
      </div>
      <div class="modes" role="group" aria-label="Discipline">${options(modes,'mode',mode)}</div>
      ${button('choose','check','Select run','primary')}
    </div>
    <div class="mountains" role="group" aria-label="Mountains">${mountains.map((m,i)=>`<button data-do="pick:${i}" aria-pressed="${n===i}" class="base ${n===i?'chosen':''}"><i class="flag flag-${m.id}"></i>${m.name}</button>`).join('')}</div>
  </section>`
}
export const hold=(key,i,name,extra='',label=name)=>`<button data-hold="${key}" class="held-key ${extra}" aria-label="${label}">${icon(i,28)}<span>${name}</span></button>`
export function hud(c,b,prefs){
  return `<section id="surface" class="play page ${prefs.controls?'':'no-keys'}" aria-label="Downhill">
    <div class="timing">
      <div class="hud-route">${dot(c.route,c.mountain,c)}${c.name}<span id="section"></span></div>
      <div id="clock">${elapsedText(0)}</div>
      <div id="gates">${icon(timed(c.mode)?'gates':'peak',18)}<span id="counter"></span></div>
      <div id="delta" aria-label="Gap to your best run"></div>
    </div>
    <div class="track-progress"><i></i><em></em>${icon('pennant',18)}</div>
    <nav>${circle('camera','camera','Switch camera (C)')}${circle('pause','pause','Pause (Esc)')}</nav>
    <div id="notify" role="status"></div>${runCard(c,prefs)}
    <div class="steer-pad" role="group" aria-label="Steer">
      ${hold('left','left','Left')}${hold('right','right','Right')}<i></i><b></b>
    </div>
    <div class="speed"><b id="speed">0</b><span>km/h</span></div>
    <div id="underfoot" aria-label="Snow under your skis"></div>
    <div class="actions" role="group" aria-label="Brake, tuck or push, and jump">${hold('brake','brake','Brake')}${hold('tuck','tuck','Tuck · Push','','Tuck, or push off when slow')}${hold('jump','jump','Jump','jump')}</div>
    <div class="ski-pad" role="group" aria-label="A ball for each ski">${['l','r'].map(s=>`<div class="ski-col" data-ski="${s}"><small>Tuck · Push</small><i></i><em></em><b></b><small>Brake</small></div>${hold('jump','jump','Jump','ski-jump '+s)}`).join('')}<p class="ski-tip">Slide both balls to turn. Up to tuck, or push off when slow; down to brake; tips together to plough.</p></div>
    <div class="launch" id="launch"></div>
  </section>`
}
// Every dialog: the title, a round close and the content on a solid card.
// `shade` 'light' keeps the mountain in view behind it (free roam).
export function modal(title,content,cls='',close='close',shade=''){
  return `<div class="shade ${shade}"><section role="dialog" aria-modal="true" aria-label="${title}" class="panel modal ${cls}">
    <div class="flex m-head"><h2>${title}</h2>${close?circle(close,'close','Close'):''}</div>${content}</section></div>`
}
// The one button at the foot of a dialog that only shows or sets things.
export const done=(label='Done')=>button('close','check',label,'primary done')
export function paused(c){
  return modal('Paused',`
    <p class="sub">${c.m.name} · ${c.name} · ${modes[c.mode]}</p>
    <div class="actions-list">
      ${button('resume','play','Resume','primary start')}${button('restart','restart','Restart run','glass')}
      <div class="pair">${button('options','settings','Settings','glass')}${button('help','help','Controls','glass')}</div>
      ${button('snapshot','camera','Photo mode','glass')}
      ${button('boards','bars','Leaderboards','text-btn')}
      ${button('quit','home','Back to mountain','text-btn')}
    </div>`,'paused','resume')
}
// Technique on the results screen: what this run added and what comes next.
export const learning=v=>!v?'':`<div class="technique${v.up?' up':''}">
  <p>${icon('school',18)}<b>${v.up?'You’ve learned '+v.name.toLowerCase():v.name}</b><span>+${v.gained} practice</span></p>
  ${v.up?`<p class="how">${v.text}</p>`:''}
  ${v.next?`<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(v.next.part*100)}"><i style="width:${Math.round(v.next.part*100)}%"></i></div><small>${num(v.next.left)} more to ${v.next.name.toLowerCase()}. Linked turns count most.</small>`:'<small>There is nothing left to learn but the mountain.</small>'}
</div>`
export function stats(c,r,best,record,goal=null,learned=null){
  const misses=r.index-r.passes
  const metric=(i,v,k)=>`<div class="metric">${icon(i,20)}<b>${v}</b><span>${k}</span></div>`
  const race=timed(c.mode),park=c.mode==='park'
  const show=v=>park?num(Math.round(v))+' pts':elapsedText(v)
  // The medal this run earned, and what the next one up would take.
  const earned=goal?goal.medal:-1,next=goal?.targets?.[earned<0?2:earned-1]
  const medalLine=goal?.targets?`<p class="medal-line">${earned>=0?medalTag(earned,medalNames[earned]+' medal'):'No medal yet'}${earned!==0&&next?` · ${medalNames[earned<0?2:earned-1]} at ${show(next)}`:''}</p>`:''
  // The score card first: time or points, then the medal and the best.
  // Then the details, then the way on. Side by side on a wide screen.
  return modal('Run complete',`
    <p class="sub">${c.m.name} · ${c.name} · ${modes[c.mode]}</p>
    <div class="r-cols"><div class="r-main">
    <div class="score"><div class="total"><h1 role="none">${park?num(r.points||0):elapsedText(r.result)}</h1>${park?'<b>points</b>':''}
    ${record?`<span class="badge">${icon('medal',18)} Personal best</span>`:best?'<small>Best '+best+'</small>':''}</div>
    ${medalLine}</div>
    ${race?`<p class="penalty">${misses?elapsedText(r.time)+' + '+misses*penalty+'s for '+misses+' missed gate'+(misses===1?'':'s'):'All gates clear'}</p>`:''}
    ${c.mode==='glade'?`<p class="penalty">${r.hits?r.hits+' tree'+(r.hits===1?'':'s')+' hit':'Not a branch touched'}</p>`:''}
    <div class="metrics">
      ${race?metric('gates',r.passes+'/'+r.index,'Gates'):park?metric('timer',elapsedText(r.time,0),'Time'):metric('peak',c.drop+' m','Drop')}
      ${c.trap&&r.trapSpeed?metric('tuck',Math.round(r.trapSpeed*3.6)+' km/h','Speed trap'):metric('tuck',Math.round(r.top*3.6)+' km/h','Top speed')}
      ${park&&r.grabs?metric('jump',r.grabs+' grab'+(r.grabs===1?'':'s'),'Held'):metric('jump',r.maxAir.toFixed(2)+' s','Best air')}
    </div></div>
    <div class="r-next">${learning(learned)}
    <div class="actions-list">${button('restart','restart','Ride again','primary start')}${button('lift','jump',liftNames[liftFor(c)]+' up','glass')}
      <div class="pair">${button('end-map','map','Piste map','glass')}${button('quit','home','Mountain','glass')}</div>
      ${button('boards','bars','Leaderboard','text-btn')}
    </div></div></div>`,'results','quit')
}
// The reader at the lift gate: a light, a beep and what the pass now says.
export function gate(c,kind,ride){
  return `<div class="gate" role="status"><i></i><span><b>${ride.upgraded?ride.tier+' issued':ride.first?'Welcome to '+c.m.name:'Pass accepted'}</b>
    <small>${liftNames[kind]} · ride ${ride.here} at ${c.m.name}</small></span></div>${button('lift-skip','jump','Skip to top','glass lift-skip')}`
}
export function pass(v){
  const stat=(n,label)=>`<div><b>${n}</b><span>${label}</span></div>`
  const row=(name,n)=>`<li><span>${name}</span><b>${n}</b></li>`
  return modal('Lift pass',`
  <div class="scroll prefs passbook">
    <div class="pass-card tier-${v.level}">
      <div class="flex"><span>AlpineWorld</span><b>${v.tier}</b></div>
      <strong>${v.number||'Not yet scanned'}</strong>
      <small>Valid on all ${v.count} mountains · every lift</small>
      <span class="pass-code" aria-hidden="true"></span>
    </div>
    ${!v.saved?'<p class="warn">Storage unavailable. The pass may only last this session.</p>':''}
    <div class="ledger pass-stats">${stat(num(v.total),'lifts ridden')}${stat(num(v.climbed)+' m','climbed by lift')}${stat(v.resorts.length+' / '+v.count,'resorts')}</div>
    <p class="pass-next">${v.next?`<b>${v.next.left} more ride${v.next.left===1?'':'s'}</b> to a ${v.next.name.toLowerCase()}.`:'<b>Top pass.</b> There is no pass above this one.'}</p>
    <h3>Resorts</h3>
    <ul class="resorts">${mountains.map(m=>`<li class="${v.resorts.includes(m.id)?'been':''}"><i class="flag flag-${m.id}"></i>${m.name}${v.resorts.includes(m.id)?icon('check',14):''}</li>`).join('')}</ul>
    <h3>Lifts</h3>
    <ul class="pass-lifts">${Object.entries(liftNames).map(([k,name])=>row(name,num(v.by[k]))).join('')}${row('Clean boardings <small>on first time, in time</small>',num(v.clean))}</ul>
    <p><small>Take a lift from the results screen after any run and time your boarding at the bottom. Nothing is locked: the pass only keeps count.</small></p>
  </div>${done()}`,'settings pass')
}
// The hour and the sky decide what the snow is like. Each combination
// keeps its own records, so a slushy afternoon never spoils a morning time.
export function forecast(c,day){
  const d=c.day
  const pick=(list,key,now,label)=>`<div class="switch wrap" role="group" aria-label="${label}">${list.map((v,i)=>button(key+':'+i,'',v.label,i===now?'selected':'',`aria-pressed="${i===now}"`)).join('')}</div>`
  return modal('Snow report',`
  <div class="scroll prefs forecast">
    <p class="sub">${c.m.name} · ${d?d.clock+' · '+d.air+'°C':'the mountain’s own conditions'}</p>
    <h3>Time of day</h3>${pick(hours,'hour',day?day.hour:-1,'Time of day')}
    <h3>Weather</h3>${pick(weathers,'sky',day?day.sky:-1,'Weather')}
    ${d?`<ul class="report">${d.notes.map(n=>`<li>${n}</li>`).join('')}</ul>`:'<p>Pick an hour or a sky. The snow, the light and the wind follow: corduroy at first chair, scraped ice by the afternoon, slush in a thaw and a hard refreeze when the sun goes.</p>'}
    <p><small>Your own tracks stay on the piste until you change mountain or conditions. Records, medals and ghosts are kept separately for each report.</small></p>
    ${day?button('day-reset','restart','Back to the mountain’s own conditions','text-btn'):''}
  </div>${done()}`,'settings forecast-panel')
}
// Four groups on cards, two columns where the screen is wide.
export function settings(p,skill=null,picture=''){
  const toggle=(k,i,label)=>`<button class="toggle" data-do="set:${k}" role="switch" aria-checked="${!!p[k]}">${icon(i,19)}<span>${label}</span><i></i></button>`
  const group=(title,body)=>`<div class="set-group"><h3>${title}</h3>${body}</div>`
  return modal('Settings',`
  <div class="scroll prefs"><div class="set-groups">
    ${group('Graphics',`${options(p.localSeat?{eco:'Low',medium:'Medium'}:{auto:'Auto',eco:'Low',medium:'Medium',high:'High',ultra:'Ultra'},'quality',p.localSeat?p.quality:p.auto?'auto':p.quality)}
    <p>${p.auto?`Keeps the game smooth on this device: when frames come slowly it lowers resolution, shadows and snow detail, and tries them again between runs.${picture?' Now: '+picture+'.':''}`:p.quality==='eco'?'Lower resolution, no shadows and simpler snow. For a long day on battery.':p.quality==='medium'?'Balanced resolution and shadows.':p.quality==='high'?'Detailed snow and soft shadows. For a recent tablet or laptop.':'Highest resolution, shadow detail and forest density. For a desktop graphics card.'}</p>
    ${toggle('fps','eye','FPS counter')}
    <h4>Camera</h4>${options({follow:'Chase',wide:'Wide',eyes:'First person'},'cam',p.camera)}
    ${toggle('snow','flake','Snow particles')}
    ${toggle('calm','eye','Reduce camera motion')}`)}
    ${group('Play',`${p.localSeat?'':`<h4>Local progress</h4><div class="pair">${button('export-game','download','Export save','glass')}${button('import-game','play','Import save','glass')}</div>`}${toggle('learn','school','Learn technique as you ride')}
    <p>${p.learn?(skill?`You ride with what you have learned: ${skill}. Practice brings the next stage.`:'You start in a snowplough and practice brings parallel turns, then carving.'):'Everything is open: full carving from the first run.'}</p>
    ${toggle('ghost','timer','Race the ghost of your best run')}
    ${toggle('scenes','play','Cut scenes')}
    ${toggle('trickassist','jump','Trick assist')}<p>${p.trickassist?'Spins and flips finish by themselves on a landable turn, and you stay balanced on rails unless you steer off.':'You turn every spin and flip and stop it yourself, and keep your balance on rails by steering against the lean.'}</p>
    ${button('name','user','Name on records: '+esc(nameOf()||'You'),'text-btn')}`)}
    ${group('Controls',`${toggle('controls','drag','Touch controls')}
    ${toggle('skis','skis','Two ski columns: a ball for each ski')}
    ${toggle('lefty','rotate','Left-handed controls')}
    ${toggle('tilt','orbit','Tilt to steer')}
    ${toggle('assist','route','Steering assist')}
    <p>${p.assist?'Let go and your line follows the trail, eased in off the edges.':'You steer every turn. Let go and the skis keep the line you left them on.'}</p>
    ${toggle('gentle','person','Gentle falls')}
    ${toggle('quickup','restart','Quick recovery')}
    ${toggle('boardhelp','hold','Lift boarding help')}`)}
    ${group('Sound',`${toggle('sound','sound','Mountain sound')}<label>Volume <input id="mixVolume" type="range" min="0" max="100" value="${Math.round((p.volume??1)*100)}"></label>`)}
  </div></div>
  <div class="set-foot">${button('help','help','How to play','text-btn')}${button('credits','book','Credits','text-btn')}${done()}</div>`,'settings setup')
}
// Short sections under headings. The rows are the controls; the tricks
// agent adds its line at the marked spot.
export function help(){
  const row=(ic,title,txt,key)=>`<div class="help-row">${icon(ic)}<span><b>${title}</b><small>${txt}</small></span><kbd>${key}</kbd></div>`
  const mode=(name,txt)=>`<dt>${name}</dt><dd>${txt}</dd>`
  return modal('How to play',`
    <div class="scroll guide">
      <h3>Controls</h3>
      ${row('drag','Carve','Slide your left thumb on the stick: a little for a gentle turn, all the way for a hard one. Hold it and the turn keeps coming round; let go and you hold that line. You can also drag anywhere on the snow.','← → / A D')}
      ${row('tuck','Tuck','Hold for a faster descent. Steering gets wider. Stopped or slow, it pushes you along: poles on skis, the back foot on a board.','↑ / W')}
      ${row('brake','Brake','Hold to slow down. Turn across the hill and you can stop without it.','↓ / S')}
      ${row('jump','Jump','Tap at the lip of a roller to catch air.','Space')}
      ${row('tuck','Grab','In the air, hold Tuck to grab. Add left or right for a different grab, or hold Brake for a tail grab. Let go before you land.','↑ in air')}
      ${row('jump','Tricks',trickHelp,'↑ ↓ at the lip')}
      ${row('camera','Camera','Cycle between chase, wide and first person.','C')}
      ${row('pause','Pause','Resume, restart or return to the mountain.','Esc')}
      <h4>Two ski columns</h4>
      <p>Turn it on in Settings: a column at each edge of the screen with a ball for each ski. Slide both balls the same way to turn; one alone turns as far. Push both up to tuck, pull both down to brake, bring the tips together to plough. Each ball starts where your thumb lands, and Jump is beside each column. In the air the balls spin and grab. A snowboard works the same way.</p>
      <h4>Game controller</h4>
      <p>Left stick or d-pad steers, A jumps, B or the left trigger brakes, X or the right trigger tucks, Start pauses. The on-screen controls hide while you use it. Settings has left-handed controls and tilt to steer.</p>
      <h3>Disciplines</h3>
      <p>Pick a line and a discipline on the piste map.</p>
      <dl class="modes-list">
        ${mode('Time trial','Pass between each pair of flags. A miss adds '+penalty+' seconds.')}
        ${mode('Slalom','A quick rhythm of narrow gates. Set each turn early and stay off the brakes.')}
        ${mode('Downhill','Steeper, wider and faster, with a timed speed trap on the quickest pitch.')}
        ${mode('Cross','Banked turns and rollers. Ride high on the walls and stay low over the bumps.')}
        ${mode('Tree run','Firs stand on the piste. A winding lane is always open. Hit a trunk and you are down.')}
        ${mode('Free ride','Explore the slope without gates or penalties.')}
        ${mode('Moguls','Turn through the troughs, pop off crests or traverse to the smooth edges for a break.')}
        ${mode('Snow park','Line up with the ramps. Jump and hold a turn in the air to spin. Land straight for points.')}
      </dl>
      <h3>Learning to ski</h3>
      <p>Nobody starts out carving. On skis you begin in a snowplough, then learn plough turns, parallel turns, carving and race carving. On a board it is a side slip, skidded turns, linked turns and carving. Each stage holds more edge, turns quicker and tucks lower.</p>
      <p>Linked turns, distance and finished runs are practice, and the results screen shows how far the next stage is. Skis and board are learned separately. Fall Line rides with what a child of that age can do, and online everybody has everything. Settings can open it all at once.</p>
      <h3>Lifts</h3>
      <p>Press the button, or Space, as the carrier reaches the line: grab the hanger, sit as the chair arrives, step in while the cabin doors are open. A miss only costs you one carrier, and the liftie helps after two.</p>
      <h3>Snow and edges</h3>
      <p>Grey-blue patches are ice: edges hold far less there. Soft piles near the sides are slow. Above the trees the wind packs a rippled crust and a headwind costs speed.</p>
      <p>An edge only holds so much. Ask for more at speed and the turn opens out and skids. Forcing a turn on ice puts you on your hip, and a fast run into the bank puts you down, unless Gentle falls is on.</p>
      <h3>Records</h3>
      <p>Every run except Free ride has bronze, silver and gold targets. Each mountain has a fourth, ungroomed itinerary route.</p>
      <p>Steering is yours: the skis hold whatever line you leave them on, as far as straight across the hill. Steering assist in Settings follows the trail when you release the controls, and its records are kept apart. Looks and personal bests stay on this device.</p>
    </div>${done('Got it')}`,'instructions')
}
export function credits(){
  return modal('Credits',`<div class="scroll credits">
    <h3>AlpineWorld</h3><p>Original terrain, artwork, athlete, weather and sound. The runs and resort statistics are fictional. Piste maps are for gameplay only.</p>
    <h3>Mountain elevations</h3>
    <p>Panoramas produced using Copernicus DEM GLO-30, originally provided through the AWS Open Data Registry.</p>
    <p>Produced using Copernicus WorldDEM-30 © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018 provided under COPERNICUS by the European Union and ESA. All rights reserved.</p>
    <h3>Open source</h3><p>Three.js, Lucide, fflate, Manrope and Barlow. Full acknowledgements and licenses are included in the project archive.</p>
  </div>${done()}`,'credits-panel')
}

export function atlas({current:c,index,total,completed,runs,saved},outcome){
  const m=c?mountains[c.peak]:null
  const log=completed.map(ch=>`<p><strong>${ch.name} · ${ch.title}</strong> · ${ch.ending}</p>`).join('')
  const locked=r=>runs.includes(String(r))||(c.route!=null&&r!==c.route)
  const run=(name,r)=>{const done=runs.includes(String(r))
    return `<button type="button" data-do="chapter:${r}" class="tour-run${done?' mapped':''}" ${locked(r)?'disabled':''}>${dot(r,c?.peak)}<span><b>${name}</b>${done?'<small>Mapped</small>':''}</span>${icon(done?'check':'play',16)}</button>`}
  return modal('Winter atlas',`<div class="scroll atlas tour">
    <div class="chapters" aria-label="${index} of ${total} chapters completed">${Array.from({length:total},(_,i)=>`<i class="${i<index?'done':i===index?'here':''}"></i>`).join('')}</div>
    ${!saved?'<p>Storage unavailable. Progress may only last this session.</p>':''}
    ${outcome?.hint?`<p class="goal">${outcome.hint}</p>`:''}
    ${outcome?.ending?`<p>${outcome.ending}</p>`:''}
    ${outcome?.act?`<h3 class="act">New act · ${outcome.act}</h3>`:''}
    ${c?`<div class="region">${c.act} · ${m.name} · ${m.country} · ${index+1} / ${total}</div>
      <h3>${c.title}</h3><p class="quote">“${c.line}”<small>${c.who}</small></p>
      <p class="goal">${c.goal} ${c.routes>1&&runs.length?`${runs.length} of ${c.routes} routes mapped.`:''}</p>
      <div class="tour-runs" role="group" aria-label="Runs for this chapter">${m.runs.map(([name],r)=>run(name,r)).join('')}</div>`:
      `<h3>All ${total} chapters mapped</h3><p>Your winter atlas is complete. Revisit any run from the piste map.</p>`}
    ${index?`<details ${!c?'open':''}><summary>Field notes · ${index} / ${total}</summary>${log}</details>`:''}
    </div>`,'book','quit')
}

// The two stories. Scenes read like a call sheet: who is speaking, what
// they want, and what it did to the numbers.
const euro=n=>(n<0?'−':'')+'€'+num(Math.abs(Math.round(n)))
const signed=(n,unit)=>(n<0?'−':'+')+unit(Math.abs(n))
function scene(lines,who=cast,paper={note:'Note under the wiper',text:'Staff phone'}){
  const met=new Set()
  return `<div class="scene">${lines.map(([id,text])=>{
    if(id==='note')return `<p class="say note"><small>${paper.note}</small>${text}</p>`
    if(id==='text')return `<p class="say note sms"><small>${paper.text}</small>${text}</p>`
    const [name,role]=who[id],first=!met.has(id)
    met.add(id)
    return `<div class="say"><i class="face f-${id}" aria-hidden="true">${name[0]}</i><p><b>${name.split(' ')[0]}</b>${first?`<small>${role}</small>`:''}<span>${text}</span></p></div>`
  }).join('')}</div>`
}
const deltas=g=>{
  if(!g)return ''
  const list=[g.cash?signed(g.cash,n=>'€'+num(n)):'',g.guests?signed(g.guests,n=>n+' visitors a week'):'',g.votes?signed(g.votes,n=>n+(n===1?' member':' members')):'',
    g.form?signed(g.form,n=>n+' form'):'',g.points?signed(g.points,n=>n+(n===1?' point':' points')):''].filter(Boolean)
  return list.length?`<p class="deltas">${list.map(t=>`<span class="${t[0]==='−'?'down':'up'}">${t}</span>`).join('')}</p>`:''
}
function stretch(best,need={}){
  if(!best)return ''
  const parts=[]
  if(best.misses===0)parts.push('miss no gates')
  else if(best.misses<need.misses)parts.push('miss no more than '+best.misses)
  if(best.hits!==undefined)parts.push(best.hits?'touch no more than '+best.hits:'touch nothing')
  if(best.top)parts.push('stay under '+best.top+' km/h')
  if(best.trap)parts.push(best.trap+' km/h through the speed trap')
  if(best.points)parts.push(num(best.points)+' points')
  if(best.medal)parts.push('a bronze-medal time or better')
  if(best.cover)parts.push('groom '+best.cover+'% of the lane')
  if(best.jolts!==undefined)parts.push(best.jolts?'no more than '+best.jolts+(best.jolts===1?' hard knock':' hard knocks'):'not one hard knock')
  if(best.time)parts.push('down inside '+elapsedText(best.time,0))
  return parts.length?` <small>To do it properly: ${parts.join(', ')}.</small>`:''
}
export function career(v,ask=false){
  const it=v.item,saga=v.book==='saga',votes=Math.max(0,Math.min(members,v.votes))
  const talk=lines=>saga?scene(lines,people,labels):scene(lines)
  const place=it.type==='job'?`${mountains[it.n].name} · ${mountains[it.n].runs[it.r][0]} · ${it.work==='groom'?'Night grooming':it.work==='rescue'?'Mountain rescue':it.lesson?'Lesson':modes[it.mode]}`:''
  const carry=button('carry','right','Carry on','primary')
  let body=''
  if(it.type==='job'){
    const goal=`<p class="goal">${it.goal}${v.stage==='debrief'?'':stretch(it.best,it.need)}</p>`
    if(v.stage==='debrief')body=`${talk(v.lines)}${deltas(v.gain)}
      ${carry}
      ${v.tier==='ok'&&it.best?`<p class="goal">${it.goal}${stretch(it.best,it.need)}</p>${button('job','restart','Run it again','glass')}`:''}`
    else body=`${talk(v.lines)}${goal}${saga&&v.form<80?`<p><small>Form ${v.form}. Below 80 the legs give less grip, a shallower tuck and less control at speed.</small></p>`:''}
      ${button('job','play',v.stage==='fail'?'Go again':'Go to the start','primary')}${it.lesson&&v.stage==='fail'?button('move-on','','Move on','glass'):''}`
  }else if(it.type==='choice'){
    body=v.stage==='debrief'?`<p class="goal">${it.options[v.pick].label}</p>${talk(v.lines)}${deltas(v.gain)}${carry}`:
      `${talk(v.lines)}${it.fund?`<p class="goal">${euro(it.fund)} to decide on.</p>`:''}
      ${it.options.map((o,i)=>`<button type="button" data-do="decide:${i}" class="glass option"><span><b>${o.label}</b><small>${o.detail}</small></span></button>`).join('')}`
  }else if(it.type==='close'){
    const m=v.statement
    body=`<table class="books"><tbody>
      <tr><td>Lift tickets, ${num(v.guests)} visitors a week</td><td>${euro(m.takings)}</td></tr>
      <tr><td>Wages, power, diesel, loan, insurance</td><td>${euro(-m.running)}</td></tr>
      <tr><th>${m.net<0?'Lost':'Made'} this month</th><th>${euro(Math.abs(m.net))}</th></tr>
      <tr><td>Account on the first</td><td>${euro(v.cash+m.net)}</td></tr></tbody></table>
      ${talk(v.lines)}${carry}`
  }else if(it.type==='scene')body=`${talk(v.lines)}${deltas(v.gain)}${carry}`
  else if(it.type==='end')body=`${talk(v.lines)}
      <p class="goal">Olympic downhill champion. Free roam is now open on every mountain.</p>
      <p><small>What you chose along the way changed what people said and what you had in your legs. Starting again keeps free roam and everything else you have.</small></p>
      ${button('roam','map','Free roam','primary')}
      ${button('new-winter','restart','Start the story again','glass')}`
  else{
    const r=v.result
    body=`${talk(v.lines)}
      <p class="goal">${r.kept?'You are operations manager of Funivie Vento. The lifts belong to the '+members+' households, and next winter is yours to plan.':'Valserena Group owns the lifts. You are mountain manager of Vento, if you take the job.'}</p>
      <p><small>The season closed with ${euro(v.cash)} in the account and ${num(v.guests)} visitors a week. Every decision and every job changed the count. A different winter ends differently.</small></p>
      ${button('new-winter','restart','Start another winter','glass')}`
  }
  const ledger=saga?`<div class="ledger two"><div><b class="${v.form<50?'red':''}">${v.form}</b><span>Form · out of 100</span></div><div><b>${num(v.points)}</b><span>Ranking points${v.named?' · selected':' · '+v.selection+' for selection'}</span></div></div>`:
    `<div class="ledger"><div><b class="${v.cash<0?'red':''}">${euro(v.cash)}</b><span>Account</span></div><div><b>${num(v.guests)}</b><span>Visitors a week</span></div><div><b>${votes} / ${members}</b><span>Members with you · ${majority} needed</span></div></div>`
  const over=it.type==='vote'||it.type==='end'
  return modal(v.title,`<div class="scroll atlas career">
    <div class="chapters" aria-label="${v.done} of ${v.jobs} jobs done">${Array.from({length:v.jobs},(_,i)=>`<i class="${i<v.done?'done':i===v.done&&it.type==='job'?'here':''}"></i>`).join('')}</div>
    ${!v.saved?'<p>Storage unavailable. Progress may only last this session.</p>':''}
    ${ledger}
    <div class="region">${it.when} · ${v.role}</div>
    <h3>${it.title}</h3>${place?`<p class="place">${place}</p>`:''}
    ${body}
    ${saga&&v.lines?.length?`<div class="foot watch">${button('scene','play','Watch the scene','text-btn')}</div>`:''}
    <div class="pair foot">${button('story','map','Winter atlas','text-btn')}${v.step&&!over?button(ask?'restart-career:yes':'restart-career','restart',ask?'Really start over?':'Start over','text-btn'):''}</div>
    <div class="foot">${button(saga?'book:vento':'book:saga','book','Other story: '+(saga?'One winter at Vento':'Fall Line'),'text-btn')}</div>
    </div>`,'book','quit')
}

// Free roam: a whole day on one mountain, opened by winning the story.
const padlock='<svg class="icon" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.88" stroke-linecap="round" stroke-linejoin="round"><rect x="4.5" y="10.5" width="15" height="10.5" rx="2.4"/><path d="M8 10.5V7.2a4 4 0 0 1 8 0v3.3"/></svg>'
export const roamLine='Win the story to open free roam'
export function roamEntry(m,open=(()=>{try{return unlocked(localStorage)}catch{return false}})()){
  return `<button class="report-btn roam-btn ${open?'':'locked'}" data-do="roam" aria-label="Free roam. ${open?'A whole day on '+m.name+', lift after lift':roamLine}">${icon('route',17)}<span><b>Free roam</b><small>${open?'A whole day on '+m.name+', lift after lift':roamLine}</small></span>${open?icon('right',16):padlock}</button>`
}
// Where the run clock would be: the hour of the day, and the day so far.
export const roamChip=v=>`<div class="roam-chip" aria-label="Free roam. ${v.label}, lap ${v.laps+1}"><b>${v.clock}</b><span>${v.label}</span><small>Lap ${v.laps+1} · ↓ ${num(v.vertical)} m today</small></div>`
const roamTile=(i,v,k)=>`<div class="metric">${icon(i,20)}<b>${v}</b><span>${k}</span></div>`
// At the bottom of a run: no times, only the way back up.
export function roamBase(c,r,v,kinds){
  return modal(c.name,`
    <p class="sub">${c.m.name} · lap ${v.laps} done · ${v.left===1?'one more before the lifts close':'next up '+v.clock+', '+v.label.toLowerCase()}</p>
    <div class="metrics">${roamTile('peak',num(c.drop)+' m','This run')}${roamTile('tuck',Math.round(r.top*3.6)+' km/h','Top speed')}${roamTile('mountain',num(v.vertical)+' m','Today')}</div>
    <div class="actions-list">${kinds.map((k,i)=>button('roam-lift:'+k,'jump',liftNames[k]+' up',i?'glass':'primary start')).join('')}
      ${button('roam-end','home','Call it a day','text-btn')}
    </div>`,'results roam-base','roam-end','light')
}
// The board at the top station: every run on the mountain and what the
// snow is doing this hour. `list` is the five courses as they are now.
export function roamBoard(v,list){
  const m=list[0].m,d=list[0].day,n=list[0].mountain
  return `<div class="shade light"><section role="dialog" aria-modal="true" aria-label="Trail board, ${m.name}" class="panel modal roam-board">
    <div class="summit">
      <div class="flex">${region(m)}<small class="count">0${n+1} / 0${mountains.length}</small></div>
      <div class="flex"><h2>${m.name}</h2><div class="flex arrows">${circle('roam-peak:-1','left','Previous mountain')}${circle('roam-peak:1','right','Next mountain')}</div></div>
    </div>
    <p class="sub">${icon('clock',15)}<b>${v.clock} · ${v.label}</b> · ${d?d.sky.label+' · '+d.air+'°C · '+d.notes[0]:m.sky}</p>
    <div class="course-list scroll">
      ${list.map(c=>`<button data-do="roam-run:${c.route}" class="course">
        ${dot(c.route,c.mountain)}<span><b>${c.name}</b><small>${levelOf(c.mountain,c.route).label} · ${dist(c)} · ↓ ${c.drop} m · ${liftNames[liftFor(c)]}</small></span>${icon('play',15)}
      </button>`).join('')}
    </div>
    <div class="roam-foot"><small>Lap ${v.laps+1} of the day · ↓ ${num(v.vertical)} m so far</small>${button('roam-end','home','Call it a day','text-btn')}</div>
  </section></div>`
}
export function roamDay(s){
  const rode=Object.entries(liftNames).filter(([k])=>s.lifts[k]).map(([k,name])=>name+' '+s.lifts[k]).join(' · ')
  const t=s.totals
  return modal(s.full?'Last lift':'Day done',`
    <p class="sub">${s.runs?s.peaks.map(n=>mountains[n].name).join(' · ')+' · '+s.from+(s.until===s.from?'':' to '+s.until):'Nothing skied yet. The lifts are still turning.'}</p>
    <div class="metrics">${roamTile('route',s.runs,s.runs===1?'Run':'Runs')}${roamTile('mountain',num(s.vertical)+' m','Vertical')}${roamTile('tuck',Math.round(s.top*3.6)+' km/h','Top speed')}${roamTile('brake',s.falls,s.falls===1?'Fall':'Falls')}</div>
    <p class="roam-lifts">${icon('jump',16)}<span>${rode?'Lifts ridden · '+rode:'No lifts ridden'}</span></p>
    <p><small>${t.days?`All your roaming: ${num(t.days)} day${t.days===1?'':'s'} · ${num(t.runs)} run${t.runs===1?'':'s'} · ${num(t.vertical)} m of vertical.`:'A day counts once a run is finished.'}${t.saved?'':' Storage unavailable: the total may only last this session.'}</small></p>
    <div class="actions-list">${button('roam-again','restart','Roam again','primary start')}${button('quit','home','Home','glass')}</div>`,'results roam-day','quit')
}
