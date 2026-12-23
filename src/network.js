import {gearFor,encodeState,decodeState,ranking,protocol,samplePose,roomCode,pulseMs,validCode} from './race-protocol.js'
import {friendMountain,courseMountain} from './friend-mountains.js'
import {nextCourseButton,roundLabel} from './friend-round-ui.js'
import {modal,button} from './ui.js'
import {modes} from './config.js'
import {mountains,soloRun} from './trails.js'
import {elapsedText} from './physics.js'

export async function post(path,data){
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),7000)
  try{
    const response=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(data),signal:controller.signal})
    const result=await response.json()
    if(!response.ok)throw Object.assign(new Error(result.error),{tag:result.tag})
    return result
  } finally {clearTimeout(timer)}
}

export function invitation(code,href=location.href){
  if(!validCode(code))return ''
  const url=new URL(href)
  url.search='';url.hash=''
  url.searchParams.set('room',code)
  return url.href
}
export function inviteCode(href=location.href){
  const code=roomCode(new URL(href).searchParams.get('room'))
  return validCode(code)?code:''
}
export function roomForm(c,code=''){
  const recent=validCode(code)?code:''
  return modal('Play online',`<div class="scroll atlas online-form">
    <p>Up to six people in your workspace can ski or snowboard together.</p>
    <label>Rider name<input id="alias" maxlength="21" placeholder="Your nickname" autocomplete="off"></label>
    <label>Room code
      <span class="join-line"><input id="code" value="${recent}" maxlength="6" placeholder="ABC234" autocapitalize="characters" spellcheck="false" autocomplete="off">
      ${button('join','enter',recent?'Reconnect':'Join',recent?'primary':'glass')}</span>
    </label>
    <div class="or-host"><span>Or host a room</span></div>
    <div class="postcard online-photo"><img alt="" data-photo="${c.m.id}.webp">
      <div><small>${c.m.name} · ${c.tuning.powder} cm fresh</small><h3>${c.name}</h3></div>
    </div>
    ${soloRun(c.route,c.mountain)?`<p class="s-note solo-note" role="note"><b>Solo run.</b> ${c.name} is ridden alone. Rooms and the co-op resort use the first five pistes of ${soloRun(0,c.mountain)?'the original nine mountains':'each mountain'}: pick one of those in Free ski to host. You can still join a friend’s room.</p>`:`${button('host-resort','peak','Create co-op resort','primary')}
    <small>Choose jobs, open pistes and improve a shared resort. Keep your code to return for the next shift.</small>
    ${button('host','flag','Create race room','glass')}
    <small>${modes[c.mode]} · Race together on the selected piste.</small>`}
    </div>`,'online-sheet','quit')
}

// The co-op service only takes a pose as far down the run as the last one
// (409 'lost' otherwise), but a rider on foot walks back up to a ski and
// side-steps up off a net. Crewmates see the walker held where they got to;
// a new shift or a second lap starts the floor again.
export function onward(pose,floor,key){
  if(floor?.key!==key)floor={key,d:pose[2]}
  pose[2]=floor.d=Math.max(pose[2],floor.d)
  return floor
}

// Poses are stamped in the other skier's simulation clock. A background tab,
// a paused run and a fast computer all advance that clock at different rates.
// Buffer on *receipt* time and map back into the recorded pose interval.
// In a gap hold the last real point, never coast forward then snap back.
export function peerPose(samples,course,now=Date.now()){
  if(!samples?.length)return null
  const due=now-pulseMs
  let i=samples.length-1
  while(i>0&&samples[i].arrival>due)i--
  const a=samples[i],b=samples[i+1]
  let t=a.time
  if(b){
    // Don't invent a long slow glide through a disconnection.
    const start=Math.max(a.arrival,b.arrival-2*pulseMs)
    const k=Math.max(0,Math.min(1,(due-start)/Math.max(1,b.arrival-start)))
    t+=k*(b.time-t)
  }
  return samplePose(samples,t,course)
}

