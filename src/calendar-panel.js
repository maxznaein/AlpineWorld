// Private, read-only-until-a-ride noticeboard. A native dialog keeps the underlying
// race receipt (and its own buttons, focus and replay) intact on close.
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const ranks=['No medal yet','Bronze','Silver','Gold']
const date=stamp=>new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(stamp))
const card=(row,type)=>`<article data-calendar-card="${type}" class="mc-card"><header><small>${type==='daily'?'01 / DAILY':'02 / WEEKLY'}</small><span>${esc(ranks[row.medal])}</span></header><h3>${esc(row.title)}</h3><p>${esc(row.description)}</p><dl>${['bronze','silver','gold'].map(k=>'<div><dt>'+k[0].toUpperCase()+k.slice(1)+'</dt><dd>'+esc(row[k])+'</dd></div>').join('')}</dl><footer><b>${esc(row.progressText)}</b><small>Resets ${date(row.resetAt)} · 00:00 UTC</small></footer></article>`
export function calendarReceipt(rows,earned){
 const mark=earned.length?earned.map(x=>ranks[x.medal]+' '+x.period).join(' · '):''
 return `<section class="mc-receipt" data-calendar-summary><b>Mountain challenges${mark?' · '+esc(mark):''}</b><span>Daily: ${esc(rows.daily.progressText)} · Weekly: ${esc(rows.weekly.progressText)}</span><button type="button" class="text-btn" data-do="mountain-calendar">View challenge board</button></section>`
}
export function mountCalendar({areas,calendar,depart}){
 let dialog=null,focus=null,timer=0,current=null,drawn=null,locked=false
 const settle=()=>{clearTimeout(timer);dialog?.remove();dialog=null;focus?.isConnected&&focus.focus({preventScroll:true});focus=null}
 function draw(){
  if(!dialog)return
  const rows=drawn=calendar.view(current)
  dialog.querySelector('.mc-cards').innerHTML=card(rows.daily,'daily')+card(rows.weekly,'weekly')
  dialog.querySelector('.mc-locale').textContent=current.trials?'Open mountain · '+(current.trials.find(x=>x.id===rows.daily.trialId)?.piste||'Field trials'):'Piste mountain · Skis or snowboard'
  dialog.querySelector('[data-do="calendar-ride"]').textContent=(locked?'Open Free ski and ':'')+(current.trials?(locked?'go to trial sign':'Go to today’s trial sign'):(locked?'ride daily piste':'Ride today’s piste'))
  dialog.querySelector('.mc-policy').textContent=(calendar.persistent?'Progress stays on this device.':'Storage unavailable: progress lasts this session.')+' Daily resets at 00:00 UTC; weekly on Monday. Finish before the reset to count.'
  clearTimeout(timer);timer=setTimeout(draw,Math.max(150,Math.min(Date.parse(rows.daily.resetAt)-Date.now()+50,86400100)))
 }
 return {
  get open(){return !!dialog},
  show(id,needsUnlock=false){
    if(dialog)return
    focus=document.activeElement;current=areas.find(a=>a.id===id)||areas[0];locked=needsUnlock
    dialog=document.createElement('dialog');dialog.className='mc-panel';dialog.setAttribute('aria-labelledby','mc-heading')
    dialog.innerHTML=`<div class="mc-wrap"><header class="mc-head"><div><small>ALPINEWORLD / FIELD OFFICE</small><h2 id="mc-heading">Mountain challenges</h2></div><button type="button" class="mc-x" aria-label="Close mountain challenges" data-do="calendar-close">×</button></header><label for="calendar-area">Challenge mountain</label><select id="calendar-area">${areas.map(a=>'<option value="'+esc(a.id)+'">'+esc(a.name)+'</option>').join('')}</select><p class="mc-locale"></p><div class="mc-cards"></div><div class="mc-foot"><button type="button" class="primary" data-do="calendar-ride"></button><p class="mc-policy"></p></div></div>`
    const sel=dialog.querySelector('select');sel.value=current.id
    sel.onchange=()=>{current=areas.find(a=>a.id===sel.value)||areas[0];draw()}
    dialog.addEventListener('close',settle,{once:true})
    dialog.addEventListener('click',e=>{
      e.stopPropagation();const key=e.target.closest('[data-do]')?.dataset.do
      if(key==='calendar-close'){dialog.close();return}
      if(key!=='calendar-ride')return
      const today=calendar.view(current).daily
      if(drawn.daily.id!==today.id){draw();dialog.querySelector('.mc-locale').textContent='The day has changed. Check the new challenge before setting out.';return}
      const a=current;dialog.close();depart(a,today)
    })
    document.body.append(dialog);draw();dialog.showModal();sel.focus({preventScroll:true})
  }
 }
}
