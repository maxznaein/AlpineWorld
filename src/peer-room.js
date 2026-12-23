// One private race/free-ski room in RAM, owned by this page. No persistence
// API, no workspace calls, no remote-supplied actor identifiers.
import {demand} from '../workspace/common.js'
import {releaseLiftSeat} from './friend-lift.js'
import {friendExtraOp,createFriendExtras} from './friend-extras.js'
import {catchups} from './friend-round.js'
import {roomTransition} from './room-rules.js'

export function createPeerRoom({hostId='host',now=Date.now}={}){
  let closed=false,state=null
  const windows=new Map(),extras=createFriendExtras()
  function close(){closed=true;state=null;windows.clear()}
  function limit(id,at){
    // Host transport assigns ids; stale entries cannot accumulate beyond 32.
    let w=windows.get(id)
    if(!w||at-w.t>=1000){
      for(const [key,v] of windows)if(at-v.t>=1000)windows.delete(key)
      demand(windows.size<32,'Too many new connections. Try again shortly.',429,'rate')
      w={t:at,n:0};windows.set(id,w)
    }
    demand(++w.n<=24,'Too many room requests. Try again shortly.',429,'rate')
  }
  return {close,async request(actorId,path,data){
    demand(!closed,'The host closed this room.',410,'room')
    demand(path==='room','Friend rooms support races and free skiing.',404,'path')
    demand(typeof actorId==='string'&&actorId.length>0&&actorId.length<=128,'Unknown rider.',403)
    const t=now();limit(actorId,t)
    demand(data&&typeof data==='object'&&!Array.isArray(data),'Invalid message.')
    demand(JSON.stringify(data).length<8192,'Update too large.',413)
    if(data.op==='create')demand(actorId===hostId&&!state,'Only the host can open a new room.',403)
    const extra=friendExtraOp(data.op)||data.op==='regroup'
    if(extra)demand(state&&data.round===state.round,'The room has moved on.',409,'wait')
    const next=roomTransition(state,{id:actorId,label:actorId===hostId?'Host':'Friend'},extra?{...data,op:'pulse'}:data,t,{fixedHost:true})
    if(next.reply.players){
      const reply=next.reply
      if(data.op==='regroup'){
        const me=reply.players.find(p=>p.slot===reply.self)
        const friend=catchups(reply,me.pose?.[2]??0).find(p=>p.slot===data.slot)
        demand(friend&&t>=reply.starts,'Only catch up to an active friend ahead in Free ride.',409,'wait')
        reply.regroup=friend.slot
      }
      Object.assign(reply,extras({actorId,hostId,data,reply,now:t}))
      releaseLiftSeat(next)
    }
    state=next.state
    if(data.op==='leave'&&actorId===hostId&&!state)close()
    return next.reply
  }}
}
