// Native data-channel rendezvous. PeerServer only sees opaque random IDs and SDP,
// never rider names, room requests, saves or gameplay. No remote scripts or relay.
const ABC='ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const PREFIX='alpineworld-f4-', GUEST=PREFIX+'g-', HOST=PREFIX+'h-'
export const friendIce=[{urls:'stun:stun.l.google.com:19302'}]
export const codeMessages={
 service:'The meeting point is unavailable. Try the longer invite text instead.',
 missing:'No host found for that code. Check the six characters with your friend.',
 blocked:'A direct connection could not be made. Try the longer invite text; some networks need a relay, which this game does not use.',
 denied:'The host did not let you in.',timeout:'The invitation timed out. Ask the host and try again.',
 limit:'Too many attempts. Wait a minute before trying again.',
 hostChanged:'This is not the previous host. Ask your friend for a fresh private invite text.',
 resume:'The previous link has not released your seat yet.',upgrade:'Update your game. Both friends need the same AlpineWorld version.',
 full:'The room is full.',alias:'Use a rider name of 1–21 characters without email addresses or angle brackets.'
}
export const validFriendCode=s=>typeof s==='string'&&s.length===6&&[...s].every(c=>ABC.includes(c))
export const cleanFriendAlias=s=>typeof s==='string'&&s.trim().length>0&&s.length<=21&&!/[\u0000-\u001f\u007f<>@]/.test(s)?s.trim():''
export function randomId(n,source=globalThis.crypto){
 let s=''
 while(s.length<n){
  const b=source.getRandomValues(new Uint8Array(n))
  for(const v of b)if(v<256-256%ABC.length&&s.length<n)s+=ABC[v%ABC.length]
 }
 return s
}
const fail=which=>Object.assign(Error(codeMessages[which]||which),{reason:which})
function description(p,type){
 const s=p?.sdp
 return p?.type==='data'&&s?.type===type&&typeof s.sdp==='string'&&s.sdp.length<=18000&&
  s.sdp.split(/\r?\n/).filter(x=>x.startsWith('m=')).length===1&&/(?:^|\n)m=application /.test(s.sdp)
}
export function validSignal(s){
 if(typeof s!=='string'||s.length>22000)return null
 try{const m=JSON.parse(s);return typeof m?.type==='string'&&m.type.length<20?m:null}catch{return null}
}
export function allowAttempt(timestamps,max,now=Date.now()){
 while(timestamps.length&&now-timestamps[0]>=60000)timestamps.shift()
 if(timestamps.length>=max)return false
 timestamps.push(now);return true
}
async function gathered(pc){
 if(pc.iceGatheringState==='complete')return
 await new Promise(res=>{const done=()=>{clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',check);res()},check=()=>{if(pc.iceGatheringState==='complete'||pc.signalingState==='closed')done()},timer=setTimeout(done,5500);pc.addEventListener('icegatheringstatechange',check);check()})
}
// The browser's DTLS handshake authenticates this SDP fingerprint before the
// data channel opens. Don't give a seat proof to another device that reuses a code.
export function hostFingerprint(sdp){
 if(typeof sdp!=='string'||sdp.length>18000)return ''
 const lines=sdp.split(/\r?\n/).filter(x=>/^a=fingerprint:/i.test(x))
 const m=/^a=fingerprint:sha-256 ((?:[a-f\d]{2}:){31}[a-f\d]{2})$/i.exec(lines[0]||'')
 return m&&lines.every(x=>x.toLowerCase()===lines[0].toLowerCase())?m[1].toUpperCase():''
}
export function createMeeting({address,makeSocket=u=>new WebSocket(u),makePC=o=>new RTCPeerConnection(o),iceServers=friendIce,
  onChange=()=>{},onHostChannel=()=>{},onGuestChannel=()=>{},canResume=()=>false,keepCode=false,capacity=5,hostRetryMs=3000,
  makeCertificate=globalThis.RTCPeerConnection?.generateCertificate?()=>RTCPeerConnection.generateCertificate({name:'ECDSA',namedCurve:'P-256'}):null}={}){
 let sock=null,beat=0,epoch=0,role='',id='',code='',phase='idle',reason='',target='',alias=''
 let registerCancel=null,guestTimer=0,knockProof=null,expectedHost='',hostCert=null,hostRetry=0
 const links=new Map(),attempts=[],outgoing=[]
 const emit=()=>onChange(snapshot())
 const snapshot=()=>({role,code,phase,reason,pending:[...links.values()].filter(v=>v.stage==='pending').map(v=>({key:v.key,name:v.name})),active:[...links.values()].filter(v=>v.stage==='admitted').length})
 function disconnect(){
  clearInterval(beat);beat=0
  const s=sock;sock=null
  if(s){s.onmessage=s.onclose=s.onerror=null;try{s.close()}catch{}}
 }
 function discard(l,flush=false){
  if(!l||!links.has(l.key))return
  links.delete(l.key);clearTimeout(l.timer)
  const finish=()=>{try{l.ch?.close()}catch{};try{l.pc.close()}catch{}}
  // Give W1's ordered room-goodbye frame a chance to leave before closing RTC.
  if(flush&&l.stage==='admitted')setTimeout(finish,150);else finish()
 }
 function close(flush=false){epoch++;clearTimeout(hostRetry);hostCert=null;expectedHost='';if(registerCancel)registerCancel();registerCancel=null;disconnect();clearTimeout(guestTimer);for(const l of [...links.values()])discard(l,flush);role='';phase='idle';reason='';code='';id='';target='';knockProof=null;emit()}
 function report(e){reason=e?.reason||'blocked';phase='error';emit()}
 function send(type,dst,payload){if(sock?.readyState!==1)throw fail('service');sock.send(JSON.stringify({type,dst,payload}))}
 function reg(peerId){
  const version=epoch
  return new Promise((res,rej)=>{
   const u=new URL(address);u.searchParams.set('key','peerjs');u.searchParams.set('id',peerId);u.searchParams.set('token',randomId(24));u.searchParams.set('version','1.5.5')
   let s,opened=false,done=false
   try{s=makeSocket(u.href)}catch{rej(fail('service'));return}
   sock=s
   const timer=setTimeout(()=>end(fail('service')),8000)
   const end=err=>{clearTimeout(timer);if(done)return;done=true;registerCancel=null;if(err){disconnect();rej(err)}else res()}
   registerCancel=()=>end(fail('timeout'))
   s.onmessage=e=>{
    if(version!==epoch||sock!==s)return
    const m=validSignal(e.data);if(!m)return
    if(!opened){
     if(m.type==='ID-TAKEN'){end(fail('taken'));return}
     if(m.type==='OPEN'){opened=true;beat=setInterval(()=>{if(s.readyState===1)s.send('{"type":"HEARTBEAT"}')},5000);end();return}
     if(m.type==='ERROR'||m.type==='INVALID-KEY')end(fail('service'));return
    }
    Promise.resolve(handle(m)).catch(()=>{})
   }
   s.onclose=s.onerror=()=>{if(version!==epoch||sock!==s)return;if(!opened){end(fail('service'));return}disconnect();if(role==='guest'&&[...links.values()].every(l=>l.stage!=='admitted')){for(const l of [...links.values()])discard(l);clearTimeout(guestTimer)}report(fail('service'));if(role==='host'&&keepCode)restoreHost(version,Date.now()+120000)}
  })
 }
 // A temporary host signaling outage does not move the room or free its name.
 function restoreHost(version,deadline){
  clearTimeout(hostRetry)
  hostRetry=setTimeout(async()=>{
   if(epoch!==version||role!=='host'||phase!=='error'||sock||Date.now()>=deadline)return
   try{await reg(id);if(epoch!==version)return;phase=snapshot().active>=capacity?'full':'hosting';reason='';emit()}
   catch{if(epoch===version&&phase==='error')restoreHost(version,deadline)}
  },hostRetryMs)
 }
 function newLink(key,peer){
  const pc=makePC({iceServers,...(hostCert?{certificates:[hostCert]}:{})}),l={key,peer,pc,stage:'connecting',ch:null}
  links.set(key,l)
  l.timer=setTimeout(()=>{discard(l);if(role==='guest')guestFail('blocked');else emit()},30000)
  pc.addEventListener('connectionstatechange',()=>{if(pc.connectionState==='failed'&&links.has(key)){discard(l);if(role==='guest')guestFail('blocked');else emit()}})
  return l
 }
 function guestFail(why){clearTimeout(guestTimer);disconnect();for(const l of [...links.values()])discard(l);report(fail(why))}
 function watch(l,ch){
  if(!links.has(l.key)||l.ch||ch.label!=='alpine-friend'){ch.close();return}
  l.ch=ch
  const closeLink=()=>{if(!links.has(l.key))return;const pending=l.stage!=='admitted';discard(l);if(role==='guest'&&pending)guestFail('blocked');else emit()}
  ch.addEventListener('close',closeLink,{once:true});ch.addEventListener('error',closeLink,{once:true})
  const say=o=>ch.send(JSON.stringify(o))
  const message=e=>{
   if(!links.has(l.key))return
   const m=typeof e.data==='string'&&e.data.length<=256?validSignal(e.data):null
   if(role==='host'&&l.stage==='connecting'&&m?.type==='knock'&&cleanFriendAlias(m.name)){
    l.name=cleanFriendAlias(m.name);l.stage='pending';clearTimeout(l.timer)
    if(m.reclaim!==undefined){
      if(typeof m.reclaim==='string'&&/^[0-9a-v]{32}$/.test(m.reclaim)&&canResume(m.reclaim,l.name)){decide(l.key,true);return}
      l.stage='denied';say({type:'retry'});l.timer=setTimeout(()=>{discard(l);emit()},120);return
    }
    l.timer=setTimeout(()=>decide(l.key,false),45000);emit();return
   }
   if(role==='guest'&&l.stage==='knocking'&&m?.type==='allow'){
    ch.removeEventListener('message',message);clearTimeout(l.timer);l.stage='admitted';phase='joined';reason='';emit()
    // Ready is ordered before any room request; host installs its RPC listener on receipt.
    say({type:'ready'});Promise.resolve(onGuestChannel(ch,alias,hostFingerprint(l.pc.remoteDescription?.sdp))).catch(e=>{if(links.has(l.key)||e?.tag==='upgrade')guestFail(e?.tag==='upgrade'?'upgrade':knockProof?'resume':'blocked')});return
   }
   if(role==='guest'&&l.stage==='knocking'&&m?.type==='retry'){guestFail('resume');return}
   if(role==='guest'&&l.stage==='knocking'&&m?.type==='deny'){guestFail('denied');return}
   if(role==='host'&&l.stage==='allowing'&&m?.type==='ready'){
    ch.removeEventListener('message',message);clearTimeout(l.timer);l.stage='admitted'
    try{onHostChannel(ch,l.name)}catch{discard(l);emit();return}
    if(snapshot().active>=capacity){if(!keepCode)disconnect();phase='full';for(const other of [...links.values()])if(other.stage!=='admitted')discard(other)}
    emit();return
   }
   closeLink()
  }
  ch.addEventListener('message',message)
  const opened=()=>{if(role==='guest'&&links.has(l.key)){
   if(knockProof&&(!expectedHost||hostFingerprint(l.pc.remoteDescription?.sdp)!==expectedHost)){guestFail('hostChanged');return}
   clearTimeout(guestTimer);clearTimeout(l.timer);l.timer=setTimeout(()=>guestFail('timeout'),50000);disconnect();l.stage='knocking';phase='waiting';say({type:'knock',name:alias,...(knockProof?{reclaim:knockProof}:{})});emit()}}
  if(ch.readyState==='open')opened();else ch.addEventListener('open',opened,{once:true})
 }
 async function handle(m){
  if(role==='guest'&&m.type==='LEAVE'&&m.src===target){guestFail('blocked');return}
  if(role==='guest'&&m.type==='EXPIRE'&&m.src===target){guestFail('missing');return}
  const p=m.payload,k=p?.connectionId
  if(typeof k!=='string'||!/^aw-[A-Z2-9]{16}$/.test(k))return
  if(role==='host'&&m.type==='OFFER'){
   if(phase!=='hosting'||typeof m.src!=='string'||!m.src.startsWith(GUEST)||m.src.length!==GUEST.length+18||links.has(k)||links.size>=capacity+2||!allowAttempt(attempts,12)||!description(p,'offer'))return
   const l=newLink(k,m.src)
   try{l.pc.addEventListener('datachannel',e=>watch(l,e.channel));await l.pc.setRemoteDescription(p.sdp);await l.pc.setLocalDescription(await l.pc.createAnswer());await gathered(l.pc)
    if(links.has(k))send('ANSWER',m.src,{type:'data',connectionId:k,sdp:l.pc.localDescription.toJSON()})
   }catch{discard(l)}
  }else if(role==='guest'&&m.type==='ANSWER'&&m.src===target&&description(p,'answer')){
   const l=links.get(k);if(!l||l.pc.signalingState!=='have-local-offer')return
   try{await l.pc.setRemoteDescription(p.sdp);phase='connecting';emit()}catch{guestFail('blocked')}
  }
 }
 function decide(key,yes){
  const l=links.get(key);if(l?.stage!=='pending')return false
  clearTimeout(l.timer)
  if(!yes||snapshot().active>=capacity){l.stage='denied';try{l.ch.send('{"type":"deny"}')}catch{};l.timer=setTimeout(()=>{discard(l);emit()},120)}
  else{l.stage='allowing';l.timer=setTimeout(()=>{discard(l);emit()},8000);try{l.ch.send('{"type":"allow"}')}catch{discard(l)}}
  emit();return true
 }
 async function begin(which,c,name='',proof=null,pinned=''){
  if(!address)throw fail('service')
  if(which==='guest'&&!validFriendCode(c))throw fail('missing')
  if(!cleanFriendAlias(name))throw fail('alias')
  if(!allowAttempt(outgoing,6))throw fail('limit')
  close();const version=epoch;role=which;alias=cleanFriendAlias(name);knockProof=proof;expectedHost=pinned;phase='registering';emit()
  try{
   if(which==='host'&&keepCode&&makeCertificate){
    try{const cert=await makeCertificate();if(epoch!==version)return;hostCert=cert}catch{/* Use a fresh manual invite if this browser can't keep a certificate. */}
   }
   for(let i=0;i<5;i++){
    code=which==='host'?randomId(6):c;id=which==='host'?HOST+code:GUEST+randomId(18)
    try{await reg(id);break}catch(e){if(version!==epoch)throw e;if(e.reason!=='taken'||i===4)throw fail('service')}
   }
   if(version!==epoch)return
   if(which==='host'){phase='hosting';emit();return code}
   target=HOST+code;phase='connecting';emit()
   const k='aw-'+randomId(16),l=newLink(k,target),ch=l.pc.createDataChannel('alpine-friend',{ordered:true});watch(l,ch)
   await l.pc.setLocalDescription(await l.pc.createOffer());await gathered(l.pc)
   if(version!==epoch||!links.has(k))return
   send('OFFER',target,{type:'data',connectionId:k,sdp:l.pc.localDescription.toJSON(),label:'alpine-friend',reliable:true,serialization:'raw'})
   guestTimer=setTimeout(()=>guestFail('blocked'),22000)
  }catch(e){if(version===epoch)guestFail(e?.reason||'blocked');throw e}
 }
 return {host:name=>begin('host','',name),join:(code,name,proof,pinned)=>begin('guest',code,name,proof,pinned),vacancy(){if(keepCode&&role==='host'&&phase==='full'&&sock?.readyState===1){phase='hosting';emit()}},snapshot,decide,close,manual(){if(role!=='host'){close();return}clearTimeout(hostRetry);registerCancel?.();disconnect();phase='manual';for(const l of [...links.values()])if(l.stage!=='admitted')discard(l);emit()},full(){if(role!=='host'||phase!=='hosting')return;if(!keepCode)disconnect();phase='full';for(const l of [...links.values()])if(l.stage!=='admitted')discard(l);emit()}}
}
