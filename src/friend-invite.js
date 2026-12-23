// The chat text is a short-lived WebRTC session description: no executable
// data, no account, nickname, room snapshot or save. No signaling service.
import {deflateSync,inflateSync} from 'fflate'
const ttl=8*60*1000,maxText=3500,maxBody=8192
const bad=s=>Object.assign(new Error(s),{tag:'invite'})
const expired='This invite has expired. Ask the host for a fresh invite.'
export const blocked='The direct link did not open. Some networks block it without a relay. Try a different network and a fresh invite.'
const nonce=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),v=>v.toString(16).padStart(2,'0')).join('')
export function packInvite(kind,id,until,sdp){
  const tag=kind==='offer'?'AW-I1.':'AW-R1.'
  const bytes=new TextEncoder().encode(JSON.stringify([id,until,sdp]))
  if(bytes.length>maxBody)throw bad('Too many network addresses for one invite. Try another network.')
  const b=deflateSync(bytes,{level:6});const text=tag+btoa(String.fromCharCode(...b)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
  if(text.length>maxText)throw bad('This invite is too long to send. Try a different network.')
  return text
}
export function readInvite(s,kind,now=Date.now()){
  if(typeof s!=='string'||s.length>maxText+32)throw bad('Paste one complete AlpineWorld invite text.')
  const tag=kind==='offer'?'AW-I1.':'AW-R1.',text=s.trim()
  if(!text.startsWith(tag)||!/^[-\w]+$/.test(text.slice(6)))throw bad(kind==='offer'?'Paste the host’s AW-I1 invite.':'Paste the friend’s AW-R1 reply.')
  let v
  try{
    const raw=Uint8Array.from(atob(text.slice(6).replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
    const un=inflateSync(raw,{out:new Uint8Array(maxBody+1)})
    if(un.length>maxBody)throw Error()
    v=JSON.parse(new TextDecoder().decode(un))
    if(!Array.isArray(v)||v.length!==3||typeof v[0]!=='string'||!/^\w{24}$/.test(v[0])||
      !Number.isSafeInteger(v[1])||typeof v[2]!=='string'||!v[2].startsWith('v=0\r\n')||
      !/^m=application .*DTLS\/SCTP webrtc-datachannel\r?$/m.test(v[2])||/^m=(audio|video)/m.test(v[2]))throw Error()
  }catch{throw bad('That text is incomplete or belongs to another version of the game.')}
  if(v[1]<=now||v[1]>now+ttl+90000)throw bad(expired)
  return {id:v[0],until:v[1],description:{type:kind,sdp:v[2]}}
}
const newPC=()=>new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]})
async function gathered(pc,desc){
  await pc.setLocalDescription(desc)
  if(pc.iceGatheringState!=='complete')await new Promise(resolve=>{
    let timer
    const done=()=>{clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',check);resolve()}
    const check=()=>{if(pc.iceGatheringState==='complete'||pc.signalingState==='closed')done()}
    timer=setTimeout(done,6000);pc.addEventListener('icegatheringstatechange',check);check()
  })
  const s=pc.localDescription?.sdp
  if(!s||!/^a=candidate:/m.test(s))throw bad('No usable network address was found. Try a different network.')
  return s
}
function wire(pc,ch,onOpen,onStatus){
  ch.onopen=()=>onOpen(ch)
  ch.onclose=()=>pc.close()
  pc.onconnectionstatechange=()=>{
    if(pc.connectionState==='disconnected')onStatus('Reconnecting to your friend…')
    if(pc.connectionState==='failed'){onStatus(blocked);pc.close()}
  }
}
export async function makeOffer(onOpen,onStatus=()=>{},createPC=newPC){
  const pc=createPC(),id=nonce(),until=Date.now()+ttl
  try{
    const ch=pc.createDataChannel('alpineworld-v4',{ordered:true})
    wire(pc,ch,onOpen,onStatus)
    const text=packInvite('offer',id,until,await gathered(pc,await pc.createOffer()))
    return {text,until,close:()=>pc.close(),async answer(s){
      const r=readInvite(s,'answer')
      if(r.id!==id||r.until!==until||pc.remoteDescription)throw bad('That reply does not match this invite. Ask for a fresh reply.')
      await pc.setRemoteDescription(r.description)
    }}
  }catch(e){pc.close();throw e}
}
export async function makeAnswer(text,onOpen,onStatus=()=>{},createPC=newPC){
  const offer=readInvite(text,'offer'),pc=createPC()
  try{
    pc.ondatachannel=e=>{if(e.channel.label!=='alpineworld-v4'){e.channel.close();return}wire(pc,e.channel,onOpen,onStatus);if(e.channel.readyState==='open')onOpen(e.channel)}
    await pc.setRemoteDescription(offer.description)
    const reply=packInvite('answer',offer.id,offer.until,await gathered(pc,await pc.createAnswer()))
    return {text:reply,until:offer.until,close:()=>pc.close()}
  }catch(e){pc.close();throw e}
}
