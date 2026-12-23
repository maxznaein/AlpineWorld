// A room-scoped, ordered request/reply channel. Neither its messages nor its
// actor identities have access to fetch, browser storage or any other API.
import {createPeerRoom} from './peer-room.js'
import {friendMountain} from './friend-mountains.js'
import {privateCourse,friendPiste,friendDay,friendPose} from './friend-round.js'
import {friendBuild,friendExtraOp,checkFriendExtras,friendWireVersion as friendVersion} from './friend-extras.js'
import {protocol,validCode,validPose,validSong,gearKeys,maxRiders} from './race-protocol.js'
import {fields,validValue,modes} from './config.js'

const bad=(message='Invalid friend room update.',tag='invalid')=>Object.assign(new Error(message),{tag})
const id=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>(x%32).toString(32)).join('')
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x)
const num=(v,lo,hi)=>Number.isFinite(v)&&v>=lo&&v<=hi
const int=(v,lo,hi)=>Number.isInteger(v)&&num(v,lo,hi)
const token=(v,n)=>typeof v==='string'&&v.length===n&&/^[A-Z2-9]+$/.test(v)
const safeAlias=s=>typeof s==='string'&&s.trim().length>0&&s.length<=21&&!/[\x00-\x1f\x7f<>@]/.test(s)
const failNet=()=>bad('Reconnecting to your friend…','retry')
const over='This room is closed. Ask your friend for a new invite.'
const blocked='This network may block direct links. Try a different network or a new invite.'
const allowed=new Set(['join','ready','pulse','move','leave','start','rematch','nextCourse','regroup'])
function read(data,max){
  if(typeof data!=='string'||data.length>max)throw bad()
  const x=JSON.parse(data)
  if(!obj(x)||x.v!==1)throw bad()
  return x
}
// A guest must not trust even the host to supply safe text or scene data.
// Copy a whitelist, never merge peer-owned objects with the player or save.
export function checkedRoom(x,code){
  const c=x?.course,map=friendMountain(c?.open)
  if(!obj(x)||!validCode(code)||x.code!==code||!c||!Number.isInteger(c.n)||!Number.isInteger(c.r)||(c.open!==undefined&&(!map||c.n!==0||c.r!==0||c.mode!=='free'||c.length!==map.length||c.gates!==0))||!friendPiste(c.n,c.r,true)||!friendDay(c.day??'')||typeof c.mode!=='string'||!Object.hasOwn(modes,c.mode)||
    !num(c.length,1,100000)||!int(c.gates,0,10000)||!obj(c.tuning)||!Object.keys(fields).every(k=>validValue(k,c.tuning[k]))||
    !token(x.ticket,17)||!token(x.self,8)||!int(x.round,1,1e7)||!int(x.seq,0,1e8)||typeof x.host!=='boolean'||!num(x.clock,0,1e15)||!num(x.starts,0,x.clock+15000)||
    !Array.isArray(x.players)||!x.players.length||x.players.length>maxRiders)throw bad()
  const players=x.players.map(p=>{
    const g=p?.gear, r=p?.result
    if(!obj(p)||!token(p.slot,8)||!safeAlias(p.alias)||!obj(g)||typeof g.board!=='boolean'||!obj(g.look)||
      !gearKeys.every(k=>int(g.look[k],0,k==='jacket'?7:5))||
      ![p.ready,p.host,p.active].every(b=>typeof b==='boolean')||(p.pose!==null&&!friendPose(p.pose,c))||!validSong(p.song)||
      (r!=null&&(!obj(r)||!num(r.time,0,1e5)||!int(r.gates,0,c.gates)||!int(r.points,0,200000)||!num(r.top,0,43.01)||!num(r.air,0,60))))throw bad()
    return {slot:p.slot,alias:p.alias,gear:{board:g.board,look:Object.fromEntries(gearKeys.map(k=>[k,g.look[k]]))},ready:p.ready,host:p.host,active:p.active,
      pose:p.pose===null?null:[...p.pose],song:p.song??null,result:r?{time:r.time,gates:r.gates,points:r.points,top:r.top,air:r.air}:null}
  })
  if(new Set(players.map(p=>p.slot)).size!==players.length||!players.some(p=>p.slot===x.self&&p.host===x.host))throw bad()
  const checked={code,clock:x.clock,starts:x.starts,round:x.round,seq:x.seq,self:x.self,ticket:x.ticket,host:x.host,course:{...(c.open?{open:c.open}:{}),n:c.n,r:c.r,mode:c.mode,length:c.length,gates:c.gates,day:c.day??'',tuning:Object.fromEntries(Object.keys(fields).map(k=>[k,c.tuning[k]]))},players}
  if(x.regroup!==undefined){
    if(!checked.starts||c.mode!=='free'||!players.some(p=>p.slot===x.regroup&&p.slot!==checked.self&&p.active&&!p.result&&p.pose))throw bad()
    checked.regroup=x.regroup
  }
  return Object.assign(checked,checkFriendExtras(x,checked))
}
function send(ch,x){if(ch.readyState!=='open'||ch.bufferedAmount>65536)throw failNet();ch.send(JSON.stringify({v:1,...x}))}
// This version is private to the direct friend link. Workspace protocol 4 is unchanged.
export {friendVersion}
export const reconnectMs=120000
const upgrade='Update your game. Both friends need the same AlpineWorld version. Reopen matching copies, then join again.'
const seatExpired='Your reserved seat is no longer available. Join the host again.'
const validProof=v=>typeof v==='string'&&/^[0-9a-v]{32}$/.test(v)
export function hostTransport({now=Date.now,onDrop=()=>{},onVacancy=()=>{},onVersionMismatch=()=>{}}={}){
  const room=createPeerRoom({now}), channels=new Set(), seats=new Map();let closed=false,code=''
  function forget(s,leave=true){
    if(!s||!seats.delete(s.proof))return
    clearTimeout(s.timer)
    if(!closed&&leave)room.request(s.actor,'room',{op:'leave',protocol,code,ticket:s.ticket}).catch(()=>{})
  }
  function reserved(proof,name){
    const s=validProof(proof)&&seats.get(proof)
    if(!s||s.link)return null
    if(s.until<=now()){forget(s);return null}
    return name===undefined||s.alias===name?s:null
  }
  const close=()=>{if(closed)return;closed=true;for(const s of seats.values())forget(s,false);for(const ch of channels){try{send(ch,{bye:true})}catch{}setTimeout(()=>ch.close(),100)}channels.clear();room.close()}
  const api={get code(){return code},get guestCount(){return channels.size},canResume:(proof,name)=>!!reserved(proof,name),async post(path,p){
    if(closed)throw bad(over,'room')
    const r=await room.request('host',path,p)
    if(p.op==='create')code=r.code
    return r
  },acceptChannel(ch,approvedAlias){
    if(closed||!validCode(code)||ch.readyState!=='open'||channels.size>=maxRiders-1){ch.close();return false}
    channels.add(ch)
    let actor='guest-'+id(26),started=false,compatible=false,returning=false,joined=false,busy=false,count=0,at=now(),last=0,seat=null
    const admitTimer=setTimeout(()=>{if(!joined)ch.close()},12000)
    const drop=()=>{clearTimeout(admitTimer);channels.delete(ch);if(!closed)onVacancy()
      if(!closed&&seat?.link===ch){
        const held=seat;held.link=null;held.until=now()+reconnectMs
        held.timer=setTimeout(()=>{if(!held.link)forget(held)},reconnectMs);held.timer.unref?.()
        onDrop(held.alias)
      }
    }
    ch.addEventListener('close',drop,{once:true})
    ch.addEventListener('message',async e=>{
      let q
      try{
        if(closed)throw bad()
        const time=now();if(time-at>=1000){at=time;count=0}
        if(++count>20||busy)throw bad()
        q=read(e.data,8192)
        if(!started&&q.hello===true){
          started=true;compatible=q.friendVersion===friendVersion&&(q.build??'')===friendBuild();returning=q.returning===true
          // Old games understand hello + a tagged error on their first join.
          if(!compatible)onVersionMismatch(upgrade)
          send(ch,{hello:code,friendVersion,build:friendBuild()});return
        }
        if(started&&!compatible&&int(q.id,1,1e8)){send(ch,{id:q.id,error:upgrade,tag:'upgrade'});return}
        if(started&&compatible&&returning&&!joined&&q.reclaim!==undefined){
          const s=reserved(q.reclaim,approvedAlias)
          if(!s){send(ch,{resumed:false});return}
          clearTimeout(s.timer);clearTimeout(admitTimer);seat=s;s.link=ch;s.until=0;actor=s.actor;joined=true
          send(ch,{resumed:true});return
        }
        if(q.retire===true&&joined){forget(seat);seat=null;return}
        if(!started||!compatible||returning&&!joined||!int(q.id,last+1,1e8)||!obj(q.p)||q.p.protocol!==protocol||(!allowed.has(q.p.op)&&!friendExtraOp(q.p.op))||q.p.code!==code||
          (joined?q.p.op==='join':q.p.op!=='join')||(q.p.op==='join'&&approvedAlias!==undefined&&q.p.alias!==approvedAlias))throw bad()
        last=q.id;busy=true
        try{
          if(q.p.op==='join'){
            for(const s of seats.values())if(reserved(s.proof,q.p.alias))throw bad('That rider’s seat is reserved. Use another rider name.','locked')
          }
          const r=await room.request(actor,'room',q.p)
          if(q.p.op==='join'){
            if(closed||ch.readyState!=='open'){
              if(!closed)await room.request(actor,'room',{op:'leave',protocol,code,ticket:r.ticket})
              return
            }
            seat={proof:id(32),ticket:r.ticket,actor,alias:q.p.alias,link:ch,until:0}
            seats.set(seat.proof,seat);joined=true;clearTimeout(admitTimer)
          }
          if(q.p.op==='leave'){forget(seat,false);seat=null}
          send(ch,{id:q.id,result:r,...(q.p.op==='join'?{seatProof:seat.proof}:{})})
        }catch(err){send(ch,{id:q.id,error:String(err.message||'Room request refused.').slice(0,160),tag:err.tag||'invalid'})}
        finally{busy=false}
      }catch{ch.close()}
    });return true
  },close}
  return api
}
export function guestTransport(first,{replyMs=6500,now=Date.now,onDrop=()=>{}}={}){
  let ch=null,seq=0,expired=0,misses=0,code='',fixed=null,proof='',until=0,pending=null,terminal=null,ready=false
  const retry=()=>bad('Connection dropped. Reconnecting to the same seat (up to two minutes)…','retry')
  const reject=e=>{if(pending){clearTimeout(pending.timer);pending.reject(e);pending=null}}
  function attach(link,resume){
   ch=link;ready=false;seq=0;expired=0;misses=0
   let helloResolve,helloReject,gotHello=false
   const hello=new Promise((res,rej)=>{helloResolve=res;helloReject=rej})
   const timer=setTimeout(()=>{helloReject(bad(blocked,'retry'));link.close()},7000)
   const fail=e=>{terminal=e;reject(e);helloReject(e);link.close()}
   link.addEventListener('message',e=>{try{
    if(ch!==link||terminal)return
    const x=read(e.data,32768)
    if(x.bye===true){fail(bad(over,'room'));return}
    if(!gotHello&&validCode(x.hello)){
      if(x.friendVersion!==friendVersion||(x.build??'')!==friendBuild()){fail(bad(upgrade,'upgrade'));return}
      gotHello=true
      if(resume){
        if(x.hello!==code){helloReject(bad('This is not your previous room.','room'));link.close();return}
        send(link,{reclaim:proof});return
      }
      code=x.hello;ready=true;clearTimeout(timer);helloResolve(code);return
    }
    if(resume&&gotHello&&!ready&&typeof x.resumed==='boolean'){
      if(!x.resumed){helloReject(bad('The host has not released your old connection yet.','retry'));link.close();return}
      ready=true;until=0;clearTimeout(timer);helloResolve(code);return
    }
    if(!ready)throw bad()
    // A delayed reply to a timed-out ordered request is no new update. A
    // brief stall must not close an otherwise healthy connection on recovery.
    if(int(x.id,1,expired))return
    if(!pending||x.id!==pending.id)throw bad()
    const p=pending;misses=0
    if(x.error){if(typeof x.error!=='string'||x.error.length>160)throw bad();reject(bad(x.error,['lost','wait','room','invalid','locked','upgrade','finish'].includes(x.tag)?x.tag:'invalid'));return}
    const result=p.op==='leave'&&x.result?.left===true?{left:true}:checkedRoom(x.result,code)
    if(p.op!=='leave'){
      if(result.host||result.players.filter(x=>x.host).length!==1)throw bad()
      const key=JSON.stringify(result.course)
      if(fixed&&(result.round<fixed.round||result.round===fixed.round&&key!==fixed.key||result.self!==fixed.self||result.ticket!==fixed.ticket))throw bad()
      if(!fixed||result.round!==fixed.round){
        const canon=privateCourse(result.course,true)
        if(canon.length!==result.course.length||canon.gates!==result.course.gates)throw bad()
        fixed={key,round:result.round,self:result.self,ticket:result.ticket}
      }
    }
    if(p.op==='join'){if(!validProof(x.seatProof))throw bad();proof=x.seatProof}
    if(p.op==='leave')proof=''
    clearTimeout(p.timer);pending=null;p.resolve(result)
   }catch{fail(bad('The friend sent an invalid room update.','room'))}})
   link.addEventListener('close',()=>{
     clearTimeout(timer);if(ch!==link)return
     ch=null;ready=false
     if(proof&&!terminal){
       const firstDrop=!until;if(firstDrop)until=now()+reconnectMs
       const e=retry();helloReject(e);reject(e)
       if(firstDrop)queueMicrotask(()=>{if(!terminal&&until)onDrop(until)})
     }else{
       terminal||=bad(over,'room');helloReject(terminal);reject(terminal)
     }
   },{once:true})
   try{send(link,{hello:true,friendVersion,build:friendBuild(),...(resume?{returning:true}:{})})}catch(e){helloReject(e);link.close()}
   return hello
  }
  const hello=attach(first,false)
  return {hello,get code(){return code},get reconnectUntil(){return terminal?0:until},get resumeProof(){return until&&!terminal&&now()<until?proof:''},
    resume(link){
      if(ch||terminal||!proof||!until||now()>=until){link.close();return Promise.reject(terminal||bad(seatExpired,'room'))}
      return attach(link,true)
    },post(path,p){
    if(terminal)return Promise.reject(terminal)
    if(!ready)return Promise.reject(until&&now()>=until?bad(seatExpired,'room'):retry())
    if(path!=='room'||pending)return Promise.reject(bad())
    return new Promise((resolve,rejectReq)=>{
      const request={id:++seq,op:p.op,resolve,reject:rejectReq,timer:setTimeout(()=>{expired=request.id;reject(failNet());if(++misses>=2&&proof)ch?.close()},replyMs)}
      pending=request
      try{send(ch,{id:seq,p})}catch(e){reject(e)}
    })
  },close(){
    terminal=bad(over,'room');until=0
    if(ready&&proof&&ch){try{send(ch,{retire:true})}catch{};const l=ch;setTimeout(()=>l.close(),100)}
    else ch?.close()
    proof='';reject(terminal)
  }}
}
