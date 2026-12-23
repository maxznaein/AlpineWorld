import {icon} from './icons.js'
import {button,circle} from './ui.js'
import {mountains,makeCourse} from './trails.js'
import {parseDay} from './day.js'
import {afterDark} from './work.js'
import {duties,roles,projects,legacy,messages,liveTask,routePlan,sides,goal,weathers,troubles,nextProject} from './resort.js'

const escape=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const me=room=>room.players.find(p=>p.slot===room.self)
const available=room=>room.players.filter(p=>p.active)
const count=v=>Number(v).toLocaleString('en-US')
const userLabel=(p,room)=>p.slot===room.self?'You':escape(p.alias)
const roleName=k=>roles[k]?.short||'Waiting'
const tabList=[['shift','jobs','Shift'],['works','work','Projects'],['mates','studio','Crew']]
const dateLine=room=>'Day '+room.resort.day+' · Shift '+room.round
// Rules 2 came with the second package. An older service sends none of its
// fields, and the lodge then offers only what that service understands.
const steer=room=>room.resort.rules>=2
const shown=room=>Object.entries(projects).filter(([k])=>steer(room)||legacy.includes(k))
const nameOf=(room,slot)=>{const p=room.players.find(m=>m.slot===slot);return p?userLabel(p,room):'A rider'}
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
    </div>${steer(room)?board(room):''}${!room.starts?card(room):''}`
}
// The lodge board: trouble on the hill, the weather, the lead's plan, what
// the resort needs next and who did what. Everything comes from the ledger.
function board(room){
  // Back at base mid-shift the result comes first; the crew list is below it.
  if(room.starts&&!room.waiting)return `<div class="lodge-board">${trouble(room)}</div>`
  return `<div class="lodge-board">${trouble(room)}${forecast(room)}${needs(room)}${credit(room)}</div>`
}
function trouble(room){
  const t=room.resort.trouble
  if(!t)return ''
  const k=troubles[t.kind],ready=t.done.map(d=>d.role)
  const jobs=k.need.map(r=>`<span class="${ready.includes(r)?'did':''}" style="--role:${roles[r].color}">${icon(ready.includes(r)?'check':roles[r].icon,15)}${roles[r].short}${ready.includes(r)?' · '+nameOf(room,t.done.find(d=>d.role===r).slot):''}</span>`).join('')
  const how=t.need===1?'One of these jobs clears it.':t.done.length?'One more job clears it. Done in the same shift, it pays the most.':
    'Two riders in one shift clear it well (+40 cr, +3 ★). One rider alone takes two shifts (+15 cr, +1 ★).'
  return `<div class="trouble-card" role="status">${icon(k.icon,22)}<div><h3>${k.name}</h3>
    <p>${k.text} ${k.cost}</p><div class="trouble-jobs">${jobs}</div><small>${how}</small></div></div>`
}
function forecast(room){
  const p=room.resort,w=weathers[p.weather.now]||weathers.clear,n=weathers[p.weather.next]||weathers.clear
  const night=p.built.includes('lights'),park=p.built.includes('park'),plan=p.plan
  const lead=room.host&&!room.starts
  const toggle=(key,on,label,ic)=>button('crew:'+key,ic,label+(on?' · on':''),on?'voted':'',lead?'aria-pressed="'+on+'"':'disabled aria-pressed="'+on+'"')
  return `<div class="lodge-weather">
    <span>${icon(room.course.night?'moon':w.icon,20)}<b>${room.starts?'This shift':'Next out'}</b><small>${room.course.night?'Under the lights':w.name} · ${room.course.tuning.powder} cm</small></span>
    <span>${icon(n.icon,20)}<b>Shift after</b><small>${n.name}${n.powder?' · +'+n.powder+' cm':''}</small></span>
    </div>${night||park?`<div class="lodge-plan" role="group" aria-label="Shift plan">
    ${night?toggle('night',plan.night,'Night shift','moon'):''}${park?toggle('park',plan.park,'Park line','jump'):''}
    <small>${room.starts?'The plan is set for this shift.':room.host?'You lead: set the plan before the start.':'The lead sets the plan. Use the radio to ask.'}</small></div>`:''}`
}
function needs(room){
  const p=room.resort,lines=[]
  if(p.trouble)lines.push(troubles[p.trouble.kind].need.filter(r=>!p.trouble.done.some(d=>d.role===r)).map(r=>roles[r].short).join(' or ')+' for the trouble on the hill')
  if(p.opened<p.day){
    const left=duties.filter(r=>!p.today.includes(r)&&!p.paid?.includes(r)).map(r=>roles[r].short)
    lines.push((goal-Math.min(goal,p.today.length))+' more different '+(goal-p.today.length===1?'job':'jobs')+' to open the piste'+(left.length?': '+left.slice(0,3).join(', ')+(left.length>3?'…':''):''))
  }
  const next=nextProject(p)
  if(next)lines.push(next.name+(next.short||next.low?' · '+[next.short&&next.short+' cr',next.low&&next.low+' ★'].filter(Boolean).join(' and ')+' to go':' · ready to vote'))
  return lines.length?`<div class="lodge-needs"><h3>The resort needs</h3>${lines.map(l=>'<p>'+escape(l)+'</p>').join('')}</div>`:''
}
function credit(room){
  const crew=[...room.players].sort((a,b)=>(b.earned||0)-(a.earned||0))
  return `<div class="lodge-credit"><h3>Crew totals</h3>${crew.map(p=>`<div style="--role:${roles[p.role]?.color||'#fff'}">
    <b>${userLabel(p,room)}</b><span>${p.shifts} ${p.shifts===1?'job':'jobs'}</span><span>${p.stars||0} ★</span><span>${p.fixes||0} fixed</span><span>${count(p.earned)} cr</span></div>`).join('')}
    <small>Reputation ${count(room.resort.stars)} ★ · Crew totals show job earnings. Team balance also includes bonuses and spending.</small></div>`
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
      const t=room.resort.trouble,urgent=t&&troubles[t.kind].need.includes(k)&&!t.done.some(d=>d.role===k)
      return `<button class="duty-tile${urgent?' urgent':''}" data-do="role:${k}" style="--role:${role.color}" aria-pressed="${you}" ${!you&&(taken||closed)?'disabled':''}>
        <span>${icon(role.icon,22)}<b>${role.short}</b>${done?icon('check',15):''}</span>
        <small>${closed&&!taken?'Off duty':occupant}${urgent&&!taken?' · needed':''}</small></button>`
    }).join('')}</div>
    <p class="duty-desc">${r?'<b>'+r.name+'</b> · ':''}${desc}${note}</p></div>`
}
const award=n=>Number.isSafeInteger(n)&&n>0?n:0
const isDuty=r=>typeof r?.success==='boolean'&&Object.hasOwn(roles,r.role)
const sameReport=(a,b)=>a.role===b.role&&a.success===b.success&&a.credits===b.credits&&a.stars===b.stars&&a.detail===b.detail
// Current-shift credits are not the career totals on the Crew tab. The
// recent ledger keeps earlier fast-quad jobs while a player's latest
// report can be cleared or can outlive the rolling activity list.
export function shiftContributions(room){
  if(!room.starts)return []
  const rows=new Map(room.players.map(p=>[p.slot,{slot:p.slot,alias:p.alias,player:p,reports:[]}]))
  const seen=new Set()
  for(const e of room.resort.recent||[]){
    const {by,id,round,type}=e
    if(type!=='duty_finished'||round!==room.round||!by?.slot||!Number.isSafeInteger(id)||seen.has(id)||!isDuty(e))continue
    if(!rows.has(by.slot)){
      if(!by.alias)continue
      rows.set(by.slot,{slot:by.slot,alias:by.alias,player:null,reports:[]})
    }
    seen.add(id)
    rows.get(by.slot).reports.push(e)
  }
  return Array.from(rows.values(),({slot,alias,player:p,reports})=>{
    if(isDuty(p?.result)&&!reports.some(e=>sameReport(e,p.result)))reports.push(p.result)
    let jobs=0,credits=0,stars=0
    for(const e of reports)if(e.success){jobs++;credits+=award(e.credits);stars+=award(e.stars)}
    let status
    if(!p)status='Left the crew'
    else if(!p.active)status='Disconnected'
    else if(p.result)status=p.result.success?'Finished':'Back at base'
    else if(p.playing)status=p.pose?'Still skiing':'Starting'
    else status=p.lapped?'Ready for the next lap':'At the lodge'
    return {slot,alias,status,role:p?.role,jobs,credits,stars,reports,
      pending:!!p&&!p.result&&!!p.role,partial:!!p?.lapped&&reports.length<(p.result?2:1)}
  })
}
function shiftSummary(room){
  const rows=shiftContributions(room)
  if(!rows.length)return ''
  return `<section class="shift-contributions" aria-labelledby="shift-contributions-title">
    <h3 id="shift-contributions-title">This shift · Crew contributions</h3>
    <ul>${rows.map(p=>{
      const reports=p.reports.map(e=>roleName(e.role)+(e.success?'':' (no credit)'))
      const detail=reports.length?reports.join(' · ')+(p.pending?' · '+roleName(p.role)+' pending':''):p.role?roleName(p.role):'No job assigned'
      return `<li>
        <div class="shift-contributor"><b>${userLabel(p,room)}</b><span>${p.status}</span></div>
        <div class="shift-duties">${detail}${p.partial?' · earlier report unavailable':''}</div>
        <div class="shift-awards"><span>${p.jobs} ${p.jobs===1?'job':'jobs'}</span>
          <b>${count(p.credits)} credits</b><span>${count(p.stars)} ${p.stars===1?'star':'stars'}</span></div>
        </li>`
    }).join('')}</ul>
    <small>Confirmed job reports only. Team bonuses count separately.</small>
  </section>`
}
function nextDuty(room){
  const p=room.resort,self=me(room)
  if(!steer(room)||!room.starts||!self?.playing||!self.result||self.lapped||!p.built.includes('quad'))return null
  const busy=room.players.filter(m=>m.slot!==room.self&&(m.playing||m.active)).map(m=>m.role)
  const free=duties.filter(r=>!(p.paid||[]).includes(r)&&!busy.includes(r))
  const need=p.trouble?troubles[p.trouble.kind]?.need||[]:[]
  return free.find(r=>need.includes(r)&&!p.trouble.done.some(d=>d.role===r))||free.find(r=>!p.today.includes(r))||free[0]||null
}
function results(room){
  const self=me(room),result=self.result
  if(!result)return '<p class="debrief-note" role="status">Sending your shift report…</p>'
  const good=result.success,role=roles[result.role],next=nextDuty(room)
  return `<div class="shift-result ${good?'succeeded':''}">
    ${icon(role?.icon||'jobs',26)}
    <div><b>${good?(role?.name||'Job')+' complete':'No credit for this job'}</b>
    <p>${escape(result.detail)}</p></div>
    <strong>${good?'+'+award(result.credits)+' cr<small>'+'★'.repeat(Math.min(award(result.stars),6))+'</small>':'0 cr'}</strong>
    </div>${next?`<div class="lodge-lap">${icon('route',20)}
    <p>The fast quad is running. Ride up and take another job before the shift ends.</p>${button('crew:again','up','Ride the quad','primary')}</div>`:''}`
}
function projectsView(room){
  const s=room.resort,live=available(room),self=me(room),lead=live.find(m=>m.host)
  const needed=Math.floor(live.length/2)+1
  return `<div class="project-head"><h3>Grow the resort</h3>
    <p>Anyone can propose a project with team credits. More than half the active crew builds it${steer(room)?', and on a split crew the lead decides':''}. ${room.starts?'Voting reopens between shifts.':'You can change your vote.'}</p>
    ${steer(room)?`<p class="plan-funds">${icon('box',16)} ${count(s.credits)} cr · ${icon('medal',16)} Reputation ${count(s.stars)} ★</p>`:''}</div>
    <div class="resort-plans">${shown(room).map(([k,item])=>{
      const built=s.built.includes(k),enough=s.credits>=item.cost,known=s.stars>=(item.rep||0)
      const voters=live.filter(m=>m.vote===k),votes=voters.length,chosen=self.vote===k
      const label=built?'Built':!known?(item.rep-s.stars)+' ★ short':!enough?(item.cost-s.credits)+' cr short':chosen?'Withdraw':needed===1?'Build':votes?'Back it':'Propose'
      const who=votes?'Proposed by '+voters.map(m=>userLabel(m,room)).join(', ')+(steer(room)&&lead&&!voters.includes(lead)?' · the lead can decide':''):''
      return `<div class="plan-row${built?' is-built':''}"><span>${icon(item.icon,24)}</span>
        <div><h3>${item.name} · ${item.cost} cr${item.rep?' · '+item.rep+' ★':''}</h3><p>${item.benefit}${steer(room)&&item.play?' <b>'+item.play+'</b>':''}</p>
        ${built?'':`<small>${votes} / ${needed} votes${who?' · '+who:''}</small>`}</div>
        ${button('build:'+(chosen?'none':k),built?'check':'',label,built?'built':chosen?'voted':'',built||!enough||!known||room.starts?'disabled':'')}</div>`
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
        <small>${roleName(p.role)} · ${p.shifts} jobs · ${p.stars||0} ★${p.fixes?' · '+p.fixes+' fixed':''} · ${count(p.earned)} cr</small></span>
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
      case 'shift_ended':return 'Shift '+e.round+' ended'+(e.cost?' · −'+e.cost+' ★ for the '+(e.trouble==='lost'?'missing guest':'open storm slope'):'')
      case 'lodge_opened':return 'The lodge is ready for shift '+e.round
      case 'piste_opened':return mountains[e.n].runs[e.r][0]+' opened · +'+e.bonus+' cr'
      case 'improvement_built':case 'upgrade_built':return (projects[e.project]?.name||'A project')+' built · −'+e.cost+' cr'
      case 'trouble_started':return (troubles[e.kind]?.name||'Trouble on the hill')+' · '+(e.need===1?'one job':'two jobs')+' to clear'
      case 'trouble_cleared':return (troubles[e.kind]?.name||'Trouble')+' cleared '+(e.well?'together':'at last')+' · +'+e.credits+' cr · +'+e.stars+' ★'
      default:return ''
    }
  }).filter(Boolean)
  return `<div class="resort-history"><h3>Resort log</h3><p>${count(p.opened)} piste openings · ${count(p.stars)} stars · ${p.built.length} / ${shown(room).length} projects</p>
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
    // Back from a fast-quad lap the lead (or a solo crew) still has the second job to ski.
    const canDrop=room.waiting&&self.role&&(!finished||!room.host||self.lapped)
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
    [objective(room),room.starts&&!room.waiting?results(room):chooseRole(room),room.starts?shiftSummary(room):'']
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
    if(e.type==='improvement_built'||e.type==='upgrade_built')return (projects[e.project]?.name||'A project')+' built'
    if(e.type==='trouble_started')return troubles[e.kind]?.name||''
    if(e.type==='trouble_cleared')return 'Trouble cleared · +'+e.credits+' cr'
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

// The course a shift is ridden on: the ledger's piste with its weather, and
// after dark under the floodlights. An older service sends neither. On the
// park line tricks score as in the park (tricks.js), for the air bonus.
export function shiftScene(c){
  const course=makeCourse(c.n,c.r,c.tuning,c.mode,parseDay(c.day))
  course.park=!!c.park
  return c.night?afterDark(course):course
}
// Lodge buttons added with rules 2 (data-do="crew:<what>"). Returns the
// service op and its fields for teamSend.
export function crewAction(what,session){
  const room=session?.room,p=room?.resort
  if(!p||!steer(room))return ['pulse',{}]
  if(what==='night'||what==='park'){
    const plan={...p.plan,[what]:!p.plan[what]}
    return ['plan',{night:!!plan.night,park:!!plan.park}]
  }
  if(what==='again'){
    // The same eligible job powers the visible CTA. Preserve the report
    // if the last vacancy filled while the lobby was on screen.
    const role=nextDuty(room)
    if(!role)return ['pulse',{}]
    session.finalWork=null
    return ['again',{role}]
  }
  return ['pulse',{}]
}
// Safari on a phone freezes timers and drops requests while the app is in
// the background or the screen is locked. On the way back, ask the service
// for the room at once instead of waiting out a stalled timer.
export function onWake(current){
  const wake=()=>{
    const s=current()
    if(document.visibilityState==='hidden'||!s?.room||s.closed)return
    s.offline=false
    s.send('pulse').catch(()=>{})
  }
  document.addEventListener('visibilitychange',wake)
  addEventListener('pageshow',e=>{if(e.persisted)wake()})
}
// On a phone or tablet the system share sheet is the easy way to send an
// invitation. Called inside the tap, as iOS requires. False where it is missing.
export function shareInvite(url){
  if(typeof navigator.share!=='function'||!matchMedia('(pointer:coarse)').matches)return false
  navigator.share({title:'AlpineWorld',text:'Join my AlpineWorld room',url}).catch(()=>{})
  return true
}
