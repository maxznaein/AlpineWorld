import {icon} from './icons.js'
import {button,circle} from './ui.js'
import {mountains} from './trails.js'
import {duties,roles,projects,messages,liveTask,routePlan,sides,goal} from './resort.js'

const escape=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const me=room=>room.players.find(p=>p.slot===room.self)
const available=room=>room.players.filter(p=>p.active)
const count=v=>Number(v).toLocaleString('en-US')
const userLabel=(p,room)=>p.slot===room.self?'You':escape(p.alias)
const roleName=k=>roles[k]?.short||'Waiting'
const tabList=[['shift','jobs','Shift'],['works','work','Projects'],['mates','studio','Crew']]
const dateLine=room=>'Day '+room.resort.day+' · Shift '+room.round
export function lodge(room){
  const m=mountains[room.course.n]
  return `<div class="shade lodge-shade"><section role="dialog" aria-modal="true" aria-label="Co-op resort" class="panel modal lodge">
    <div class="lodge-top">
      <img alt="" data-photo="${m.id}.webp">
      <div class="lodge-title">
        <span>${icon('peak',16)} Resort co-op</span>
        <h2>${m.name}</h2>
        <p id="lodge-day"></p>
      </div>
      ${circle('quit','close','Leave resort','lodge-exit')}
      <div class="lodge-invite">
        <button type="button" data-do="copy-code" aria-label="Copy code ${room.code}">
          <span><small>Room code</small><b>${room.code}</b></span>${icon('copy',18)}</button>
        ${button('invite','link','Invite','share','aria-label="Copy invite link"')}
      </div>
    </div>
    <input id="share-room" readonly hidden aria-label="Room invitation">
    <div class="lodge-tools">
      <div class="lodge-nav" role="group" aria-label="Resort sections">
        ${tabList.map(([key,ic,title])=>button('lodge:'+key,ic,title,'','aria-pressed="false"')).join('')}
      </div>
      <span class="lodge-fund" aria-label="Team credits">${icon('box',18)}<b id="lodge-balance"></b></span>
    </div>
    <div class="scroll lodge-pages" tabindex="0">
      <div id="lodge-task"></div><div id="lodge-options"></div><div id="lodge-log"></div>
    </div>
    <div id="lodge-footer"></div>
    </section></div>`
}
function card(room){
  const story=room.resort.brief
  if(!story)return ''
  return `<div class="lodge-card"><h3>${escape(story.title)}</h3><p>${escape(story.text)}</p>
    ${story.choices.map(c=>button('story-choice:'+c.id+':'+story.revision,'right',escape(c.label),'glass',room.host?'':'disabled')).join('')}</div>`
}
function objective(room){
  const p=room.resort,open=p.opened>=p.day
  const done=Math.min(goal,p.today.length),name=mountains[room.course.n].runs[room.course.r][0]
  return `<div class="shift-objective">
    <div><h3>${open?name+' is open':'Open '+name}</h3><strong>${open?icon('check',16)+' +60 cr':done+' / '+goal+' jobs'}</strong></div>
    <div class="job-bars">${Array.from({length:goal},(_,i)=>'<i class="'+(i<done?'filled':'')+'"></i>').join('')}</div>
    <p>${open?'Your team earned the opening bonus. Finish the shift to move to the next piste.':
      'Finish three different jobs to open the piste. You can take more than one shift.'}</p>
    </div>${!room.starts?card(room):''}`
}
function chooseRole(room){
  const self=me(room),r=roles[self.role],seed=room.resort.seed
  const name=room.waiting?'Join the crew on the slope':'Choose your job'
  const desc=r?.task||'All jobs have been taken. You can join the next shift.'
  const note=self.role==='scout'?' This shift: '+sides(routePlan(seed))+'.':''
  return `<div class="duty-picker">
    <h3>${name}</h3>
    <div class="duty-grid">${duties.map(k=>{
      const taken=room.players.find(p=>p.role===k&&(p.active||room.starts))
      const you=self.role===k
      const role=roles[k]
      const done=room.resort.today.includes(k)
      const occupant=taken?userLabel(taken,room):done?'Done today':'Available'
      const closed=room.resort.paid?.includes(k)
      return `<button class="duty-tile" data-do="role:${k}" style="--role:${role.color}" aria-pressed="${you}" ${!you&&(taken||closed)?'disabled':''}>
        <span>${icon(role.icon,22)}<b>${role.short}</b>${done?icon('check',15):''}</span>
        <small>${closed&&!taken?'Off duty':occupant}</small></button>`
    }).join('')}</div>
    <p class="duty-desc">${r?'<b>'+r.name+'</b> · ':''}${desc}${note}</p></div>`
}
function results(room){
  const result=me(room).result
  if(!result)return '<p class="debrief-note" role="status">Sending your shift report…</p>'
  const good=result.success
  return `<div class="shift-result ${good?'succeeded':''}">
    ${icon(roles[result.role].icon,26)}
    <div><b>${good?roles[result.role].name+' complete':'No credit this shift'}</b>
    <p>${escape(result.detail)}</p></div>
    <strong>${good?'+'+result.credits+' cr<small>'+'★'.repeat(result.stars)+'</small>':'0 cr'}</strong>
    </div>`
}
function projectsView(room){
  const s=room.resort,live=available(room),self=me(room)
  const needed=Math.floor(live.length/2)+1
  return `<div class="project-head"><h3>Improve the resort</h3>
    <p>Vote to spend team credits. A majority of the active crew builds a project. ${room.starts?'Voting reopens between shifts.':'You can change your vote.'}</p></div>
    <div class="resort-plans">${Object.entries(projects).map(([k,item])=>{
      const built=s.built.includes(k),enough=s.credits>=item.cost
      const votes=live.filter(m=>m.vote===k).length,chosen=self.vote===k
      const label=built?'Built':!enough?(item.cost-s.credits)+' cr short':chosen?'Withdraw':needed===1?'Build':'Vote'
      return `<div class="plan-row"><span>${icon(item.icon,24)}</span>
        <div><h3>${item.name} · ${item.cost} cr</h3><p>${item.benefit}</p>
        ${built?'':`<small>${votes} / ${needed} votes</small>`}</div>
        ${button('build:'+(chosen?'none':k),built?'check':'',label,built?'built':chosen?'voted':'',built||!enough||room.starts?'disabled':'')}</div>`
    }).join('')}</div>`
}
export function radio(){
  return `<div class="radio-strip">${messages.map((m,i)=>button('say:'+i,'',m)).join('')}</div>`
}
function teamList(room){
  return `<div class="team-list"><h3>On the mountain · ${available(room).length} / 6</h3>${room.players.map(p=>{
    const role=roles[p.role]
    const status=!p.active?'Away':p.radio?messages[p.radio.line]:
      p.result?p.result.success?'+'+p.result.credits+' cr':'Back at base':
      p.playing?p.work?liveTask(p.role,p.work,room.resort.seed):'Starting…':
      room.starts?'At the lodge':p.ready?'Ready':'Choosing'
    return `<div class="crew-line" style="--role:${role?.color||'#fff'}">
      ${icon(p.gear.board?'board':'skis',19)}
      <span><b>${userLabel(p,room)}${p.host?' · Lead':''}</b>
        <small>${roleName(p.role)} · ${p.shifts} jobs · ${count(p.earned)} cr</small></span>
      <strong>${status}</strong></div>`
  }).join('')}</div>`
}
function history(room){
  const p=room.resort
  const activity=p.recent.slice().reverse().map(e=>{
    const name=escape(e.by?.alias)
    switch(e.type){
      case 'resort_created':return name+' started this resort'
      case 'member_joined':return name+' joined the crew'
      case 'member_left':return name+' left the resort'
      case 'joined_shift':return name+' joined the shift'
      case 'shift_started':return 'Shift '+e.round+' started'
      case 'duty_finished':return name+(e.success?' earned '+e.credits+' cr for '+roleName(e.role).toLowerCase():' came back to base')
      case 'shift_ended':return 'Shift '+e.round+' ended'
      case 'lodge_opened':return 'The lodge is ready for shift '+e.round
      case 'piste_opened':return mountains[e.n].runs[e.r][0]+' opened · +'+e.bonus+' cr'
      case 'improvement_built':return projects[e.project].name+' built · −'+e.cost+' cr'
      default:return ''
    }
  }).filter(Boolean)
  return `<div class="resort-history"><h3>Resort log</h3><p>${count(p.opened)} piste openings · ${count(p.stars)} stars · ${p.built.length} / ${Object.keys(projects).length} projects</p>
    ${activity.map(line=>'<div>'+line+'</div>').join('')}
    <p>Save the room code. Your resort stays available for 30 days after a visit.</p>
    ${button('team-log','download','Download team log','glass')}
    <p>Share the team’s milestones with a story writer. The log leaves out nicknames and room codes.</p></div>`
}
function footer(room){
  const team=available(room),self=me(room),n=team.filter(m=>m.ready).length
  const lead=team.find(m=>m.host)
  let act='',note=''
  if(!room.starts){
    const waiting=team.filter(p=>!p.ready)
    note=team.length===1?'Invite others or start solo':n+' / '+team.length+' ready'
    if(room.host)act=button('launch','play','Start shift','primary',n===team.length?'':'disabled')
    else act=button('ready','check',self.ready?'Ready · Undo':'Ready up',self.ready?'glass':'primary')
    if(waiting.length===1&&room.host)note='Waiting for '+escape(waiting[0].alias)
    if(!room.host&&self.ready&&n===team.length)note='Waiting for '+escape(lead?.alias)
  }else{
    const away=team.filter(m=>m.playing&&!m.result)
    const finished=!away.length
    const canDrop=room.waiting&&self.role&&(!finished||!room.host)
    note=finished?(room.host?'Everyone is back':'Waiting for '+escape(lead?.alias)):away.length+' still skiing'
    if(canDrop)act=button('drop','play','Join shift','primary')
    else if(room.host)act=button('rematch','right',room.resort.opened===room.resort.day?'Next piste':'Next shift','primary',finished?'':'disabled')
    else act=button('lodge:mates','studio','View crew','glass')
  }
  return `<div class="lodge-actions"><span>${note}</span>${act}</div>`
}
// Avoid replacing the whole dialog when a skier moves. Keep the user's
// keyboard focus and scroll position across live votes or roster edits.
function patch(el,markup){
  if(el._markup===markup)return
  const action=el.contains(document.activeElement)?document.activeElement.dataset.do:null
  el.innerHTML=el._markup=markup
  if(action)Array.from(el.querySelectorAll('button')).find(b=>b.dataset.do===action)?.focus({preventScroll:true})
}
export function refreshLodge(root,room,tab='shift'){
  const view=root.querySelector('.lodge-pages')
  if(!view)return
  const s=room.resort,changing=view.dataset.tab!==tab
  const scroll=changing?0:view.scrollTop
  view.dataset.tab=tab
  root.querySelector('#lodge-day').textContent=dateLine(room)+' · '+room.course.tuning.powder+' cm'
  root.querySelector('#lodge-balance').textContent=count(s.credits)+' cr'
  for(const b of root.querySelectorAll('.lodge-nav button')){
    b.setAttribute('aria-pressed',String(b.dataset.do==='lodge:'+tab))
    if(b.dataset.do==='lodge:mates')b.querySelector('span').textContent='Crew '+available(room).length
  }
  const panes=tab==='works'?[projectsView(room),'','']:tab==='mates'?[teamList(room),radio(),history(room)]:
    [objective(room),room.starts&&!room.waiting?results(room):chooseRole(room),room.starts&&!room.waiting?teamList(room):'']
  for(const [i,id] of ['task','options','log'].entries())patch(root.querySelector('#lodge-'+id),panes[i])
  patch(root.querySelector('#lodge-footer'),footer(room))
  view.scrollTop=scroll
}
export function onlineNotice(room,old){
  if(!old?.resort)return ''
  for(const p of room.players){
    const previous=old.players.find(m=>m.slot===p.slot)
    if(p.slot!==room.self&&p.radio&&p.radio.at!==previous?.radio?.at)return p.alias+' · '+messages[p.radio.line]
  }
  const e=room.resort.recent.at(-1)
  if(e&&e.id>old.resort.eventId){
    if(e.type==='piste_opened')return 'Piste open · +60 team credits'
    if(e.type==='improvement_built')return projects[e.project].name+' built'
    if(e.by?.slot===room.self)return ''
    if(e.type==='duty_finished'&&e.success)return e.by.alias+' finished '+roleName(e.role).toLowerCase()+' · +'+e.credits+' cr'
    if(e.type==='member_joined')return e.by.alias+' joined the crew'
  }
  return room.host&&!old.host?'You now lead the resort':''
}
// Track teammates even when they are beyond the camera. Their markers sit
// above the piste strip so the player's own distance remains legible.
export function crewMarkers(bar,room){
  const others=room.players.filter(p=>p.slot!==room.self&&p.active&&p.playing)
  const old=new Map(Array.from(bar.querySelectorAll('.mate-dot'),elm=>[elm.dataset.id,elm]))
  for(const player of others){
    let marker=old.get(player.slot)
    if(!marker){
      marker=document.createElement('span')
      marker.dataset.id=player.slot
      marker.className='mate-dot'
      marker.style.setProperty('--role',roles[player.role].color)
      marker.setAttribute('aria-label',player.alias+' · '+roles[player.role].name)
      bar.append(marker)
    }
    old.delete(player.slot)
    const at=player.result?.success?1:Math.min(1,Math.max(0,(player.pose?.[2]||0)/room.course.length))
    marker.style.left=(100*at)+'%'
    marker.classList.toggle('mate-back',!!player.result)
  }
  for(const el of old.values())el.remove()
}