export class Session{
  constructor(hooks,transport=null){
    this.hooks=hooks
    this.transport=transport
    this.post=transport?transport.post.bind(transport):post
    this.samples=new Map()
    this.pending=Promise.resolve()
    this.clock=0
  }
  async connect(code,alias,player,c,cooperative=false){
    this.path=cooperative?'resort':'room'
    if(code!==null&&!validCode(roomCode(code)))throw Object.assign(new Error('Enter a valid six-character code.'),{tag:'invalid'})
    // The service knows routes 0-4 only. A host must pick one; a guest rides the host's piste.
    if(code===null&&!this.transport&&soloRun(c.route,c.mountain))throw Object.assign(new Error(c.name+' is a solo run. Pick one of the first five pistes to host.'),{tag:'solo'})
    const map=c.open&&courseMountain(c)
    if(code===null&&c.open&&(!map||!this.transport))throw Object.assign(new Error('Choose a supported open mountain in Ski with a friend.'),{tag:'invalid'})
    await this.send(code===null?'create':'join',{code:roomCode(code),alias,gear:gearFor(player),
      course:this.transport?{...(map?{open:map.id}:{}),n:c.open?0:c.mountain,r:c.open?0:c.route,mode:c.mode,tuning:c.tuning,day:c.dayKey||''}:{n:soloRun(0,c.mountain)?0:c.mountain,r:soloRun(c.route,c.mountain)?0:c.route,mode:c.mode,tuning:c.tuning}})
  }
  send(op,extra={}){
    const request=this.pending.then(async()=>{
      if(this.closed)return
      const old=this.room
      const data={op,protocol,code:old?.code,round:old?.round,ticket:old?.ticket,seq:(old?.seq||0)+1,...extra}
      const sent=Date.now()
      const room=await this.post(this.path,data)
      if(room.resort)this.path='resort'
      if(this.closed){
        if(!old&&room.ticket)this.post(this.path,{op:'leave',protocol,code:room.code,ticket:room.ticket}).catch(()=>{})
        return
      }
      const delay=Date.now()-sent
      this.received=Date.now()
      const skew=room.clock-sent-delay/2
      this.clock=old?this.clock*.84+skew*.16:skew
      this.room=room
      if(!old||old.round!==room.round){
        this.samples.clear()
        this.finalWork=null
        this.tab='shift'
      }
      for(const slot of this.samples.keys()){
        if(!room.players.some(p=>p.slot===slot&&p.active))this.samples.delete(slot)
      }
      for(const p of room.players){
        if(!p.active||!p.pose||p.slot===room.self)continue
        let samples=this.samples.get(p.slot)||[]
        // A second job on the fast quad starts its clock again at the top.
        if(samples.lap!==(p.lap||0))samples=Object.assign([],{lap:p.lap||0})
        const next=decodeState(p.pose)
        // Catch-up and shared poles are relocations, not a glide through the forest.
        if(room.course?.open&&samples.length&&Math.hypot(next.x-samples.at(-1).x,next.d-samples.at(-1).d)>Math.max(20,48*(next.time-samples.at(-1).time)+5))samples=Object.assign([],{lap:p.lap||0})
        if(!samples.length||next.time>samples.at(-1).time){
          next.arrival=this.received
          samples.push(next)
          samples.received=this.received
        }
        if(samples.length>8)samples.shift()
        this.samples.set(p.slot,samples)
      }
      await this.hooks.receive(this,room,old)
      if(!old)this.schedule()
      return room
    })
    this.pending=request.catch(()=>{})
    return request
  }
  async history(room=this.room){
    const after=room.resort.eventId,entries=[]
    while(entries.length<after){
      if(this.closed)throw Error('Left the resort.')
      const page=await this.post('resort',{op:'history',protocol,code:room.code,ticket:room.ticket,after:entries.length})
      const next=page.events.filter(e=>e.id<=after)
      if(!next.length||next[0].id!==entries.length+1)throw Error('History unavailable.')
      entries.push(...next)
    }
    return entries
  }
  schedule(){
    if(this.closed)return
    this.timer=setTimeout(async()=>{
      if(this.closed)return
      try{
        const r=this.hooks.rider(),me=this.me()
        if(this.room.starts&&!this.room.waiting&&r&&this.remaining()<=0&&!me.result){
          const pose=encodeState(r)
          if(this.room.resort)this.floor=onward(pose,this.floor,this.room.round+':'+(me.lap||0))
          // A co-op job that failed ends above the base. That is not a finish.
          const finish=r.ended&&(!this.room.resort||r.d>=this.room.course.length)?{top:r.top,air:r.maxAir}:null
          if(finish&&!this.room.resort)pose[0]=Math.max(pose[0],-this.remaining())
          const work=this.room.resort?this.finalWork||this.hooks.work(r):undefined
          await this.send('move',{pose,finish,work,song:this.hooks.song?.()??null})
        }else await this.send('pulse')
        this.offline=false
      }catch(e){
        if(e.tag==='lost'||e.tag==='upgrade'||e.tag==='room'){this.hooks.lost(e.message);return}
        if(!this.offline)this.hooks.warn(e.tag?e.message:'Connection interrupted. Retrying…')
        this.offline=true
      }
      this.schedule()
    },this.offline?1800:this.room.starts&&!this.room.waiting&&!this.me().result?pulseMs:850)
  }
  me(){return this.room.players.find(p=>p.slot===this.room.self)}
  remaining(){return (this.room.starts-Date.now()-this.clock)/1000}
  leave(){
    this.closed=true
    clearTimeout(this.timer)
    const r=this.room
    if(r)this.post(this.path,{op:'leave',protocol,code:r.code,ticket:r.ticket}).catch(()=>{})
  }
}

