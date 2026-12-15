import {icon,logo} from './icons.js'
import {grades,gradeColors,mountains} from './trails.js'
import {colors} from './rider.js'
import {modes} from './config.js'
import {elapsedText,penalty} from './physics.js'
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
const dot=r=>`<i class="grade grade-${r}" style="--paint:${gradeColors[r]}"></i>`
const sport=b=>`<div class="sport switch" aria-label="Equipment" role="group">${['Skis','Snowboard'].map((k,i)=>button('sport:'+i,i?'board':'skis',k,i===+b?'selected':'',`aria-pressed="${i===+b}"`)).join('')}</div>`
export const options=(entries,key,value)=>`<div class="switch">${Object.entries(entries).map(([k,v])=>button(key+':'+k,'',v,k===value?'selected':'',`aria-pressed="${k===value}"`)).join('')}</div>`
const start=(txt='Start run')=>button('start','play',txt,'primary start')
const next=(action,label,ic='right')=>button(action,ic,label,'glass next')
export const soundBtn=settings=>circle('sound',settings.sound?'sound':'mute',settings.sound?'Mute audio':'Turn sound on')
export const header=settings=>`<header>${logo}<nav>
  ${window.ALPINE_WORKSPACE?button('rooms','flag','Race room','glass studio-link','aria-label="Race room"'):''}
  ${button('story','medal','Story','glass studio-link','aria-label="Story · Winter atlas"')}
  ${button('studio','studio','Studio','glass studio-link','aria-label="Open project studio"')}
  ${soundBtn(settings)}${circle('options','settings','Settings')}
</nav></header>`
export function home(c,b,settings,best){
  const m=c.m
  return `<section class="menu page">
    ${header(settings)}
    <div class="home-left">
      <div class="title-block">
        ${region(m)}
        <h1 class="${m.name.length>=7?'long':''}">${m.name}</h1>
        ${skies(m)}
      </div>
      <div class="play-block">
        <button class="run-pick" data-do="map" aria-label="Change run on piste map">${dot(c.route)}<strong>${c.name}</strong><i></i><span>${dist(c)}</span>${icon('down',16)}</button>
        ${sport(b)}
        ${start(c.mode==='park'?'Ride park':c.mode==='bumps'?'Ride moguls':c.mode==='free'?'Free ride':'Start run')}
        <div class="pair">${button('map','map','Piste map','glass')}${button('edit','goggles','Rider','glass')}</div>
      </div>
    </div>
    <div class="menu-foot">
      ${button('help','help','How to play','text-btn')}
      ${best?`<span class="record">${icon('medal',18)} Best ${best}</span>`:''}
    </div>
  </section>`
}
export function editor(board,look){
  const keyNames={jacket:'Jacket',pants:'Trousers',helmet:'Helmet',goggles:'Goggles',deck:board?'Board':'Skis',pack:'Backpack'}
  const palettes=Object.keys(keyNames).map(k=>`<div class="palette">
    <p>${keyNames[k]}<small>${colors[k][look[k]][0]}</small></p>
    <div class="swatches">${colors[k].map(([name,hex],i)=>
    `<button type="button" class="swatch ${k==='pack'&&i===5?'bare':''}" aria-label="${keyNames[k]} · ${name}" title="${name}" data-do="color:${k}:${i}" style="--paint:${hex}" aria-pressed="${look[k]===i}">${look[k]===i?icon('check',16):''}</button>`).join('')}</div>
    </div>`).join('')
  return `<section class="page editor">
    <div id="turn" class="turn zone" aria-label="Drag to rotate the rider">
      <div>${circle('rotate:-1','left','Turn left')}<span>${icon('orbit',19)} Drag to rotate</span>${circle('rotate:1','right','Turn right')}</div>
    </div>
    <div class="deck panel">
      <div class="flex"><h2>Rider</h2>${button('reset-look','restart','Reset','text-btn')}</div>
      ${sport(board)}
      <div class="palettes scroll" tabindex="0">${palettes}</div>
      ${button('back','check','Done','primary')}
    </div>
  </section>`
}
export function maps(relief,r,mode,bestOf){
  const n=relief.n,all=relief.courses,m=all[r].m
  return `<section class="page maps">
    <div class="contour zone" id="relief">
      ${all.map(c=>`<button class="on-map ${c.route===r?'active':''}" data-pin="${c.route}" data-do="route:${c.route}">${dot(c.route)}${c.name}</button>`).join('')}
    </div>
    <div class="map-nav">${back()}${button('reset-map','compass','Reset view','text-btn')}</div>
    <div class="deck panel">
      <div class="summit">
        <div class="flex">${region(m)}<small class="count">0${n+1} / 06</small></div>
        <div class="flex"><h2>${m.name}</h2><div class="flex arrows">${circle('mountain:-1','left','Previous mountain')}${circle('mountain:1','right','Next mountain')}</div></div>
        ${skies(m)}
      </div>
      <div class="course-list scroll">
        ${all.map(c=>`<button data-do="route:${c.route}" aria-pressed="${c.route===r}" class="course">
          ${dot(c.route)}<span><b>${c.name}</b><small>${grades[c.route]} · ${dist(c)} · ↓ ${c.drop} m</small></span>
          ${bestOf(c,mode)?'<small class="pb">'+bestOf(c,mode)+'</small>':''}${c.route===r?icon('check',18):''}
        </button>`).join('')}
      </div>
      <div class="modes">${options(modes,'mode',mode)}</div>
      ${button('choose','check','Select run','primary')}
    </div>
    <div class="mountains">${mountains.map((m,i)=>`<button data-do="pick:${i}" aria-pressed="${n===i}" class="base ${n===i?'chosen':''}"><i class="flag flag-${m.id}"></i>${m.name}</button>`).join('')}</div>
  </section>`
}
export const hold=(key,i,name,extra='')=>`<button data-hold="${key}" class="held-key ${extra}" aria-label="${name}">${icon(i,28)}<span>${name}</span></button>`
export function hud(c,b,prefs){
  return `<section id="surface" class="play page ${prefs.controls?'':'no-keys'}" aria-label="Downhill">
    <div class="timing">
      <div class="hud-route">${dot(c.route)}${c.name}</div>
      <div id="clock">${elapsedText(0)}</div>
      <div id="gates">${icon(c.mode==='race'?'gates':'peak',18)}<span id="counter"></span></div>
    </div>
    <div class="track-progress"><i></i><em></em>${icon('pennant',18)}</div>
    <nav>${circle('camera','camera','Switch camera (C)')}${circle('pause','pause','Pause (Esc)')}</nav>
    <div id="notify" role="status"></div>
    <div class="steer-pad">
      ${hold('left','left','Left')}${hold('right','right','Right')}<i></i>
    </div>
    <div class="speed"><b id="speed">0</b><span>km/h</span></div>
    <div class="actions">${hold('brake','brake','Brake')}${hold('tuck','tuck','Tuck')}${hold('jump','jump','Jump','jump')}</div>
    <div class="launch" id="launch"></div>
  </section>`
}
export function modal(title,content,cls='',close='close'){
  return `<div class="shade"><section role="dialog" aria-modal="true" aria-label="${title}" class="panel modal ${cls}">
    <div class="flex"><h2>${title}</h2>${close?circle(close,'close','Close'):''}</div>${content}</section></div>`
}
export function paused(c){
  return modal('Paused',`
    <p class="sub">${c.m.name} · ${c.name} · ${modes[c.mode]}</p>
    <div class="actions-list">
      ${button('resume','play','Resume','primary')}${button('restart','restart','Restart run','glass')}
      <div class="pair">${button('options','settings','Settings','glass')}${button('help','help','Controls','glass')}</div>
      ${button('quit','home','Back to mountain','text-btn')}
    </div>`,'paused','resume')
}
export function stats(c,r,best,record){
  const misses=r.index-r.passes
  const metric=(i,v,k)=>`<div class="metric">${icon(i,20)}<b>${v}</b><span>${k}</span></div>`
  const race=c.mode==='race',park=c.mode==='park'
  return modal('Run complete',`
    <p class="sub">${c.m.name} · ${c.name} · ${modes[c.mode]}</p>
    <div class="total"><h1>${park?num(r.points||0):elapsedText(r.result)}</h1>${park?'<b>points</b>':''}
    ${record?`<span class="badge">${icon('medal',18)} Personal best</span>`:best?'<small>Best '+best+'</small>':''}</div>
    ${race?`<p class="penalty">${misses?elapsedText(r.time)+' + '+misses*penalty+'s for '+misses+' missed gate'+(misses===1?'':'s'):'All gates clear'}</p>`:''}
    <div class="metrics">
      ${race?metric('gates',r.passes+'/'+r.index,'Gates'):park?metric('timer',elapsedText(r.time,0),'Time'):metric('peak',c.drop+' m','Drop')}
      ${metric('tuck',Math.round(r.top*3.6)+' km/h','Top speed')}
      ${metric('jump',r.maxAir.toFixed(2)+' s','Best air')}
    </div>
    <div class="actions-list">${button('restart','restart','Ride again','primary')}${button('lift','jump','Chairlift up','glass')}
      <div class="pair">${button('end-map','map','Piste map','glass')}${button('quit','home','Mountain','glass')}</div>
    </div>`,'results','quit')
}
export function settings(p){
  const toggle=(k,i,label)=>`<button class="toggle" data-do="set:${k}" role="switch" aria-checked="${!!p[k]}">${icon(i,19)}<span>${label}</span><i></i></button>`
  return modal('Settings',`
  <div class="scroll prefs">
    <h3>Graphics</h3>${options({eco:'Battery',high:'iPad High',ultra:'PC Ultra'},'quality',p.quality)}
    <p>${p.quality==='eco'?'Lower resolution and simplified shadows.':p.quality==='high'?'Detailed snow and shadows with adaptive resolution.':'Highest resolution, shadow detail and forest density.'}</p>
    <h3>Camera</h3>${options({follow:'Chase',wide:'Wide',eyes:'First person'},'cam',p.camera)}
    ${toggle('assist','route','Steering assist')}
    ${toggle('controls','drag','Touch controls')}
    ${toggle('snow','flake','Snow particles')}
    ${toggle('sound','sound','Mountain sound')}
    ${toggle('calm','eye','Reduce camera motion')}
    ${button('help','help','How to play','text-btn')}${button('credits','book','Credits','text-btn')}
  </div>`,'settings')
}
export function help(){
  const row=(ic,title,txt,key)=>`<div class="help-row">${icon(ic)}<span><b>${title}</b><small>${txt}</small></span><kbd>${key}</kbd></div>`
  return modal('How to play',`
    <div class="scroll guide">
      ${row('drag','Carve','Press left or right. Slide between them, or drag anywhere on the snow.','← → / A D')}
      ${row('tuck','Tuck','Hold for a faster descent. Steering gets wider.','↑ / W')}
      ${row('brake','Brake','Hold to slow down. Release to push off.','↓ / S')}
      ${row('jump','Jump','Tap at the lip of a roller to catch air.','Space')}
      ${row('camera','Camera','Cycle between chase, wide and first person.','C')}
      ${row('pause','Pause','Resume, restart or return to the mountain.','Esc')}
      <h3>Pick a line on the piste map</h3>
      <p><b>Time trial</b> · Pass between each pair of flags. A miss adds ${penalty} seconds.</p>
      <p><b>Free ride</b> · Explore the slope without gates or penalties.</p>
      <p><b>Moguls</b> · Turn through the troughs, pop off crests or traverse to the smooth edges for a break.</p>
      <p><b>Snow park</b> · Line up with the ramps. Jump and hold a turn in the air to spin. Land straight for points.</p>
      <p>Steering assist follows the trail when you release the controls. Looks and personal bests stay on this device.</p>
    </div>`,'instructions')
}
export function credits(){
  return modal('Credits',`<div class="scroll credits">
    <h3>AlpineWorld</h3><p>Original terrain, artwork, athlete, weather and sound. The runs and resort statistics are fictional. Piste maps are for gameplay only.</p>
    <h3>Mountain elevations</h3>
    <p>Panoramas produced using Copernicus DEM GLO-30, originally provided through the AWS Open Data Registry.</p>
    <p>Produced using Copernicus WorldDEM-30 © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018 provided under COPERNICUS by the European Union and ESA. All rights reserved.</p>
    <h3>Open source</h3><p>Three.js, Lucide, fflate, Manrope and Barlow. Full acknowledgements and licenses are included in the project archive.</p>
  </div>`)
}

