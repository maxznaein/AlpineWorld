// Native controls keep the host's draft selection (and keyboard focus) while
// the lobby is polling; labels come from the local atlas, not peer text.
import {mountains} from './trails.js'
import {openMountains} from './open-firnhallow.js'
import {hours,forecastSkies,dayKey,parseDay} from './day.js'
import {modes} from './config.js'
import {canChooseNext,catchups,friendPiste} from './friend-round.js'
import {button} from './ui.js'
const el=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e}
export const nextCourseButton=(room)=>canChooseNext(room)?button('room-next-piste','peak','Choose next run','glass'):''
export function roundLabel(room){const day=parseDay(room.course.day);return day?' · '+hours[day.hour].label+' · '+forecastSkies[day.sky].label:''}
export function catchupButtons(room,d){
  return catchups(room,d).map(p=>{
    // checkedRoom rejects angle brackets; escape literal text for the markup.
    const name=p.alias.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    return button('room-catch-up:'+p.slot,'friends','Go to '+name+' · '+(room.course.open?'across the mountain':Math.round(p.pose[2]-d)+' m ahead'),'glass')
  }).join('')
}
export function chooseNext(s,tell){
  if(!s?.transport||!canChooseNext(s.room)||document.querySelector('.friend-round-picker'))return
  const room=s.room,cur=room.course,day=parseDay(cur.day),dialog=el('dialog','')
  dialog.className='aw-friend-code friend-round-picker'
  dialog.setAttribute('aria-labelledby','friend-round-name')
  const h=el('h2','Next run together');h.id='friend-round-name'
  dialog.append(el('small','FRIEND ROOM · HOST'),h,el('p','Everyone stays in this room. Pick the next run, then ready up together.'))
  function fill(s,rows,at){s.replaceChildren(...rows.map(([k,v])=>{const o=el('option',v);o.value=k;return o}));s.value=at}
  function pick(label,key,rows,at){const l=el('label',label+' '),e=el('select','');e.dataset.friendPick=key;fill(e,rows,at);l.append(e);dialog.append(l);return e}
  const names=x=>x.map((v,i)=>[String(i),v]),runs=n=>names(mountains[n].all.map(v=>v[0])).filter(([r])=>friendPiste(n,+r,true))
  const mountain=pick('Mountain','mountain',[...names(mountains.map(m=>m.name)),...openMountains.map(m=>[m.id,m.name+' · open mountain'])],cur.open||cur.n),piste=pick('Piste','piste',runs(cur.n),cur.r)

  const mode=pick('Mode','mode',Object.entries(modes),cur.mode)
  const switchHill=()=>{const open=openMountains.find(m=>m.id===mountain.value);fill(piste,open?[['0','Entire open mountain · '+open.pistes.length+' linked pistes']]:runs(+mountain.value),0);piste.disabled=mode.disabled=!!open;if(open)mode.value='free'}
  mountain.onchange=switchHill;if(cur.open)switchHill()
  const hour=pick('Time of day','hour',[['','Mountain default'],...names(hours.map(h=>h.label+' · '+h.clock))],day?.hour??'')
  const sky=pick('Weather','sky',[['','Mountain default'],...names(forecastSkies.map(h=>h.label))],day?.sky??'')
  // The game's forecast has a paired hour and sky. Show the companion choice
  // instead of secretly applying a value when only one changes.
  hour.onchange=()=>{if(hour.value==='')sky.value='';else if(sky.value==='')sky.value='0'}
  sky.onchange=()=>{if(sky.value==='')hour.value='';else if(hour.value==='')hour.value='1'}
  const submit=el('button','Set next run'),cancel=el('button','Cancel')
  submit.type=cancel.type='button';submit.dataset.friendPick='submit'
  dialog.append(submit,cancel);document.body.append(dialog)
  const close=()=>{dialog.close?.();dialog.remove()}
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});cancel.onclick=close
  submit.onclick=async()=>{
    if(s.closed||s.room.round!==room.round||!canChooseNext(s.room)){tell('The room moved on. Open the picker again.');close();return}
    submit.disabled=true
    const open=openMountains.find(m=>m.id===mountain.value),n=open?0:+mountain.value,r=+piste.value
    try{await s.send('nextCourse',{course:{...(open?{open:open.id}:{}),n,r,mode:open?'free':mode.value,day:hour.value===''?'':dayKey({hour:+hour.value,sky:+sky.value}),
      tuning:!open&&!cur.open&&n===cur.n&&r===cur.r?cur.tuning:{}}});close()}catch(e){tell(e.message);submit.disabled=false}
  }
  if(dialog.showModal)dialog.showModal();else dialog.setAttribute('open','');mountain.focus()
}