export function lobby(room,friendShare=null,gameCard=""){
  const {n,r,mode}=room.course,m=mountains[n]
  const me=room.players.find(p=>p.slot===room.self)
  const ready=room.players.filter(p=>p.active)
  const done=ready.every(p=>p.result)
  return modal(room.starts?'Standings':friendShare!==null?'Friend room':'Room '+room.code,`<div class="scroll atlas">
    <p>${room.course.open?friendMountain(room.course.open).name+' · Open mountain':m.name+' · '+(friendShare!==null?m.all:m.runs)[r][0]} · ${modes[mode]}${friendShare!==null?roundLabel(room):''} · Round ${room.round}</p>
    ${!room.starts?(friendShare??`<div class="room-share">
      ${button('invite','link','Copy invite link','glass')}
      ${button('copy-code','copy','Copy code','glass')}</div>
      <input id="share-room" hidden readonly aria-label="Room invitation">
      <div class="race-snow">${ready.length} / 6 riders · ${room.course.tuning.powder} cm fresh · ${room.course.tuning.pitch}% pitch</div>`):''}
    ${gameCard}<div id="racers" aria-live="polite"></div>
    ${friendShare!==null&&room.starts&&room.host?button('friend-manual-host','','Invite by text','glass'):''}
    ${room.starts&&me.result?button('room-lift','jump','Ride the lift back up','glass'):''}
    ${!room.starts?button('ready','check',me.ready?'Ready ✓ · Undo':'Ready','glass'):''}
    ${friendShare!==null?nextCourseButton(room):''}
    ${room.host?button(room.starts?'rematch':'launch','play',room.starts?(friendShare!==null?'Ski this piste again':'Rematch'):'Start together','primary',
      (room.starts?done:ready.length>=2&&ready.every(p=>p.ready))?'':'disabled'):''}
    <p class="sub">${room.starts?(done?'Round complete':'Waiting for finishes…'):friendShare!==null?'Ready up when everyone is here.':'Share the code with another workspace member.'}</p>
    ${button('quit','home','Leave room','text-btn')}</div>`,'','quit')
}
export function standings(root,room){
  const list=root.querySelector('#racers')
  if(!list)return
  const lines=ranking(room).map((p,i)=>{
    const row=document.createElement('p')
    const result=p.result
    const status=result?(room.course.mode==='park'?result.points+' pts':elapsedText(result.time)):
      !p.active?'Away':room.starts?Math.floor(p.pose?.[2]||0)+' m':p.ready?'Ready':'Waiting'
    row.textContent=(i+1)+'. '+p.alias+(p.slot===room.self?' (you)':'')+' · '+(p.gear.board?'Board':'Skis')+' · '+status
    return row
  })
  if(lines.length!==list.children.length||lines.some((line,i)=>list.children[i].textContent!==line.textContent))list.replaceChildren(...lines)
}