export function atlas({current:c,index,total,completed,runs,saved},outcome){
  const m=c?mountains[c.peak]:null
  const log=completed.map(ch=>`<p><strong>${ch.name} · ${ch.title}</strong> · ${ch.ending}</p>`).join('')
  const locked=r=>runs.includes(String(r))||(c.route!=null&&r!==c.route)
  return modal('Winter atlas',`<div class="scroll atlas">
    <div class="chapters" aria-label="${index} of ${total} chapters completed">${Array.from({length:total},(_,i)=>`<i class="${i<index?'done':i===index?'here':''}"></i>`).join('')}</div>
    ${!saved?'<p>Storage unavailable. Progress may only last this session.</p>':''}
    ${outcome?.hint?`<p class="goal">${outcome.hint}</p>`:''}
    ${outcome?.ending?`<p>${outcome.ending}</p>`:''}
    ${outcome?.act?`<h3>New act · ${outcome.act}</h3>`:''}
    ${c?`<div class="region">${c.act} · ${m.name} · ${m.country} · ${index+1} / ${total}</div>
      <h3>${c.title}</h3><p>“${c.line}”<br><small>${c.who}</small></p>
      <p class="goal">${c.goal} ${c.routes>1&&runs.length?`${runs.length} of ${c.routes} routes mapped.`:''}</p>
      ${m.runs.map(([name],r)=>button('chapter:'+r,'play',dot(r)+name+(runs.includes(String(r))?' · mapped':''),'glass',locked(r)?'disabled':'')).join('')}`:
      `<h3>All ${total} chapters mapped</h3><p>Your winter atlas is complete. Revisit any run from the piste map.</p>`}
    ${index?`<details ${!c?'open':''}><summary>Field notes · ${index} / ${total}</summary>${log}</details>`:''}
    </div>`,'book','quit')
}
