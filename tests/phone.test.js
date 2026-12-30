import test from 'node:test'
import assert from 'node:assert/strict'
import {tracks,bars,seconds,bar,ducks,Music} from '../src/phone-music.js'
import {createPhone,contacts,texts,runInfo,weather,apps} from '../src/phone.js'
import {controls} from '../src/input.js'
import {snapshot} from '../src/backup.js'
import {makeCourse} from '../src/trails.js'
import {createSaga,sagaKey,script,news,newsFrom} from '../src/saga.js'

// A stand-in for the game's sound: a context that counts what is made on it.
function fakeSound(enabled=true){
  const made=[],param=()=>{const p={value:0,sets:[],setValueAtTime(v){p.sets.push(v)},linearRampToValueAtTime(v){p.sets.push(v)},exponentialRampToValueAtTime(v){p.sets.push(v)},setTargetAtTime(v){p.sets.push(v);p.value=v},cancelScheduledValues(){}};return p}
  const node=kind=>{const n={kind,to:[],gain:param(),frequency:param(),detune:param(),Q:param(),connect(o){n.to.push(o);return o},disconnect(){n.to=[]},start(){n.started=true},stop(){}};made.push(n);return n}
  const ctx={currentTime:10,sampleRate:44100,createGain:()=>node('gain'),createOscillator:()=>node('osc'),createBiquadFilter:()=>node('filter'),createBufferSource:()=>node('noise')}
  const sound={enabled,tones:[],white:{},unlock(){if(!sound.enabled)return;sound.ctx=ctx;sound.master??=node('master')},tone(...a){sound.tones.push(a)}}
  return {sound,ctx,made}
}
// Timers that only run when the test says so.
function fakeEnv(){
  const timers=new Map(),waits=new Map(),nodes={}
  let id=0
  const element=()=>{
    const classes=new Set(),heard={}
    return {innerHTML:'',inert:false,hidden:false,style:{},heard,classList:{add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k)},
      setAttribute(){},addEventListener(type,fn){heard[type]=fn},querySelector:()=>null,querySelectorAll:()=>[],contains:()=>false}
  }
  const env={timers,waits,nodes,
    setInterval:fn=>{timers.set(++id,fn);return id},clearInterval:i=>timers.delete(i),
    setTimeout:fn=>{waits.set(++id,fn);return id},clearTimeout:i=>waits.delete(i),
    document:{activeElement:null,createElement:()=>element(),getElementById:k=>nodes[k]||null}}
  return env
}
function rig({saved={},enabled=true,story=null}={}){
  const {sound,ctx,made}=fakeSound(enabled),env=fakeEnv(),kept={...saved},photos=[],added=[]
  const course=makeCourse(0,1,{},'free'),rider={d:course.length/4}
  const store={read:(k,backup)=>kept[k]??backup,write:(k,v)=>{kept[k]=JSON.parse(JSON.stringify(v));return true}}
  const game={course:()=>course,rider:()=>rider,story:()=>story,photo:()=>photos.push(1)}
  const phone=createPhone({host:{append:e=>added.push(e)},sound,store,env,game})
  return {phone,game,sound,ctx,made,env,kept,photos,added,course,rider,store}
}

