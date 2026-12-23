// A local piste catalogue. Array positions are the real game identifiers, never
// positions in the filtered list. Nothing here builds terrain or writes a save.
import {mapSymbolsEnabled,gradeSymbol} from './map-symbols.js'
import {levelOf} from './identity.js'

const fold=text=>String(text).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()
export function pisteRows(peaks,grade=levelOf,measure=null){
  return peaks.flatMap((m,n)=>m.all.map(([name,length],r)=>{
    const g=grade(n,r)
    // Ask for slope distance (the map card's measure), not horizontal length.
    // Compute only filtered rows actually shown or sorted, once per dialog.
    let measured
    return {n,r,peak:m.name,name,get length(){return measured??=(measure?.(n,r)??length)},grade:g.level,label:g.label,paint:g.color,index:g.index,
      search:fold([m.name,m.area,m.country,name,g.level,g.label].join(' '))}
  }))
}
export function findPistes(rows,{n=null,q='',colour='',order='catalogue'}={}){
  const terms=fold(q).split(/\s+/).filter(Boolean)
  const result=rows.filter(p=>(n===null||p.n===n)&&(!colour||p.grade===colour)&&terms.every(t=>p.search.includes(t)))
  if(order==='short'||order==='long')result.sort((a,b)=>(a.length-b.length)*(order==='long'?-1:1)||a.n-b.n||a.r-b.r)
  else if(order==='name')result.sort((a,b)=>a.name.localeCompare(b.name)||a.n-b.n||a.r-b.r)
  return result
}
const esc=v=>String(v).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
// Used by keyboard and gamepad. DOM order is always catalogue/search order;
// up and down follow the visible columns rather than skipping into a neighbour.
export function directoryNeighbour(index,count,columns,key){
  if(!count)return -1
  if(index<0)return 0
  const delta={ArrowDown:columns,ArrowUp:-columns,ArrowLeft:-1,ArrowRight:1}[key]||0
  return Math.max(0,Math.min(count-1,index+delta))
}
const visibleColumns=list=>getComputedStyle(list).display==='grid'?Math.max(1,getComputedStyle(list).gridTemplateColumns.split(/\s+/).length):1
const colourName=v=>v[0].toUpperCase()+v.slice(1)
const orders=[['catalogue','Piste order'],['short','Shortest first'],['long','Longest first'],['name','Name A–Z']]
let active=null
// A native top-layer dialog keeps the existing map or board mounted. Escape and
// Cancel restore the exact opener; choosing a row dispatches its original IDs.
export function openDirectory(peaks,{n,r=0,local=false,measure,choose,opener=document.activeElement}){
  if(active||!peaks[n])return
  const rows=pisteRows(peaks,levelOf,measure),colours=[...new Set(rows.filter(v=>!local||v.n===n).map(v=>v.grade))]
  const el=document.createElement('dialog');active=el
  el.className='piste-directory';el.setAttribute('aria-labelledby','directory-title')
  el.innerHTML='<div class="dir-header"><div><small>TRAIL GUIDE</small><h2 id="directory-title">Find a piste</h2></div><button type="button" data-cancel>Close</button></div>'+
    '<label class="dir-search">Mountain or piste<input type="search" autocomplete="off" placeholder="Search by name or colour" /></label>'+
    '<div class="dir-filters">'+(local?'':'<select data-area aria-label="Mountain"><option value="">All mountains</option>'+peaks.map((p,i)=>'<option value="'+i+'"'+(i===n?' selected':'')+'>'+esc(p.name)+'</option>').join('')+'</select>')+'<button type="button" data-grade></button><button type="button" data-order></button></div>'+
    '<small class="dir-count" role="status" aria-live="polite"></small><div class="dir-rows" role="group" aria-label="Matching pistes"></div>'
  const $=s=>el.querySelector(s),input=$('input'),area=$('[data-area]'),grade=$('[data-grade]'),order=$('[data-order]'),list=$('.dir-rows')
  const clarity=mapSymbolsEnabled()
  if(clarity)input.placeholder='Search by name or difficulty'
  let g=-1,o=0
  function draw(){
    const at=area?area.value===''?null:Number(area.value):n
    const colour=colours[g]||''
    const sym=clarity&&gradeSymbol(colour)
    grade.textContent=(clarity?'Grade: ':'Colour: ')+(sym?sym.label+' · '+sym.name:colour?colourName(colour):'All')
    order.textContent='Sort: '+orders[o][1]
    const match=findPistes(rows,{n:at,q:input.value,colour,order:orders[o][0]})
    $('.dir-count').textContent=match.length+' '+(match.length===1?'piste':'pistes')+(at===null?' across the mountains':' on '+peaks[at].name)
    list.innerHTML=match.map(p=>'<button type="button" data-choice="'+p.n+','+p.r+'"'+(p.n===n&&p.r===r?' aria-current="true"':'')+'><i aria-hidden="true" class="grade grade-'+p.index+'" style="--paint:'+p.paint+'"></i><span><b>'+esc(p.name)+'</b><small>'+esc(p.peak)+' · '+esc(colourName(p.grade))+' · '+esc(p.label)+'</small></span><strong>'+ (p.length/1000).toFixed(2)+' km</strong></button>').join('')||'<p>No pistes match. Clear the search or change the filters.</p>'
    list.scrollTop=0
  }
  function close(){if(el.open)el.close();el.remove();active=null;if(opener?.isConnected)opener.focus({preventScroll:true})}
  el.addEventListener('cancel',e=>{e.preventDefault();close()})
  el.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();return}
    if((e.target.matches('[data-choice]')&&['ArrowDown','ArrowUp','ArrowLeft','ArrowRight'].includes(e.key))||
       (e.target.matches('input')&&(e.key==='ArrowDown'||e.key==='ArrowUp'))){
      const choices=[...list.querySelectorAll('button')],i=choices.indexOf(e.target)
      if(choices.length){e.preventDefault();choices[directoryNeighbour(i,choices.length,visibleColumns(list),e.key)].focus()}
    }
  })
  el.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b)return
    if(b.hasAttribute('data-cancel'))return close()
    if(b===grade)g=(g+2)%(colours.length+1)-1
    else if(b===order)o=(o+1)%orders.length
    else if(b.dataset.choice){const [p,s]=b.dataset.choice.split(',').map(Number);close();if(peaks[p]?.all[s])choose(p,s);return}
    draw()
  })
  input.addEventListener('input',draw);area?.addEventListener('change',draw)
  document.body.append(el);draw();el.showModal();el.querySelector('[data-cancel]').focus({preventScroll:true})
}
export const directoryOpen=()=>!!active
// D-pad or left stick, A and B. Only invoked while a relevant menu is visible;
// never takes over the skier's controls. A held direction repeats gently.
let key='',next=0
export function steerPicker(root,t,back,pads){
  if(!root){key='';return}
  if(pads===undefined){try{pads=navigator.getGamepads?.()}catch{return}}
  const pad=Array.from(pads||[]).find(p=>p?.connected!==false&&p?.buttons?.length)
  const pressed=i=>pad?.buttons?.[i]?.pressed
  const cmd=pressed(1)?'back':pressed(0)?'choose':pressed(12)||pad?.axes?.[1]<-.55?'prev':pressed(13)||pad?.axes?.[1]>.55?'next':
    pressed(14)||pad?.axes?.[0]<-.55?'left':pressed(15)||pad?.axes?.[0]>.55?'right':''
  if(!cmd){key='';return}
  if(cmd===key&&(cmd==='choose'||cmd==='back'||t<next))return
  next=t+(cmd===key?155:355);key=cmd
  if(cmd==='back'){if(active)active.querySelector('[data-cancel]').click();else back();return}
  const area=active||root,items=[...area.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled)')].filter(b=>b.getClientRects().length&&!b.closest('[inert],[hidden]'))
  if(!items.length)return
  let i=items.indexOf(document.activeElement)
  const item=items[i]
  if(item?.matches('select')&&['left','right','choose'].includes(cmd)){
    item.selectedIndex=(item.selectedIndex+(cmd==='left'?-1:1)+item.length)%item.length
    item.dispatchEvent(new Event('change',{bubbles:true}));return
  }
  if(cmd==='choose'){if(i<0)(area.querySelector('[data-do^="piste-find"]')||items[0]).focus();else items[i].click();return}
  if(i<0){(area.querySelector('[data-do^="piste-find"]')||items[0]).focus();return}
  if(active&&item.matches('[data-choice]')&&(cmd==='next'||cmd==='prev')){
    const list=item.parentElement,rows=[...list.querySelectorAll('[data-choice]')],at=rows.indexOf(item),cols=visibleColumns(list)
    if((cmd==='next'&&at<rows.length-1)||(cmd==='prev'&&at>=cols)){
      const row=rows[directoryNeighbour(at,rows.length,cols,cmd==='next'?'ArrowDown':'ArrowUp')]
      row.focus();row.scrollIntoView({block:'nearest',inline:'nearest'});return
    }
  }
  i=(i+(['next','right'].includes(cmd)?1:-1)+items.length)%items.length
  items[i].focus();items[i].scrollIntoView({block:'nearest',inline:'nearest'})
}
