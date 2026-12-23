// A private field journal. Render metadata as text, never player-supplied markup.
import {albumImage,runAlbum,albumLimit} from './run-album-store.js'
import {cardStyles,cardCaption,printPostcard} from './postcard-print.js'
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n}
const action=(id,name,cls='')=>{const b=el('button',cls,name);b.type='button';b.dataset.album=id;return b}
const when=at=>new Intl.DateTimeFormat(undefined,{day:'numeric',month:'short',year:'numeric'}).format(new Date(at))
const slug=s=>s.normalize('NFKD').replace(/[^a-z0-9-]+/gi,'-').replace(/^-+|-+$/g,'').slice(0,60)||'run'
const readable=e=>e?.name==='QuotaExceededError'?'Device storage is full. Download your photo, or remove one from the album.':e?.name==='SecurityError'?'This browser is blocking local photo storage.':e?.message||'Album unavailable.'
export function mountRunAlbum(mountainName){
  let storage;try{storage=window.indexedDB}catch{}
  const disk=runAlbum(storage)
  let dialog,queue=Promise.resolve(),refresh=null,lastSaveError=''
  document.addEventListener('alpineworld:photo-saved',({detail})=>{
    const panel=document.querySelector('.ps-studio .ps-note'),say=s=>{if(panel?.isConnected)panel.textContent=s}
    say('Saving a private album copy…')
    queue=queue.then(async()=>{const shot=await albumImage(detail,detail?.mountainName||mountainName(detail?.mountain));await disk.save(shot);lastSaveError=''
      say('Photo added to your album on this device.');if(refresh)await refresh()
    }).catch(e=>{lastSaveError=readable(e);say(lastSaveError)})
  })
  return {get open(){return !!dialog},show(){
    if(dialog)return
    const prior=document.activeElement,box=dialog=el('dialog','aw-album')
    box.setAttribute('aria-label','Run photo album');const head=el('div','aw-head'),title=el('h2','','Photo album'),note=el('div','aw-notice')
    const close=action('close','Close');head.append(el('small','','ALPINEWORLD  /  FIELD JOURNAL'),title,close);box.append(head)
    const body=el('div','aw-body');box.append(body,note);note.setAttribute('role','status');note.setAttribute('aria-live','polite')
    let rows=[],selected=null,mode='gallery',filter='all',generation=0,urls=[],draft
    const url=b=>{const u=URL.createObjectURL(b);urls.push(u);return u}
    const clean=()=>{generation++;urls.forEach(u=>URL.revokeObjectURL(u));urls=[];body.replaceChildren();note.textContent='';body.scrollTop=0}
    const onClose=()=>{if(dialog!==box)return;refresh=null;dialog=null;clean();window.removeEventListener('keydown',key,true);window.removeEventListener('keyup',key,true);box.close();box.remove();if(prior?.isConnected)prior.focus({preventScroll:true})}
    function key(e){
      if(!box.contains(e.target))return
      // Let text/select/button defaults run, but game shortcuts must not fire behind this dialog.
      if(e.code==='Escape'&&e.type==='keydown'){e.preventDefault();e.stopImmediatePropagation();if(mode==='gallery')onClose();else if(mode==='card'||mode==='remove')detail();else gallery();return}
      if(!e.ctrlKey&&!e.metaKey&&!e.altKey)e.stopPropagation()
    }
    const put=(...els)=>body.append(...els)
    function gallery(){
      clean();mode='gallery';selected=null;title.textContent='Photo album'
      const bar=el('div','aw-filter'),all=action('all','All photos'),cards=action('cards','Postcards')
      all.setAttribute('aria-pressed',String(filter==='all'));cards.setAttribute('aria-pressed',String(filter==='cards'));bar.append(all,cards,el('span','aw-count',rows.length+' / '+albumLimit));put(bar)
      const matching=filter==='all'?rows:rows.filter(s=>s.card)
      if(!matching.length){const empty=el('div','aw-empty');empty.append(el('small','','ON THIS DEVICE'),el('h3','',filter==='all'?'Your first mountain memory':'Your postcard rack is empty'),el('p','',filter==='all'?'Pause a run, open Photo mode and choose Save PNG. A copy of the shot will appear here.':'Choose a run photo, make a postcard, then save it as a PNG.'));put(empty)}
      else{const grid=el('div','aw-grid');for(const shot of matching){const b=action('select','','aw-tile'),img=el('img');img.alt='';img.src=url(shot.thumb);img.loading='lazy';const info=el('div','aw-tile-note')
        info.append(el('small','',shot.mountain+(shot.card?'  /  POSTCARD':'')),el('strong','',shot.course),el('span','',when(shot.at)));b.append(img,info);b.dataset.id=shot.id;b.setAttribute('aria-label','View '+shot.course+' at '+shot.mountain+', '+when(shot.at));grid.append(b)}put(grid)}
      put(el('p','aw-fine','Private to this browser. Up to 24 photos or 24 MiB. No uploads. Download files you want to keep before clearing site data.'))
    }
    function detail(){
      if(!selected)return gallery();clean();mode='detail';title.textContent=selected.course
      const img=el('img','aw-full');img.src=url(selected.photo);img.alt='Run photo: '+selected.course+', '+selected.mountain
      const n=el('div','aw-loc',selected.mountain+'  /  '+when(selected.at)),row=el('div','aw-actions')
      row.append(action('back','All photos'),action('postcard',selected.card?'Edit postcard':'Make postcard','aw-primary'),action('delete','Delete photo'));put(n,img,row);row.querySelector('[data-album=postcard]').focus({preventScroll:true})
    }
    function confirmRemove(){
      clean();mode='remove';title.textContent='Delete this photo?';put(el('p','aw-loc',selected.course+' · '+selected.mountain),el('p','','Its album copy and postcard design will be removed on this device. Downloaded files are not affected.'))
      const row=el('div','aw-actions');const cancel=action('cancel','Keep photo');row.append(cancel,action('confirm-delete','Delete photo','aw-danger'));put(row);cancel.focus()
    }
    function compose(){
      clean();mode='card';title.textContent='Postcard workshop';const token=generation
      draft={...selected,style:selected.card?.style||cardStyles[0].id,caption:selected.card?.caption||''}
      const form=el('div','aw-editor'),preview=el('div','aw-paper'),canvas=el('canvas','aw-print'),controls=el('div','aw-controls')
      canvas.setAttribute('aria-label','Postcard preview from '+selected.course);preview.append(canvas)
      const ls=el('label','','Print style'),style=el('select');style.name='style'
      for(const s of cardStyles){const o=el('option','',s.label);o.value=s.id;style.append(o)}style.value=draft.style;ls.append(style)
      const lc=el('label','','Your note'),caption=el('input');caption.name='caption';caption.placeholder='A line from the mountain…';caption.maxLength=96;caption.value=draft.caption;lc.append(caption)
      const exp=action('export','Save postcard PNG','aw-primary');exp.disabled=true
      controls.append(el('small','','PRINT DESK'),el('h3','',selected.mountain),el('div','aw-loc',selected.course+' · '+when(selected.at)),ls,lc,exp,action('cancel','Back to photo'))
      form.append(preview,controls);put(form)
      const img=new Image();img.src=url(selected.photo)
      function paint(){if(token!==generation)return;draft.style=style.value;draft.caption=cardCaption(caption.value);printPostcard(canvas,img,draft)}
      img.decode().then(()=>{if(token!==generation)return;paint();exp.disabled=false;caption.oninput=paint;style.onchange=paint}).catch(()=>{if(token===generation)note.textContent='This photo could not be opened.'})
      exp.onclick=async()=>{
        if(exp.disabled)return;exp.disabled=true
        try{paint();const link=el('a');link.href=canvas.toDataURL('image/png');link.download='AlpineWorld-'+slug(selected.mountain)+'-'+slug(selected.course)+'-postcard.png'
          box.append(link);link.click();link.remove();const row=selected
          const recipe=await disk.postcard(row.id,{style:draft.style,caption:draft.caption});row.card=recipe
          if(token===generation)note.textContent='PNG download started. Postcard design kept in your album.'
        }catch(e){if(token===generation)note.textContent=readable(e)}finally{if(token===generation)exp.disabled=false}
      }
    }
    const load=async()=>{try{const latest=await disk.list();if(dialog!==box)return;rows=latest;if(mode==='gallery'){gallery();if(lastSaveError)note.textContent=lastSaveError}}catch(e){if(dialog===box){clean();mode='error';note.textContent=readable(e)}}}
    box.onclick=async e=>{
      const b=e.target.closest('button[data-album]');if(!b||b.disabled)return
      switch(b.dataset.album){
        case 'close':return onClose()
        case 'all':case 'cards':filter=b.dataset.album;gallery();body.querySelector('[aria-pressed=true]')?.focus();break
        case 'select':selected=rows.find(r=>r.id===Number(b.dataset.id));if(selected)detail();break
        case 'postcard':compose();break
        case 'cancel':detail();break
        case 'back':gallery();break
        case 'delete':confirmRemove();break
        case 'confirm-delete':b.disabled=true;try{await disk.remove(selected.id);lastSaveError='';if(dialog!==box)return;mode='gallery';await load();note.textContent='Photo removed from this device.'}catch(e){b.disabled=false;note.textContent=readable(e)}break
      }
    }
    box.oncancel=e=>{e.preventDefault();onClose()};document.body.append(box);box.showModal();close.focus()
    window.addEventListener('keydown',key,true);window.addEventListener('keyup',key,true)
    refresh=load;note.textContent='Opening your album…';void queue.then(load)
  }}
}
