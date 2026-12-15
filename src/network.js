import {gearFor,encodeState,decodeState,ranking,protocol,roomCode,pulseMs} from './race-protocol.js'
import {modal,button} from './ui.js'
import {modes} from './config.js'
import {mountains} from './trails.js'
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

export function roomForm(c){
  return modal('Race room',`<div class="scroll atlas">
    <p>Host ${c.m.name} · ${c.name} · ${modes[c.mode]} or join a friend. Up to six riders.</p>
    <label>Rider name<input id="alias" maxlength="21" value="Rider" autocomplete="off"></label>
    ${button('host','plus','Create room','primary')}
    <label>Room code<input id="code" maxlength="6" placeholder="ABC234" autocapitalize="characters" autocomplete="off"></label>
    ${button('join','enter','Join or reconnect','glass')}
    </div>`,'','quit')
}

export class Session{
  constructor(hooks){
    this.hooks=hooks
    this.samples=new Map()
    this.pending=Promise.resolve()
    this.clock=0
  }
  async connect(code,alias,player,c){
    await this.send(code===null?'create':'join',{code:roomCode(code),alias,gear:gearFor(player),
      course:{n:c.mountain,r:c.route,mode:c.mode,tuning:c.tuning}})
  }
  send(op,extra={}){
    const request=this.pending.then(async()=>{
      if(this.closed)return
      const old=this.room
      const data={op,protocol,code:old?.code,round:old?.round,ticket:old?.ticket,seq:(old?.seq||0)+1,...extra}
      const sent=Date.now()
      const room=await post('room',data)
      if(this.closed){
        if(room.ticket)post('room',{op:'leave',protocol,code:room.code,ticket:room.ticket}).catch(()=>{})
        return
      }
      const delay=Date.now()-sent
      this.received=Date.now()
      this.clock=room.clock-sent-delay/2
      this.room=room
      if(!old||old.round!==room.round)this.samples.clear()
      for(const p of room.players){
        if(!p.pose||p.slot===room.self)continue
        const samples=this.samples.get(p.slot)||[]
        const next=decodeState(p.pose)
        if(!samples.length||next.time>samples.at(-1).time){
          samples.push(next)
          samples.received=this.received
        }
        if(samples.length>8)samples.shift()
        this.samples.set(p.slot,samples)
      }
      await this.hooks.receive(this,room,old)
      if(!old)this.schedule()
    })
    this.pending=request.catch(()=>{})
    return request
  }
  schedule(){
    if(this.closed)return
    this.timer=setTimeout(async()=>{
      if(this.closed)return
      try{
        const r=this.hooks.rider(),me=this.me()
        if(this.room.starts&&r&&this.remaining()<=0&&!me.result){
          const pose=encodeState(r)
          const finish=r.ended?{top:r.top,air:r.maxAir}:null
          if(finish)pose[0]=Math.max(pose[0],-this.remaining())
          await this.send('move',{pose,finish})
        }else await this.send('pulse')
        this.offline=false
      }catch(e){
        if(e.tag==='lost'||e.tag==='upgrade'){this.hooks.lost(e.message);return}
        if(!this.offline)this.hooks.warn(e.tag?e.message:'Connection interrupted. Retrying…')
        this.offline=true
      }
      this.schedule()
    },this.offline?1800:this.room.starts?pulseMs:850)
  }
  me(){return this.room.players.find(p=>p.slot===this.room.self)}
  remaining(){return (this.room.starts-Date.now()-this.clock)/1000}
  leave(){
    this.closed=true
    clearTimeout(this.timer)
    const r=this.room
    if(r)post('room',{op:'leave',protocol,code:r.code,ticket:r.ticket}).catch(()=>{})
  }
}

export function lobby(room){
  const {n,r,mode}=room.course,m=mountains[n]
  const me=room.players.find(p=>p.slot===room.self)
  const ready=room.players.filter(p=>p.active)
  const done=ready.every(p=>p.result)
  return modal(room.starts?'Standings':'Room '+room.code,`<div class="scroll atlas">
    <p>${m.name} · ${m.runs[r][0]} · ${modes[mode]} · Round ${room.round}</p>
    <div id="racers"></div>
    ${!room.starts?button('ready','check',me.ready?'Ready ✓ · Undo':'Ready','glass'):''}
    ${room.host?button(room.starts?'rematch':'launch','play',room.starts?'Rematch':'Start together','primary',
      (room.starts?done:ready.length>=2&&ready.every(p=>p.ready))?'':'disabled'):''}
    <p class="sub">${room.starts?(done?'Round complete':'Waiting for finishes…'):'Share the code with another workspace member.'}</p>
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
  list.replaceChildren(...lines)
}
