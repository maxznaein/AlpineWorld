// Private friend rooms use a player's game as the host. Nothing is created
// while browsing menus or playing solo. The signaling UI never handles saves.
import {button,modal} from './ui.js'
import {makeOffer,makeAnswer,blocked} from './friend-invite.js'
import {hostTransport,guestTransport} from './friend-wire.js'
const note='Friends connect directly. Your friend, and any meeting point used, can see your internet address. Only play with people you know.'
const field=(id,text,readonly=false)=>`<label>${text}<textarea id="${id}" rows="3" maxlength="3532" autocomplete="off" autocapitalize="none" spellcheck="false" ${readonly?'readonly':''}></textarea></label>`
const go=(id,title,primary=false)=>button('friend-'+id,'',title,primary?'primary':'glass')
const form=(title,body)=>modal(title,`<div class="scroll atlas friend-form">${body}<p class="friend-status" aria-live="polite"></p></div>`,'online-sheet','friend-cancel')
const escape=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export function createFriendPlay({host,join,show,tell,redrawLobby,canHost,roomInfo,back,backToRoom=redrawLobby}){
  let hosting=null,guest=null,pending=null,timer,gen=0,name='',holding=false,working=false
  let guestChannel=null
  function dropped(){
    if(!guest?.resumeProof)return
    if(api.codes?.redial?.()){tell('Link dropped. Returning to your seat with the same friend code…',6000);return}
    api.manualJoin();status('Your seat is held for two minutes. Paste a fresh invite from the same host.')
  }
  const node=id=>document.getElementById(id)
  const status=s=>{const e=document.querySelector('.friend-status');if(e)e.textContent=s;else tell(s)}
  const put=(id,v)=>{const e=node(id);if(e)e.value=v}
  const clear=()=>{gen++;clearTimeout(timer);pending?.close();pending=null;working=false}
  const later=(ms,job)=>{clearTimeout(timer);timer=setTimeout(job,ms)}
  const showLobby=()=>{holding=false;backToRoom()}
  const draw=(title,body)=>{holding=true;show(form(title,body))}
  const safeName=()=>{const s=(node('friend-alias')?.value||name||'Skier').trim()||'Skier';if(s.length>21||/[<>@\x00-\x1f\x7f]/.test(s))throw Error('Use a short rider name without email addresses or symbols.');return name=s}
  const api={
    codes:null,get resumeProof(){return guest?.resumeProof||''},get holding(){return holding},get host(){return hosting},alias:safeName,redrawLobby,
    showLanding(){
      holding=true
      const support=typeof RTCPeerConnection!=='undefined'
      const manual=`${canHost()?go('manual-host','Host with invite text',true):'<p>Pick a mountain and piste in Free ski to host.</p>'}${go('manual-join','Paste invite text')}`
      draw('Ski with a friend',`<p class="s-note">${note}</p>
        <label>Rider name<input id="friend-alias" maxlength="21" value="${escape(name)}" placeholder="Skier" autocomplete="off"></label>
        ${support?`${api.codes?.landing?.(canHost())||''}<div class="friend-buttons">${manual}</div><small>${roomInfo()} · After hosting, choose a piste, Tarnholt or Firnhallow under “Choose next run”. No account needed.</small>`:'<p>This browser has no direct-connection support. Try a current browser, or play Side by side.</p>'}`)
    },
    async hostRoom(alias=safeName()){
      if(hosting)return hosting
      if(!canHost())throw Error('Pick a mountain and piste in Free ski to host.')
      const h=hostTransport({onVacancy:()=>api.codes?.vacancy?.(),onDrop:alias=>tell(alias+' disconnected. Seat held for two minutes.',4500),onVersionMismatch:t=>tell(t,7500)});hosting=h;holding=false
      try{await host(alias,h);return h}catch(e){h.close();if(hosting===h)hosting=null;throw e}
    },
    async joinChannel(alias,ch){
      if(guestChannel===ch)return
      guestChannel=ch
      if(guest?.reconnectUntil){
        await guest.resume(ch);holding=false;backToRoom();tell('Reconnected. You are back in the same seat.');return
      }
      const t=guestTransport(ch,{onDrop:dropped});guest=t
      try{const code=await t.hello;holding=false;await join(alias,code,t)}catch(e){t.close();if(guest===t)guest=null;throw e}
    },
    lobby(room){
      if(!hosting&&!guest)return null
      if(room.starts)return ''
      if(guest)return '<p class="sub">Connected directly to the host. The room ends when the host leaves.</p>'
      return `<div class="friend-lobby">${api.codes?.lobby?.()||''}${room.players.length<6?go('manual-host','Invite a friend by text'):''}</div><small>Keep this game open while friends are skiing.</small>`
    },
    async manualHost(alias=safeName()){
      if(working)return
      clear();const n=gen;working=true
      try{
        const h=await api.hostRoom(alias)
        if(n!==gen)return
        draw('Invite a friend','<p>Preparing an invite for one friend…</p>')
        const offer=await makeOffer(ch=>{
          if(n!==gen){ch.close();return}
          clearTimeout(timer);pending=null;working=false;h.acceptChannel(ch);api.codes?.checkCapacity?.();showLobby()
        },status)
        if(n!==gen){offer.close();return}
        pending=offer;working=false
        draw('Invite a friend',`<p><b>1.</b> Send this invite privately. Your friend opens Co-op → Ski with a friend → Paste invite text.</p>${field('friend-out','Your invite',true)}${go('copy','Copy invite')}
          <p><b>2.</b> Ask them to send their reply back. Paste only the reply from your friend.</p>${field('friend-in','Friend’s reply')}${go('accept','Connect this friend',true)}
          <small>Use once within eight minutes. Keep this window open.</small>`)
        put('friend-out',offer.text)
        later(Math.max(1,offer.until-Date.now()),()=>{clear();showLobby();tell('Invite expired. Make a new invite.')})
      }catch(e){if(n===gen){working=false;if(hosting)showLobby();else api.showLanding();status(e.message)}}
    },
    manualJoin(){
      if(working)return
      safeName();api.codes?.manualGuest?.();clear();draw('Paste an invite',`<p>Paste the AW-I1 text your friend sent. You will get one reply to send back.</p>${field('friend-in','Host’s invite')}${go('reply','Make reply',true)}`)
    },
    async action(key){
      try{
        if(key.startsWith('friend-code-')){await api.codes?.action?.(key);return}
        if(key==='friend-open'){api.showLanding();return}
        if(key==='friend-manual-host'){await api.manualHost();return}
        if(key==='friend-manual-join'){api.manualJoin();return}
        if(key==='friend-cancel'){clear();if(hosting){holding=false;backToRoom()}else{api.close();back()}return}
        if(key==='friend-copy'){
          const e=node('friend-out');if(!e)return
          try{await navigator.clipboard.writeText(e.value);status('Copied. Send it privately to your friend.')}
          catch{e.focus();e.select();status('Select and copy the highlighted text.')}return
        }
        if(working||!node('friend-in'))return
        if(key==='friend-accept'&&pending){working=true;try{await pending.answer(node('friend-in').value);status('Connecting. Keep both games open…');later(25000,()=>{clear();showLobby();tell(blocked,8000)})}catch(e){working=false;throw e}return}
        if(key==='friend-reply'){
          working=true;const n=gen,alias=safeName()
          try{
            const answer=await makeAnswer(node('friend-in').value,async ch=>{
              if(n!==gen){ch.close();return}
              clearTimeout(timer);pending=null;working=false
              try{await api.joinChannel(alias,ch)}catch(e){api.showLanding();status(e.message)}
            },status)
            if(n!==gen){answer.close();return}
            pending=answer;working=false
            draw('Send this reply',`<p>Send this AW-R1 reply to the host. They paste it and press Connect this friend. Keep this window open.</p>${field('friend-out','Your reply',true)}${go('copy','Copy reply',true)}<small>Some networks block direct connections without a relay.</small>`)
            put('friend-out',answer.text)
            later(Math.min(90000,Math.max(1,answer.until-Date.now())),()=>{clear();api.showLanding();status(blocked)})
          }catch(e){working=false;throw e}
        }
      }catch(e){status(e.message||'Could not open the direct connection.')}
    },
    close(){clear();holding=false;hosting?.close();hosting=null;guest?.close();guest=null;guestChannel=null;api.codes?.close?.()}
  }
  return api
}