test('Every track is a few minutes of sane notes and runs on into its own start',()=>{
  assert.ok(tracks.length>=4,'several moods')
  assert.equal(new Set(tracks.map(t=>t.mood)).size,tracks.length,'each its own mood')
  for(const t of tracks){
    assert.ok(seconds(t)>=150&&seconds(t)<=270,t.name+' lasts '+seconds(t).toFixed(0)+' s')
    for(const letter of t.form)assert.ok(t.parts[letter],t.name+' has part '+letter)
    for(const k of ['kick','snare','hat','bass','arp'])assert.equal(t[k].length,16,t.name+' '+k)
    let notes=0
    for(let n=0;n<bars(t);n++){
      const list=bar(t,n)
      assert.ok(list.length>0,t.name+' bar '+n+' is not silent')
      for(const [who,note,step,len,level] of list){
        assert.ok(['pad','bass','arp','lead','kick','snare','hat'].includes(who),who)
        assert.ok(step>=0&&step<16.5&&len>0&&len<=16&&level>0&&level<=1,t.name+' bar '+n+' '+who)
        if(note){assert.ok(Number.isInteger(note)&&note>=28&&note<=100,t.name+' '+who+' note '+note);notes++}
      }
      assert.deepEqual(bar(t,n),list,'the same bar is the same notes')
    }
    assert.ok(notes>bars(t)*3)
    assert.deepEqual(bar(t,bars(t)),bar(t,0),t.name+' loops onto its first bar')
  }
})
test('Music plays through the game sound, pauses at once and leaves no timer behind',()=>{
  const {sound,ctx,made}=fakeSound(),env=fakeEnv(),m=new Music(sound,env)
  assert.equal(env.timers.size,0,'made, it does nothing')
  assert.equal(m.play(),true)
  assert.equal(env.timers.size,1,'one timer while it plays')
  assert.ok(made.filter(n=>n.kind==='osc').length>3,'the first bar is on its way')
  assert.ok(made.every(n=>n.kind!=='osc'||n.started))
  // Every path ends at the game's master, so its volume, mute and limiter apply.
  const reaches=(n,seen=new Set())=>n===sound.master||(!seen.has(n)&&(seen.add(n),n.to.some(o=>reaches(o,seen))))
  assert.ok(made.filter(n=>n.kind==='osc'||n.kind==='noise').every(n=>reaches(n)))
  const before=made.length
  ctx.currentTime+=.1;[...env.timers.values()][0]()
  assert.equal(made.length,before,'nothing new until the next bar is near')
  ctx.currentTime+=3;[...env.timers.values()][0]()
  assert.ok(made.length>before)
  assert.ok(m.position()>=0&&m.position()<seconds(m.song))
  m.pause()
  assert.equal(env.timers.size,0)
  assert.equal(m.playing,false)
  m.select(-1)
  assert.equal(m.track,tracks.length-1,'previous from the first is the last')
  m.select(tracks.length)
  assert.equal(m.track,0)
  m.setVolume(7);assert.equal(m.volume,1)
  m.setVolume(NaN);assert.equal(m.volume,0)
})
test('With the game sound off, music makes nothing',()=>{
  const {sound,made}=fakeSound(false),env=fakeEnv(),m=new Music(sound,env)
  assert.equal(m.play(),false)
  assert.equal(made.length,0)
  assert.equal(env.timers.size,0)
})
test('Music steps back for a fall and the start count, not for a gate',()=>{
  const {sound}=fakeSound(),m=new Music(sound,fakeEnv())
  m.play()
  sound.heard('pass')
  assert.deepEqual(m.dip.gain.sets,[])
  sound.heard('fall')
  assert.deepEqual(m.dip.gain.sets,[ducks.fall[0],1],'down, then back')
  sound.heard('land',.1)
  assert.equal(m.dip.gain.sets.length,2,'a small landing is left alone')
  sound.heard('cue')
  assert.equal(m.dip.gain.sets.at(-2),ducks.cue[0])
  m.setSpeaker(true)
  assert.ok(m.hp.frequency.value>200&&m.lp.frequency.value<8000,'a small speaker has no bass and little top')
})
test('The phone opens and closes from the button, the key and the controller',()=>{
  const g=rig()
  assert.equal(g.added.length,0,'nothing is built until it is first opened')
  for(const input of [()=>g.phone.act(),()=>g.phone.key('KeyT'),()=>g.phone.key('PadPhone')]){
    assert.equal(g.phone.open,false)
    input()
    assert.equal(g.phone.open,true)
    assert.ok(g.added[0].classList.contains('open')&&!g.added[0].inert)
    input()
    assert.equal(g.phone.open,false)
    assert.ok(!g.added[0].classList.contains('open')&&g.added[0].inert)
  }
  assert.equal(g.added.length,1)
  assert.equal(g.phone.key('KeyQ'),false,'other keys are the game\'s')
  assert.equal(g.phone.key('PadNext'),false,'closed, the bumpers are not the phone\'s')
  g.phone.act('open')
  assert.equal(g.phone.key('PadNext'),true)
  g.phone.act('close')
})
test('Every app draws, and only the apps that move keep a timer',()=>{
  const g=rig()
  for(const [id,,name] of apps){
    g.phone.act('app',id)
    assert.equal(g.phone.app,id)
    assert.ok(g.added[0].innerHTML.includes(name),name)
    assert.ok(!/undefined|NaN|\[object/.test(g.added[0].innerHTML),name+' has no holes')
    assert.equal(g.env.timers.size,(id==='map'||id==='stats')?1:0,name)
  }
  g.phone.act('app','map')
  assert.ok(g.added[0].innerHTML.includes(g.course.name)&&g.added[0].innerHTML.includes('25%'))
  g.phone.act('close')
  assert.equal(g.env.timers.size,0)
})
test('Closed with the music stopped, nothing runs',()=>{
  const g=rig()
  g.phone.act('open','music');g.phone.act('play')
  assert.equal(g.phone.music.playing,true)
  assert.equal(g.env.timers.size,2,'the music and the moving time')
  g.phone.act('close')
  assert.equal(g.env.timers.size,1,'closed, only the music is left')
  g.phone.key('KeyK')
  assert.equal(g.phone.music.playing,false)
  assert.equal(g.env.timers.size,0)
  assert.equal(g.phone.busy,false)
  const made=g.made.length,html=g.added[0].innerHTML
  g.phone.chip();g.phone.screen('ride')
  assert.equal(g.made.length,made)
  assert.equal(g.added[0].innerHTML,html,'nothing is drawn while it is away')
  assert.deepEqual(Object.keys(g.added[0].heard),['change','input','click'],'only the phone’s local controls have listeners')
})
test('The last track, the volume and the output are saved and come back',()=>{
  const g=rig()
  g.phone.act('open','music')
  g.phone.act('track','2')
  g.added[0].heard.input({target:{id:'ph-volume',value:'35'}})
  g.phone.act('out','1')
  assert.deepEqual(g.kept.phone,{track:tracks[2].id,volume:.35,speaker:true})
  assert.deepEqual(g.phone.shared().track,tracks[2].id,'on speaker, the room can read what plays')
  g.phone.act('out','0')
  assert.equal(g.phone.shared(),null,'on headphones nobody else hears it')
  const again=rig({saved:{phone:{track:tracks[2].id,volume:.35,speaker:true}}})
  assert.deepEqual([again.phone.music.track,again.phone.music.volume,again.phone.music.speaker,again.phone.music.playing],[2,.35,true,false])
  // A save from somewhere else, or a damaged one, falls back to the defaults.
  for(const bad of [{track:'gone',volume:'loud',speaker:1},{volume:9},[],'x',null]){
    const b=rig({saved:{phone:bad}})
    assert.equal(b.phone.music.track,0)
    assert.ok(b.phone.music.volume>=0&&b.phone.music.volume<=1)
    assert.equal(b.phone.music.speaker,false)
  }
  // It travels with an exported save.
  const local={length:1,key:()=>'aw2.phone',getItem:()=>'{}'}
  assert.deepEqual(Object.keys(snapshot(local).data),['aw2.phone'])
})
test('The phone goes away off the mountain and the music stops at the menu',()=>{
  const g=rig()
  g.phone.act('open','music');g.phone.act('play')
  g.phone.screen('finish')
  assert.deepEqual([g.phone.open,g.phone.music.playing],[false,true],'music carries over the finish')
  g.phone.screen('menu')
  assert.equal(g.phone.music.playing,false)
  assert.equal(g.env.timers.size,0)
  const off=rig({enabled:false})
  off.phone.act('open','music');off.phone.act('play')
  assert.ok(off.added[0].innerHTML.includes('sound is off'),'it says why nothing plays')
})
test('The now-playing bar shows only while music plays',()=>{
  const g=rig(),name={textContent:''}
  g.env.nodes.nowplaying={hidden:true,querySelector:()=>name}
  g.phone.act('open','music');g.phone.act('play')
  assert.equal(g.env.nodes.nowplaying.hidden,false)
  assert.equal(name.textContent,tracks[0].name)
  g.phone.act('play')
  assert.equal(g.env.nodes.nowplaying.hidden,true)
})
test('Calls: a contact picks up, a story can ring in, and the camera hands over',()=>{
  const g=rig()
  assert.ok(contacts.length>=3&&contacts.every(c=>c.id&&c.name))
  assert.equal(g.phone.ring('nobody'),false)
  g.phone.act('open','calls')
  g.phone.act('call',contacts[0].id)
  assert.deepEqual([g.phone.app,g.phone.call.stage],['call','calling'])
  assert.ok(g.sound.tones.length>0,'it rings')
  ;[...g.env.waits.values()][0]()
  assert.equal(g.phone.call.stage,'talking')
  assert.match(g.phone.call.text,/Is anything broken/)
  g.phone.act('hangup')
  assert.deepEqual([g.phone.app,g.phone.call],['calls',null])
  g.phone.act('close')
  assert.equal(g.phone.ring(contacts[1].id),true)
  assert.deepEqual([g.phone.open,g.phone.call.stage,g.phone.call.name],[true,'ringing',contacts[1].name])
  g.phone.act('answer')
  assert.equal(g.phone.call.stage,'talking')
  assert.equal(g.env.timers.size,1,'the call clock')
  g.phone.act('hangup')
  assert.equal(g.env.timers.size,0)
  g.phone.act('app','camera');g.phone.act('photo')
  assert.deepEqual([g.photos.length,g.phone.open],[1,false])
})
test('Messages are the story\'s texts so far, and empty without a story',()=>{
  assert.deepEqual(texts(null),[])
  const script=[{brief:[['text','Mum: On the bus?'],['dad','Hands.'],['text','Only if asked','knee:2']]},{brief:[['text','Dad: later']]},{brief:[['text','Mum: not yet']]}]
  const career={book:{script},view:()=>({step:1,lines:[['text','Dad: later'],['margit','Go.']]})}
  assert.deepEqual(texts(career),[['Mum','On the bus?'],['Dad','later']])
  const g=rig({story:career})
  g.phone.act('app','messages')
  assert.ok(g.added[0].innerHTML.includes('On the bus?')&&!g.added[0].innerHTML.includes('not yet'))
  const none=rig()
  none.phone.act('app','messages')
  assert.ok(none.added[0].innerHTML.includes('No messages'))
  // Text from a story is never markup.
  const sharp=rig({story:{book:{script:[]},view:()=>({step:0,lines:[['text','Pip: <b>5 < 6</b>']]})}})
  sharp.phone.act('app','messages')
  assert.ok(!sharp.added[0].innerHTML.includes('<b>5'))
})
test('Map and weather read the run the game already has',()=>{
  const c=makeCourse(0,1,{},'free'),v=runInfo(c,{d:c.length/2})
  assert.equal(v.name,c.name)
  assert.ok(v.level&&/^#/.test(v.color)&&+v.km>0)
  assert.equal(v.progress,.5)
  assert.equal(runInfo(c,{d:c.length*3}).progress,1)
  assert.equal(runInfo(null),null)
  const w=weather(c)
  assert.deepEqual([w.place,w.temp,w.snow],[c.m.name,c.m.temp,c.m.snow])
  assert.equal(weather(null),null)
})
test('A controller\'s View, bumpers and Y reach the phone once a press and never ride',()=>{
  const pad=(down={})=>({connected:true,index:0,axes:[0,0,0,0],buttons:Array.from({length:17},(_,i)=>({pressed:!!down[i],value:down[i]?1:0}))})
  let now=pad()
  const taps=[],node={style:{setProperty(){}},classList:{toggle(){}},dataset:{},getBoundingClientRect:()=>({left:0,top:0,width:100,height:100})}
  const surface={...node,addEventListener(){},querySelector:()=>node,querySelectorAll:()=>[]}
  const before=globalThis.window
  globalThis.window={addEventListener(){}}
  let c
  try{c=controls(surface,()=>true,code=>{taps.push(code);return true},undefined,{},{now:()=>0,nav:{getGamepads:()=>[now]},timer:false,doc:{addEventListener(){}},store:{getItem:()=>null,setItem(){}}})}
  finally{globalThis.window=before}
  now=pad({8:true});c.poll(2000);c.poll(2016)
  assert.deepEqual(taps,['PadPhone'],'held, it is one press')
  now=pad();c.poll(2032)
  now=pad({4:true});c.poll(2048)
  now=pad({5:true,3:true});c.poll(2064)
  assert.deepEqual(taps,['PadPhone','PadPrev','PadNext','PadOk'])
  assert.deepEqual([c.input.steer,c.input.jump,c.input.brake,c.input.tuck],[0,false,false,false])
})

function finishedStory(id='poles'){
  const old=JSON.stringify({step:script.findIndex(i=>i.id===id),at:id,stage:'debrief',tier:'ok',pick:-1,picks:{},tiers:{},points:0,form:50})
  return createSaga({getItem:k=>k===sagaKey?old:null,setItem(){throw new Error('phone must not write the story')}})
}
test('a story call rings after the job only and can be answered on the finish UI',async()=>{
  const g=rig({story:finishedStory()})
  g.phone.screen('ride')
  assert.equal(g.phone.call,null)
  g.phone.screen('finish')
  assert.equal(g.phone.call,null)
  // main.js builds the stats and debrief overlays after setting Finish.
  g.phone.close()
  g.phone.close()
  await Promise.resolve()
  assert.equal(g.phone.call.name,'Dad')
  assert.equal(g.phone.call.stage,'ringing')
  g.phone.screen('finish')
  assert.equal(g.phone.call.stage,'ringing')
  let stopped=false
  g.added[0].heard.click({target:{closest:()=>({dataset:{do:'phone:answer'}})},stopPropagation(){stopped=true}})
  assert.equal(stopped,true)
  assert.equal(g.phone.call.stage,'talking')
  assert.match(g.added[0].innerHTML,/Put the poles behind the shed/)
  assert.equal(g.env.waits.size,0)
  assert.equal(g.kept.phoneStoryCalls[0].status,'Answered')
})
test('missed calls persist, leave a message and can be returned',async()=>{
  const g=rig({story:finishedStory()})
  g.phone.screen('finish')
  await Promise.resolve()
  ;[...g.env.waits.values()][0]()
  assert.equal(g.phone.call.note,'Missed call')
  g.phone.act('app','calls')
  assert.match(g.added[0].innerHTML,/Missed/)
  g.phone.act('app','messages')
  assert.match(g.added[0].innerHTML,/Put the poles behind the shed/)
  const reloaded=rig({saved:g.kept,story:finishedStory()})
  reloaded.phone.screen('finish')
  await Promise.resolve()
  assert.equal(reloaded.phone.call,null)
  reloaded.phone.act('call','dad')
  ;[...reloaded.env.waits.values()][0]()
  assert.equal(reloaded.phone.call.stage,'talking')
  assert.match(reloaded.added[0].innerHTML,/Put the poles behind the shed/)
  reloaded.phone.act('app','messages')
  assert.match(reloaded.added[0].innerHTML,/Put the poles behind the shed/)
})
test('declining records the caller and does not replay the ring between screens',async()=>{
  const g=rig({story:finishedStory()})
  g.phone.screen('finish')
  await Promise.resolve()
  g.phone.act('hangup')
  assert.equal(g.kept.phoneStoryCalls[0].status,'Declined')
  g.phone.screen('ride');g.phone.screen('finish')
  await Promise.resolve()
  assert.equal(g.phone.call,null)
  const free=rig()
  free.phone.screen('finish')
  await Promise.resolve()
  assert.equal(free.phone.call,null)
})

test('leaving the finish before the story call is visible does not ring or write a phantom miss',async()=>{
  const g=rig({story:finishedStory()})
  g.phone.screen('finish')
  g.phone.screen('menu')
  await Promise.resolve()
  assert.equal(g.phone.call,null)
  assert.equal(g.added.length,0)
  assert.equal(g.sound.tones.length,0)
  assert.deepEqual(g.kept,{})
})

test('ending an incoming or outgoing ring cancels cues that have not played',()=>{
  for(const action of ['answer','hangup','close']){
    const g=rig()
    g.phone.ring('mum')
    assert.deepEqual(g.sound.tones.map(t=>t[0]),[880],'only the first tone has started')
    const [id,second]=[...g.env.waits][1] // First timer is the unanswered deadline.
    g.env.waits.delete(id);second()
    assert.deepEqual(g.sound.tones.map(t=>t[0]),[880,1100])
    g.phone.act(action)
    assert.equal(g.env.waits.size,0,'no future ring cues remain: '+action)
  }
  const g=rig()
  g.phone.act('call','dad')
  assert.equal(g.sound.tones.length,1)
  ;[...g.env.waits.values()][0]()
  assert.equal(g.phone.call.stage,'talking','outgoing call stopped ringing when Dad picked up')
  assert.equal(g.env.waits.size,0)
})

test('the Calls tile and reopening the phone bring a connected call back',async()=>{
  const g=rig({story:finishedStory()})
  g.phone.screen('finish')
  await Promise.resolve()
  g.phone.act('answer')
  g.phone.act('home')
  assert.equal(g.phone.app,'home')
  g.phone.act('app','calls')
  assert.equal(g.phone.app,'call')
  assert.match(g.added[0].innerHTML,/Put the poles behind the shed/)
  g.phone.act('close')
  assert.equal(g.phone.open,false)
  g.phone.act('toggle')
  assert.deepEqual([g.phone.app,g.phone.call?.stage],['call','talking'])
  g.phone.act('hangup')
  assert.equal(g.phone.call,null)
  assert.equal(g.env.timers.size,0)
})

test('Field Set home keeps each app reachable once and includes a status bar and dock',()=>{
  const g=rig();g.phone.act('home');const html=g.added[0].innerHTML
  for(const [id] of apps)assert.equal(html.split('data-do="phone:app:'+id+'"').length,2)
  assert.match(html,/Phone favourites/);assert.match(html,/In-game signal/);assert.match(html,/In-game battery/)
})
test('Messages groups senders without mixing threads or interpreting their markup',()=>{
  const story={book:{script:[]},view:()=>({step:0,lines:[['text','Mum: Boots?'],['text','Dad: Cocoa'],['text','Mum: <warm>']]})}
  const g=rig({story});g.phone.act('app','messages');g.phone.act('thread','0')
  assert.match(g.added[0].innerHTML,/Boots\?/);assert.match(g.added[0].innerHTML,/&#60;warm&#62;/)
  assert.doesNotMatch(g.added[0].innerHTML,/Cocoa/);g.phone.act('inbox')
  assert.match(g.added[0].innerHTML,/Conversations/)
})

test('photo album keeps the latest five, rejects invalid captures and never mutates old entries',async()=>{
  const {nextAlbum,photoAlbum}=await import('../src/selfie.js'),shot=n=>({image:'data:image/jpeg;base64,'+n,selfie:false})
  let a=[]
  for(let i=0;i<6;i++)a=nextAlbum(a,shot(i))
  assert.deepEqual(a,[5,4,3,2,1].map(shot));assert.throws(()=>nextAlbum(a,{image:'not a camera image'}));assert.equal(a.length,5)
  await assert.rejects(photoAlbum(null).save(shot(6)));await assert.rejects(photoAlbum(null).list())
})
test('a selfie uses a separate facing camera and restores the original first-person view on capture failure',async()=>{
  const {Group,PerspectiveCamera,Scene}=await import('three'),{takeFrame}=await import('../src/selfie.js')
  const root=new Group(),head=new Group();head.position.y=1.4;root.add(head);const scene=new Scene();scene.add(root)
  const camera=new PerspectiveCamera(50,1,.1,50),used=[],eyeChanges=[]
  const world={camera,scene,rider:{head,root,eyes:true,firstPerson:v=>eyeChanges.push(v)},renderer:{domElement:{width:300,height:600}},draw:cam=>used.push(cam)}
  assert.throws(()=>takeFrame(world,true,{createElement:()=>({getContext:()=>({drawImage(){throw Error('synthetic readback failure')}})})}),/readback/)
  assert.equal(used.length,2);assert.notEqual(used[0],camera);assert.ok(used[0].position.z<0);assert.equal(used[1],camera);assert.deepEqual(eyeChanges,[false,true])
})

test('an aborted album write reports failure without replacing the previous five shots',async()=>{
  const {photoAlbum}=await import('../src/selfie.js'),shot=n=>({image:'data:image/jpeg;base64,'+n,selfie:false})
  const before=[4,3,2,1,0].map(shot),open={},read={result:before};let closed=0,attempt
  const tx={error:new Error('Quota exceeded'),objectStore:()=>({get:()=>read,put:items=>{attempt=items;queueMicrotask(()=>tx.onabort())}})}
  open.result={transaction:()=>tx,close:()=>closed++}
  const promise=photoAlbum({open:()=>open}).save(shot(5))
  open.onsuccess();read.onsuccess();await assert.rejects(promise,/Quota exceeded/)
  assert.deepEqual(before,[4,3,2,1,0].map(shot));assert.deepEqual(attempt,[5,4,3,2,1].map(shot));assert.equal(closed,1)
})

test('Ski stats use only the current rider and stop refreshing on leaving the app',()=>{
  const {phone,rider,added,env,kept}=rig()
  Object.assign(rider,{board:true,speed:10,top:20,length:1250,time:125,falls:2})
  phone.act('app','stats')
  const html=added[0].innerHTML
  for(const value of ['Snowboard','36 km/h','72 km/h','1.25 km','2:05'])assert.ok(html.includes(value),value)
  const speed={textContent:''};added[0].querySelector=q=>q==='#ph-stat-0'?speed:null
  rider.speed=15
  ;[...env.timers.values()][0]()
  assert.equal(speed.textContent,'54 km/h')
  phone.act('home');assert.equal(env.timers.size,0);assert.deepEqual(kept,{})
})
test('Map uses the current piste line and real next section, then reports the finish',()=>{
  const {phone,rider,course,added}=rig()
  rider.d=0;phone.act('app','map')
  const html=added[0].innerHTML
  assert.match(html,/polyline points=/);assert.ok(html.includes(course.name))
  assert.ok(html.includes(course.sections.find(s=>s.d>0)?.name??'Finish'))
  rider.d=course.length;phone.act('app','map')
  assert.match(added[0].innerHTML,/At the finish/)
})
test('Handset settings change phone units and player volume, not race preferences or saves',()=>{
  const {phone,added,kept,rider}=rig()
  rider.speed=10
  phone.act('app','settings');phone.act('units','imperial')
  added[0].heard.input({target:{id:'ph-volume',value:'60'}})
  phone.act('app','stats');assert.match(added[0].innerHTML,/22 mph/)
  const again=rig({saved:kept});again.phone.act('app','map');assert.match(again.added[0].innerHTML,/ mi/)
  again.phone.act('app','settings');assert.match(again.added[0].innerHTML,/60%/)
  assert.deepEqual(Object.keys(kept),['phone'])
  phone.act('units','metric');phone.act('app','map')
  assert.match(added[0].innerHTML,/ km/);assert.equal(kept.phone.units,undefined)
})

test('casual check-ins vary locally for every contact with no save or story writes',()=>{
  const g=rig(),seen=new Map()
  for(const {id} of contacts){
    seen.set(id,new Set())
    for(let n=0;n<5;n++){
      g.phone.act('call',id)
      assert.equal(g.phone.call.stage,'calling')
      ;[...g.env.waits.values()][0]()
      const c=g.phone.call
      if(n===3)assert.deepEqual([c.stage,c.note],['ended','No answer'])
      else{
        assert.equal(c.stage,'talking')
        if(n<3){assert.equal(seen.get(id).has(c.text),false);seen.get(id).add(c.text)}
        const [first,next]=[c.text,c.next]
        assert.ok(first&&next)
        g.phone.act('nextLine')
        assert.equal(c.text,next)
        assert.equal(c.next,null)
        assert.ok(!g.added[0].innerHTML.includes('phone:nextLine'))
      }
      g.phone.act('hangup')
      assert.equal(g.env.waits.size,0)
      assert.equal(g.env.timers.size,0)
    }
  }
  assert.deepEqual(g.kept,{})
})
test('the first call in each part of the story knows where it stands, then the small talk goes on',()=>{
  const g=rig();let step=script.findIndex(i=>i.id==='barn')
  g.game.news=id=>newsFrom(id,{item:script[step]})
  const ring=id=>{g.phone.act('call',id);[...g.env.waits.values()][0]();const c=g.phone.call,said=[c.stage,c.text,c.next];g.phone.act('hangup');return said}
  assert.deepEqual(ring('dad'),['talking',...news[5].dad])
  for(let n=0;n<3;n++)assert.ok(!news[5].dad.includes(ring('dad')[1]))
  assert.equal(ring('dad')[0],'ended','nobody answers every time')
  step=script.length-1
  assert.deepEqual(ring('dad'),['talking',...news[8].dad],'after the end')
  assert.match(ring('patrol')[1],/Patrol desk/,'those outside the story keep to small talk')
  assert.equal(newsFrom('dad',{item:script[0]}),null,'he is standing next to you')
  const hush=['arcs','club','ward','knee','games','down']
  for(const item of script)for(const id of ['mum','dad','lena'])if(item.part>1)assert.equal(newsFrom(id,{item})?.lines.length,hush.includes(item.id)?undefined:2,item.id)
  assert.equal(newsFrom('mum',{item:script.find(i=>i.id==='lumiere'),stage:'debrief'}),null,'not in the hour after the crash')
  assert.deepEqual(g.kept,{})
})
test('cancelling while dialling has no late answer or side effects',()=>{
  const g=rig();g.phone.act('call','mum')
  const late=[...g.env.waits.values()][0]
  g.phone.act('close');late()
  assert.equal(g.phone.call,null);assert.equal(g.phone.open,false)
  assert.equal(g.env.waits.size,0);assert.deepEqual(g.kept,{})
  g.phone.act('call','mum');[...g.env.waits.values()][0]()
  assert.match(g.phone.call.text,/Is anything broken/)
})
test('The player can add song files: they play through the game sound, pause, and are never sent to a room',()=>{
  const {sound,ctx}=fakeSound(),env=fakeEnv(),tape={heard:{},currentTime:0,duration:180,plays:0,addEventListener(k,f){tape.heard[k]=f},play(){tape.plays++;return Promise.resolve()},pause(){tape.paused=true}}
  let path=null
  env.Audio=function(){return tape};env.URL={createObjectURL:f=>'blob:'+f.name,revokeObjectURL(){}}
  ctx.createMediaElementSource=()=>({connect:o=>{path=o}})
  const m=new Music(sound,env)
  assert.equal(m.add([{name:'My tune.mp3',type:'audio/mpeg'},{name:'notes.txt',type:'text/plain'}]),1,'songs only')
  m.select(tracks.length)
  assert.equal(m.song.name,'My tune')
  assert.equal(m.play(),true)
  assert.equal(path,m.hp);assert.equal(tape.plays,1);assert.equal(env.timers.size,0,'no note timer for a file')
  tape.heard.loadedmetadata();tape.currentTime=12
  assert.equal(seconds(m.song),180);assert.equal(m.position(),12)
  m.pause();assert.ok(tape.paused);assert.equal(m.playing,false)
  m.play();tape.heard.ended()
  assert.equal(m.track,0,'after the last one the list starts again');assert.equal(m.playing,true);assert.equal(env.timers.size,1)
  m.pause()
  const g=rig();g.phone.music.add([{name:'a.mp3',type:'audio/mpeg'}]);g.phone.music.track=tracks.length
  g.phone.music.playing=true;g.phone.music.speaker=true
  assert.equal(g.phone.shared(),null)
})

test('Ski stats left open follow a finished run into the next one',()=>{
  const {phone,rider,added,env}=rig()
  rider.ended=true;phone.act('app','stats');assert.match(added[0].innerHTML,/Finished run/)
  const run={textContent:'Skis · Finished run'};added[0].querySelector=q=>q==='#ph-run'?run:null
  rider.ended=false;[...env.timers.values()][0]()
  assert.equal(run.textContent,'Skis · Current run')
})
test('The live trail map is given the units chosen in Handset settings',()=>{
  const said=[],{phone,game}=rig()
  game.rideMap=(root,length)=>{said.push(length(100));return '<div data-ride-nav></div>'}
  phone.act('app','map');phone.act('units','imperial');phone.act('app','map')
  assert.deepEqual([said[0],said.at(-1)],['100 m','328 ft'])
})

test('whoever is on the line speaks: one line after the other, and hanging up stops them',()=>{
  const g=rig(),said=[]
  g.sound.say=(who,text)=>{said.push(who&&[who,text]);g.sound.speech=who?{}:null}
  g.phone.act('call','mum');assert.deepEqual(said,[],'not while it rings')
  ;[...g.env.waits.values()][0]()
  const [first,next]=[g.phone.call.text,g.phone.call.next]
  assert.deepEqual(said,[['mum',first]])
  g.sound.speech.over=true;for(const tick of g.env.timers.values())tick()
  assert.deepEqual(said.at(-1),['mum',next]);assert.equal(g.phone.call.text,next)
  g.phone.act('hangup');assert.equal(said.at(-1),undefined);assert.equal(g.sound.speech,null)
  g.sound.say('lena','In a film');g.phone.act('call','dad');g.phone.act('hangup');assert.ok(g.sound.speech,'a call nobody answered cuts nobody off')
})

test('in a story job the phone shows the time of the story, and on any other day the time of day',()=>{
  const clock=g=>/ph-bar"><b>([^<]*)/.exec(g.added[0].innerHTML)[1],at=when=>{const g=rig({story:{view:()=>({item:{when}})}});g.phone.act('open');return clock(g)}
  assert.equal(at('27 December · 11:30'),'11:30')
  const g=rig();g.phone.act('open');assert.equal(at('28 November · Kestrel, Canada'),clock(g))
})

test('someone of the lift company rings, and is in the list only until a missed call is returned',async()=>{
  const call={key:'vento:poles',id:'margit',text:'Bring the poles back.'},g=rig({story:{view:()=>({phoneCall:call})}})
  assert.equal(g.phone.act('call','margit'),undefined);assert.equal(g.phone.call,null,'nobody to ring without a missed call')
  g.phone.screen('finish');await Promise.resolve()
  assert.equal(g.phone.call.name,'Margit Kofler')
  ;[...g.env.waits.values()][0]()
  g.phone.act('app','calls');assert.match(g.added[0].innerHTML,/phone:call:margit/);assert.doesNotMatch(g.added[0].innerHTML,/phone:call:ilaria/)
  g.phone.act('call','margit');[...g.env.waits.values()][0]()
  assert.equal(g.phone.call.stage,'talking');assert.match(g.added[0].innerHTML,/Bring the poles back/)
  g.phone.act('hangup');assert.doesNotMatch(g.added[0].innerHTML,/phone:call:margit/)
})
test('a window over the ride holds a call, a finish or the menu ends it, and another voice takes its place',()=>{
  const g=rig(),said=[]
  g.sound.say=(who,text)=>{said.push(who&&[who,text]);g.sound.speech=who?{}:null}
  const ring=()=>{g.phone.screen('ride');g.phone.act('call','mum');[...g.env.waits.values()].at(-1)()}
  ring();const text=g.phone.call.text
  g.phone.close();g.phone.hold();g.phone.hold()
  assert.equal(g.sound.speech,null,'quiet while paused');assert.ok(g.phone.call)
  g.phone.unhold();assert.deepEqual(said.at(-1),['mum',text],'the line is said again');const n=said.length
  g.phone.unhold();assert.equal(said.length,n,'and only once')
  g.phone.hangup();assert.equal(g.phone.call,null);assert.equal(g.sound.speech,null)
  ring();g.sound.say('lena','Turn.');g.phone.act('toggle')
  assert.equal(g.phone.call,null,'cut off by a coach');assert.ok(g.sound.speech,'who is still speaking')
  ring();g.phone.screen('finish');g.phone.hold();assert.equal(g.phone.call,null)
  ring();g.phone.screen('menu');assert.equal(g.phone.call,null);assert.equal(g.env.timers.size,0)
})

test('only the newest missed call is rung back, and a story begun again may ring as before',()=>{
  const call=(key,id)=>({key,id,name:id,text:key,status:'Missed',message:true})
  const g=rig({saved:{phoneStoryCalls:[call('saga:cones','mum'),call('vento:x','mum'),call('saga:poles','dad')]}})
  const ring=id=>{g.phone.act('call',id);[...g.env.waits.values()][0]();const text=g.phone.call.text;g.phone.act('hangup');return text}
  assert.notEqual(ring('mum'),'saga:cones');assert.equal(ring('dad'),'saga:poles')
  g.phone.forget('saga:');assert.deepEqual(g.kept.phoneStoryCalls.map(c=>c.key),['vento:x'])
})
