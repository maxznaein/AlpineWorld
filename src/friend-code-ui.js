// All signals are lazy; importing/installing this panel only registers UI handlers.
import {friendMeetingAddress} from './config.js'
import {createMeeting,codeMessages,validFriendCode,cleanFriendAlias} from './friend-code.js'
import {button} from './ui.js'
export function installShortCodes(friends,options={}){
 const address=options.address??friendMeetingAddress
 if(!address)return // W1 exact fallback. No dead code field, button, socket or STUN.
 let redialTimer=0,target=null,retrying=false,retryNotice=false
 let dialog,host,ownerName='',style='',sticky=false,currentKey='',generation=0
 const lines={hosting:'Room open. Send this code to your friend in your usual chat.',registering:'Contacting the meeting point…',connecting:'Finding your friend and opening a direct link…',waiting:'Your knock was sent. Wait for the host to let you in.',joined:'Connected. Meet your friend in the lobby.',full:'Room full. Its code stays reserved.',manual:'The meeting point is off; existing friends stay connected.'}
 function dismiss(){if(dialog){dialog.close?.();dialog.remove();dialog=null}currentKey=''}
 function panel(s){
  if(s.phase==='idle'){dismiss();return}
  if(!dialog&&!sticky&&!s.pending.length&&s.phase!=='error')return
  if(!dialog){dialog=document.createElement('dialog');dialog.className='aw-friend-code';dialog.setAttribute('aria-label','Friend room');dialog.setAttribute('aria-modal','true');document.body.append(dialog);if(dialog.showModal)dialog.showModal();else dialog.setAttribute('open','')}
  // The panel contains only our own fixed text. Names go through textContent.
  const key=JSON.stringify([s.phase,s.code,s.reason,s.pending,s.active,style])
  if(key===currentKey)return
  currentKey=key
  const el=(tag,txt,cls)=>{const n=document.createElement(tag);n.textContent=txt;if(cls)n.className=cls;return n}
  const action=(txt,fn,id)=>{const b=el('button',txt);b.type='button';b.dataset.codeAction=id;b.onclick=fn;return b}
  const cancel=()=>{if(retrying){sticky=false;dismiss();return}if(s.role==='guest'&&s.phase!=='joined'){generation++;meeting.close();sticky=false;dismiss();return}sticky=false;dismiss()}
  dialog.oncancel=e=>{e.preventDefault();cancel()}
  dialog.replaceChildren(el('small','ALPINEWORLD / FRIEND ROOM'),el('h2',s.pending.length?'Someone is at the door':s.role==='host'?'Your friend code':'Join a friend'))
  if(s.role==='host'&&s.phase==='hosting')dialog.append(el('strong',s.code,'aw-friend-ticket'))
  const status=el('p',s.phase==='error'?(codeMessages[s.reason]||codeMessages.service):(lines[s.phase]||''));status.setAttribute('role','status');dialog.append(status)
  for(const {key,name} of s.pending){
   const row=el('div','','aw-friend-knock');row.append(el('span',name+' wants to join.'),action('Let in',()=>meeting.decide(key,true),'allow'),action('Not now',()=>meeting.decide(key,false),'deny'));dialog.append(row)
  }
  if(s.phase==='error'&&retrying&&s.reason!=='upgrade'){
   if(s.reason!=='hostChanged')status.textContent='Still trying the same friend code. Your seat is held for two minutes if the host is here.'
   dialog.append(action('Use fresh invite text instead',()=>{retrying=false;clearTimeout(redialTimer);target=null;meeting.close();sticky=false;dismiss();friends.manualJoin()},'manual-resume'))
  }
  else if(s.phase==='error'&&['service','blocked'].includes(s.reason))dialog.append(action('Use longer invite text',()=>{const h=s.role==='host';sticky=false;meeting.manual();dismiss();if(h)friends.manualHost(ownerName);else friends.manualJoin()},'manual'))
  dialog.append(action(s.role==='guest'&&!['error','joined'].includes(s.phase)?'Cancel':'Done',cancel,'done'))
 }
 const checkCapacity=()=>{if(host?.guestCount>=5)queueMicrotask(()=>{if(host?.guestCount>=5)meeting.full()})}
 // A seat proof travels only over a direct channel, never to the meeting point.
 // One outstanding connection at a time; never generate a new short code.
 function scheduleRetry(delay=12000){
  clearTimeout(redialTimer)
  if(!target||!friends.resumeProof){retrying=false;return}
  retrying=true;redialTimer=setTimeout(async()=>{
   const proof=friends.resumeProof
   if(!proof||!target){retrying=false;return}
   try{await meeting.join(target.code,target.name,proof,target.pinned)}catch{if(retrying)scheduleRetry()}
  },delay)
 }
 const meeting=createMeeting({address,...options,keepCode:true,canResume:(proof,name)=>host?.canResume(proof,name),
  onHostChannel:(ch,name)=>{if(!host)throw Error('Closed');if(!host.acceptChannel(ch,name))throw Error('Full');checkCapacity()},
  onGuestChannel:async(ch,name,pinned)=>{
   sticky=false;dismiss()
   try{await friends.joinChannel(name,ch);if(target)target.pinned=pinned;retrying=false;clearTimeout(redialTimer)}
   catch(e){if(retrying&&e?.tag!=='upgrade')scheduleRetry();throw e}
  },
  onChange:s=>{
   if(retrying&&s.phase==='error'&&s.reason!=='upgrade'){if(!retryNotice||s.reason==='hostChanged'){retryNotice=true;panel(s)}if(s.reason!=='hostChanged')scheduleRetry();return}
   if(s.phase==='joined'){sticky=false;dismiss()}else panel(s)
   if(host&&s.role==='host'&&document.querySelector('.friend-lobby'))friends.redrawLobby?.()
  }})

 function problem(why){panel({...meeting.snapshot(),pending:[],phase:'error',reason:why})}
 friends.codes={
  landing:(canHost=true)=>`<div class="aw-short-join"><h3>Meet by friend code</h3><div><input aria-label="Six-character friend code" id="friend-short-code" maxlength="6" autocomplete="off" placeholder="ABC234" spellcheck="false" autocapitalize="characters">${button('friend-code-join','enter','Join code','glass')}</div>${canHost?button('friend-code-host','peak','Host with a code','primary'):''}<small>Or use the longer invite text below.</small></div>`,
  checkCapacity,vacancy(){meeting.vacancy()},
  manualGuest(){retrying=false;clearTimeout(redialTimer);target=null;if(meeting.snapshot().role==='guest')meeting.close();sticky=false;dismiss()},
  redial(){if(!target||!friends.resumeProof)return false;retryNotice=false;scheduleRetry(300);return true},
  lobby:()=>{const s=meeting.snapshot();if(s.phase==='hosting')checkCapacity();return s.role==='host'?`<p class="aw-short-lobby">Friend code: <b>${s.phase==='hosting'?s.code:'not advertised'}</b> ${button('friend-code-view','friends','Invites','glass')}</p>`:''},
  async action(k){
   if(k==='friend-code-view'){sticky=true;panel(meeting.snapshot());return true}
   if(!['friend-code-host','friend-code-join'].includes(k))return false
   const name=cleanFriendAlias(friends.alias()),code=document.getElementById('friend-short-code')?.value.trim().toUpperCase()||''
   sticky=true;style=k;ownerName=name
   if(!name){problem('alias');return true}
   if(k==='friend-code-join'&&!validFriendCode(code)){problem('missing');return true}
   const request=++generation
   try{
    if(k==='friend-code-host'){
     host=await friends.hostRoom(name)
     if(request!==generation)return true
     if(!host)throw Error('Room unavailable')
     await meeting.host(name)
    }else{target={code,name};await meeting.join(code,name)}
   }catch(e){if(request===generation&&meeting.snapshot().phase!=='error')problem(e?.reason||'service')}
   return true
  },
  close(){generation++;host=null;target=null;retrying=false;clearTimeout(redialTimer);sticky=false;meeting.close(true);dismiss()}
 }
 return friends.codes
}
