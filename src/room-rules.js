// The protocol-4 state transition used by both the transactional workspace
// store and the host's volatile store. Identity is supplied by the transport.
import {demand,str,token,validSeq} from '../workspace/common.js'
import {maxRiders,activeMs,validPose,validSong,poseFields,validCode,gearKeys,protocol} from './race-protocol.js'
import {modes,settingsFor,validCourse} from './config.js'
import {makeCourse,mountains} from './trails.js'
import {penalty} from './physics.js'
import {privateCourse,friendPose} from './friend-round.js'

const lifetime=3*60*60*1000, seatMs=180000
const noRoom='This room has expired or the code is incorrect.'
const lost='This racer joined on another device or left the room.'
function validateGear(raw){
  demand(raw&&typeof raw.board==='boolean'&&raw.look,'Choose skis or a snowboard.')
  const look={}
  for(const k of gearKeys){
    const i=raw.look[k]
    demand(Number.isInteger(i)&&i>=0&&i<(k==='jacket'?8:6),'Invalid rider colours.')
    look[k]=i
  }
  return {board:raw.board,look}
}
export function snapshot(input){
  demand(input&&input.open===undefined&&Number.isInteger(input.n)&&Number.isInteger(input.r)&&validCourse(input.n+'-'+input.r)&&Object.hasOwn(modes,input.mode),'Select a piste and race type.')
  const {n,r,mode}=input,tuning=settingsFor(mountains[n],input.tuning),course=makeCourse(n,r,tuning,mode)
  return {n,r,mode,tuning,length:course.length,gates:course.gates.length}
}
export function profile(actor,incoming){
  const alias=str(incoming.alias||actor.label,21)
  demand(!/[\u0000-\u001F\u007F<>@]/.test(alias),'Use a short rider name without email addresses or symbols.')
  return {alias,gear:JSON.stringify(validateGear(incoming.gear)),slot:token(8),ticket:token(17)}
}
function finishResult(p,course,now,start,stats){
  demand(p[2]>=course.length&&p[0]>=course.length/43&&p[0]*1000<=now-start+2500,'The finish has not been reached.',409,'finish')
  demand(p[17]===course.gates&&Number.isInteger(p[18])&&Number.isInteger(p[19])&&p[19]<=200000,'Invalid result.')
  const top=Number(stats?.top),air=Number(stats?.air)
  demand(top>=0&&top<=43.01&&air>=0&&air<60,'Invalid result metrics.')
  return JSON.stringify({time:p[0]+penalty*(p[17]-p[18]),gates:p[18],points:p[19],top,air})
}
function order(a,b){return a.joined-b.joined||(a.slot<b.slot?-1:a.slot>b.slot?1:0)}
function publicState(s,me,now,fixedHost){
  const players=s.people.filter(p=>p===me||(fixedHost&&p.user_id===s.host_id)||p.ping>=now-activeMs||p.result).sort(order).map(p=>{
    const pose=p.pose?JSON.parse(p.pose):null
    return {slot:p.slot,alias:p.alias,gear:JSON.parse(p.gear),ready:!!p.ready,host:p.user_id===s.host_id,
      pose:pose&&pose.slice(0,poseFields.length),song:p.result?null:pose?.[poseFields.length]??null,
      result:p.result?JSON.parse(p.result):null,active:now-p.ping<activeMs}
  })
  return {clock:now,code:s.code,ticket:me.ticket,self:me.slot,host:me.user_id===s.host_id,round:s.round,starts:s.starts,
    course:JSON.parse(s.course),players,seq:me.seq}
}
// A failed/unauthorized transition never mutates its input. The SQLite adapter
// commits this same output only if its previous snapshot is still current.
export function roomTransition(old,actor,p,now,{fixedHost=false}={}){
  demand(p&&p.protocol===protocol,'Reload AlpineWorld to get the latest online version.',409,'upgrade')
  const op=p.op,uid=actor.id
  const newSeat=(who,ready)=>({user_id:uid,...who,joined:now,ping:now,ready,seq:0,pose:null,result:null})
  if(op==='create'){
    const course=JSON.stringify(fixedHost?privateCourse(p.course,true):snapshot(p.course)),me=newSeat(profile(actor,p),1)
    const s={code:token(6),course,host_id:uid,round:1,starts:0,created:now,expires:now+lifetime,people:[me]}
    return {state:s,reply:publicState(s,me,now,fixedHost)}
  }
  demand(validCode(p.code),'Enter the six-character room code.')
  const valid=old&&old.code===p.code&&old.expires>now
  if(op==='leave'&&!valid)return {state:old,reply:{left:true}}
  demand(valid,op==='join'?noRoom:lost,op==='join'?404:409,op==='join'?'room':'lost')
  const s={...old,people:old.people.map(v=>({...v}))}
  const live=()=>s.people.filter(x=>x.ping>=now-activeMs).sort(order)
  function appoint(){
    if(fixedHost)return
    const available=live()
    if(available.length&&!available.some(x=>x.user_id===s.host_id))s.host_id=available[0].user_id
  }
  let me=s.people.find(x=>x.user_id===uid)
  if(op==='join'){
    const who=profile(actor,p)
    if(!s.starts){s.people=s.people.filter(x=>(fixedHost&&x.user_id===s.host_id)||x.ping>=now-seatMs);me=s.people.find(x=>x.user_id===uid)}
    if(me){
      me.ticket=who.ticket;me.ping=now;me.seq=0
      if(!s.starts){me.alias=who.alias;me.gear=who.gear}
    }else{
      demand(!s.starts,'This race has already started. Join the next round.',409,'locked')
      demand(s.people.length<maxRiders,'This room is full.',409,'locked')
      me=newSeat(who,0);s.people.push(me)
    }
    appoint()
  }else{
    demand(typeof p.ticket==='string'&&p.ticket.length===17,lost,409,'lost')
    const verified=me&&me.ticket===p.ticket
    if(op==='leave'){
      if(!verified)return {state:old,reply:{left:true}}
      s.people=s.people.filter(x=>x!==me);appoint()
      return {state:!s.people.length||(fixedHost&&uid===s.host_id)?null:s,reply:{left:true}}
    }
    demand(verified,lost,409,'lost')
    demand(validSeq(p.seq)&&validSeq(p.round),'Invalid race update.')
    const current=p.round===s.round
    if(op==='move'&&current&&!me.result&&s.starts>0&&now>=s.starts){
      const course=JSON.parse(s.course)
      demand(fixedHost?friendPose(p.pose,course):validPose(p.pose,course.length),'Invalid rider position.')
      demand(validSong(p.song),'Unknown song.')
      const result=p.finish?finishResult(p.pose,course,now,s.starts,p.finish):null
      if(p.seq>me.seq){me.ping=now;me.seq=p.seq;me.pose=JSON.stringify([...p.pose,p.song??null]);me.result=result}
    }else{
      if(op==='ready'){
        if(current&&!s.starts)me.ready=p.ready?1:0
      }else if(op==='start'||op==='rematch'||fixedHost&&op==='nextCourse'){
        const active=live(),host=current&&s.host_id===uid
        if(op==='start'){
          demand(host&&!s.starts&&active.length>=2&&active.every(x=>x.ready),'The host can start once two or more riders are ready.',409,'wait')
          s.starts=now+5350
        }else{
          demand(host&&(op==='nextCourse'&&(!s.starts||JSON.parse(s.course).open)||s.starts&&active.every(x=>x.result)),op==='nextCourse'?'The host can choose the next run once all active riders finish.':'The host can restart once all active riders finish.',409,'wait')
          if(op==='nextCourse')s.course=JSON.stringify(privateCourse(p.course,true))
          s.starts=0;s.round++
          for(const x of s.people){x.ready=+(x.user_id===uid);x.seq=0;x.result=null;x.pose=null}
        }
      }else demand(op==='pulse'||op==='move','Unsupported race action.')
      me.ping=now
    }
    if(op!=='move'||p.finish||p.seq%17===1)appoint()
  }
  if(fixedHost&&uid===s.host_id)s.expires=now+lifetime // a live private host keeps the room between runs
  return {state:s,reply:publicState(s,me,now,fixedHost)}
}
