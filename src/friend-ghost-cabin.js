// Local opt-in handoff. Never contacts a server or opens a live room.
import {mountains} from './trails.js'
import {modes} from './config.js'
import {elapsedText} from './physics.js'
import {parseDay,hours,forecastSkies} from './day.js'
import {read,write,drop} from './save.js'
import {maxGhostBytes,parseFriendGhost,listOwnGhosts,loadImportedGhost,keepImportedGhost,clearImportedGhost} from './friend-ghost.js'

export function ghostTitle({spec:s,result}){
  const m=mountains[s.mountain]
  return m.name+' · '+m.all[s.route][0]+' · '+(s.board?'Snowboard':'Skis')+' · '+elapsedText(result)
}
function rules(s){
  const d=parseDay(s.day)
  return modes[s.mode]+' · '+(d?hours[d.hour].label+' / '+forecastSkies[d.sky].label:'Signature snow')+
    ' · '+(s.assist?'Steering assist':'Manual steering')+' · Technique '+s.tech+'/4'
}
export function createGhostCabin({available,race}){
  let dialog=null,serial=0
  function show(){
    if(dialog)return
    const back=document.activeElement,el=document.createElement('dialog')
    el.className='fg-cabin';el.setAttribute('aria-labelledby','fg-title')
    el.innerHTML=`<div class="fg-head"><div><small>ALPINEWORLD · TIMEKEEPERS</small><h2 id="fg-title">Friend ghost races</h2></div><button data-fg="close" aria-label="Close friend ghost races">×</button></div>
      <p>Ski a friend’s best line, even when they’re offline. The translucent rider can’t bump you.</p>
      <section><small>01 / YOUR START TICKET</small><h3>Export your personal best</h3><p data-fg="empty">Finish a solo timed piste to record a shareable best. Older times and medals stay in Records.</p>
      <label data-fg="choose">Fastest recorded for each setup <select data-fg="own" aria-label="Choose a personal best"></select></label><p data-fg="detail"></p>
      <button data-fg="export">Export ghost file</button></section>
      <section><small>02 / A FRIEND’S TICKET</small><h3>Race a friend</h3><p>Choose their ghost file. Only the line, time, piste and race settings travel. Nothing is sent automatically.</p>
      <label class="fg-file">Choose ghost file <input type="file" data-fg="import" accept=".json,application/json"></label>
      <div data-fg="card"><b data-fg="name"></b><p data-fg="rules"></p><p>The race temporarily matches their equipment and rules. Your setup and records stay yours.</p>
      <button data-fg="race">Race this ghost</button> <button data-fg="forget">Forget ghost</button></div></section>
      <p data-fg="status" role="status" aria-live="polite"></p>`
    document.body.append(el);dialog=el
    const node=k=>el.querySelector('[data-fg="'+k+'"]'),own=listOwnGhosts(read);let other=loadImportedGhost(read)
    own.forEach((g,i)=>node('own').add(new Option(ghostTitle(g),String(i))))
    node('choose').hidden=!own.length;node('empty').hidden=!!own.length;node('export').disabled=!own.length
    const describe=()=>{node('detail').textContent=own[node('own').selectedIndex]?rules(own[node('own').selectedIndex].spec):''}
    node('own').onchange=describe;describe()
    function card(){node('card').hidden=!other;node('name').textContent=other?ghostTitle(other):'';node('rules').textContent=other?rules(other.spec):''}
    card()
    const status=t=>{node('status').textContent=t}
    node('export').onclick=()=>{
      const g=own[node('own').selectedIndex];if(!g)return
      const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(g)],{type:'application/json'}))
      a.href=url;a.download='alpineworld-'+g.spec.peak+'-'+g.spec.mode+'-ghost.json'
      document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)
      status('Ghost exported. You choose who gets the file.')
    }
    node('import').onchange=async e=>{
      const f=e.target.files?.[0],id=++serial;e.target.value=''
      if(!f)return
      if(f.size>maxGhostBytes){status('That file is too large. Choose an AlpineWorld ghost file.');return}
      try{
        const g=parseFriendGhost(await f.text());if(id!==serial||dialog!==el)return
        if(!g||!available(g)){status('That file is not a compatible ghost for this version of the piste.');return}
        if(!keepImportedGhost(g,write)){status('The ghost could not be saved. Check device storage.');return}
        other=g;card();status('Ghost ready to race.')
      }catch{status('That ghost file could not be read.')}
    }
    node('forget').onclick=()=>{++serial;clearImportedGhost(drop);other=loadImportedGhost(read);card();status(other?'Could not remove the ghost from this device.':'Imported ghost forgotten.');node('import').focus()}
    node('race').onclick=()=>{if(!other||!available(other)){status('The required piste does not match this build.');return}const g=other;el.close();race(g)}
    node('close').onclick=()=>el.close()
    el.addEventListener('close',()=>{++serial;if(dialog===el)dialog=null;el.remove();if(back?.isConnected)back.focus({preventScroll:true})},{once:true})
    el.showModal();node('close').focus({preventScroll:true})
  }
  return {show,get open(){return !!dialog?.open}}
}
