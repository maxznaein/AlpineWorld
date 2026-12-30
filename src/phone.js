import {takeFrame,photoAlbum,photoLimit} from './selfie.js'
import {icon} from './icons.js'
import {levelOn,sectionAt} from './identity.js'
import {tracks,seconds,Music} from './phone-music.js'
import {cast} from './career.js'
// The rider's phone: a panel of our own design that slides up over the game
// from the HUD button, the T key or a controller's View button, and goes the
// same way. It sits outside the play surface, so the thumbs keep steering
// under it, and it never freezes the run. Closed, it does nothing at all: no
// timer, no listener that fires, nothing per frame. Music that is playing
// keeps one quarter-second timer (phone-music.js) and nothing else.
//
// Saved with the game's own save (save.js, key aw2.phone):
//   {track:'corduroy', volume:0..1, speaker:false}
// `speaker` is the co-op flag. false: headphones, only this rider hears the
// music. true: a portable speaker, and riders nearby should hear it too.
// `phone.shared()` is null on headphones or when nothing plays, and
// {track,at,volume} (track id, seconds in, 0..1) on speaker. A room sends only
// the song's number with the rider's position; friend-music.js plays it there.
//
// Calls are spoken, with the words on the screen: `phone.ring(id)` makes the phone
// ring from a contact, so a story can call the rider.
export const contacts=[
  {id:'mum',name:'Mum',role:'Home'},
  {id:'dad',name:'Dad',role:'Home'},
  {id:'school',name:'Ski school',role:'Meeting point'},
  {id:'patrol',name:'Piste patrol',role:'On the mountain'},
  {id:'lena',name:'Lena Brandt',role:'Coach'}
]
// The people of the lift company only ring after their jobs. They are in the list while a call of theirs is waiting to be returned.
const callers=[...contacts,...Object.entries({...cast,gamper:['Andrea Gamper','Teammate']}).filter(([id])=>!contacts.some(c=>c.id===id)).map(([id,[name,role]])=>({id,name,role}))]
// Short check-ins, not story events. The only speaker is the contact.
// All variation stays on this handset in memory; don't consume the game's RNG.
// Every line has a recording (art/voices.py), so none can hold the name of a run.
export function checkIn(id,turn,course,screen){
  const air=course?.day?.air??course?.m?.temp
  const snow=course?.day?.snowing??(course?.m?.type==='snow')
  const bank={
    mum:[
      ['Oh, hello love! How does it all look from up there?', 'I put your blue mug out this morning out of habit. I’ll leave it there for you.'],
      [screen==='lift'?'On the lift, love? I’ll keep you company for a minute.':'Is that the wind behind you? I’ve got the little map out on the table.', 'I found your old lift pass in the coat cupboard. Such a serious face in that photo!'],
      [Number.isFinite(air)&&air<0?'Cold up there today, love? Tuck your fingers into your sleeves for a minute.':'I had a spare minute and there you are. Lovely timing, love.', 'The kettle’s just clicked off. I’ll have a second cup for you.']
    ],
    dad:[
      ['You’re up there now? I’m tracing the runs on the back of an envelope.', 'My drawing looks more like a plate of spaghetti. You can put me right when you’re home.'],
      [snow?'Snow falling there? I bet the tracks fill in as fast as you make them.':'How’s the snow looking today?', 'I miss that little hiss when the edges bite. Have a turn for me.'],
      [screen==='finish'?'At the bottom already? Nice to catch you between runs.':'Hello there. I’ve put the spanner down. You’ve got my undivided attention.', 'I found my old woolly hat under the bench. You’d laugh at the colour.']
    ],
    school:[
      ['Ski school here! How is it up there today?', 'We’ve just finished drawing turn shapes in the snow. One of them turned into a very fine snail.'],
      ['Hello from the meeting point. How did you get on with that last run?', 'The beginners have given our practice cones names. Apparently the wobbly one is mine.'],
      [snow?'Quite the snow globe out there today, isn’t it?':'Good to hear from you! It’s our tea break down here.', 'I’ll keep this short. Enjoy the rest of your time out there.']
    ],
    patrol:[
      ['Patrol desk. Just checking in? Good to hear from you.', 'We’re between rounds. The spare mittens are finally dry.'],
      [snow?'Snow coming down where you are too? It makes everything so quiet.':'Calling from the piste? You’re coming through nice and clear.', 'We’ve got hot soup in a flask today. Much better than yesterday’s cold sandwiches.'],
      [screen==='lift'?'Got a moment on the lift? We’re taking a breather here too.':'Hello from the patrol hut. The radio’s quiet for a moment.', 'Thanks for ringing. It’s nice to get a hello with no paperwork attached.']
    ],
    lena:[
      ['There you are. Pick out one turn from that run that felt good.', 'Keep that one in your pocket. You don’t need to fix everything on the next run.'],
      [screen==='finish'?'Finished your run? Take a breath before you pick the next one.':'I’ve been thinking about your lines on this mountain.', 'Sometimes the wider line gives you time to notice the view. That counts too.'],
      [snow?'Fresh snow can make the same turn feel completely different.':'Good timing. I’ve got a moment before my next lesson.', 'Let your shoulders drop for a second. There, that was the whole coaching session.']
    ]
  }
  return bank[id][turn%3]
}
export const apps=[['music','music','Music'],['map','map','Trail map'],['weather','snow','Weather'],['camera','camera','Camera'],['photos','layers','Photos'],['stats','bars','Ski stats'],['settings','settings','Settings'],['messages','message','Messages'],['calls','call','Calls']]
const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const nonneg=v=>Number.isFinite(v)?Math.max(0,v):0
const distanceText=(m,imperial)=>imperial?(m/1609.344).toFixed(2)+' mi':(m/1000).toFixed(2)+' km'
const heightText=(m,imperial)=>Math.round(m*(imperial?3.28084:1))+(imperial?' ft':' m')
const clock=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')
// The texts a story has sent so far: every 'text' line up to where it stands.
export function texts(career){
  if(!career)return []
  const v=career.view(),out=[]
  const take=lines=>{
    if(Array.isArray(lines))for(const l of lines)if(l?.[0]==='text'&&!l[2]){
      const i=l[1].indexOf(': ')
      out.push(i>0?[l[1].slice(0,i),l[1].slice(i+2)]:['',l[1]])
    }
  }
  for(const it of (career.book?.script||[]).slice(0,v.step))take(it.brief)
  take(v.lines)
  return out
}
export function runInfo(c,r){
  if(!c)return null
  const l=levelOn(c)
  return {name:c.name,mountain:c.m.name,level:l.label,color:l.color,km:(c.distance/1000).toFixed(2),drop:Math.round(c.drop||0),
    sections:(c.sections||[]).map(s=>s.name),progress:r?clamp(r.d/c.length):0}
}
export function weather(c){
  if(!c)return null
  const m=c.m,d=c.day
  return {place:m.name,type:m.type,sky:m.sky,temp:d?d.air:m.temp,clock:d?.clock||'',snow:m.snow,summit:m.summit,notes:d?.notes||[]}
}
const btn=(act,ic,label,cls='',text='')=>`<button type="button" data-do="phone${act?':'+act:''}" class="${cls}" aria-label="${label}" title="${label}">${ic?icon(ic,20):''}${text}</button>`
// `game` is how the phone sees the game: course(), rider(), story() (the
// story being played, or null), news(id) (what a contact says first in this part of it) and photo(). `store` is save.js's read and write.
export function createPhone({host,sound,store,game,env=globalThis}){
  const music=new Music(sound,env),doc=env.document
  const s={open:false,app:'home',call:null,note:'',cursor:-1,thread:null}
  let root=null,timer=null,ringing=null,pendingStory=null,screenName='menu'
  const kept=store.read('phone',{})||{}
  const savedCalls=store.read('phoneStoryCalls',[])
  const history=Array.isArray(savedCalls)?savedCalls.filter(c=>c&&typeof c.key==='string'&&callers.some(p=>p.id===c.id)&&typeof c.text==='string').slice(-32):[]
  const dials=new Map() // completed ordinary dials per contact; never persisted
  const heard=new Set() // what the story had them say on a first call in each part; the same
  function remember(c,status){
    if(!c?.key)return
    const i=history.findIndex(h=>h.key===c.key)
    const entry={key:c.key,id:c.id,name:c.name,text:c.text,status,message:status==='Missed'||status==='Declined'||history[i]?.message===true}
    if(i<0)history.push(entry)
    else history[i]=entry
    if(history.length>32)history.shift()
    try{store.write('phoneStoryCalls',history)}catch{}
  }
  music.track=Math.max(0,tracks.findIndex(t=>t.id===kept.track))
  if(Number.isFinite(kept.volume))music.volume=clamp(kept.volume)
  music.speaker=kept.speaker===true
  let imperial=kept.units==='imperial'
  const keep=()=>store.write('phone',{track:music.song.id,volume:music.volume,speaker:music.speaker,...(imperial?{units:'imperial'}:{})})
  let mapLine=null
  const statValues=r=>{
    const speed=v=>Math.round(nonneg(v)*(imperial?2.236936:3.6))+(imperial?' mph':' km/h')
    return [speed(r.speed),speed(r.top),distanceText(nonneg(r.length),imperial),clock(nonneg(r.time)),String(nonneg(r.falls))]
  }
  const length=m=>heightText(m,imperial),runLabel=r=>(r.board?'Snowboard':'Skis')+' · '+(r.ended?'Finished run':'Current run')
  const measure=(mode,title)=>btn('units:'+mode,'',title,((mode==='imperial')===imperial?'on':''),title).replace('<button','<button aria-pressed="'+((mode==='imperial')===imperial)+'"')
  const mapPoint=f=>{
    const a=mapLine,x=f*(a.length-1),i=Math.floor(x)
    return [a[i]+((a[i+1]??a[i])-a[i])*(x-i),8+84*f]
  }
  const trailHint=(c,r)=>{
    const d=clamp(nonneg(r?.d),0,c.length),sections=c.sections||[],i=sectionAt(c,d),next=sections[i+1]
    if(d>=c.length)return 'At the finish'
    return (next?'Next: '+next.name:'Finish')+' · '+heightText((next?.d??c.length)-d,imperial)+' ahead'
  }
  const $=q=>root?.querySelector?.(q)
  let lens=false,viewfinder=null,shot=null,album=[],albumReady=false,albumIndex=null,saving=false,albumRequest=0
  let disk
  try{disk=photoAlbum(env.indexedDB)}catch{disk=photoAlbum(null)}
  function frame(take=false){
    try{const pic=takeFrame(game.photoWorld?.(),lens,doc);viewfinder=pic;shot=take?pic:null;s.note=take?'Ready to save.':''}
    catch(e){viewfinder=null;shot=null;s.note=e.message}
  }
  function loadAlbum(){
    const request=++albumRequest
    albumReady=false;albumIndex=null;show('photos')
    disk.list().then(rows=>{if(request!==albumRequest)return;album=rows;albumReady=true;if(s.open&&s.app==='photos')draw()},
      ()=>{if(request!==albumRequest)return;album=[];albumReady=true;if(s.open&&s.app==='photos'){s.note='Album storage is unavailable.';draw()}})
  }
  async function savePicture(){
    if(!shot||saving)return
    const pic=shot;saving=true;s.note='Saving…';draw()
    try{album=await disk.save(pic);if(shot===pic){shot=null;s.note='Saved to Photos.'}}
    catch{if(shot===pic)s.note='Not saved. Storage is full or unavailable. Your game saves were not changed.'}
    finally{saving=false;if(s.open&&(s.app==='camera'||s.app==='photos'))draw()}
  }
  const tile=([id,ic,name])=>`<button type="button" data-do="phone:app:${id}" class="ph-app ph-${id}">${icon(ic,22)}<span>${name}</span></button>`
  const dockIds=['messages','calls','camera']
  const threads=()=>{
    const rows=[...texts(game.story()),...history.filter(h=>h.message||h.status==='Missed'||h.status==='Declined').map(h=>[h.name,h.text])]
    const by=new Map()
    for(const [name,text] of rows){const from=name||'Mountain desk';if(!by.has(from))by.set(from,[]);by.get(from).push(text)}
    return [...by.entries()]
  }
  const initials=name=>esc(name.trim().split(/\s+/).slice(0,2).map(s=>s[0]||'').join(''))
  const screens={
    home:()=>`<div class="ph-cover"><small>FIELD SET &nbsp; / &nbsp; 01</small><strong>${esc(game.course()?.m?.name||'Base camp')}</strong><span>Mountain handset</span></div>
      <div class="ph-grid">${apps.filter(a=>!dockIds.includes(a[0])).map(tile).join('')}</div>
      ${music.playing?`<button type="button" data-do="phone:app:music" class="ph-now">${icon('music',16)}<span>${esc(music.song.name)}</span></button>`:''}
      <nav class="ph-dock" aria-label="Phone favourites">${dockIds.map(id=>tile(apps.find(a=>a[0]===id))).join('')}</nav>`,
    music:()=>`<div class="ph-song"><b>${esc(music.song.name)}</b><small>${music.song.mood}${music.song.bpm?' · '+music.song.bpm+' bpm':''}</small></div>
      <div class="ph-line"><i id="ph-fill" style="width:${(music.position()/(seconds(music.song)||1)*100).toFixed(1)}%"></i></div>
      <div class="ph-times"><span id="ph-time">${clock(music.position())}</span><span>${clock(seconds(music.song))}</span></div>
      <div class="ph-keys">${btn('prev','left','Previous track')}${btn('play',music.playing?'pause':'play',music.playing?'Pause':'Play','ph-play')}${btn('next','right','Next track')}</div>
      ${s.note?`<p class="ph-note">${s.note}</p>`:''}
      <label class="ph-vol">${icon('sound',16)}<input id="ph-volume" type="range" min="0" max="100" value="${Math.round(music.volume*100)}" aria-label="Music volume"></label>
      <div class="ph-out" role="group" aria-label="Where the music plays">
        ${btn('out:0','headphones','Headphones: only you hear it',music.speaker?'':'on','<span>Headphones</span>').replace('<button','<button aria-pressed="'+!music.speaker+'"')}
        ${btn('out:1','speaker','Speaker: riders near you hear it too',music.speaker?'on':'','<span>Speaker</span>').replace('<button','<button aria-pressed="'+music.speaker+'"')}
      </div>
      <div class="ph-list"><label class="ph-own">Add your own songs<input id="ph-own" type="file" accept="audio/*" multiple></label>${music.list.map((t,i)=>`<button type="button" data-do="phone:track:${i}" class="${i===music.track?'on':''}"><b>${esc(t.name)}</b><small>${t.mood}${seconds(t)?' · '+clock(seconds(t)):''}</small></button>`).join('')}</div>`,
    map(){
      const live=game.rideMap?.(undefined,length)
      if(live)return live
      const v=runInfo(game.course(),game.rider())
      if(!v)return '<p class="ph-empty">No run yet.</p>'
      const c=game.course(),r=game.rider()
      // Sample the piste only on opening; the live marker interpolates cached points.
      const xs=Array.from({length:33},(_,i)=>c.center(c.length*i/32)),mid=(Math.min(...xs)+Math.max(...xs))/2
      const span=Math.max(40,Math.max(...xs)-Math.min(...xs))
      mapLine=xs.map(x=>+(80+(x-mid)*104/span).toFixed(1))
      const dot=mapPoint(v.progress),path=mapLine.map((x,i)=>x+','+(8+84*i/32)).join(' ')
      return `<div class="ph-song"><b>${esc(v.name)}</b><small>${esc(v.mountain)}</small></div>
        <p class="ph-level"><i style="background:${v.color}"></i>${v.level} · ${distanceText(c.distance,imperial)}${v.drop?' · ↓ '+heightText(v.drop,imperial):''}</p>
        <svg class="ph-routeline" viewBox="0 0 160 100" role="img" aria-label="Schematic of the current piste from start to finish">
          <polyline points="${path}" fill="none" stroke="#d6e4b6" stroke-width="4" stroke-linejoin="round"/>
          <circle cx="${mapLine[0]}" cy="8" r="3" fill="#fff"/><rect x="${mapLine.at(-1)-3}" y="89" width="6" height="6" fill="#fff"/>
          <circle id="ph-dot" cx="${dot[0]}" cy="${dot[1]}" r="5" fill="#f29a2e" stroke="#fff" stroke-width="2"/></svg>
        <p class="ph-pct"><b id="ph-pct">${Math.round(v.progress*100)}%</b> of the way down</p>
        <p id="ph-nextmark" class="ph-note">${esc(trailHint(c,r))}</p>
        ${v.sections.length?'<ol class="ph-sections">'+v.sections.map(n=>'<li>'+esc(n)+'</li>').join('')+'</ol>':''}`
    },
    stats(){
      const r=game.rider(),c=game.course()
      if(!r||!c)return '<p class="ph-empty">Start a run to see your stats.</p>'
      const labels=['Speed','Peak speed','Travelled','Run time','Falls'],values=statValues(r)
      return `<div class="ph-song"><small id="ph-run">${runLabel(r)}</small><b>${esc(c.name)}</b></div>
        <dl class="ph-readings">${labels.map((label,i)=>'<div><dt>'+label+'</dt><dd id="ph-stat-'+i+'">'+values[i]+'</dd></div>').join('')}</dl>`
    },
    settings(){
      return `<h3 class="ph-heading">Handset settings</h3><fieldset class="ph-device"><legend>Distance and speed</legend>
        <div class="ph-out">${measure('metric','Metric')}${measure('imperial','Imperial')}</div>
        <small>Applies to Trail map and Ski stats only.</small></fieldset>
        <fieldset class="ph-device"><legend>Music volume</legend><label class="ph-vol">${icon('sound',16)}<input id="ph-volume" type="range" min="0" max="100" value="${Math.round(music.volume*100)}" aria-label="Music volume"><output id="ph-volnum">${Math.round(music.volume*100)}%</output></label>
        <small>Adjusts the phone player, not the mountain sounds.</small></fieldset>`
    },
    weather(){
      const v=weather(game.course())
      if(!v)return '<p class="ph-empty">No report yet.</p>'
      return `<div class="ph-song"><b>${esc(v.place)}</b><small>${v.clock?v.clock+' · ':''}${esc(v.sky)}</small></div>
        <p class="ph-temp">${icon(v.type,34)}<b>${v.temp}°C</b></p>
        <ul class="ph-facts"><li>${icon('flake',16)}${v.snow} cm fresh</li><li>${icon('peak',16)}Summit ${v.summit} m</li></ul>
        ${v.notes.length?`<ul class="ph-report">${v.notes.map(n=>`<li>${esc(n)}</li>`).join('')}</ul>`:'<p class="ph-note">The mountain’s own conditions. Pick an hour and a sky in the snow report on the home screen.</p>'}`
    },
    camera:()=>game.photoWorld?`<div class="ph-viewfinder">${viewfinder?`<img src="${esc(viewfinder.image)}" alt="${lens?'Your skier in selfie view':'Mountain view'}">`:icon('camera',32)}</div><div class="ph-camkeys">${btn('flip','rotate',lens?'Switch to back camera':'Switch to selfie camera','',lens?'Selfie':'Back')}${btn('shutter','camera','Take photo','','Take')}</div>
      ${shot?btn('keep','save','Save to Photos','ph-wide',saving?'Saving…':'Save to Photos'):''}<p class="ph-note" role="status">${esc(s.note||'Tap Take to capture the current view.')}</p>`
      :`<div class="ph-lens">${icon('camera',44)}</div>${btn('photo','camera','Take a photo','ph-wide','<span>Take a photo</span>')}<p class="ph-note">Opens the game’s photo mode.</p>`,
    photos(){
      if(!albumReady)return '<p class="ph-empty">Opening album…</p>'
      if(albumIndex!=null&&album[albumIndex])return `<div class="ph-viewfinder"><img src="${esc(album[albumIndex].image)}" alt="Saved ${album[albumIndex].selfie?'selfie':'mountain photograph'}"></div>${btn('gallery','left','Back to album','ph-wide','All photos')}`
      return `<h3 class="ph-heading">Mountain roll</h3><p class="ph-note">${esc(s.note||'Your latest '+photoLimit+' pictures, newest first.')}</p>${album.length?`<div class="ph-album">${album.map((p,i)=>`<button data-do="phone:picture:${i}" aria-label="View photo ${i+1}"><img src="${esc(p.image)}" alt="${p.selfie?'Selfie':'Mountain view'}"></button>`).join('')}</div>`:'<p class="ph-empty">No photos yet.</p>'}`
    },
    messages(){
      const list=threads(),active=list.find(([name])=>s.thread===name)
      if(active)return `<div class="ph-thread-head">${btn('inbox','left','All conversations')}<b>${esc(active[0])}</b></div><div class="ph-texts">${active[1].map(text=>`<p>${esc(text)}</p>`).join('')}</div>`
      return list.length?`<h3 class="ph-heading">Conversations</h3><div class="ph-list ph-threads">${list.map(([name,entries],i)=>`<button type="button" data-do="phone:thread:${i}"><i>${initials(name)}</i><span><b>${esc(name)}</b><small>${esc(entries.at(-1))}</small></span><em>${entries.length}</em></button>`).join('')}</div>`:'<p class="ph-empty">No messages.</p>'
    },
    calls:()=>`${history.length?`<section class="ph-history"><b>Recent calls</b>${history.slice().reverse().map(h=>`<div>${esc(h.name)} <small>${esc(h.status)}</small></div>`).join('')}</section>`:''}<div class="ph-list ph-people">${callers.filter(c=>contacts.includes(c)||missed(c.id)).map(c=>`<button type="button" data-do="phone:call:${c.id}" aria-label="Call ${esc(c.name)}">${icon('user',18)}<span><b>${esc(c.name)}</b><small>${esc(c.role)}</small></span>${icon('call',18)}</button>`).join('')}</div>`,
    call(){
      const c=s.call
      if(!c)return screens.calls()
      const line={calling:'Calling…',ringing:'Incoming call',talking:'0:00',ended:c.note||'Call ended'}[c.stage]
      return `<div class="ph-call ${c.stage}"><i aria-hidden="true">${initials(c.name)}</i><b>${esc(c.name)}</b><small id="ph-secs">${line}</small>
        ${c.stage==='talking'&&c.text?`<p class="ph-subtitle" role="status">${esc(c.text)}</p>`:''}
        <div class="ph-keys">${c.stage==='ringing'?btn('answer','call','Answer','ph-yes'):''}${c.stage==='talking'&&c.next?btn('nextLine','right','Next subtitle'):''}${c.stage==='ended'?btn('app:calls','left','Back to contacts'):btn('hangup','hangup',c.stage==='ringing'?'Decline':'End call','ph-no')}</div></div>`
    }
  }
  function draw(){
    if(!root)return
    const c=game.course(),title=s.app==='home'?'':s.app==='call'?'Calls':apps.find(a=>a[0]===s.app)?.[2]||''
    root.innerHTML=`<div class="ph-loop" aria-hidden="true"></div><div class="ph-body">
      <div class="ph-bar"><b>${storyClock()||c?.day?.clock||new Date().toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})}</b><span>${title||esc(c?.m?.name||'')}</span><span class="ph-signal" aria-label="In-game signal">▂▄▆</span><i aria-label="In-game battery"></i></div>
      <div class="ph-screen ph-at-${s.app}">${screens[s.app]()}</div>
      <div class="ph-nav">${btn('home','home','Phone home screen')}${btn('close','down',screenName==='finish'?'Put the phone away':'Put the phone away (T)')}</div></div>`
    s.cursor=-1
  }
  // Only what moves is touched while the phone is up: a time, a bar, a dot.
  function tick(){
    if(s.call){dropCut();if(!s.call){refresh();return}}
    if(s.app==='music'&&music.playing){
      const p=music.position(),time=$('#ph-time'),fill=$('#ph-fill')
      if(time)time.textContent=clock(p)
      if(fill)fill.style.width=(p/(seconds(music.song)||1)*100).toFixed(1)+'%'
    }
    if(s.app==='map'){
      if($('[data-ride-nav]')){game.rideMap?.(root,length);return}
      const c=game.course(),r=game.rider(),p=c&&r?clamp(r.d/c.length):0,dot=$('#ph-dot'),pct=$('#ph-pct')
      if(dot&&mapLine){const [x,y]=mapPoint(p);dot.setAttribute('cx',x);dot.setAttribute('cy',y)}
      const hint=$('#ph-nextmark')
      if(hint&&c)hint.textContent=trailHint(c,r)
      if(pct)pct.textContent=Math.round(p*100)+'%'
    }
    if(s.app==='stats'){
      const r=game.rider(),run=$('#ph-run')
      if(run&&r&&run.textContent!==runLabel(r))run.textContent=runLabel(r)
      if(r)statValues(r).forEach((v,i)=>{const e=$('#ph-stat-'+i);if(e&&e.textContent!==v)e.textContent=v})
    }
    if(s.call?.stage==='talking'&&s.call.next&&s.call.speech?.over){act('nextLine');return}
    if(s.app==='call'&&s.call?.stage==='talking'){const e=$('#ph-secs');if(e)e.textContent=clock((Date.now()-s.call.since)/1000)}
  }
  // In a story job it is the time the story says it is.
  const storyClock=()=>/\b\d\d:\d\d\b/.exec(game.story?.()?.view()?.item?.when)?.[0]
  function sync(){
    const want=s.open&&(s.app==='map'||s.app==='stats'||(s.app==='music'&&music.playing)||s.call?.stage==='talking')
    if(want&&!timer)timer=env.setInterval(tick,500)
    if(!want&&timer){env.clearInterval(timer);timer=null}
  }
  // The now-playing bar on the HUD (ui.js): written when the music changes, never per frame.
  function chip(){
    const e=doc?.getElementById?.('nowplaying')
    if(!e)return
    e.hidden=!music.playing
    const name=e.querySelector?.('span')
    if(name)name.textContent=music.song.name+(music.speaker?' · speaker':'')
  }
  function show(app=s.app){
    if(!root){
      root=doc.createElement('aside')
      root.id='phone';root.setAttribute('aria-label','Phone')
      root.addEventListener('change',e=>{if(e.target?.id==='ph-own'){s.note=music.add(e.target.files)?'Your songs are at the end of the list. They stay on this device.':'No songs found in that.';refresh()}})
      root.addEventListener('input',e=>{if(e.target?.id==='ph-volume'){music.setVolume(e.target.value/100);keep();const n=$('#ph-volnum');if(n)n.textContent=Math.round(music.volume*100)+'%'}})
      // The game's shared click dispatcher only operates the phone during a
      // ride or lift; a story call is deliberately handled on the report card.
      root.addEventListener('click',e=>{
        if(screenName!=='finish'||!s.open)return
        const action=e.target.closest?.('button[data-do]')?.dataset.do
        if(!action?.startsWith('phone:'))return
        e.stopPropagation()
        const [,name,arg]=action.split(':')
        act(name,arg)
      })
      host.append(root)
    }
    s.app=app;s.open=true
    draw()
    root.classList.add('open');root.inert=false
    sync()
  }
  function close(){
    if(!s.open)return
    s.open=false
    if(s.call?.stage!=='talking')endCall()
    root.classList.remove('open');root.inert=true
    // Focus does not stay on a button that has slid away.
    if(root.contains?.(doc.activeElement))doc.activeElement.blur?.()
    sync()
  }
  const refresh=()=>{if(s.open)draw();sync();chip()}
  music.changed=note=>{if(note)s.note=note;refresh()}
  // Only the newest call can be rung back: the older ones are about days long gone, and stay to be read in Messages.
  const missed=id=>{const c=history.at(-1);return c?.id===id&&c.status==='Missed'?c:undefined}
  const ringTones=new Set()
  function stopRinging(){
    env.clearTimeout(ringing);ringing=null
    for(const timer of ringTones)env.clearTimeout(timer)
    ringTones.clear()
  }
  function endCall(status='Missed'){
    stopRinging()
    if(s.call?.stage==='ringing')remember(s.call,status)
    if(s.call){if(s.call.speech&&s.call.speech===sound.speech)sound.say();s.call=null;music.duck(1,0)}
  }
  // Whoever is on the line says what stands on the screen.
  function talk(call){sound.say?.(call.id,call.text,'phone');call.speech=sound.speech}
  // A dialogue window over the ride stops the voice in mid-line; back on the snow that line is said again. On the finish screen it ends the call.
  function hold(){
    const c=s.call
    if(c?.stage!=='talking')return
    if(screenName==='finish'){endCall();return}
    if(c.speech&&c.speech===sound.speech)sound.say()
    c.speech=null;c.held=true
  }
  function unhold(){
    const c=s.call
    if(!c?.held)return
    c.held=false
    if(c.text)talk(c)
  }
  // Somebody else has started to speak: whoever was on the phone has gone.
  function dropCut(){
    const c=s.call
    if(c?.stage!=='talking'||!c.speech||c.speech===sound.speech)return
    s.call=null;music.duck(1,0)
    if(s.app==='call')s.app='calls'
  }
  function startCall(id,stage,script=null){
    const c=callers.find(c=>c.id===id)
    if(!c||!script&&!contacts.includes(c))return false
    endCall()
    const call=s.call={id:c.id,name:c.name,stage,key:script?.key,text:script?.text}
    const casual=stage==='calling'&&!script
    const fresh=casual?game.news?.(id):null,news=fresh&&!heard.has(fresh.key)?fresh:null
    const count=dials.get(id)||0,answers=casual&&(news||count%4!==3)
    music.duck(.15,600)
    ringing=env.setTimeout(()=>{
      if(s.call!==call)return
      stopRinging()
      if(news)heard.add(news.key)
      else if(casual)dials.set(id,count+1)
      if(stage==='ringing'){remember(call,'Missed');call.note='Missed call'}
      else if(script){
        call.stage='talking';call.since=Date.now();remember(call,'Returned');talk(call);refresh();return
      }else if(answers){
        const [first,second]=news?.lines||checkIn(id,count%4,game.course(),screenName)
        call.stage='talking';call.since=Date.now();call.text=first;call.next=second;talk(call);refresh();return
      }else call.note='No answer'
      call.stage='ended';music.duck(1,0);refresh()
    },stage==='calling'&&(script||answers)?1600:8000)
    // Schedule cues, not future audio nodes: answering, declining or
    // disconnecting cancels the rest of the ring.
    const cue=(f,d,v,delay)=>{
      if(!delay){sound.tone?.(f,d,v);return}
      const timer=env.setTimeout(()=>{
        ringTones.delete(timer)
        if(s.call===call&&call.stage===stage)sound.tone?.(f,d,v)
      },delay)
      ringTones.add(timer)
    }
    for(let i=0;i<3;i++){
      if(stage==='ringing'){cue(880,.35,.06,i*1600);cue(1100,.35,.06,i*1600+400)}
      else if((!script&&!answers)||i===0)cue(425,1,.05,i*3000)
    }
    show('call')
    return true
  }
  function act(a,b){
    s.note=''
    dropCut()
    switch(a){
      case undefined:case '':case 'toggle':s.open?close():show(s.call?.stage==='talking'?'call':'home');return
      case 'open':show(b||'home');return
      case 'close':close();return
      case 'home':if(s.call?.stage!=='talking')endCall();show('home');return
      case 'inbox':s.thread=null;show('messages');return
      case 'thread':{const entry=threads()[+b];if(entry){s.thread=entry[0];show('messages')}return}
      case 'flip':lens=!lens;frame();show('camera');return
      case 'shutter':frame(true);show('camera');return
      case 'keep':void savePicture();return
      case 'gallery':albumIndex=null;show('photos');return
      case 'picture':if(album[+b]){albumIndex=+b;show('photos')}return
      case 'app':if(b==='photos'){loadAlbum();return}if(b==='camera'&&game.photoWorld){frame();show('camera');return}if(b==='messages')s.thread=null;if(screens[b]&&b!=='call')show(b==='calls'&&s.call?.stage==='talking'?'call':b);return
      case 'play':if(!music.toggle()&&!music.playing&&!sound.enabled)s.note='Mountain sound is off. Turn it on in Settings or with M.';break
      case 'next':case 'prev':music.select(music.track+(a==='next'?1:-1));keep();break
      case 'track':music.select(+b);if(!music.playing)music.play();keep();break
      case 'units':if(b==='metric'||b==='imperial'){imperial=b==='imperial';keep()}break
      case 'out':music.setSpeaker(b==='1');keep();break
      case 'photo':close();game.photo?.();return
      case 'call':startCall(b,'calling',missed(b));return
      case 'nextLine':if(s.call?.stage==='talking'&&s.call.next){s.call.text=s.call.next;s.call.next=null;talk(s.call)}break
      case 'answer':if(s.call?.stage==='ringing'){
        stopRinging()
        s.call.stage='talking';s.call.since=Date.now();remember(s.call,'Answered');if(s.call.text)talk(s.call)
      }break
      case 'hangup':endCall('Declined');s.app='calls';break
      default:return
    }
    refresh()
  }
  // A controller has no pointer: the bumpers walk the buttons and Y presses the one lit.
  function step(by){
    const list=[...(root?.querySelectorAll?.('button:not([disabled])')||[])]
    if(!list.length)return
    list[s.cursor]?.classList.remove('at')
    s.cursor=((s.cursor<0&&by<0?0:s.cursor)+by+list.length)%list.length
    list[s.cursor].classList.add('at')
    list[s.cursor].focus?.({preventScroll:false})
  }
  // Keys and controller buttons (main.js and input.js send them). True when the phone took it.
  function key(code){
    if(code==='KeyT'||code==='PadPhone'){act('toggle');return true}
    if(code==='KeyK'){act('play');return true}
    if(!s.open)return false
    if(code==='PadNext'||code==='PadPrev'){step(code==='PadNext'?1:-1);return true}
    if(code==='PadOk'){root.querySelector?.('button.at')?.click?.();return true}
    return false
  }
  return {
    // A story begun again (its keys start with `prefix`) may ring with the same calls.
    forget(prefix){
      for(let i=history.length;i--;)if(history[i].key.startsWith(prefix))history.splice(i,1)
      try{store.write('phoneStoryCalls',history)}catch{}
    },
    act,key,close,refresh,chip,contacts,music,hold,unhold,hangup:()=>endCall(),
    get open(){return s.open},get app(){return s.app},get call(){return s.call},get busy(){return !!timer||music.playing},
    // The phone belongs to the mountain: it goes away on any other screen, and the music stops at the menu, where nothing could stop it.
    screen(name){
      if(name===screenName&&name==='finish'&&(s.open||pendingStory))return
      screenName=name
      if(name!=='finish')pendingStory=null
      if(name!=='ride'&&name!=='lift')close()
      if(name!=='ride'&&name!=='lift'&&name!=='finish')endCall()
      if(name!=='ride'&&name!=='lift'&&name!=='finish'&&music.playing){music.pause();chip()}
      // The game reaches Finish after the story has recorded the job result.
      // Never ring mid-run or for ordinary free skiing.
      if(name==='finish'){
        const call=game.story?.()?.view()?.phoneCall
        if(!call||history.some(h=>h.key===call.key)||s.call?.key===call.key)return
        // The finish screen builds its report overlay immediately after
        // screen('finish'); that closes the old phone. Ring after it is
        // in place so the overlay cannot count this new call as missed.
        const ticket={}
        pendingStory=ticket
        Promise.resolve().then(()=>{
          if(pendingStory!==ticket)return
          pendingStory=null
          if(screenName==='finish'&&!globalThis.document?.body.classList.contains('cutting')&&!history.some(h=>h.key===call.key)&&s.call?.key!==call.key)startCall(call.id,'ringing',call)
        })
      }
    },
    ring:(id,script)=>startCall(id,'ringing',script),
    shared:()=>music.speaker&&music.playing&&!music.song.file?{track:music.song.id,at:music.position(),volume:music.volume}:null
  }
}
